"""Owner-only calendars. No provider credentials or private events in the renderer."""

import os
import json
import time
import tempfile
import re
import uuid
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import quote
import sys
import importlib.util

# The dashboard imports this file by path, not as a package. Never resolve
# helper code from the current working directory or amend the host's sys.path.
_spec = importlib.util.spec_from_file_location("desk_os", Path(__file__).with_name("desk_os.py"))
desk_os = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(desk_os)



def require(v, msg="Calendar unavailable. Check permissions and selected calendars."):
    if not v:
        raise ValueError(msg)


def stamp(ms):
    return datetime.fromtimestamp(ms / 1000, timezone.utc).isoformat()


def epoch(s):
    dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    require(dt.tzinfo)
    return round(dt.timestamp() * 1000)


def private(p):
    require(
        p.resolve() == p
        and p.is_file()
        and desk_os.safe(p)
        and p.stat().st_nlink == 1
    )
    return json.loads(p.read_text(encoding="utf-8-sig"))


def put(p, data):
    with tempfile.NamedTemporaryFile(mode="w", dir=p.parent, delete=False) as f:
        json.dump(data, f)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name, p)


class Google:
    def __init__(self, root):
        self.root = root
        self.token = root / "google.json"
        self.auth = None

    def connect(self):
        path = self.root.parent.parent / "google_client_secret.json"
        require(path.exists(), "Set up the Desk Google desktop OAuth client first.")
        from google_auth_oauthlib.flow import InstalledAppFlow

        config = private(path)
        client = config["installed"]
        require(
            client["auth_uri"] == "https://accounts.google.com/o/oauth2/auth"
            and client["token_uri"] == "https://oauth2.googleapis.com/token"
        )
        scopes = [
            "https://www.googleapis.com/auth/calendar." + s
            for s in ["calendarlist.readonly", "events.freebusy", "app.created"]
        ]
        flow = InstalledAppFlow.from_client_config(
            config, scopes, autogenerate_code_verifier=True
        )
        cred = flow.run_local_server(
            host="127.0.0.1",
            port=0,
            authorization_prompt_message=None,
            timeout_seconds=120,
            prompt="consent select_account",
            success_message="Return to WhatsApp Desk.",
        )
        require(cred.refresh_token and cred.has_scopes(scopes))
        self.auth = cred
        rows = self.list()
        primary = next(r["id"] for r in rows if r["primary"])
        bound = self.root / "account.json"
        if bound.exists():
            require(private(bound) == primary, "Select the original Google account.")
        else:
            put(bound, primary)
        put(self.token, json.loads(cred.to_json()))
        return rows

    def call(self, method, path, body=None, etag=None, removed=False):
        import requests
        from google.oauth2.credentials import Credentials
        from google.auth.transport.requests import Request

        if not self.auth:
            data = private(self.token)
            require(data["token_uri"] == "https://oauth2.googleapis.com/token")
            self.auth = Credentials.from_authorized_user_info(data)
        if not self.auth.valid:
            self.auth.refresh(Request())
            put(self.token, json.loads(self.auth.to_json()))
        headers = {"Authorization": "Bearer " + self.auth.token}
        if etag:
            headers["If-Match"] = etag
        r = requests.request(
            method,
            "https://www.googleapis.com/calendar/v3/" + path,
            headers=headers,
            json=body,
            timeout=12,
            allow_redirects=False,
        )
        if removed and r.status_code in (404, 410):
            return {"status": "cancelled"}
        require(200 <= r.status_code < 300 and len(r.content) < 4000000)
        return r.json() if r.content else {}

    def list(self):
        rows = []
        page = ""
        while True:
            result = self.call("GET", "users/me/calendarList?maxResults=250" + page)
            for r in result["items"]:
                rows.append(
                    {
                        "id": r["id"],
                        "title": r.get("summaryOverride")
                        or r.get("summary", "Calendar"),
                        "primary": r.get("primary", False),
                        "write": False,
                    }
                )
            if not result.get("nextPageToken"):
                break
            page = "&pageToken=" + quote(result["nextPageToken"], safe="")
            require(len(rows) < 2000)
        f = self.root / "destination.json"
        if f.exists():
            dest = private(f)
            require(
                dest.get("id"), "Check the previous calendar setup before retrying."
            )
            item = self.call("GET", "calendars/" + quote(dest["id"], safe=""))
            require(
                item["id"] == dest["id"]
                and item["summary"] == dest["title"]
                and item["timeZone"] == dest["zone"]
            )
            rows = [r for r in rows if r["id"] != dest["id"]] + [
                {
                    "id": dest["id"],
                    "title": dest["title"],
                    "write": True,
                    "primary": False,
                }
            ]
        return rows

    def create(self, zone):
        f = self.root / "destination.json"
        from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

        try:
            ZoneInfo(zone)
        except (ZoneInfoNotFoundError, ValueError, TypeError):
            raise ValueError("Check time zone") from None
        try:
            with os.fdopen(
                os.open(f, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), 0o600),
                "w",
            ) as out:
                json.dump({"pending": True}, out)
                out.flush()
                os.fsync(out.fileno())
        except FileExistsError:
            raise ValueError("Check the existing booking calendar first.") from None
        title = "WhatsApp Desk bookings"
        r = self.call("POST", "calendars", {"summary": title, "timeZone": zone})
        put(f, {"id": r["id"], "title": title, "zone": zone})
        return self.list()

    def busy(self, ids, start, end):
        data = self.call(
            "POST",
            "freeBusy",
            {
                "timeMin": stamp(start),
                "timeMax": stamp(end),
                "items": [{"id": i} for i in ids],
            },
        )
        rows = []
        for i in ids:
            c = data["calendars"].get(i)
            require(c and not c.get("errors") and isinstance(c.get("busy"), list))
            rows.extend(
                {"start": epoch(b["start"]), "end": epoch(b["end"])} for b in c["busy"]
            )
        return rows


class Apple:
    def __init__(self, root):
        self.root = root

    def run(self, req):
        import subprocess

        require(sys.platform == "darwin", "Apple Calendar requires macOS.")
        binary = Path(__file__).resolve().with_name("DeskCalendar")
        require(
            binary.is_file()
            and binary.resolve() == binary
            and desk_os.safe(binary, 0o022),
            "Install the checked Apple Calendar helper.",
        )
        p = subprocess.run(
            [str(binary)],
            input=json.dumps(req),
            capture_output=True,
            text=True,
            timeout=90,
        )
        require(
            p.returncode == 0,
            "Apple Calendar unavailable. Check Full Access in macOS settings.",
        )
        return json.loads(p.stdout)

    def busy(self, ids, start, end):
        r = self.run(dict(op="busy", ids=ids, start=start, end=end))
        require(isinstance(r.get("busy"), list))
        return [dict(start=b["start"], end=b["end"]) for b in r["busy"]]

    def list(self):
        return self.run(dict(op="list"))["rows"]

    def connect(self):
        return self.run(dict(op="connect"))["rows"]


class Hub:
    def __init__(self, base, account):
        require(
            isinstance(account, str)
            and re.fullmatch("[a-zA-Z0-9_-]{1,64}", account)
            and account != "sample" and desk_os.allowed_name(account)
        )
        base = Path(base).resolve()
        self.root = base / "desk-calendars" / account
        for p in [self.root.parent, self.root]:
            require(p.resolve() == p)
            p.mkdir(mode=0o700, exist_ok=True)
            require(desk_os.safe(p, 0o077))
        self.apple = Apple(self.root)
        self.google = Google(self.root)
        self.cache = self.root / "ids.json"
        self.config = self.root / "selected.json"

    def busy(self, sources, start, end, ids):
        require(
            type(start) is int
            and type(end) is int
            and 0 < end - start <= 130 * 86400000
        )
        busy = []
        for name in ("google", "apple"):
            for i in sources:
                if ids[i]["provider"] == name:
                    busy.extend(
                        dict(b, source=i)
                        for b in getattr(self, name).busy([ids[i]["raw"]], start, end)
                    )
        return busy

    def handle(self, d):
        op = d["operation"]
        ids = private(self.cache) if self.cache.exists() else {}
        if op in ["list", "connect", "create"]:
            name = d["provider"]
            require(name in ["google", "apple"])
            provider = getattr(self, name)
            if op == "create":
                require(name == "google" and d.get("approved") is True)
                rows = provider.create(d["zone"])
            else:
                rows = provider.connect() if op == "connect" else provider.list()
            old = ids
            ids = {k: v for k, v in old.items() if v["provider"] != name}
            result = []
            for r in rows:
                key = next(
                    (
                        k
                        for k, v in old.items()
                        if v["provider"] == name and v["raw"] == r["id"]
                    ),
                    name + ":" + uuid.uuid4().hex,
                )
                ids[key] = dict(provider=name, raw=r["id"], write=r["write"])
                result.append(
                    dict(id=key, title=r["title"], write=r["write"], provider=name)
                )
            put(self.cache, ids)
            return dict(rows=result)
        if op == "select":
            keys = d["sources"]
            dest = d["destination"]
            require(
                isinstance(keys, list)
                and len(set(keys)) == len(keys) <= 50
                and all(k in ids for k in keys)
            )
            require(dest == "local" or (dest in keys and ids[dest]["write"]))
            staff = d.get("staff", ["Team"])
            assigned = d.get("assigned", {})
            require(
                isinstance(staff, list)
                and 0 < len(staff) <= 100
                and all(isinstance(n, str) and n.strip() for n in staff)
                and isinstance(assigned, dict)
            )
            by_staff = {
                i: assigned[i] for i in keys if i != dest and assigned.get(i) in staff
            }
            put(
                self.config,
                dict(sources=keys, destination=dest, staff=staff, assigned=by_staff),
            )
            return {"saved": True}
        cfg = private(self.config)
        sources = cfg["sources"]
        require(d.get("sources") == sources and all(i in ids for i in sources))
        if op == "busy":
            return {"busy": self.busy(sources, d["from"], d["to"], ids)}
        return self.mutate(d, cfg, ids)

    def mutate(self, d, cfg, ids):
        op = d["operation"]
        key = d["key"]
        target = cfg["destination"]
        require(
            d.get("approved") is True
            and op in ("insert", "move", "cancel")
            and target == d.get("destination")
            and target in cfg["sources"]
            and ids[target]["write"]
            and str(uuid.UUID(key)) == key
        )
        path = self.root / (key + ".json")
        prev = private(path) if path.exists() else None
        require(
            not prev
            if op == "insert"
            else prev and prev["state"] == "ok" and prev["target"] == target
        )
        start, end, margin = d["start"], d["end"], d["margin"]
        require(
            all(type(v) is int for v in (start, end, margin))
            and 0 < end - start <= 86400000
            and 0 <= margin <= 1440
        )
        if op != "cancel":
            require(start > time.time() * 1000)
            pad = margin * 60000
            worker = d.get("staff", "Team")
            require(worker in cfg["staff"])
            src = [
                i for i in cfg["sources"] if cfg["assigned"].get(i, worker) == worker
            ]
            require(
                not self.busy(src, start - pad, end + pad, ids), "Calendar is busy."
            )
        row = dict(
            state="pending", start=start, end=end, key=key, target=target, operation=op
        )
        put(path, dict(row, previous=prev))
        raw = ids[target]["raw"]
        link = ""
        if ids[target]["provider"] == "apple":
            require(not d.get("meet"))
            payload = dict(op=op, key=key, target=raw, start=start, end=end)
            if prev:
                payload.update(
                    event=prev["event"], oldStart=prev["start"], oldEnd=prev["end"]
                )
            data = self.apple.run(payload)
            eid = data.get("event")
            require(data.get("deleted") is True if op == "cancel" else eid)
        else:
            base = "calendars/" + quote(raw, safe="") + "/events"
            eid = uuid.UUID(key).hex
            url = base + "/" + eid
            body = dict(start={"dateTime": stamp(start)}, end={"dateTime": stamp(end)})

            def verify_event(event, a, b):
                require(
                    event.get("id") == eid
                    and event.get("status") != "cancelled"
                    and not event.get("attendees")
                    and not event.get("recurrence")
                    and event["extendedProperties"]["private"]["desk"] == key
                    and epoch(event["start"]["dateTime"]) == a
                    and epoch(event["end"]["dateTime"]) == b
                )

            if op == "insert":
                body.update(
                    id=eid,
                    summary="Desk appointment",
                    visibility="private",
                    extendedProperties={"private": {"desk": key}},
                )
                if d.get("meet"):
                    body["conferenceData"] = {
                        "createRequest": {
                            "requestId": key,
                            "conferenceSolutionKey": {"type": "hangoutsMeet"},
                        }
                    }
                require(
                    self.google.call("POST", base + "?conferenceDataVersion=1", body)[
                        "id"
                    ]
                    == eid
                )
            else:
                old = self.google.call("GET", url)
                verify_event(old, prev["start"], prev["end"])
                etag = old["etag"]
                require(etag.startswith(chr(34)) and etag.endswith(chr(34)))
                if op == "move":
                    self.google.call(
                        "PATCH", url + "?conferenceDataVersion=1", body, etag=etag
                    )
                else:
                    self.google.call("DELETE", url, etag=etag)
            if op == "cancel":
                require(
                    self.google.call("GET", url, removed=True).get("status")
                    == "cancelled"
                )
            else:
                for delay in [0, 1, 2, 3]:
                    if delay:
                        time.sleep(delay)
                    got = self.google.call("GET", url)
                    verify_event(got, start, end)
                    link = got.get("hangoutLink", "")
                    if not d.get("meet") or link:
                        break
                if d.get("meet"):
                    require(re.fullmatch(r"https://meet[.]google[.]com/[a-z-]+", link))
        row.update(state="deleted" if op == "cancel" else "ok", event=eid)
        put(path, row)
        return dict(key=key, verified=True, link=link)
