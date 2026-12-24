"""Owner-assigned, local-only pilot settings. Does not enable any channel."""

import json
import os
import re
from pathlib import Path
import importlib.util

# The dashboard imports this file by path, not as a package. Never resolve
# helper code from the current working directory or amend the host's sys.path.
_spec = importlib.util.spec_from_file_location("desk_os", Path(__file__).with_name("desk_os.py"))
desk_os = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(desk_os)

WINDOWS = desk_os.WINDOWS


class PilotError(ValueError):
    pass


def validate(p):
    def require(ok, msg):
        if not ok:
            raise PilotError(msg)

    require(
        re.fullmatch(r"[a-z][a-z0-9_-]{1,45}", p["account"])
        and p["account"]
        not in ("default", "simulation", "personal", "business", "sample"),
        "Choose a unique lower-case workspace name, e.g. studio.",
    )
    require(
        re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_-]{0,47}", p["profile"])
        and p["profile"] != "default",
        "Use a dedicated business profile.",
    )
    require(
        p["route"] in ("whatsapp", "whatsapp_cloud"),
        "Choose a linked or Cloud account.",
    )
    linked = p["route"] == "whatsapp"
    pattern = r"[0-9]{5,20}@(s[.]whatsapp[.]net|lid)" if linked else r"[0-9]{5,20}"
    allowed = p.get("allowed")
    require(
        isinstance(allowed, list)
        and 0 < len(allowed) <= 50
        and all(isinstance(v, str) and re.fullmatch(pattern, v) for v in allowed)
        and len(set(allowed)) == len(allowed),
        "Enter unique linked direct chat IDs ending in @s.whatsapp.net or @lid."
        if linked
        else "Enter unique Cloud direct chat IDs using only digits with country code.",
    )
    require(
        all(
            re.fullmatch(r"[a-z0-9_]{1,120}:[a-z]{2,3}(_[A-Z]{2})?", v)
            for v in p.get("templates", [])
        ),
        "Template format is name:language.",
    )
    return p


def prepare(base, ask=input):
    root = base / "plugin-data/whatsapp-desk"
    f = root / "pilot.json"
    if f.is_symlink() or root.is_symlink() or (base / "plugin-data").is_symlink():
        raise ValueError("Refusing a linked folder.")
    if f.exists():
        return validate(json.loads(f.read_text()))
    print(
        "DESK  /  Pilot setup\nUse a dedicated, connected profile. Do not use a personal number.\nKeep the regular messaging gateway stopped for this profile.\nOnly approved chats reach Desk. No pairing is performed here."
    )
    name = ask("Dedicated Hermes profile: ").strip()
    acct = ask("Desk workspace name (e.g. studio): ").strip()
    route = ask("Connection: 1 = linked number, 2 = Cloud API: ").strip()
    if route not in ("1", "2"):
        raise ValueError("Select 1 or 2.")
    print(
        "Use exact chat IDs. Linked: countrycodeNumber@s.whatsapp.net or the approved LID. Cloud: countrycodeNumber."
    )
    allowed = ask("Permitted test chat IDs, separated by commas: ").strip()
    cfg = validate(
        dict(
            account=acct,
            profile=name,
            route="whatsapp" if route == "1" else "whatsapp_cloud",
            allowed=[v.strip() for v in allowed.split(",")],
            templates=[],
            allow_auto=False,
            workflows=False,
        )
    )
    if not (base / "profiles" / name).is_dir():
        raise ValueError("No such local profile.")
    if ask("Save private settings with Auto and Workflows OFF? [y/N] ").lower() != "y":
        raise ValueError("Cancelled.")
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    with open(f, "x", opener=lambda p, flags: os.open(p, flags, 0o600)) as out:
        json.dump(cfg, out, indent=2)
    if json.loads(f.read_text()) != cfg:
        raise ValueError("Could not confirm settings.")
    return cfg


def linked_bridge(base, source):
    # Some managed Python workspaces omit the bundled JavaScript files.
    # Prefer the adapter's default. Only use the installed source tree if it matches.
    installed = base / "hermes-agent"
    for root in (source, installed):
        script = root / "scripts/whatsapp-bridge/bridge.js"
        if not script.is_file() or not (script.parent / "package.json").is_file():
            continue
        if root != source:
            matched = True
            for rel in (
                "plugins/platforms/whatsapp/adapter.py",
                "gateway/platforms/whatsapp_common.py",
                "gateway/run.py",
            ):
                if (
                    not (source / rel).is_file()
                    or not (root / rel).is_file()
                    or (source / rel).read_bytes() != (root / rel).read_bytes()
                ):
                    matched = False
                    break
            if not matched:
                continue
        if any(
            not desk_os.safe(p, 0o022)
            for p in (
                root,
                root / "scripts",
                script.parent,
                script,
                script.parent / "package.json",
            )
        ):
            continue
        return script
    return None


def ordered_runtimes(base):
    suffix = "Scripts/python.exe" if WINDOWS else "bin/python"
    options = [p for p in (base / "installs").glob("*/environments/*/venv/" + suffix)
               if p.is_file() and (not WINDOWS or desk_os.safe(p, 0o022))]
    return sorted(
        options,
        key=lambda p: (
            linked_bridge(base, p.parents[2] / "workspace") is not None,
            p.stat().st_mtime,
        ),
        reverse=True,
    )
