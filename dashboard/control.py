"""Foreground, opt-in controller. Never use the ordinary agent as a fallback."""

import asyncio
import base64
import hashlib
import hmac
import json
import os
import re
import sqlite3
import tempfile
import time
import uuid
import secrets
from pathlib import Path
import desk_os
from types import SimpleNamespace
from aiohttp import web, ClientSession, ClientTimeout


def check(ok):
    if not ok:
        raise ValueError("Blocked by Desk policy")


def now():
    return int(time.time() * 1000)


def is_stop(text):
    # Ambiguous stop requests are also human-only. Ignore ordinary location/visit phrases.
    text = re.sub(
        r"\b(?:(?:bus|tram|train)\s+stop|(?:i|we|you)\s+stop\s+by)\b",
        " ",
        text,
        flags=re.I,
    )
    return bool(
        re.search(
            r"\b(?:stop|unsubscribe|opt[\s-]*out|berhenti|jangan\s+(?:mesej|hubungi|hantar)|tak\s+nak\s+promo|no\s+more\s+(?:promos?|promotions?|messages?|marketing)|(?:do\s+not|don['’]t)\s+(?:contact|message|text|send))\b",
            text,
            re.I,
        )
    )


def stamp(raw):
    try:
        v = int(raw.get("timestamp", 0))
        at = v if v > 10**12 else v * 1000
        return at if 0 < at <= now() else 0
    except Exception:
        return 0


class Desk:
    def __init__(self, root, account, allowed, auto, templates):
        check(re.fullmatch("[A-Za-z0-9_-]{1,64}", account))
        self.root = root
        self.account = account
        self.allowed = allowed
        self.auto = auto
        self.templates = templates
        self.a = None
        self.arm = {}
        self.started = now()
        self.off = False
        self.read_keys = {}
        self.series = {}
        self.cancelled = {}
        path = root / (account + ".sqlite")
        check(desk_os.allowed_name(account) and not path.is_symlink())
        if desk_os.WINDOWS:
            check(desk_os.safe(root) and (not path.exists() or desk_os.safe(path)))
        self.db = sqlite3.connect(path)
        if not desk_os.WINDOWS:
            path.chmod(0o600)
        self.fault = None
        self.replaying = False
        self.staging = None
        self.db.executescript("""CREATE TABLE IF NOT EXISTS events(n INTEGER PRIMARY KEY, k TEXT UNIQUE, body TEXT);
        CREATE TABLE IF NOT EXISTS peers(peer TEXT PRIMARY KEY, k TEXT, at INTEGER, owner INTEGER, consent INTEGER DEFAULT 0, promo INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY, fingerprint TEXT UNIQUE, receipt TEXT);
        CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY,path TEXT,peer TEXT);
        CREATE TABLE IF NOT EXISTS delivery_peer(id TEXT PRIMARY KEY,peer TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS intake(n INTEGER PRIMARY KEY,body TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS inbound_stops(peer TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS identity(k TEXT PRIMARY KEY);""")
        # Rewrite only the uniqueness key. Keep event numbers, payloads, cursors and outbox intact.
        with self.db:
            if "owner_key" not in {
                row[1] for row in self.db.execute("PRAGMA table_info(peers)")
            }:
                self.db.execute("ALTER TABLE peers ADD COLUMN owner_key TEXT")
            customers = {}
            for n, body in self.db.execute(
                "SELECT n,body FROM events WHERE k GLOB 'in/*' ORDER BY n"
            ).fetchall():
                event = json.loads(body)
                peer = event["peer"]
                key = event["key"]
                check(event["account"] == self.account)
                self.db.execute(
                    "UPDATE events SET k=? WHERE n=?", (self.message_key(peer, key), n)
                )
                if not event.get("owner"):
                    customers[peer] = key
                    if is_stop(event.get("text") or ""):
                        self.db.execute(
                            "INSERT OR IGNORE INTO inbound_stops SELECT peer FROM peers WHERE peer=? AND consent=0",
                            (peer,),
                        )
                        self.db.execute(
                            "UPDATE peers SET owner=1 WHERE peer=? AND consent=0",
                            (peer,),
                        )
                else:
                    # Previous versions replaced the customer key with the phone echo.
                    self.db.execute(
                        "UPDATE peers SET k=?,owner_key=? WHERE peer=? AND owner=1 AND k=?",
                        (customers.get(peer), key, peer, key),
                    )

    def message_key(self, peer, key):
        return "dm/" + json.dumps([self.account, peer, key], separators=(",", ":"))

    def bind(self, a):
        check(a.platform.value in {"whatsapp_cloud", "whatsapp"})
        self.a = a
        self.cloud = a.platform.value == "whatsapp_cloud"
        self.arm.clear()
        a.handle_message = self.receive
        if self.cloud:
            dispatch = a._dispatch_payload

            async def payload(p):
                await dispatch(p)
                for e in p.get("entry", []):
                    for change in e.get("changes", []):
                        v = change.get("value", {})
                        if not a._webhook_identity_matches(
                            e.get("id"), v.get("metadata", {})
                        ):
                            continue
                        for s in v.get("statuses", []):
                            self.journal("status", [s.get("id"), s.get("status")])
                        for s in v.get("message_echoes", []):
                            peer = s.get("to")
                            if peer:
                                source = SimpleNamespace(
                                    chat_id=peer,
                                    chat_type="dm",
                                    user_id=None,
                                    user_name="",
                                )
                                text = s.get("text") or {}
                                self.intake(
                                    SimpleNamespace(
                                        source=source,
                                        message_id=s.get("id") or str(uuid.uuid4()),
                                        metadata={"whatsapp_from_owner": True},
                                        raw_message=s,
                                        text=(
                                            text.get("body")
                                            if isinstance(text, dict)
                                            else ""
                                        )
                                        or "[Phone reply]",
                                        media_urls=[],
                                        media_types=[],
                                    )
                                )

            a._dispatch_payload = payload
        else:
            # Only this exclusive pilot instance defers the adapter's automatic read.
            self.read = a._send_read_receipt

            async def defer(data):
                pass

            a._send_read_receipt = defer

            def consume(event):
                self.intake(event)

            a._enqueue_text_event = consume
            a._log_delivery_status = lambda s: self.journal(
                "status",
                [
                    s.get("messageId"),
                    s.get("status"),
                    str(s.get("error"))
                    if re.fullmatch("[0-9]{1,6}", str(s.get("error")))
                    else None,
                ],
            )

    def status(self, k, state, error=None):
        reason = str(error) if re.fullmatch("[0-9]{1,6}", str(error)) else state
        state = {"error": "failed", "server_ack": "sent", "played": "read"}.get(
            state, state
        )
        if k and state in {"sent", "delivered", "read", "failed"}:
            with self.db:
                self.db.execute(
                    "INSERT OR IGNORE INTO events(k,body) VALUES (?,?)",
                    (
                        "receipt/" + str(k) + "/" + state,
                        json.dumps(
                            dict(
                                receipt=k,
                                state=state,
                                **({"reason": reason} if state == "failed" else {}),
                            )
                        ),
                    ),
                )

    async def receive(self, e):
        self.intake(e)

    def intake_failed(self):
        self.fault = "Intake interrupted. Automation paused. Check storage and reconnect to reconcile saved messages."
        self.off = True
        self.auto = False
        self.arm.clear()
        self.series.clear()
        if hasattr(self, "fresh_ids"):
            self.fresh_ids.clear()

    @staticmethod
    def snapshot(e):
        # Retain just the Desk inputs, never a raw payload, inline document or adapter object.
        s = e.source
        raw = e.raw_message or {}
        inline = any(getattr(e, "media_text_inlined", None) or [])
        return dict(
            source=dict(
                chat_id=s.chat_id,
                user_id=s.user_id,
                user_name=s.user_name,
                chat_type=s.chat_type,
            ),
            message_id=e.message_id,
            metadata=dict(
                whatsapp_from_owner=bool((e.metadata or {}).get("whatsapp_from_owner"))
            ),
            raw_message={
                k: raw[k]
                for k in ("timestamp", "type", "hasMedia", "readReceiptKey")
                if k in raw
            },
            media_urls=[str(p) if p else "" for p in e.media_urls or []],
            media_types=e.media_types or [],
            media_text_inlined=[inline],
            message_type=str(getattr(e, "message_type", "")),
            text="" if inline else (e.text or "")[:12000],
        )

    @staticmethod
    def restore(data):
        return SimpleNamespace(**{**data, "source": SimpleNamespace(**data["source"])})

    def intake(self, e):
        try:
            if e.source.chat_type != "dm" or not e.message_id:
                return
            self.journal("message", self.snapshot(e))
        except Exception:
            self.intake_failed()

    def journal(self, kind, data):
        try:
            if self.staging is not None:
                # A connecting adapter may emit before its account probe completes.
                check(len(self.staging) < 256)
                self.staging.append((json.dumps([kind, data]),))
                return
            # Commit before dispatch. A crash after record but before deletion replays
            # through the same authorization and unique event key, never a second send.
            with self.db:
                self.db.execute(
                    "INSERT INTO intake(body) VALUES(?)", (json.dumps([kind, data]),)
                )
            if not self.fault:
                self.reconcile(live=True)
        except Exception:
            self.intake_failed()

    def reconcile(self, live=False):
        self.replaying = not live
        try:
            while row := self.db.execute(
                "SELECT n,body FROM intake ORDER BY n LIMIT 1"
            ).fetchone():
                seq, body = row
                kind, data = json.loads(body)
                if kind == "message":
                    self.record(self.restore(data))
                elif kind == "status":
                    self.status(*data)
                else:
                    check(kind == "echo")
                    self.arm.pop(data, None)
                    with self.db:
                        self.db.execute(
                            "UPDATE peers SET owner=1 WHERE peer=?", (data,)
                        )
                with self.db:
                    self.db.execute("DELETE FROM intake WHERE n=?", (seq,))
        except Exception:
            self.intake_failed()
        finally:
            self.replaying = False

    def record(self, e):
        s = e.source
        peer = str(s.chat_id)
        key = e.message_id
        owner = bool((e.metadata or {}).get("whatsapp_from_owner"))
        text = (e.text or "")[:12000]
        if not key or s.chat_type != "dm" or peer not in self.allowed:
            return
        if not owner and not s.user_id:
            return
        if (
            not owner
            and self.a._is_sender_authorized(s.user_id, "dm", peer) is not True
        ):
            return
        if self.db.execute(
            "SELECT 1 FROM events WHERE k=?", (self.message_key(peer, key),)
        ).fetchone():
            return
        at = stamp(e.raw_message or {})
        media = []
        previous = self.db.execute(
            "SELECT at FROM peers WHERE peer=?", (peer,)
        ).fetchone()
        delayed = not owner and (not at or bool(previous and at < previous[0]))
        if not delayed:
            self.cancelled.pop(peer, None)
            self.series.pop(peer, None)
            self.read_keys.pop(peer, None)
            if (
                not self.cloud
                and not owner
                and isinstance((e.raw_message or {}).get("readReceiptKey"), dict)
            ):
                self.read_keys[peer] = e.raw_message["readReceiptKey"]
            self.arm.pop(peer, None)
        raw = e.raw_message or {}
        inlined = any(getattr(e, "media_text_inlined", None) or [])
        if inlined:
            text = "[Document received. Review privately.]"
        msg_kind = str(getattr(e, "message_type", "")).lower().split(".")[-1]
        has_media = (
            inlined
            or msg_kind
            in ("image", "audio", "voice", "document", "video", "sticker", "file")
            or raw.get("type")
            in ("image", "audio", "voice", "document", "video", "sticker")
            or raw.get("hasMedia")
        )
        urls = e.media_urls or []
        types = e.media_types or []
        with self.db:
            for i in range(max(len(urls), len(types), int(bool(has_media)))):
                mime = str(types[i])[:100] if i < len(types) else "attachment"
                item = {"type": mime, "unavailable": True}
                media.append(item)
                if i >= len(urls) or not urls[i]:
                    continue
                f = Path(urls[i])
                base = Path(os.environ["HERMES_HOME"]).resolve()
                roots = [
                    "cache/images",
                    "cache/documents",
                    "cache/audio",
                    "cache/videos",
                    "image_cache",
                    "audio_cache",
                    "document_cache",
                    "video_cache",
                ]
                if self.cloud:
                    roots += ["platforms/whatsapp_cloud/media", "whatsapp_cloud/media"]
                try:
                    if (
                        not f.is_absolute()
                        or f.resolve() != f
                        or not f.is_file()
                        or not any(f.is_relative_to(base / v) for v in roots)
                    ):
                        continue
                    if not 0 < f.stat().st_size <= 10485760:
                        continue
                except OSError:
                    continue
                ref = secrets.token_hex(20)
                self.db.execute("INSERT INTO media VALUES (?,?,?)", (ref, str(f), peer))
                media[-1] = {"id": ref, "type": mime}
            stopped = not owner and is_stop(text)
            if stopped:
                self.db.execute(
                    "INSERT OR IGNORE INTO inbound_stops VALUES(?)", (peer,)
                )
                self.arm.pop(peer, None)
            elif not delayed and not owner:
                # Only recorded affirmative consent can release a previous inbound hold.
                self.db.execute(
                    "DELETE FROM inbound_stops WHERE peer=? AND EXISTS (SELECT 1 FROM peers WHERE peer=? AND consent=1)",
                    (peer, peer),
                )
            support = bool(
                self.db.execute(
                    "SELECT 1 FROM inbound_stops WHERE peer=?", (peer,)
                ).fetchone()
            )
            body = dict(
                supportOnly=support,
                peer=peer,
                key=key,
                text=text,
                name=(s.user_name or "")[:80],
                account=self.account,
                at=at or now(),
                owner=owner,
                media=media,
                unverifiedTime=not at,
                quarantined=delayed,
            )
            self.db.execute(
                "INSERT INTO events(k,body) VALUES (?,?)",
                (self.message_key(peer, key), json.dumps(body)),
            )
            if delayed:
                if stopped:
                    self.db.execute(
                        "UPDATE peers SET consent=0,owner=1 WHERE peer=?", (peer,)
                    )
                return False
            if owner:
                self.db.execute(
                    "INSERT INTO peers(peer,k,at,owner,owner_key) VALUES(?,NULL,0,1,?) ON CONFLICT(peer) DO UPDATE SET owner=1,owner_key=excluded.owner_key",
                    (peer, key),
                )
            else:
                self.db.execute(
                    "INSERT INTO peers(peer,k,at,owner) VALUES(?,?,?,0) ON CONFLICT(peer) DO UPDATE SET k=excluded.k,at=excluded.at,owner=0,owner_key=NULL",
                    (peer, key, at),
                )
            if support and not owner:
                self.db.execute(
                    "UPDATE peers SET consent=0,owner=1 WHERE peer=?", (peer,)
                )
        return True

    def conversation_access(self, peer):
        # Retained rows are a local owner archive, not a capability for the RPC caller.
        return (
            peer in self.allowed
            and self.a is not None
            and self.a._is_sender_authorized(peer, "dm", peer) is True
        )

    def events(self, cursor):
        rows = []
        for seq, body in self.db.execute(
            "SELECT n,body FROM events WHERE n>? ORDER BY n LIMIT 60", (cursor,)
        ):
            ev = json.loads(body)
            if "peer" in ev and not self.conversation_access(ev["peer"]):
                ev = {"skip": True}
            rows.append(dict(ev, seq=seq))
        return rows

    def peer(self, a):
        p = a["peer"]
        check(p in self.allowed and a.get("account") == self.account)
        r = self.db.execute(
            "SELECT k,at,owner,consent,promo FROM peers WHERE peer=?", (p,)
        ).fetchone()
        check(r and r[0] == a["key"])
        return r

    def eligible(self, a):
        key, at, owner, *_ = self.peer(a)
        check(
            self.auto and not self.off and self.a and self.a.is_connected and not owner
        )
        check(self.cancelled.get(a["peer"]) != key)
        if self.cloud and getattr(self.a, "_last_inbound_wamid_by_chat", None):
            check(self.a._last_inbound_wamid_by_chat.get(a["peer"]) == key)
        check(at >= self.started - 2000 and 0 <= now() - at < 120000)
        check(self.a._is_sender_authorized(a["peer"], "dm", a["peer"]) is True)
        return key

    async def presence(self, a):
        key = self.eligible(a)
        p = a["peer"]
        show = a.get("typing")
        check(type(show) is bool)
        if not self.cloud and p in self.read_keys:
            try:
                async with asyncio.timeout(2):
                    await self.read({"readReceiptKey": self.read_keys.pop(p)})
            except Exception:
                pass
            self.eligible(a)
        if show:
            if self.cloud:
                check(self.a._last_inbound_wamid_by_chat.get(p) == key)
            try:
                async with asyncio.timeout(3):
                    await self.a.send_typing(p)
            except Exception:
                return {"requested": False}
        return {"requested": show}

    def permit(self, a):
        r = self.peer(a)
        p = a["peer"]
        self.arm.pop(p, None)
        if a.get("allow") is False:
            self.cancelled[p] = r[0]
            self.series.pop(p, None)
        if a.get("allow") is True:
            self.eligible(a)
            self.arm[p] = (r[0], now() + 5000)
        if "consent" in a:
            with self.db:
                self.db.execute(
                    "UPDATE peers SET consent=? WHERE peer=?", (a["consent"] is True, p)
                )
        return {"ok": True}

    async def send(self, a):
        check(self.a and self.a.is_connected and not self.off)
        k, at, owner, consent, promo = self.peer(a)
        peer = a["peer"]
        uid = str(uuid.UUID(a["id"]))
        auto = a.get("auto")
        text = a.get("text", "")
        template = a.get("template")
        file = a.get("file")
        check(type(auto) is bool and isinstance(text, str) and len(text) <= 3400)
        check(self.a._is_sender_authorized(peer, "dm", peer) is True)
        part = a.get("part", 0)
        parts = a.get("parts", [text])
        check(
            type(part) is int
            and isinstance(parts, list)
            and 0 <= part < len(parts) <= 3
            and parts[part] == text
        )
        if auto:
            self.eligible(a)
            check(
                all(isinstance(t, str) and t.strip() for t in parts)
                and sum(map(len, parts)) <= 3400
            )
            if part:
                last = self.series.get(peer)
                check(last and last[:3] == (k, parts, part))
                check(
                    not self.db.execute(
                        "SELECT 1 FROM events WHERE k=?",
                        ("receipt/" + last[3] + "/failed",),
                    ).fetchone()
                )
            armed, expiry = self.arm.pop(peer, (None, 0))
            check(
                armed == k
                and now() < expiry
                and not owner
                and not template
                and not file
                and not is_stop(
                    json.loads(
                        self.db.execute(
                            "SELECT body FROM events WHERE k=?",
                            (self.message_key(peer, k),),
                        ).fetchone()[0]
                    )["text"]
                )
            )
        else:
            check(part == 0 and len(parts) == 1)
            check(
                a.get("ownerKey")
                == self.db.execute(
                    "SELECT owner_key FROM peers WHERE peer=?", (peer,)
                ).fetchone()[0]
            )
        if template:
            name, lang = template["name"], template["lang"]
            check(
                self.cloud
                and not owner
                and consent
                and not text
                and not file
                and now() - promo >= 604800000
                and name + ":" + lang in self.templates
            )
        else:
            check(at > 0 and 0 <= now() - at < 86400000 and (text.strip() or file))
        if file:
            check(len(text) <= 950 and not template)
            name = file["name"]
            check(Path(name).name == name and re.fullmatch(r"[\w. ()-]{1,128}", name))
            ext = name.split(".")[-1].lower()
            check(
                ext
                in {
                    "jpeg",
                    "jpg",
                    "png",
                    "webp",
                    "pdf",
                    "docx",
                    "xlsx",
                    "csv",
                    "txt",
                    "md",
                    "mp3",
                    "ogg",
                    "wav",
                    "m4a",
                    "mp4",
                }
            )
            blob = base64.b64decode(file["bytes"], validate=True)
            check(0 < len(blob) <= 10485760)
        # Part zero retains the original fingerprint so upgrades cannot replay old replies.
        category = (
            ("auto" if not part else ["auto", part]) if auto else [text, template, file]
        )
        fingerprint = hashlib.sha256(
            json.dumps([peer, k, category], sort_keys=True).encode()
        ).hexdigest()
        try:
            with self.db:
                self.db.execute(
                    "INSERT INTO outbox VALUES(?,?,NULL)", (uid, fingerprint)
                )
                self.db.execute("INSERT INTO delivery_peer VALUES(?,?)", (uid, peer))
                if template:
                    self.db.execute(
                        "UPDATE peers SET promo=? WHERE peer=?", (now(), peer)
                    )
        except sqlite3.IntegrityError:
            raise ValueError("Already attempted")
        self.series.pop(peer, None)
        if template:
            data = self.a._outbound_payload(
                peer, "template", {"name": name, "language": {"code": lang}}, None
            )
            r = await self.a._post_message_result(
                data,
                fail_log="Desk template failed",
                reject_log="Desk template rejected",
            )
        elif file:
            with tempfile.TemporaryDirectory(dir=self.root) as td:
                f = Path(td) / name
                f.write_bytes(blob)
                method = (
                    self.a.send_image_file
                    if ext in ("png", "jpeg", "jpg", "webp")
                    else self.a.send_video
                    if ext == "mp4"
                    else self.a.send_document
                )
                r = await method(peer, str(f), caption=text or None)
        else:
            r = await self.a.send(peer, text)
        check(r.success and r.message_id)
        with self.db:
            self.db.execute(
                "UPDATE outbox SET receipt=? WHERE id=?", (r.message_id, uid)
            )
        if auto and part + 1 < len(parts):
            self.series[peer] = (k, parts.copy(), part + 1, str(r.message_id))
        return {"id": r.message_id}

    def reconciled(self, ids):
        check(isinstance(ids, list) and len(ids) <= 100)
        if not ids:
            return []
        sql = (
            "SELECT id,peer,receipt FROM outbox JOIN delivery_peer USING(id) "
            "WHERE receipt IS NOT NULL AND id IN (" + ",".join("?" for _ in ids) + ")"
        )
        return [
            dict(id=uid, peer=peer, receipt=receipt)
            for uid, peer, receipt in self.db.execute(sql, ids)
            if self.conversation_access(peer)
        ]

    def media(self, d):
        check(d.get("account") == self.account and self.conversation_access(d["peer"]))
        r = self.db.execute(
            "SELECT path FROM media WHERE id=? AND peer=?", (d["id"], d["peer"])
        ).fetchone()
        check(r)
        p = Path(r[0])
        check(str(p.resolve()) == str(p) and p.stat().st_size <= 10485760)
        return {"bytes": base64.b64encode(p.read_bytes()).decode()}

    def clear(self):
        self.arm.clear()
        self.series.clear()
        self.read_keys.clear()
        self.cancelled = {
            p: k
            for p, k in self.db.execute("SELECT peer,k FROM peers")
            if p in self.allowed
        }
        return {"ok": True}


async def workflow_evt(root, d, port=18746):
    check(re.fullmatch("[a-z]+[.][a-z]+", d["topic"]) and type(d["rev"]) is int)
    uid = str(uuid.UUID(d["id"]))
    body = dict(
        id=uid,
        text=json.dumps(
            dict(
                event=d["topic"], caseId=str(uuid.UUID(d["caseId"])), revision=d["rev"]
            )
        ),
    )
    f = root / "ingress.key"
    check(desk_os.safe(f))
    token = f.read_text("ascii").strip()
    check(len(token) >= 32)
    async with ClientSession(timeout=ClientTimeout(total=6)) as client:
        async with client.post(
            f"http://127.0.0.1:{port}/v1/hooks/webhook",
            params={"topic": "desk-" + d["topic"].replace(".", "-")},
            json=body,
            headers={"Authorization": "Bearer " + token},
            allow_redirects=False,
        ) as resp:
            check(resp.status == 200)
            result = await resp.json()
            check(type(result.get("duplicate")) is bool)
            return result


def webapp(s, key, port, wf=None):
    async def api(r):
        origin = r.headers.get("Origin", "")
        check_host = r.host == f"127.0.0.1:{port}"
        if (
            len(r.headers.getall("Origin", [])) > 1
            or len(r.headers.getall("Host", [])) != 1
            or not check_host
            or origin
            and not re.fullmatch(
                r"null|(?:hermes-app|hermes|app)://[a-zA-Z0-9._-]*", origin
            )
        ):
            raise web.HTTPForbidden()
        h = {
            "Cache-Control": "no-store",
            "Vary": "Origin",
            "Access-Control-Allow-Origin": origin or "null",
            "Access-Control-Allow-Methods": "POST,OPTIONS",
            "Access-Control-Allow-Headers": "Authorization,Content-Type",
        }
        if r.method == "OPTIONS":
            return web.Response(status=204, headers=h)
        if (
            r.method != "POST"
            or len(r.headers.getall("Authorization", [])) != 1
            or len(key) < 40
            or not hmac.compare_digest(
                r.headers.get("Authorization", ""), "Bearer " + key
            )
            or r.content_type != "application/json"
        ):
            raise web.HTTPForbidden()
        try:
            d = await r.json()
            op = r.match_info["op"]
            check(isinstance(d, dict))
            if op == "events" and s.fault:
                result = dict(
                    account=s.account, fault=s.fault, ready=False, auto=False, events=[]
                )
            elif op == "events":
                result = {
                    "account": s.account,
                    "reconciled": s.reconciled(d.get("unresolved", []))
                    if d.get("account") == s.account
                    else [],
                    "ready": bool(s.a and s.a.is_connected and not s.off),
                    "events": s.events(int(d["cursor"]))
                    if d.get("account") == s.account
                    else [],
                    "auto": s.auto,
                    "cloud": getattr(s, "cloud", False),
                    "workflows": bool(wf),
                }
            elif op == "presence":
                result = await s.presence(d)
            elif op == "send":
                result = await s.send(d)
            elif op == "media":
                result = s.media(d)
            elif op == "permit":
                result = s.permit(d)
            elif op == "pause":
                result = s.clear()
            elif op == "workflow" and wf:
                result = await workflow_evt(wf, d)
            else:
                raise ValueError()
            return web.json_response(result, headers=h)
        except Exception:
            return web.json_response(
                {
                    "error": "Not confirmed. Check connection, permissions and conversation."
                },
                status=409,
                headers=h,
            )

    app = web.Application(client_max_size=15000000)
    app.router.add_route("*", "/{op}", api)
    return app
