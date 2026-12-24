import { available } from "./routing.mjs";

export const limits = [
  ["duration", 1, 1440],
  ["notice", 0, 2160],
  ["horizon", 1, 120],
  ["limit", 1, 100],
  ["buffer", 0, 720],
  ["travel", 0, 720],
  ["deposit", 0, 100],
  ["hold", 1, 1440],
  ["reminder", 1, 720],
];
const minute = 60000,
  day = 86400000;
export const defaults = {
  enabled: false,
  zone: "Asia/Kuala_Lumpur",
  days: [1, 2, 3, 4, 5],
  from: "09:00",
  until: "18:00",
  duration: 60,
  notice: 24,
  horizon: 30,
  limit: 3,
  buffer: 30,
  travel: 60,
  blackouts: [],
  staff: ["Team"],
  sources: [],
  destination: "local",
  deposit: 20,
  hold: 20,
  reminder: 24,
};
function check(ok, msg = "Check calendar settings") {
  if (!ok) throw Error(msg);
}
const zones = new Map();
export function wall(ms, zone) {
  if (!zones.has(zone))
    zones.set(
      zone,
      new Intl.DateTimeFormat("sv-SE", {
        timeZone: zone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }),
    );
  return zones.get(zone).format(ms);
}
export function week(a) {
  const rows = a.windows ?? [{ days: a.days, from: a.from, until: a.until }];
  return [1, 2, 3, 4, 5, 6, 0].map((day) => ({
    day,
    ranges: rows
      .filter((w) => w.days.includes(day))
      .map(({ from, until }) => ({ from, until }))
      .sort((a, b) => a.from.localeCompare(b.from)),
  }));
}
export function settings(s) {
  const a = { ...defaults, ...s };
  check(Object.values(a.packages || {}).every((n) => Number.isInteger(n) && n > 0 && n <= 1440));
  wall(Date.now(), a.zone);
  if (a.windows !== undefined) {
    check(Array.isArray(a.windows) && a.windows.length > 0 && a.windows.length <= 35);
    for (const w of a.windows) {
      check(
        w &&
          Object.keys(w).length === 3 &&
          Array.isArray(w.days) &&
          w.days.length > 0 &&
          new Set(w.days).size === w.days.length &&
          w.days.every((n) => Number.isInteger(n) && n >= 0 && n <= 6),
        "Choose valid days for every shift.",
      );
      check(
        [w.from, w.until].every(
          (t) => typeof t === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t),
        ) && w.from < w.until,
        "Each shift must start and end on the same day, in order.",
      );
    }
    for (const { ranges } of week(a))
      check(
        ranges.every((v, i) => !i || v.from >= ranges[i - 1].until),
        "Two shifts overlap. Adjust their times.",
      );
    a.days = [...new Set(a.windows.flatMap((w) => w.days))];
    a.from = a.windows[0].from;
    a.until = a.windows[0].until;
  }
  check(
    a.days.length &&
      a.days.every((n) => Number.isInteger(n) && n >= 0 && n <= 6) &&
      a.staff.length &&
      new Set(a.staff).size === a.staff.length &&
      a.staff.every((v) => v.trim()) &&
      a.from < a.until &&
      [a.from, a.until].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)),
  );
  for (const [k, l, h] of limits) check(Number.isInteger(a[k]) && a[k] >= l && a[k] <= h);
  check(
    a.destination === "local" || a.sources.includes(a.destination),
    "Check the destination calendar for conflicts too",
  );
  check(
    a.blackouts.every(
      (v) =>
        /^\d{4}-\d\d-\d\d$/.test(v) &&
        !isNaN(Date.parse(v)) &&
        new Date(v).toISOString().slice(0, 10) === v,
    ),
  );
  return a;
}
// One physical demo per catalogue reference. Neither the service label nor a
// caller-supplied unit alias can create another copy of the same vehicle.
export function drive(d, choice, now, required = false) {
  const { vehicleRef, unit, branch } = choice;
  if (!required && vehicleRef === undefined && unit === undefined && !choice.testDrive) return {};
  const car = d.business?.kind === "Car sales" &&
    d.business.items?.find((item) => item.ref === vehicleRef);
  check(car && vehicleRef && available(car, now), "Choose an available catalogue vehicle");
  check(unit === undefined || unit === car.ref, "Demo unit changed. Choose the vehicle again.");
  const location = (car.area || "").trim();
  check(branch === undefined || branch === location, "Vehicle branch changed. Check the location.");
  return { vehicleRef: car.ref, unit: car.ref, branch: location };
}

export function local(d, now) {
  return d.chats.flatMap((c) => [
    ...(c.bookings || [])
      .filter((b) => !b.cancelled)
      .flatMap((b) =>
        b.pendingChange?.op === "move"
          ? [b, { ...b, ...b.pendingChange, id: b.id + ":pending" }]
          : [b],
      ),
    ...(c.holds || []).filter((h) => !h.closed && h.expires > now),
  ]);
}
export function slots(d, now, busy, opts = {}) {
  if (!d.schedule?.enabled) return [];
  const a = settings(d.schedule);
  check(!a.sources.length || Array.isArray(busy), "Calendar offline. Check manually.");
  const vehicle = drive(d, opts, now);
  const events = local(d, now).filter((b) => !opts.ignore || b.id !== opts.ignore);
  const all = [...events, ...(busy || [])];
  check(
    all.every((b) => Number.isFinite(b.start) && Number.isFinite(b.end) && b.end > b.start),
    "Incomplete calendar response",
  );
  const result = [],
    duration = opts.duration ?? a.duration;
  check(Number.isInteger(duration) && duration > 0 && duration <= 1440);
  const step = 30 * minute,
    startAt = now + a.notice * 3600000;
  const padding = (a.buffer + (opts.visit ? a.travel : 0)) * minute;
  const days = week(a);
  const counts = new Map();
  for (const b of events) {
    const date = wall(b.start, a.zone).slice(0, 10);
    for (const who of a.staff)
      if (!b.staff || who === b.staff) counts.set(date + who, 1 + (counts.get(date + who) || 0));
  }
  const tick = a.windows ? minute : step;
  let jump = step;
  for (
    let start = Math.ceil(Math.max(now + 1, startAt) / tick) * tick;
    start < now + a.horizon * day;
    start += jump
  ) {
    const time = wall(start, a.zone),
      date = time.slice(0, 10),
      end = start + duration * minute;
    const ranges = days[(new Date(date).getUTCDay() + 6) % 7].ranges;
    if (a.windows) {
      const offset = Number(time.slice(14));
      jump =
        minute *
        Math.min(
          60 - offset,
          ...ranges.map((w) => (Number(w.from.slice(3)) - offset + 60) % 30 || 30),
        );
    }
    if (!ranges.length || a.blackouts.includes(date)) continue;
    const finish = wall(end, a.zone);
    if (
      !ranges.some(
        (w) =>
          (!a.windows || (Number(time.slice(14)) - Number(w.from.slice(3))) % 30 === 0) &&
          time.slice(11) >= w.from &&
          time.slice(11) < w.until &&
          finish > time &&
          finish <= date + " " + w.until,
      )
    )
      continue;
    for (const who of a.staff) {
      if ((opts.staff && opts.staff !== who) || (counts.get(date + who) || 0) >= a.limit) continue;
      if (
        all.some(
          (b) =>
            (!b.staff || b.staff === who ||
              (vehicle.unit && (b.unit || b.vehicleRef)?.toLowerCase() === vehicle.unit.toLowerCase())) &&
            start < b.end + padding + (b.visit && !opts.visit ? a.travel * minute : 0) &&
            b.start < end + padding + (b.visit && !opts.visit ? a.travel * minute : 0),
        )
      )
        continue;
      result.push({ start, end, staff: who, visit: !!opts.visit, time, ...vehicle });
    }
  }
  return result;
}
export async function query(d, read, opts = {}, now = Date.now()) {
  const a = settings(d.schedule);
  if (!a.enabled) return [];
  const busy = a.sources.length
    ? (
        await read({
          operation: "busy",
          sources: a.sources,
          from: now - 3 * day,
          to: now + (a.horizon + 3) * day,
        })
      ).busy
    : [];
  check(
    Array.isArray(busy) && busy.every((b) => a.sources.includes(b.source)),
    "Calendar response does not match this workspace",
  );
  return slots(
    d,
    now,
    busy?.map(({ start, end, source }) => ({
      start,
      end,
      staff:
        a.staff.includes(a.assigned?.[source]) && source !== a.destination
          ? a.assigned[source]
          : undefined,
    })),
    opts,
  );
}
export async function options(d, read, opts) {
  if (!d.schedule?.enabled) return { verified: false };
  try {
    const list = await query(d, read, opts);
    recordCheck(d, true);
    const sample = [...new Set(list.map((b) => b.time))].slice(0, 140);
    return {
      verified: true,
      zone: d.schedule.zone,
      minutes: opts.duration || d.schedule.duration,
      options: sample,
      checked: Date.now(),
    };
  } catch {
    recordCheck(d, false);
    return { verified: false };
  }
}
export function deposit(d, cents) {
  check(Number.isSafeInteger(cents) && cents > 0 && cents < 1e13, "Enter the full fee");
  const rate = settings(d.schedule).deposit;
  check(rate > 0, "Set a deposit percentage before making a paid booking");
  return Math.ceil((rate * cents) / 100);
}
export async function checkSlot(d, slot, read, now = Date.now(), ignore) {
  const duration = (slot.end - slot.start) / minute,
    vehicle = drive(d, slot, now),
    policy = d.policy;
  const okay = (
    await query(d, read, { ...vehicle, staff: slot.staff, duration, visit: slot.visit, ignore }, now)
  ).find((b) => b.start === slot.start && b.end === slot.end && b.staff === slot.staff);
  check(okay && policy === d.policy, "Slot changed or busy. Refresh the calendar.");
  return okay;
}
export function agenda(d, anchor, view, now = Date.now()) {
  const zone = settings(d.schedule).zone,
    day0 = wall(anchor, zone).slice(0, 10);
  return local(d, now)
    .filter((b) => {
      const v = wall(b.start, zone).slice(0, 10);
      return view === "Day"
        ? v === day0
        : view === "Month"
          ? v.slice(0, 7) === day0.slice(0, 7)
          : v >= day0 && Date.parse(v) < Date.parse(day0) + 7 * day;
    })
    .sort((a, b) => a.start - b.start);
}
export async function hold(d, c, slot, read, now = Date.now()) {
  slot = { ...slot };
  const rev = c.rev, policy = d.policy;
  const vehicle = drive(d, slot, now, d.business?.kind === "Car sales" && slot.appointment !== true);
  const checked = await checkSlot(d, { ...slot, ...vehicle }, read, now);
  check(
    c.rev === rev &&
      d.chats.includes(c) &&
      policy === d.policy &&
      slots(d, now, [], { ...vehicle, duration: (slot.end - slot.start) / minute, visit: slot.visit }).some(
        (b) => b.start === slot.start && b.staff === slot.staff,
      ),
    "Customer or slot changed",
  );
  const h = {
    ...checked,
    id: crypto.randomUUID(),
    expires: Math.min(slot.start, now + settings(d.schedule).hold * minute),
  };
  (c.holds ??= []).push(h);
  return h;
}
export function expire(d, now) {
  const list = [];
  for (const c of d.chats)
    for (const h of c.holds || [])
      if (!h.closed && h.expires <= now) {
        h.closed = "expired";
        list.push({ c, h });
      }
  return list;
}
export function alerts(d, now) {
  return d.chats
    .filter((c) => !c.archived && !c.suppressed && (!c.access || c.access.level === "Regular"))
    .flatMap((c) =>
      (c.bookings || [])
        .filter(
          (b) =>
            !b.cancelled &&
            !b.done &&
            !b.reminded &&
            b.sync === "Verified" &&
            now < b.start &&
            b.start - now <= b.reminderHours * 3600000,
        )
        .map((b) => ({ c, b })),
    );
}
export function ics(b) {
  check(!b.cancelled && b.sync === "Verified", "Verify the booking first");
  const iso = (t) => new Date(t).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Desk//Bookings//EN",
    "BEGIN:VEVENT",
    "UID:" + b.id + "@desk.local",
    "SEQUENCE:" + (b.previous?.length || 0),
    "DTSTAMP:" + iso(Date.now()),
    "DTSTART:" + iso(b.start),
    "DTEND:" + iso(b.end),
    "SUMMARY:Appointment",
    ...(b.link && /^https:\/\/meet\.google\.com\/[a-z-]+$/.test(b.link) ? ["URL:" + b.link] : []),
    `BEGIN:VALARM`,
    `TRIGGER:-PT${b.reminderHours}H`,
    "ACTION:DISPLAY",
    "DESCRIPTION:Appointment reminder",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
export function status(d) {
  const pending = d.chats
    .flatMap((c) => c.bookings || [])
    .filter((b) => b.sync && b.sync !== "Verified");
  return [
    d.schedule?.enabled
      ? d.schedule.sources.length
        ? "Calendar checks on"
        : "Local calendar only"
      : "Scheduling off",
    pending.length ? pending.length + " pending · check before retrying" : "",
    d.syncState?.last
      ? "Last successful check: " + new Date(d.syncState.last).toLocaleString()
      : "Not checked yet",
    d.syncState?.failed ? "Connection error" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function shift(t, v, n) {
  const a = new Date(t);
  if (v === "Month") {
    a.setUTCDate(15);
    a.setUTCMonth(a.getUTCMonth() + n);
  } else a.setUTCDate(a.getUTCDate() + (v === "Day" ? 1 : 7) * n);
  return a.getTime();
}
export function recordCheck(d, ok, now = Date.now()) {
  d.syncState = ok ? { last: now } : { last: d.syncState?.last, failed: true, attempt: now };
}
