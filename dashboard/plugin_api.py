"""Local Hermes Dashboard plugin. No HTTP listener, credentials or gateway restart."""

import asyncio
import hashlib
import tempfile
import json
import os
import re
import contextlib
import importlib.util
from pathlib import Path
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

# The dashboard imports this file by path, not as a package. Never resolve
# helper code from the current working directory or amend the host's sys.path.
_spec = importlib.util.spec_from_file_location("desk_os", Path(__file__).with_name("desk_os.py"))
desk_os = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(desk_os)

router = APIRouter()
HERE = Path(__file__).resolve().parent
WORKSPACE = json.loads((HERE / "workspace-rules.json").read_text(encoding="utf-8"))


class Notice(ValueError):
    pass


def gate(v, msg="Not authorized for this workspace."):
    if not v:
        raise Notice(msg)


def named(p):
    return (
        isinstance(p, str)
        and p != "default"
        and desk_os.allowed_name(p)
        and re.fullmatch("[a-z0-9][a-z0-9_-]{0,45}", p)
    )


async def reap(proc):
    if proc.returncode is None:
        with contextlib.suppress(ProcessLookupError):
            proc.terminate()
        try:
            await asyncio.wait_for(proc.wait(), 4)
        except asyncio.TimeoutError:
            with contextlib.suppress(ProcessLookupError):
                proc.kill()
            await proc.wait()


class Service:
    def __init__(self, base):
        self.base = base
        self.account = self.lease = self.proc = None
        self.lock = asyncio.Lock()
        self.calendar_lock = asyncio.Lock()
        self.mode = "idle"

    def profiles(self):
        parent = self.base / "profiles"
        gate(parent.resolve() == parent)
        return sorted(
            p.name
            for p in parent.glob("*")
            if named(p.name)
            and not p.is_symlink()
            and (p / "config.yaml").is_file()
            and not (p / "config.yaml").is_symlink()
        )

    def link_home(self, account, create=False):
        # A Workspace owns one local Hermes home, not a second public agent.
        # The ordinary gateway automatically serves named profiles, so keep the
        # linked transport outside the shared profiles/ discovery tree.
        gate(
            isinstance(account, str)
            and re.fullmatch(WORKSPACE["pattern"], account)
            and desk_os.allowed_name(account)
            and account not in WORKSPACE["reserved"]
        )
        folder = self.base / "plugin-data/whatsapp-desk-native/linked"
        name = "desk-" + hashlib.sha256(account.encode()).hexdigest()[:24]
        home = folder / name
        message = (
            "Could not verify this workspace’s WhatsApp storage. Nothing was replaced."
        )
        gate(home.resolve() == home and not home.is_symlink(), message)
        if not create and not home.exists():
            return None
        for directory in (folder.parent, folder):
            if create:
                directory.mkdir(mode=0o700, parents=True, exist_ok=True)
            gate(
                directory.resolve() == directory
                and directory.is_dir()
                and desk_os.safe(directory, 0o077),
                message,
            )
        if not home.exists() and create:
            with tempfile.TemporaryDirectory(dir=folder, prefix=".prepare-") as tmp:
                ready = Path(tmp) / name
                ready.mkdir(mode=0o700)
                for file, value in [
                    ("config.yaml", "{}\n"),
                    (".desk-linked", name),
                    (".workspace", account),
                ]:
                    p = ready / file
                    p.touch(mode=0o600, exist_ok=False)
                    p.write_text(value)
                gate(not home.exists() and not home.is_symlink(), message)
                ready.rename(home)
        gate(
            home.is_dir()
            and desk_os.safe(home, 0o077),
            message,
        )
        for file, value in [
            (".desk-linked", name),
            (".workspace", account),
            ("config.yaml", None),
        ]:
            p = home / file
            gate(
                not p.is_symlink()
                and p.is_file()
                and p.stat().st_nlink == 1
                and desk_os.safe(p, 0o077),
                message,
            )
            if value is not None:
                gate(p.stat().st_size <= 64 and p.read_text() == value, message)
        return home

    def linked(self, account):
        home = self.link_home(account)
        if not home:
            return False
        paths = [
            home / path / "creds.json"
            for path in ("whatsapp/session", "platforms/whatsapp/session")
        ]
        gate(
            all(p.resolve() == p and not p.is_symlink() for p in paths),
            "Check the saved link before continuing.",
        )
        return any(p.is_file() for p in paths)

    def runtime(self):
        spec = importlib.util.spec_from_file_location(
            "desk_pilot_loader", HERE / "pilot.py"
        )
        pilot = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(pilot)
        for py in pilot.ordered_runtimes(self.base):
            src = py.parents[2] / "workspace"
            if (src / "gateway/run.py").is_file():
                return py, src
        raise Notice("Hermes local runtime not found.")

    async def launch(self, d):
        py, src = self.runtime()
        home = (
            self.link_home(d["account"])
            if d["profile"] == "@desk"
            else self.base / "profiles" / d["profile"]
        )
        gate(home is not None and home.resolve() == home and home.is_dir())
        root = self.base / "plugin-data/whatsapp-desk-native"
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        gate(
            root == root.resolve()
            and desk_os.safe(root, 0o077)
        )
        env = desk_os.env()
        env.update(
            PYTHONPATH=str(src) + os.pathsep + str(HERE),
            HERMES_PROFILE=home.name,
            HERMES_HOME=str(home),
            VIRTUAL_ENV=str(py.parents[1]),
        )
        self.proc = await desk_os.spawn(
            str(py),
            "-B",
            str(HERE / "native.py"),
            str(root),
            home.name,
            d["account"],
            d["route"],
            cwd=HERE,
            env=env,
            stdin=-1,
            stdout=-1,
            stderr=-3,
        )

    async def stop(self):
        proc = self.proc
        self.proc = self.lease = self.account = None
        self.mode = "idle"
        if proc is None:
            return
        try:
            if proc.returncode is None:
                try:
                    with contextlib.suppress(BrokenPipeError, ConnectionResetError):
                        proc.stdin.close()
                    await asyncio.wait_for(proc.wait(), 12)
                except asyncio.TimeoutError:
                    await reap(proc)
                except BaseException:
                    await reap(proc)
                    raise
        finally:
            if isinstance(proc, desk_os.WinProcess):
                proc.release()

    async def exchange(self, op, d):
        p = self.proc
        try:
            # Linked media has a 120s adapter deadline, plus verification and IPC.
            async with asyncio.timeout({"send": 150, "connect": 85}.get(op, 42)):
                body = (json.dumps(dict(op=op, data=d)) + "\n").encode()
                out = json.loads(await desk_os.transact(p, body))
        except BaseException:
            # On timeout the writer may still be holding a pipe lock. Reap the
            # Windows worker first so closing the stream cannot block the UI.
            if isinstance(p, desk_os.WinProcess):
                await reap(p)
            await self.stop()
            raise Notice(
                "Desk session ended. Check the last action before reconnecting."
            )
        if "error" in out:
            raise Notice(out["error"])
        return out["value"]

    async def create(self, d):
        p = d.get("profile")
        gate(
            d.get("confirm") == "create"
            and named(p)
            and re.fullmatch("desk-[a-z0-9][a-z0-9-]{0,28}", p),
            "Use a new desk- profile name.",
        )
        path = self.base / "profiles" / p
        gate(
            not path.exists() and not path.is_symlink() and path.resolve() == path,
            "Choose another profile name.",
        )
        gate(self.base == Path.home() / ".hermes")
        env = desk_os.env()
        env["HERMES_HOME"] = str(self.base)
        if desk_os.WINDOWS:
            py, src = self.runtime()
            env.update(PYTHONPATH=str(src), VIRTUAL_ENV=str(py.parents[1]))
            command = [str(py), "-B", "-P", "-m", "hermes_cli.main"]
        else:
            cli = Path.home() / ".local/bin/hermes"
            gate(cli.is_file())
            command = [str(cli)]
        proc = await desk_os.spawn(
            *command,
            "profile",
            "create",
            p,
            "--no-alias",
            "--no-credentials",
            "--no-skills",
            env=env,
            stdin=-3,
            stdout=-3,
            stderr=-3,
        )
        try:
            code = await asyncio.wait_for(proc.wait(), 35)
        except asyncio.TimeoutError:
            await reap(proc)
            code = None
        except BaseException:
            await reap(proc)
            raise
        if code != 0 or p not in self.profiles():
            if path.exists() or path.is_symlink():
                raise Notice(
                    "Profile path exists. Check Profiles for incomplete setup. Do not retry creation."
                )
            raise Notice("Creation not confirmed. Check Profiles before retrying.")
        # A disabled route alone is not permission to override an existing profile.
        with (path / ".desk-linked").open("x") as marker:
            marker.write(p)
        return {"profiles": self.profiles()}

    async def calendar_call(self, d):
        async with self.calendar_lock:
            gate(
                d.get("account") not in WORKSPACE["reserved"]
                and re.fullmatch(WORKSPACE["pattern"], d.get("account", ""))
                and re.fullmatch("[a-z0-9-]{32,64}", d.get("lease", ""))
            )
            gate(
                self.mode == "connect"
                and self.lease == d["lease"]
                and self.account == d["account"],
                "Connect this Desk workspace in Accounts first.",
            )
            spec = importlib.util.spec_from_file_location(
                "calendar_desk", HERE / "calendar_desk.py"
            )
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            try:
                return await asyncio.to_thread(
                    mod.Hub(self.base, d["account"]).handle, d
                )
            except Exception as exc:
                allowed = {
                    "Set up the Desk Google desktop OAuth client first.",
                    "Select the original Google account.",
                    "Apple Calendar requires macOS.",
                    "Apple Calendar unavailable. Check Full Access in macOS settings.",
                    "Check the existing booking calendar first.",
                }
                raise Notice(
                    str(exc)
                    if str(exc) in allowed
                    else "Calendar check failed. Check access and any pending event before retrying."
                ) from None

    async def rpc(self, op, d):
        if op == "calendar":
            return await self.calendar_call(d)
        async with self.lock:
            if op == "create":
                return await self.create(d)
            if op == "profiles":
                return dict(
                    profiles=self.profiles(),
                    easyLink=True,
                    linked=self.linked(d["account"]) if d.get("account") else False,
                )
            if self.proc and self.proc.returncode is not None:
                await self.stop()
            if op == "events" and not self.lease:
                return dict(ready=False, events=[])
            if op in ("pair", "connect", "unpair"):
                gate(not self.lease, "Disconnect the active Desk account first.")
                gate(
                    d.get("confirm") == op
                    and d.get("route") in ("whatsapp", "whatsapp_cloud")
                    and (
                        (d.get("profile") == "@desk" and d.get("route") == "whatsapp")
                        or d.get("profile") in self.profiles()
                    )
                )
                gate(
                    re.fullmatch(WORKSPACE["pattern"], d.get("account", ""))
                    and desk_os.allowed_name(d["account"])
                    and d["account"] not in WORKSPACE["reserved"]
                    and re.fullmatch("[a-z0-9-]{32,64}", d.get("lease", ""))
                )
                if d["profile"] == "@desk":
                    home = self.link_home(d["account"], create=op == "pair")
                    gate(home is not None, "Choose Scan QR code first.")
                    if op == "pair":
                        gate(
                            not self.linked(d["account"]),
                            "This phone is already linked. Choose Connect now instead.",
                        )
                self.account = d["account"]
                self.lease = d["lease"]
                self.mode = op
                try:
                    await self.launch(d)
                    result = await self.exchange(op, d)
                except BaseException:
                    await self.stop()
                    raise
                if op == "unpair":
                    await self.stop()
                return result
            gate(
                self.lease
                and d.get("lease") == self.lease
                and d.get("account") == self.account,
                "Connection expired or in another window. Reopen Accounts.",
            )
            if op == "disconnect":
                await self.stop()
                return dict(state="Disconnected", ready=False)
            if self.mode == "pair":
                if op == "events":
                    return dict(ready=False, events=[])
                gate(op == "scan")
                result = await self.exchange(op, d)
                if result.get("state") not in ("Starting", "Scan", "Verifying"):
                    await self.stop()
                return result
            gate(
                op
                in (
                    "events",
                    "arm",
                    "pause",
                    "send",
                    "media",
                    "permit",
                    "test",
                    "grant",
                    "history",
                    "presence",
                    "workflow",
                    "consume",
                )
            )
            return await self.exchange(op, d)


service = Service(Path.home() / ".hermes")


@router.post("/desk/{op}")
async def action(op: str, request: Request):
    from hermes_constants import get_hermes_home

    headers = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
    try:
        gate(
            get_hermes_home().resolve() == service.base
            and request.headers.get("content-type", "").split(";")[0]
            == "application/json",
            "Open Desk under the local default Hermes profile.",
        )
        data = await request.json()
        gate(type(data) is dict)
        if op not in {"profiles", "pause", "disconnect"}:
            gate(
                op == "v41"
                and data.get("version") == 41
                and type(data.get("payload")) is dict
                and isinstance(data.get("op"), str),
                "Update the Desk and companion together. Reopen Hermes before connecting.",
            )
            op, data = data["op"], data["payload"]
        result = await service.rpc(op, data)
        return JSONResponse({**result, "deskVersion": 41}, headers=headers)
    except Notice as e:
        return JSONResponse({"error": str(e)}, headers=headers)
    except Exception:
        return JSONResponse(
            {"error": "Operation not confirmed. Check the profile and permissions."},
            headers=headers,
        )
