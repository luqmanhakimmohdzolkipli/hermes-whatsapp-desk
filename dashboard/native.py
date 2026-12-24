"""Hermes native operations in a private, single-profile subprocess."""

import asyncio
import os
import sys
import json
import time
import re
import shutil
import tempfile
import uuid
import hashlib
import contextlib
from pathlib import Path
from asyncio import create_subprocess_exec as spawn
from control import Desk, check, now, workflow_evt
from pilot import linked_bridge
import desk_os


class Refused(ValueError):
    pass


def require(cond, msg):
    if not cond:
        raise Refused(msg)


def node_env():
    return desk_os.env() | {
        "WHATSAPP_MODE": "bot",
        "WHATSAPP_DM_POLICY": "allowlist",
        "WHATSAPP_GROUP_POLICY": "disabled",
    }


def node():
    from hermes_constants import find_node_executable

    exe = find_node_executable("node")
    require(exe, "Hermes Node runtime unavailable.")
    return str(exe)


def account_info(path):
    f = path / "creds.json"
    check(path.resolve() == path and not f.is_symlink() and f.is_file())
    me = json.loads(f.read_text(encoding="utf-8")).get("me") or {}
    jid = me.get("id") or ""
    check(re.fullmatch(r"[0-9]{5,20}(?::[0-9]+)?@s[.]whatsapp[.]net", jid))
    return {
        "number": jid.split("@")[0].split(":")[0],
        "name": str(me.get("name") or "")[:96],
    }


async def terminate(p):
    if p and p.returncode is None:
        with contextlib.suppress(ProcessLookupError):
            p.terminate()
        try:
            await asyncio.wait_for(p.wait(), 4)
        except asyncio.TimeoutError:
            with contextlib.suppress(ProcessLookupError):
                p.kill()
            await p.wait()


class Pair:
    def __init__(self, path, bridge):
        self.path = path
        self.bridge = bridge
        self.proc = None
        self.task = None
        self.stage = None
        self.state = "Starting"
        self.matrix = None
        self.exp = 0
        self.cancelled = False

    async def start(self):
        p = self.path
        require(
            not p.exists() and not p.is_symlink() and p.resolve() == p,
            "Session already exists. Use Existing connection.",
        )
        check(self.bridge.is_file())
        try:
            from qrcode import QRCode

            self.qr_factory = QRCode
        except ImportError:
            raise Refused(
                "QR support unavailable. Check the Hermes runtime before pairing."
            ) from None
        p.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.stage = Path(tempfile.mkdtemp(dir=p.parent, prefix=".desk-link-"))
        try:
            self.proc = await spawn(
                node(),
                str(self.bridge),
                "--pair-only",
                "--pair-json",
                "--session",
                str(self.stage),
                cwd=self.bridge.parent,
                env=node_env(),
                stdout=-1,
                stderr=-3,
                stdin=-3,
                **({"creationflags": 0x08000000} if desk_os.WINDOWS else {"umask": 0o077}),
            )
        except BaseException:
            shutil.rmtree(self.stage)
            raise
        self.task = asyncio.create_task(self.watch())

    def info(self):
        result = {"state": self.state}
        if self.matrix and time.monotonic() < self.exp:
            result.update(matrix=self.matrix)
        if self.state == "Linked":
            result.update(account_info(self.path))
        return result

    async def watch(self):
        connected = False
        try:
            async with asyncio.timeout(150):
                async for line in self.proc.stdout:
                    try:
                        e = json.loads(line)
                    except ValueError:
                        continue
                    if not isinstance(e, dict):
                        continue
                    if e.get("event") == "qr" and not connected:
                        qr = e["qr"]
                        check(isinstance(qr, str) and 0 < len(qr) < 1500)
                        q = self.qr_factory(border=4)
                        q.add_data(qr)
                        q.make(fit=True)
                        self.matrix = [
                            "".join("1" if x else "0" for x in row)
                            for row in q.get_matrix()
                        ]
                        self.state = "Scan"
                        self.exp = time.monotonic() + 45
                    elif e.get("event") == "connected":
                        connected = True
                        self.matrix = None
                        self.state = "Verifying"
                    elif e.get("event") == "error":
                        raise Refused("Pairing rejected")
                check(await self.proc.wait() == 0 and connected and not self.cancelled)
                account_info(self.stage)
                check(not self.path.exists() and not self.path.is_symlink())
                self.stage.rename(self.path)
                self.state = "Linked"
        except asyncio.TimeoutError:
            self.state = "Expired"
        except (Exception, asyncio.CancelledError):
            self.state = "Cancelled" if self.cancelled else "Pairing failed"
        finally:
            self.matrix = None
            await self.cleanup()

    async def cleanup(self):
        await terminate(self.proc)
        if self.stage and self.stage.is_dir() and not self.stage.is_symlink():
            if (self.stage / "creds.json").exists():
                self.state = "Check Linked Devices on your phone before retrying"
            else:
                shutil.rmtree(self.stage)

    async def cancel(self):
        self.cancelled = True
        self.matrix = None
        try:
            if self.task:
                if not self.task.done():
                    self.state = "Cancelled"
                    self.task.cancel()
                await asyncio.gather(self.task, return_exceptions=True)
        finally:
            # Even a cancelled-before-start or failed watcher can leave a child.
            await self.cleanup()


class Connection:
    def __init__(self, root, account, profile, adapter, acl=None):
        self.desk = (
            SecureDesk(root, account, acl)
            if acl
            else Desk(root, account, set(), False, set())
        )
        self.a = adapter
        self.profile = profile
        self.linked = adapter.platform.value == "whatsapp"
        self.ready = False
        self.meta = {}
        self.desk.staging = []
        self.desk.bind(adapter)
        self.desk.db.execute("CREATE TABLE IF NOT EXISTS connection(meta TEXT)")

    async def open(self):
        require(not self.ready, "Already connected.")
        if self.linked:
            pending = self.a._session_path / ".desk-logout"
            require(
                not pending.exists() and not pending.is_symlink(),
                "Logout pending. Check Linked Devices and finish Unpair first.",
            )
            self.meta = account_info(self.a._session_path)
            identity = self.meta["number"]
        else:
            self.cloud_id = identity = self.a._phone_number_id
            check(identity)
        fingerprint = hashlib.sha256(
            json.dumps([self.profile, self.a.platform.value, identity]).encode()
        ).hexdigest()
        db = self.desk.db
        self.check_binding(db, fingerprint)
        try:
            require(
                await self.a.connect() and self.a.is_connected,
                "Connection failed. Check Hermes account settings.",
            )
            await self.probe()
            require(not self.desk.fault, self.desk.fault)
            self.meta.update(last=now())
            self.remember(fingerprint)
            self.desk.staging = None
            # Rehydrate durable peers only after the account and current policy are verified.
            if isinstance(self.desk, SecureDesk):
                self.desk.allowed.update(
                    peer
                    for (peer,) in db.execute("SELECT peer FROM peers")
                    if resolve(self.desk.acl, peer)["level"] != "Blocked"
                    and self.a._is_sender_authorized(peer, "dm", peer) is True
                )
            self.desk.reconcile()
            require(not self.desk.fault, self.desk.fault)
            self.ready = True
            return self.view()
        except BaseException:
            self.ready = False
            self.desk.staging = []
            try:
                await self.a.disconnect()
            finally:
                self.desk.staging.clear()
            raise

    async def probe(self):
        a = self.a
        require(a.is_connected, "Transport offline. Reconnect first.")
        if self.linked:
            ok, health = await a._probe_bridge_health()
            require(
                ok
                and health.get("status") == "connected"
                and health.get("healthy") is True
                and not getattr(a, "send_path_degraded", False)
                and Path(health["session"]).resolve() == a._session_path.resolve()
                and account_info(a._session_path)["number"] == self.meta["number"],
                "Bridge health or identity could not be confirmed.",
            )
        else:
            url = a._graph_url("").rstrip("/")
            check(url.startswith("https://graph.facebook.com/"))
            r = await a._http_client.get(
                url,
                params={"fields": "id,verified_name,display_phone_number"},
                headers=a._auth_headers(),
                follow_redirects=False,
                timeout=8,
            )
            require(
                r.status_code == 200,
                "Cloud identity not confirmed. Check the Hermes Cloud profile.",
            )
            v = r.json()
            check(v.get("id") == self.cloud_id == a._phone_number_id)
            self.meta.update(
                name=str(v.get("verified_name") or "")[:96],
                number=str(v.get("display_phone_number") or "")[:40],
            )
        return {"tested": True, **self.view()}

    @staticmethod
    def check_binding(db, fingerprint):
        rows = db.execute("SELECT k FROM identity").fetchall()
        require(
            not rows or rows == [(fingerprint,)],
            "This workspace belongs to another identity. Choose a new workspace.",
        )
        if not rows:
            tables = {
                r[0]
                for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")
            }
            for table in (
                "events",
                "peers",
                "media",
                "outbox",
                "connection",
                "intake",
                "quarantine",
                "audit",
                "delivery_peer",
            ):
                if table not in tables:
                    continue
                require(
                    not db.execute(f"SELECT 1 FROM {table} LIMIT 1").fetchone(),
                    "Workspace data has no verified identity. Choose a new workspace.",
                )

    def remember(self, fingerprint):
        with self.desk.db as db:
            db.execute("BEGIN IMMEDIATE")
            self.check_binding(db, fingerprint)
            db.execute("INSERT OR IGNORE INTO identity VALUES(?)", (fingerprint,))
            db.executemany("INSERT INTO intake(body) VALUES(?)", self.desk.staging)
            db.execute("DELETE FROM connection")
            db.execute("INSERT INTO connection VALUES(?)", (json.dumps(self.meta),))

    def view(self):
        return {
            **self.meta,
            "fault": self.desk.fault,
            "ready": self.ready and bool(self.a.is_connected) and not self.desk.off,
            "account": self.desk.account,
            "profile": self.profile,
            "cloud": not self.linked,
            "templates": sorted(self.desk.inventory())
            if isinstance(self.desk, SecureDesk)
            else [],
            "auto": self.desk.auto,
        }

    def pause(self):
        self.desk.auto = False
        return self.desk.clear()

    async def close(self):
        self.desk.off = True
        self.ready = False
        try:
            self.desk.clear()
        finally:
            await self.a.disconnect()


async def unpair(path, bridge, number, script, confirmation=None):
    # Only the two known Hermes session directories are accepted by the live caller.
    check(
        account_info(path)["number"] == number
        and path.is_dir()
        and desk_os.safe(path, 0)
    )
    check(
        all(
            not p.is_symlink() and p.is_file() and desk_os.safe(p, 0)
            for p in path.iterdir()
        )
    )
    old = path.stat()
    pending = path / ".desk-logout"
    jid = json.loads((path / "creds.json").read_text(encoding="utf-8"))["me"]["id"]

    def result(status):
        text = "Logout requested." if status == "requested" else "Logout uncertain."
        return dict(
            ready=False,
            logout=status,
            state=text + " Check Linked Devices on your phone. Local pairing retained.",
        )

    if pending.exists():
        data = json.loads(pending.read_text(encoding="utf-8"))
        check(data["jid"] == jid and data["status"] in ("requested", "uncertain"))
        if confirmation is None:
            return result(data["status"])
        check(confirmation == "phone-verified" and os.path.samestat(old, path.stat()))
        shutil.rmtree(path)
        return dict(
            ready=False,
            logout="verified",
            state="Removal confirmed by owner on phone. Local pairing removed.",
        )
    check(confirmation is None)
    # Persist the interlock before the first possible remote effect, including worker loss.
    with pending.open("x") as f:
        json.dump(dict(jid=jid, status="uncertain"), f)
        f.flush()
        os.fsync(f.fileno())
    p = await spawn(
        node(),
        str(script),
        str(bridge),
        str(path),
        number,
        cwd=bridge.parent,
        stdin=-3,
        stdout=-3,
        stderr=-3,
        env=node_env(),
        **({"creationflags": 0x08000000} if desk_os.WINDOWS else {"umask": 0o077}),
    )
    try:
        require(
            await asyncio.wait_for(p.wait(), 32) == 0,
            "Logout not confirmed. Check Linked Devices on your phone. Local pairing retained.",
        )
    except asyncio.TimeoutError:
        await terminate(p)
        raise Refused("Logout result unknown. Check your phone.")
    except asyncio.CancelledError:
        await terminate(p)
        raise
    check(
        os.path.samestat(old, path.stat())
        and account_info(path)["number"] == number
        and json.loads((path / "creds.json").read_text(encoding="utf-8"))["me"]["id"] == jid
    )
    with tempfile.NamedTemporaryFile("w", dir=path, delete=False) as f:
        json.dump(dict(jid=jid, status="requested"), f)
    os.replace(f.name, pending)
    return result("requested")


WORKFLOW_TOPICS = {
    "message.received",
    "contact.new",
    "image.received",
    "document.received",
    "voice.received",
    "customer.interested",
    "lead.qualified",
    "payment.proof",
    "booking.requested",
    "slot.held",
    "deposit.received",
    "payment.verified",
    "booking.confirmed",
    "appointment.approaching",
    "appointment.completed",
    "booking.rescheduled",
    "booking.cancelled",
    "appointment.noshow",
    "cancellation.requested",
    "human.requested",
    "reply.overdue",
    "complaint.opened",
    "case.closed",
}
RIGHTS = {
    "web",
    "calendar",
    "customers",
    "reports",
    "workflows",
    "agents",
    "messaging",
}


def nondefault(v):
    return (
        isinstance(v, str)
        and v != "default" and desk_os.allowed_name(v)
        and re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,45}", v)
    )


def policy(v, linked):
    check(isinstance(v, dict))
    agent = v.get("agent", "")
    check(nondefault(agent))
    unknown = v.get("unknown", "Blocked")
    check(unknown in ("Manual", "Regular", "Blocked"))
    check(unknown != "Regular" or v.get("confirmUnknown") is True)
    rows = v.get("contacts", [])
    check(isinstance(rows, list) and len(rows) <= 200)
    out = []
    peers = set()
    owner = False
    for item in rows:
        peer = item["peer"]
        level = item["level"]
        check(level in ("Blocked", "Regular", "Quick", "Manual", "Agent"))
        require(
            re.fullmatch(
                r"[0-9]{5,20}@(s[.]whatsapp[.]net|lid)" if linked else r"[0-9]{5,20}",
                peer,
            )
            and peer not in peers,
            "Enter a unique direct chat ID for this connection.",
        )
        peers.add(peer)
        rights = item.get("rights", [])
        check(
            isinstance(rights, list)
            and len(set(rights)) == len(rights)
            and set(rights) <= RIGHTS
        )
        row = {
            "peer": peer,
            "level": level,
            "rights": rights,
            "agent": agent,
            "role": "Customer",
        }
        if level == "Agent":
            role = item.get("role")
            check(role in ("Owner", "Staff") and nondefault(item.get("agent")))
            if role == "Owner":
                check(not owner)
                owner = True
            else:
                require(
                    not set(rights) & {"agents", "messaging"},
                    "Only the owner may delegate or prepare a message.",
                )
            row.update(role=role, agent=item["agent"])
        else:
            check(not rights)
        if level == "Quick":
            reply = item.get("reply", "").strip()
            require(0 < len(reply) <= 1500, "Add a short quick reply.")
            row["reply"] = reply
        out.append(row)
    return dict(
        agent=agent, contacts=out, unknown=unknown, confirmUnknown=unknown == "Regular"
    )


def resolve(p, peer):
    return next(
        (r for r in p["contacts"] if r["peer"] == peer),
        dict(
            peer=peer, level=p["unknown"], agent=p["agent"], rights=[], role="Customer"
        ),
    )


class SecureDesk(Desk):
    def __init__(self, root, account, acl):
        self.acl = acl
        self.fresh_ids = set()
        super().__init__(
            root,
            account,
            {r["peer"] for r in acl["contacts"] if r["level"] != "Blocked"},
            False,
            set(),
        )
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS audit(peer TEXT,k TEXT,action TEXT,at INTEGER,PRIMARY KEY(peer,k,action))"
        )

        # Old category-only grants have no scope and cannot be consumed.
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS approval_scope(peer TEXT,k TEXT,scope TEXT,PRIMARY KEY(peer,k))"
        )

        self.db.execute(
            "CREATE TABLE IF NOT EXISTS quarantine(peer TEXT,sender TEXT,k TEXT,expires INTEGER,body TEXT,PRIMARY KEY(peer,sender,k))"
        )

    def quarantine(self, e, peer, sender):
        with self.db:
            self.db.execute("DELETE FROM quarantine WHERE expires<=?", (now(),))
            check(
                self.db.execute("SELECT count(*) FROM quarantine").fetchone()[0] < 100
            )
            self.db.execute(
                "INSERT OR IGNORE INTO quarantine VALUES (?,?,?,?,?)",
                (
                    peer,
                    sender,
                    e.message_id,
                    now() + 60000,
                    json.dumps(self.snapshot(e)),
                ),
            )

    def retry_aliases(self):
        from gateway.whatsapp_identity import whatsapp_principals

        if self.cloud or self.off:
            return 0
        try:
            with self.db:
                self.db.execute("DELETE FROM quarantine WHERE expires<=?", (now(),))
            pending = self.db.execute(
                "SELECT rowid,peer,sender,body FROM quarantine ORDER BY rowid"
            ).fetchall()
            self.replaying = True
            for seq, peer, sender, body in pending:
                home = self.a._profile_home
                ids = whatsapp_principals(peer, home)
                if len(ids) != 2 or ids != whatsapp_principals(sender, home):
                    continue
                # Reauthorize under today's ACL; recovered turns never grant automation.
                self.record(self.restore(json.loads(body)))
                with self.db:
                    self.db.execute("DELETE FROM quarantine WHERE rowid=?", (seq,))
            return self.db.execute("SELECT count(*) FROM quarantine").fetchone()[0]
        except Exception:
            self.intake_failed()
            return 0
        finally:
            self.replaying = False

    def record(self, e):
        peer = str(e.source.chat_id)
        sender = str(e.source.user_id or "")
        owner = bool((e.metadata or {}).get("whatsapp_from_owner"))
        if (
            e.source.chat_type != "dm"
            or not e.message_id
            or not re.fullmatch(r"[0-9]{5,20}(@(s[.]whatsapp[.]net|lid))?", peer)
        ):
            return
        if not self.cloud:
            from gateway.whatsapp_identity import whatsapp_principals
            from copy import copy

            home = getattr(self.a, "_profile_home", None)
            if not home or "@" not in peer:
                return
            ids = whatsapp_principals(peer, home)
            if not ids or len({kind for kind, _ in ids}) != len(ids):
                return
            names = {
                v + ("@lid" if kind == "lid" else "@s.whatsapp.net") for kind, v in ids
            }
            if not owner and sender != peer:
                if (
                    not re.fullmatch(r"[0-9]{5,20}@(s[.]whatsapp[.]net|lid)", sender)
                    or sender.partition("@")[2] == peer.partition("@")[2]
                ):
                    return
                if sender not in names or whatsapp_principals(sender, home) != ids:
                    self.quarantine(e, peer, sender)
                    return
            if len(names) > 1 and any(
                whatsapp_principals(name, home) != ids for name in names
            ):
                return
            choices = [r["peer"] for r in self.acl["contacts"] if r["peer"] in names]
            if len(choices) > 1:
                return
            peer = choices[0] if choices else peer
            e = copy(e)
            e.source = copy(e.source)
            e.source.chat_id = peer
            if not owner:
                e.source.user_id = sender = peer
        row = resolve(self.acl, peer)
        if row["level"] == "Blocked" or (not owner and sender != peer):
            return
        if not owner and self.a._is_sender_authorized(sender, "dm", peer) is not True:
            return
        if self.db.execute(
            "SELECT 1 FROM events WHERE k=?", (self.message_key(peer, e.message_id),)
        ).fetchone():
            return
        self.allowed.add(peer)
        admitted = super().record(e)
        if admitted and not owner and not self.replaying and not self.off:
            self.fresh_ids.add((peer, e.message_id))

    def conversation_access(self, peer):
        return resolve(self.acl, peer)[
            "level"
        ] != "Blocked" and super().conversation_access(peer)

    def events(self, cursor):
        result = []
        for ev in super().events(cursor):
            if "peer" in ev:
                r = resolve(self.acl, ev["peer"])
                ev["access"] = r
                if r["level"] == "Blocked":
                    ev = {"skip": True, "seq": ev["seq"]}
            result.append(ev)
        return result

    def eligible(self, a):
        check(not resolve(self.acl, a["peer"])["rights"])
        check(
            resolve(self.acl, a["peer"])["level"] in ("Agent", "Regular", "Quick")
            and (a["peer"], a["key"]) in self.fresh_ids
        )
        return super().eligible(a)

    def permit(self, a):
        if a.get("consent") is True:
            peer = a["peer"]
            check(resolve(self.acl, peer)["level"] != "Blocked" and not self.peer(a)[2])
            check(
                not self.off
                and self.a.is_connected
                and self.a._is_sender_authorized(peer, "dm", peer) is True
            )
        return super().permit(a)

    def inventory(self):
        if not self.cloud:
            return set()
        path = self.root / (self.account + ".templates.json")
        try:
            if path.is_symlink() or not path.is_file():
                return set()
            with path.open("rb") as stream:
                st = os.fstat(stream.fileno())
                if not desk_os.safe(path, opened=st) or st.st_size > 65536:
                    return set()
                cfg = json.load(stream)
            if (
                not isinstance(cfg, dict)
                or not self.a._phone_number_id
                or cfg.get("phone_number_id") != self.a._phone_number_id
            ):
                return set()
            enabled = cfg.get("enabled")
            if isinstance(enabled, list) and all(
                isinstance(t, str)
                and re.fullmatch(r"[a-z0-9_]{1,120}:[a-z]{2,3}(_[A-Z]{2})?", t)
                for t in enabled
            ):
                return set(enabled)
        except (OSError, ValueError, RecursionError):
            pass
        return set()

    async def send(self, a):
        if "template" in a:
            template = a["template"]
            check(
                isinstance(template, dict)
                and set(template) == {"name", "lang"}
                and all(isinstance(v, str) for v in template.values())
            )
            self.templates = self.inventory()
        row = resolve(self.acl, a["peer"])
        check(row["level"] != "Blocked")
        if row["level"] == "Quick" and a.get("auto"):
            check(
                a["text"] == row["reply"] and a.get("parts", [a["text"]]) == [a["text"]]
            )
        return await super().send(a)

    def approval_scope(self, a, row):
        # Keep the original request in the private events table only. Its unique
        # inbound key binds the audit row without copying text into the log.
        stored = self.db.execute(
            "SELECT body FROM events WHERE k=?",
            (self.message_key(a["peer"], a["key"]),),
        ).fetchone()
        check(stored)
        event = json.loads(stored[0])
        check(
            event["peer"] == a["peer"]
            and not event["owner"]
            and not event["media"]
            and event["text"].strip()
            and event["text"].strip() == a.get("request")
        )
        target = a.get("target")
        if a["right"] == "workflows":
            check(
                target == "Workflows"
                and a.get("topic") in WORKFLOW_TOPICS
                and type(a.get("rev")) is int
                and a["rev"] >= 0
            )
            for name in ("id", "caseId"):
                check(
                    isinstance(a.get(name), str) and str(uuid.UUID(a[name])) == a[name]
                )
            return dict(
                agent=row["agent"],
                target=target,
                topic=a["topic"],
                id=a["id"],
                caseId=a["caseId"],
                rev=a["rev"],
            )
        if a["right"] == "agents":
            check(
                nondefault(target) and target != row["agent"] and row["role"] == "Owner"
            )
        else:
            check(target == row["agent"])
        check(not a.get("topic"))
        return dict(agent=row["agent"], target=target)

    def verify_scope(self, a, row):
        scope = self.approval_scope(a, row)
        stored = self.db.execute(
            "SELECT scope FROM approval_scope WHERE peer=? AND k=?",
            (a["peer"], a["key"]),
        ).fetchone()
        check(stored and json.loads(stored[0]) == scope)
        return scope

    def grant(self, a):
        key, at, owner, *_ = self.peer(a)
        p = a["peer"]
        r = resolve(self.acl, p)
        right = a["right"]
        check(
            not owner
            and not self.off
            and self.a.is_connected
            and r["level"] == "Agent"
            and right in RIGHTS
            and right in r["rights"]
            and (p, key) in self.fresh_ids
            and self.cancelled.get(p) != key
            and 0 <= now() - at < 900000
            and self.a._is_sender_authorized(p, "dm", p) is True
        )
        scope = self.approval_scope(a, r)
        with self.db:
            check(
                not self.db.execute(
                    "SELECT 1 FROM audit WHERE peer=? AND k=?", (p, key)
                ).fetchone()
            )
            cur = self.db.execute(
                "INSERT OR IGNORE INTO audit VALUES(?,?,?,?)", (p, key, right, now())
            )
            require(
                cur.rowcount == 1,
                "Already authorized. Check the agent session instead of retrying.",
            )
            self.db.execute(
                "INSERT INTO approval_scope VALUES(?,?,?)", (p, key, json.dumps(scope))
            )
        return dict(**scope, right=right, role=r["role"])

    def consume(self, a):
        key, at, owner, *_ = self.peer(a)
        p = a["peer"]
        r = resolve(self.acl, p)
        right = a["right"]
        check(
            not owner
            and not self.off
            and self.a.is_connected
            and r["level"] == "Agent"
            and right in RIGHTS
            and right in r["rights"]
            and right != "workflows"
            and (p, key) in self.fresh_ids
            and self.cancelled.get(p) != key
            and 0 <= now() - at < 900000
            and self.a._is_sender_authorized(p, "dm", p) is True
        )
        with self.db:
            scope = self.verify_scope(a, r)
            cur = self.db.execute(
                "UPDATE audit SET action=? WHERE k=? AND peer=? AND action=? AND at>?",
                (right + "-submitted", key, p, right, now() - 60000),
            )
            require(cur.rowcount == 1, "Expired or already submitted.")
        return dict(authorized=True, **scope)

    async def forward(self, a):
        k, at, owner, *_ = self.peer(a)
        p = a["peer"]
        r = resolve(self.acl, p)
        check(
            not owner
            and self.a.is_connected
            and not self.off
            and r["level"] == "Agent"
            and a.get("right") == "workflows"
            and 0 <= now() - at < 900000
            and "workflows" in r["rights"]
            and self.cancelled.get(p) != k
            and (p, k) in self.fresh_ids
            and self.a._is_sender_authorized(p, "dm", p) is True
        )
        with self.db:
            scope = self.verify_scope(a, r)
            cur = self.db.execute(
                "UPDATE audit SET action='workflow-submitted' WHERE k=? AND peer=? AND action='workflows' AND at>?",
                (k, p, now() - 15000),
            )
            check(cur.rowcount == 1)
        return await workflow_evt(
            self.root.parent / "workflows",
            {k: scope[k] for k in ("topic", "id", "caseId", "rev")},
        )

    def history(self):
        return [
            dict(
                peer=p,
                key=key,
                action=action,
                at=t,
                **(json.loads(scope) if scope else {}),
            )
            for p, key, action, t, scope in self.db.execute(
                "SELECT peer,k,action,at,scope FROM audit LEFT JOIN approval_scope USING(peer,k) ORDER BY at DESC LIMIT 30"
            )
            if self.conversation_access(p)
        ]


def private_intake(pc, acl):
    # Only a new disabled linked route, in its private process. No gateway setting is changed.
    check(
        not pc.enabled
        and not any(
            v in (pc.extra or {})
            for v in ("allow_from", "allowFrom", "dm_policy", "dmPolicy")
        )
    )
    listed = [r["peer"] for r in acl["contacts"] if r["level"] != "Blocked"]
    public = acl.get("unknown") in ("Manual", "Regular")
    if public:
        check(acl["unknown"] == "Manual" or acl.get("confirmUnknown") is True)
        os.environ["WHATSAPP_ALLOW_ALL_USERS"] = "true"
    pc.extra.update(
        dm_policy="open" if public else "allowlist",
        # The linked bridge requires explicit open intake on this dedicated route.
        # Role resolution and DM-only authorization remain independent of admission.
        allow_from=["*"] if public else listed,
        group_policy="disabled",
        group_allow_from=[],
    )


def exclusive(a):
    from plugins.platforms.whatsapp.bridge_ownership import (
        secondary_bridge_port,
        port_is_free,
    )

    # The native secondary route refuses occupied ports rather than adopting or killing other processes.
    record = a._profile_home / "platforms/whatsapp/bridge_port"
    check(record.resolve() == record and not record.is_symlink())
    try:
        port = secondary_bridge_port(a._profile_home, a.config.extra.get("bridge_port"))
    except (ValueError, OSError):
        raise Refused(
            "Check this profile's bridge_port setting in Hermes and choose a free port."
        ) from None
    pid = a._session_path / "bridge.pid"
    review = (
        "Bridge ownership unclear. Check this profile in Hermes. Move bridge.pid aside "
        "only after confirming the session is idle. Do not stop unrelated processes."
    )
    require(not pid.is_symlink(), review)
    if pid.exists():
        from gateway.status import _pid_exists, get_process_start_time
        from plugins.platforms.whatsapp.adapter import _read_bridge_pidfile

        require(
            pid.is_file()
            and desk_os.safe(pid, 0)
            and pid.stat().st_nlink == 1,
            review,
        )
        owner, start, recorded = _read_bridge_pidfile(a._session_path)
        require(
            owner and 0 < owner < 2**31 and start and start > 0 and recorded == port,
            review,
        )
        if _pid_exists(owner):
            require(get_process_start_time(owner) == start, review)
            raise Refused(
                "Disconnect this profile's existing bridge in Hermes before reconnecting."
            )
        # A dead owner and free final port are safe. Leave replacement to the secondary adapter.
    require(
        port_is_free(port),
        "Bridge port occupied. Choose a distinct free bridge_port in Hermes.",
    )
    a._runtime_status_platform_key = "whatsapp-desk"
    a._bridge_port = port
    a.config.extra["bridge_port"] = port


class Worker:
    def __init__(self, root, home, profile, account, route):
        check(
            nondefault(profile)
            and home.name == profile
            and route in ("whatsapp", "whatsapp_cloud")
            and re.fullmatch("[a-z][a-z0-9_-]{1,45}", account)
            and desk_os.allowed_name(account)
            and account not in ("sample", "simulation", "personal")
        )
        self.root = root
        self.home = home
        self.profile = profile
        self.account = account
        self.linked = route == "whatsapp"
        self.route = route
        self.conn = None
        self.pair = None
        self.locked = False
        self.adapter = None
        self.owner = None

    def check_agent(self, name):
        check(nondefault(name))
        agents = self.home.parent
        if agents == self.root / "linked":
            agents = self.root.parent.parent / "profiles"
        target = agents / name
        config = target / "config.yaml"
        require(
            name != self.profile
            and target.resolve() == target
            and config.is_file()
            and not config.is_symlink()
            and not target.samefile(self.home),
            "Choose an available local agent separate from the connection profile.",
        )

    def setup(self, acl):
        from hermes_constants import get_hermes_home
        from gateway.status import get_running_pid, acquire_gateway_runtime_lock
        from gateway.config import Platform, PlatformConfig, load_gateway_config
        from plugins.platforms.whatsapp import adapter as wa
        from plugins.platforms.whatsapp_cloud.adapter import WhatsAppCloudAdapter
        from gateway.run import GatewayRunner

        check(
            get_hermes_home().resolve() == self.home
            and self.home.is_dir()
            and self.home.resolve() == self.home
        )
        if not self.locked:
            require(
                not get_running_pid(cleanup_stale=False)
                and acquire_gateway_runtime_lock(),
                "This profile has a running gateway. Use an idle dedicated connection profile.",
            )
            self.locked = True
        cfg = load_gateway_config(strict=True)
        platform = Platform(self.route)
        pc = cfg.platforms.get(platform) or PlatformConfig(enabled=False)
        if self.linked:
            bridge = linked_bridge(
                Path.home() / ".hermes", Path(wa.__file__).resolve().parents[3]
            )
            require(bridge, "Matching Hermes bridge missing.")
            require(
                not (pc.extra or {}).get("bridge_script")
                or Path(pc.extra["bridge_script"]) == bridge,
                "Custom bridge not supported for native pairing.",
            )
            pc.extra = {**(pc.extra or {}), "bridge_script": str(bridge)}
            mode = wa._wenv("WHATSAPP_MODE", "")
            forwarding = wa._wenv("WHATSAPP_FORWARD_OWNER_MESSAGES", "")
            marker = self.home / ".desk-linked"
        else:
            require(
                pc.enabled, "Configure WhatsApp Cloud in this Hermes profile first."
            )
        # A private, in-process allowlist only for a fresh, disabled linked route. Never broaden existing profile rules.
        dedicated = (
            self.linked
            and not pc.enabled
            and not marker.is_symlink()
            and marker.is_file()
            and desk_os.safe(marker, 0o022)
            and marker.read_text(encoding="utf-8") == self.profile
            and not any(
                v in (pc.extra or {})
                for v in ("allow_from", "allowFrom", "dm_policy", "dmPolicy")
            )
            and not any(
                wa._wenv(k)
                for k in (
                    "WHATSAPP_ALLOWED_USERS",
                    "WHATSAPP_ALLOW_FROM",
                    "WHATSAPP_DM_POLICY",
                    "WHATSAPP_ALLOW_ALL_USERS",
                    "WHATSAPP_GROUP_POLICY",
                    "WHATSAPP_GROUP_ALLOW_FROM",
                    "WHATSAPP_GROUP_ALLOWED_USERS",
                )
            )
        )
        if self.linked:
            required = {
                "WHATSAPP_MODE": "bot",
                "WHATSAPP_FORWARD_OWNER_MESSAGES": "true",
            }
            reason = "Use a dedicated bot profile with owner forwarding."
            require(
                (mode == "bot" or (dedicated and mode == ""))
                and (forwarding == "true" or (dedicated and forwarding == ""))
                and all(
                    pc.extra.get(k, "bot") == "bot" for k in ("mode", "whatsapp_mode")
                )
                and all(
                    pc.extra.get(k, True) in (True, "true")
                    for k in ("forward_owner_messages", "forwardOwnerMessages")
                ),
                reason,
            )
            if dedicated:
                os.environ.update(required)
                require(all(wa._wenv(k) == v for k, v in required.items()), reason)
                private_intake(pc, acl)
        self.adapter = a = (
            wa.WhatsAppAdapter if self.linked else WhatsAppCloudAdapter
        )(pc)
        if self.linked:
            path = a._session_path
            check(
                path
                in (
                    self.home / "whatsapp/session",
                    self.home / "platforms/whatsapp/session",
                )
                and path.resolve() == path
            )
            for other in (
                self.home / "whatsapp/session",
                self.home / "platforms/whatsapp/session",
            ):
                require(
                    other == path or not (other / "creds.json").exists(),
                    "Another linked session is present. Review it in Hermes first.",
                )
        else:
            require(
                a._phone_number_id
                and a._app_secret
                and a._access_token
                and a._verify_token,
                "Complete your Hermes Cloud settings and webhook verification first.",
            )
        if dedicated:
            a.set_authorization_check(
                lambda uid, kind, peer: (
                    kind == "dm"
                    and uid == peer
                    and bool(acl.get("agent"))
                    and resolve(acl, peer)["level"] != "Blocked"
                    and a._is_dm_allowed(uid)
                )
            )
        else:
            self.owner = GatewayRunner(cfg)
            self.owner.adapters[platform] = a
            a.set_authorization_check(self.owner._make_adapter_auth_check(platform))
        return a

    async def rpc(self, op, d):
        check(d.get("account") == self.account)
        if op in ("pair", "connect", "unpair"):
            check(not self.conn and not self.pair and d.get("confirm") == op)
            acl = (
                policy(d["policy"], self.linked)
                if op == "connect"
                else dict(contacts=[])
            )
            if op == "connect":
                self.check_agent(acl["agent"])
                for row in acl["contacts"]:
                    if row["level"] == "Agent":
                        self.check_agent(row["agent"])
            a = self.setup(acl)
            if op != "connect":
                check(self.linked)
                path = a._session_path
                bridge = Path(a._bridge_script)
                if op == "unpair":
                    exclusive(a)
                    return await unpair(
                        path,
                        bridge,
                        d.get("number"),
                        Path(__file__).with_name("unlink.mjs"),
                        confirmation=d.get("confirmation"),
                    )
                self.pair = Pair(path, bridge)
                await self.pair.start()
                return self.pair.info()
            if self.linked:
                require(
                    (a._session_path / "creds.json").is_file(),
                    "No linked device. Choose Scan QR code first.",
                )
            if self.linked:
                exclusive(a)
            self.conn = Connection(self.root, self.account, self.profile, a, acl)
            return await self.conn.open()
        if op == "scan":
            check(self.pair)
            return self.pair.info()
        if op == "disconnect":
            await self.close()
            return {"ready": False, "state": "Disconnected"}
        c = self.conn
        require(c and c.ready, "Connect this workspace first.")
        s = c.desk
        if op in ("test", "arm") or (
            c.linked
            and op
            in {
                "events",
                "presence",
                "permit",
                "send",
                "grant",
                "consume",
                "workflow",
                "media",
                "history",
            }
        ):
            try:
                verified = await c.probe()
            except Exception:
                c.pause()
                c.ready = False
                raise
            if op == "test":
                return verified
        if op == "pause":
            return c.pause()
        if op == "arm":
            require(not s.fault, s.fault)
            check(d.get("confirm") == "arm" and c.a.is_connected)
            s.auto = d.get("auto") is True
            return c.view()
        if op == "events":
            quarantined = s.retry_aliases() if isinstance(s, SecureDesk) else 0
            if s.fault:
                return {**c.view(), "events": [], "workflows": False}
            return {
                **c.view(),
                "quarantined": quarantined,
                "reconciled": s.reconciled(d.get("unresolved", [])),
                "events": s.events(int(d.get("cursor", 0))),
                "workflows": False,
            }
        if op in ("grant", "consume", "workflow"):
            agent = resolve(s.acl, d["peer"])["agent"]
            self.check_agent(agent)
            if d.get("right") == "agents":
                self.check_agent(d.get("target"))
                check(d["target"] != agent)
        if op == "consume":
            return s.consume(d)
        if op == "workflow":
            return await s.forward(d)
        if op == "history":
            return {"history": s.history()}
        if op == "grant":
            check(d.get("confirm") == "approve")
            return s.grant(d)
        if op == "presence":
            return await s.presence(d)
        if op == "permit":
            return s.permit(d)
        if op == "media":
            return s.media(d)
        if op == "send":
            try:
                return await s.send(d)
            except ValueError:
                # Transport is only invoked after the durable outbox reservation.
                if (
                    "template" in d
                    and not s.db.execute(
                        "SELECT 1 FROM outbox WHERE id=?", (str(uuid.UUID(d["id"])),)
                    ).fetchone()
                ):
                    return {"refused": True}
                raise
        raise Refused("Operation unavailable.")

    async def close(self):
        if self.pair:
            await self.pair.cancel()
            self.pair = None
        if self.conn:
            try:
                await self.conn.close()
            finally:
                self.conn.desk.db.close()
                self.conn = None
        if self.locked:
            from gateway.status import release_gateway_runtime_lock

            release_gateway_runtime_lock()
            self.locked = False


class WindowsInput:
    def __init__(self, fd):
        import msvcrt
        self.fd = fd
        msvcrt.setmode(fd, os.O_BINARY)
        self.handle = msvcrt.get_osfhandle(fd)
        self.buffer = bytearray()

    async def readline(self):
        import win32pipe
        import pywintypes
        start = 0
        while True:
            i = self.buffer.find(b"\n", start)
            if i >= 0:
                line = bytes(self.buffer[:i+1])
                del self.buffer[:i+1]
                return line
            start = len(self.buffer)
            if start >= desk_os.LIMIT:
                raise ValueError("Desk message too long")
            try:
                available = win32pipe.PeekNamedPipe(self.handle, 0)[1]
            except pywintypes.error as e:
                if e.winerror in (109, 232, 233):
                    return b""
                raise
            if not available:
                await asyncio.sleep(0.025)
                continue
            chunk = os.read(self.fd, min(65536, available, desk_os.LIMIT - start))
            if not chunk:
                return b""
            self.buffer.extend(chunk)


async def serve():
    # Reserve stdout for the private pipe. Never send connector diagnostics to the app.
    os.umask(0o077)
    pipe = os.fdopen(os.dup(1), "w")
    os.dup2(2, 1)
    root, profile, account, route = sys.argv[1:]
    home = Path(os.environ["HERMES_HOME"])
    w = Worker(Path(root), home, profile, account, route)
    from hermes_cli.env_loader import load_hermes_dotenv

    load_hermes_dotenv(hermes_home=home, project_env=home / ".env")
    if desk_os.WINDOWS:
        # A Windows anonymous stdin pipe is synchronous, not an overlapped
        # Proactor handle. Peek before bounded reads so idle expiry stays live.
        reader = WindowsInput(sys.stdin.fileno())
        transport = None
    else:
        reader = asyncio.StreamReader(limit=desk_os.LIMIT)
        transport, _ = await asyncio.get_running_loop().connect_read_pipe(
            lambda: asyncio.StreamReaderProtocol(reader), sys.stdin.buffer
        )
    try:
        while True:
            line = await asyncio.wait_for(reader.readline(), 45)
            if not line:
                break
            op = None
            try:
                msg = json.loads(line)
                op = msg["op"]
                answer = await w.rpc(op, msg["data"])
                result = {"value": answer}
            except Refused as exc:
                result = {"error": str(exc)}
            except Exception:
                result = {
                    "error": "Desk could not verify this operation. Check identity, connection and permissions."
                }
            print(json.dumps(result), file=pipe, flush=True)
            if op in ("disconnect", "unpair") or (
                "error" in result and op in ("pair", "connect")
            ):
                break
    finally:
        if transport is not None:
            transport.close()
        await w.close()


if __name__ == "__main__":
    asyncio.run(serve())
