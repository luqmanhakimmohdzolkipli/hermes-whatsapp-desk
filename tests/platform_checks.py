"""No provider access. All disk state is under a disposable home."""
import os
import sys
import asyncio
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1] / "dashboard"
sys.path.insert(0, str(ROOT))
import plugin_api as api
import calendar_desk as cal
import native
import pilot


class Platform(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="Desk café ")
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name).resolve()
        self.s = api.Service(self.base)

    def test_runtime(self):
        env = self.base / "installs/a/environments/b"
        exe = env / "venv/Scripts/python.exe"
        exe.parent.mkdir(parents=True)
        exe.touch()
        with patch.object(pilot, "WINDOWS", True, create=True):
            self.assertEqual(pilot.ordered_runtimes(self.base), [exe])
        if os.name == "nt":
            (env / "workspace/gateway").mkdir(parents=True)
            (env / "workspace/gateway/run.py").touch()
            self.assertEqual(self.s.runtime(), (exe, env / "workspace"))

    def test_private_accounts(self):
        home = self.s.link_home("alpha", True)
        self.assertNotEqual(home, self.s.link_home("bravo", True))
        self.assertEqual(home, self.s.link_home("alpha"))
        (home / ".workspace").write_text("bravo")
        with self.assertRaises(api.Notice):
            self.s.link_home("alpha")
        with self.assertRaises(api.Notice):
            self.s.link_home("../escape", True)
        with self.assertRaises(api.Notice):
            self.s.link_home("con", True)

    def test_calendar(self):
        hub = cal.Hub(self.base, "alpha")
        cal.put(hub.config, {"test": "café"})
        self.assertEqual(cal.private(hub.config), {"test": "café"})
        with patch.object(hub.google, "call", side_effect=OSError("offline")) as request:
            with self.assertRaises(OSError):
                hub.google.create("Asia/Kuala_Lumpur")
            with self.assertRaisesRegex(ValueError, "existing booking"):
                hub.google.create("Asia/Kuala_Lumpur")
            self.assertEqual(request.call_count, 1)
        with patch.object(sys, "platform", "win32"), patch("subprocess.run") as run:
            with self.assertRaisesRegex(ValueError, "requires macOS"):
                hub.apple.run({})
            run.assert_not_called()

    def test_env(self):
        with patch.dict(os.environ, {"SYSTEMROOT": "root", "USERPROFILE": "home", "PRIVATE_TEST": "omit"}):
            env = native.node_env()
            self.assertEqual(env.get("SYSTEMROOT"), "root")
            self.assertNotIn("PRIVATE_TEST", env)
            self.assertEqual(env["WHATSAPP_DM_POLICY"], "allowlist")

    @unittest.skipUnless(os.name == "nt", "Windows DACL")
    def test_security_descriptor(self):
        import win32security as sec
        import win32api
        import ntsecuritycon as nt
        test = self.base / "permissions"
        test.mkdir(mode=0o700)
        token = sec.OpenProcessToken(win32api.GetCurrentProcess(), nt.TOKEN_QUERY)
        try:
            user = sec.GetTokenInformation(token, sec.TokenUser)[0]
            owner = sec.GetTokenInformation(token, sec.TokenOwner)
        finally:
            token.Close()
        sd = sec.GetNamedSecurityInfo(str(test), sec.SE_FILE_OBJECT,
            sec.OWNER_SECURITY_INFORMATION | sec.DACL_SECURITY_INFORMATION)
        acl = sd.GetSecurityDescriptorDacl()
        def role(sid):
            if sid == user:
                return "user"
            value = sec.ConvertSidToStringSid(sid)
            return value if value in ("S-1-5-32-544", "S-1-5-18", "S-1-3-0", "S-1-3-4") else "other"
        print("Permissions:", role(owner), role(sd.GetSecurityDescriptorOwner()),
              [(acl.GetAce(i)[0], role(acl.GetAce(i)[2])) for i in range(acl.GetAceCount())], flush=True)
        self.assertTrue(api.desk_os.safe(test))

    @unittest.skipUnless(os.name == "nt", "Windows DACL")
    def test_reject_shared_files(self):
        import win32security as sec
        import ntsecuritycon as nt
        home = self.s.link_home("alpha", True)
        marker = home / ".workspace"
        info = sec.DACL_SECURITY_INFORMATION
        acl = sec.GetNamedSecurityInfo(str(marker), sec.SE_FILE_OBJECT, info).GetSecurityDescriptorDacl()
        acl.AddAccessAllowedAce(sec.ACL_REVISION, nt.FILE_GENERIC_READ, sec.ConvertStringSidToSid("S-1-1-0"))
        sec.SetNamedSecurityInfo(str(marker), sec.SE_FILE_OBJECT, info, None, None, acl, None)
        with self.assertRaises(api.Notice):
            self.s.link_home("alpha")

    def test_sqlite(self):
        root = self.s.link_home("alpha", True)
        from control import Desk
        desk = Desk(root, "alpha", [], False, {})
        try:
            self.assertEqual(desk.db.execute("select count(*) from outbox").fetchone()[0], 0)
        finally:
            desk.db.close()

    def test_stop_exited_worker(self):
        import io
        import types
        worker = api.desk_os.WinProcess.__new__(api.desk_os.WinProcess)
        worker.child = types.SimpleNamespace(stdin=io.BytesIO(), stdout=io.BytesIO(), poll=lambda: 0)
        worker.stdin = worker.child.stdin
        self.s.proc = worker
        asyncio.run(self.s.stop())
        self.assertTrue(worker.child.stdin.closed and worker.child.stdout.closed)

    def test_worker(self):
        home = self.s.link_home("alpha", True)
        src = self.base / "workspace"
        (src / "hermes_cli").mkdir(parents=True)
        (src / "hermes_cli/__init__.py").touch()
        (src / "hermes_cli/env_loader.py").write_text(
            "def load_hermes_dotenv(**kw): pass\n", encoding="utf-8")
        self.s.runtime = lambda: (Path(sys.executable), src)
        async def run():
            await self.s.launch(dict(profile="@desk", account="alpha", route="whatsapp"))
            proc = self.s.proc
            try:
                with self.assertRaises(api.Notice):
                    await self.s.exchange("events", {"account": "bravo", "padding": "a" * 140000})
                value = await self.s.exchange("disconnect", {"account": "alpha"})
                self.assertEqual(value["state"], "Disconnected")
            finally:
                await self.s.stop()
            self.assertEqual(proc.returncode, 0)
            if os.name == "nt":
                self.assertTrue(proc.child.stdin.closed and proc.child.stdout.closed)
            self.assertFalse((home / "whatsapp").exists())
        asyncio.run(run(), loop_factory=asyncio.SelectorEventLoop)


if __name__ == "__main__":
    unittest.main()
