"""Local file and child process checks. Never infer NT permissions from mode bits."""
import asyncio
import os
import re
import stat
import subprocess

WINDOWS = os.name == "nt"
LIMIT = 23_000_000


def allowed_name(name):
    return not re.fullmatch(r"con|prn|aux|nul|(?:com|lpt)[0-9]", name, re.I)


def env():
    keys = ("HOME", "USER", "LANG", "PATH", "TMPDIR", "SYSTEMROOT", "WINDIR",
            "COMSPEC", "TEMP", "TMP", "USERPROFILE", "LOCALAPPDATA", "APPDATA",
            "PATHEXT", "USERNAME", "PROGRAMFILES", "PROGRAMDATA")
    return {k: os.environ[k] for k in keys if k in os.environ} | {"PYTHONUTF8": "1"}


def safe(path, mask=0o077, opened=None):
    try:
        st = path.lstat()
        if path.is_symlink() or path.resolve() != path:
            return False
        if opened is not None and not os.path.samestat(st, opened):
            return False
        if not WINDOWS:
            return st.st_uid == os.getuid() and not st.st_mode & mask
        if st.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            return False
        if not path.is_dir() and st.st_nlink != 1:
            return False
        import win32api
        import win32security as sec
        import ntsecuritycon as nt
        token = sec.OpenProcessToken(win32api.GetCurrentProcess(), nt.TOKEN_QUERY)
        try:
            user = sec.GetTokenInformation(token, sec.TokenUser)[0]
            default_owner = sec.GetTokenInformation(token, sec.TokenOwner)
        finally:
            token.Close()
        sd = sec.GetNamedSecurityInfo(str(path), sec.SE_FILE_OBJECT,
            sec.OWNER_SECURITY_INFORMATION | sec.DACL_SECURITY_INFORMATION)
        acl = sd.GetSecurityDescriptorDacl()
        # Elevated Windows tokens may create files owned by Administrators.
        # Only accept that owner when the active token itself defaults to it.
        admins = sec.ConvertStringSidToSid("S-1-5-32-544")
        owner = sd.GetSecurityDescriptorOwner()
        if acl is None or (owner != user and not (owner == admins and default_owner == admins)):
            return False
        # Python's 0700 DACL uses OWNER RIGHTS. Its scope is the owner checked above.
        trusted = (user, admins, sec.ConvertStringSidToSid("S-1-5-18"),
                   sec.ConvertStringSidToSid("S-1-3-4"))
        for i in range(acl.GetAceCount()):
            header, rights, sid = acl.GetAce(i)
            if header[0] == sec.ACCESS_DENIED_ACE_TYPE:
                continue
            if header[0] != sec.ACCESS_ALLOWED_ACE_TYPE:
                return False
            if sid not in trusted:
                # For code paths only, read-only access is acceptable. Include
                # delete-child, write-DACL/owner and generic write/all rights.
                if mask != 0o022 or rights & 0x500D0156:
                    return False
        return True
    except Exception:
        return False


class WinProcess:
    """Dashboard may run a selector loop without asyncio subprocess transports."""
    def __init__(self, args, kwargs):
        self.child = subprocess.Popen(args, creationflags=subprocess.CREATE_NO_WINDOW, **kwargs)
        self.stdin = self.child.stdin

    @property
    def returncode(self):
        return self.child.poll()

    def release(self):
        for stream in (self.child.stdin, self.child.stdout):
            if stream and not stream.closed:
                try:
                    stream.close()
                except BrokenPipeError:
                    pass

    def terminate(self):
        self.child.terminate()

    kill = terminate

    async def wait(self):
        while self.child.poll() is None:
            await asyncio.sleep(0.04)
        return self.child.returncode

    def transact(self, body):
        self.stdin.write(body)
        self.stdin.flush()
        return self.child.stdout.readline(LIMIT + 1)


async def spawn(*args, **kwargs):
    if WINDOWS:
        return WinProcess(args, kwargs)
    return await asyncio.create_subprocess_exec(*args, **kwargs, umask=0o077, limit=LIMIT)


async def transact(proc, body):
    if WINDOWS:
        line = await asyncio.to_thread(proc.transact, body)
    else:
        proc.stdin.write(body)
        await proc.stdin.drain()
        line = await proc.stdout.readline()
    if len(line) > LIMIT or not line.endswith(b"\n"):
        raise ValueError("Incomplete Desk response")
    return line
