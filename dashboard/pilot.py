"""Owner-assigned, local-only pilot settings. Does not enable any channel."""

import json
import os
import re
import sys
import subprocess
from pathlib import Path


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
            p.is_symlink() or p.stat().st_uid != os.getuid() or p.stat().st_mode & 0o022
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
    options = list((base / "installs").glob("*/environments/*/venv/bin/python"))
    return sorted(
        options,
        key=lambda p: (
            linked_bridge(base, p.parents[2] / "workspace") is not None,
            p.stat().st_mtime,
        ),
        reverse=True,
    )


def launch(check=False):
    os.umask(0o077)
    base = Path.home() / ".hermes"
    local = Path(__file__).resolve().parent
    options = ordered_runtimes(base)
    for py in options:
        source = py.parents[2] / "workspace"
        if not (source / "gateway/run.py").is_file():
            continue
        env = {
            k: v
            for k, v in os.environ.items()
            if k
            in (
                "PATH",
                "HOME",
                "LANG",
                "TERM",
                "LC_ALL",
                "TMPDIR",
                "USER",
                "SHELL",
                "LOGNAME",
            )
        }
        env.update(PYTHONPATH=str(source), VIRTUAL_ENV=str(py.parents[1]))
        code = 'from importlib.util import find_spec as find;assert all(find(x) for x in ["gateway","aiohttp","httpx"])'
        if subprocess.run(
            [str(py), "-B", "-c", code], env=env, capture_output=True
        ).returncode:
            continue
        if check:
            script = linked_bridge(base, source)
            print("PASS local runtime found. No account accessed.")
            print(
                "Linked typing bridge found."
                if script
                else "Linked bridge not confirmed. Check the configured bridge before using a linked number."
            )
            return
        conf = prepare(base)
        print(
            "Profile:",
            conf["profile"],
            " Workspace:",
            conf["account"],
            " Auto allowed:",
            conf.get("allow_auto") is True,
            " Permitted chats:",
            len(conf["allowed"]),
        )
        env.update(
            HERMES_HOME=str(base / "profiles" / conf["profile"]),
            HERMES_PROFILE=conf["profile"],
        )
        os.execve(py, [str(py), "-B", str(local / "start.py")], env)
    raise ValueError("No compatible local Hermes runtime found.")


if __name__ == "__main__":
    try:
        launch(sys.argv[1:] == ["--check"])
    except (ValueError, OSError, KeyboardInterrupt, EOFError) as e:
        sys.exit(str(e) or "Cancelled")
