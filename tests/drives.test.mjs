import test from "node:test";
import assert from "node:assert/strict";
import * as x from "../src/desk.mjs";
import * as cal from "../src/schedule.mjs";
import { blank, validate } from "../src/routing.mjs";

const now = Date.UTC(2030, 0, 4, 1),
  minute = 60000;
const drive = { service: "X50 · demo unit", vehicleRef: "A1", approved: true, count: 1, fee: 0 };
function setup() {
  const d = x.desk("showroom");
  d.business = { kind: "Car sales", smart: true, items: [] };
  const car = (ref, area, status = "Available") => ({
    ...blank(d.business),
    ref,
    area,
    status,
    offer: "Sale",
    title: "Example X50 " + ref,
  });
  d.business.items = [car("A1", "North"), car("A2", "South"), car("S1", "East", "Sold")];
  validate(d.business);
  d.schedule = {
    ...cal.defaults,
    enabled: true,
    duration: 30,
    buffer: 15,
    travel: 0,
    notice: 1,
    horizon: 12,
    limit: 8,
    staff: ["Advisor A", "Advisor B"],
  };
  d.hooks = [...x.bookingTopics];
  const chat = (peer) =>
    x.inbound(d, { account: d.account, peer, key: peer, text: "Hello", at: Date.now() - 1 });
  const c = chat("buyer"),
    other = chat("other"),
    io = { save() {} };
  const times = (opts = {}) => cal.slots(d, now, [], opts);
  const [slot, second] = times();
  const reserve = async (opts = {}, who = c, time = slot) =>
    (await x.scheduleSeries(d, who, time, { ...drive, ...opts }, io, now))[0];
  return { d, c, other, io, times, slot, second, reserve };
}

for (const outcome of ["noshow", "completed"]) {
  test(`free drive: verified through ${outcome}, without inventing a deposit`, async () => {
    const { d, c, reserve } = setup();
    if (outcome === "completed") d.schedule = cal.settings({ ...d.schedule, deposit: 0 });
    const b = await reserve();
    assert.equal(b.sync, "Verified");
    assert.deepEqual([b.vehicleRef, b.unit, b.branch], ["A1", "A1", "North"]);
    assert.deepEqual([b.deposit, b.funding], [0, []]);
    assert.equal(c.sales?.length || 0, 0);
    assert.equal(c.invoices?.length || 0, 0);
    assert.match(cal.ics(b), /BEGIN:VEVENT/);
    x.calendarTick(d, b.start - minute);
    x.calendarTick(d, b.start - minute);
    assert.throws(() => x.finishVisit(d, c, b, outcome, now));
    x.finishVisit(d, c, b, outcome, b.end);
    assert.equal(b.done, outcome);
    assert.throws(() => x.finishVisit(d, c, b, "completed", b.end + 1));
    assert.deepEqual(
      d.events.map((e) => e.topic),
      ["booking.confirmed", "appointment.approaching", "appointment." + outcome],
    );
  });
}

test("same demo is exclusive across advisors, including the buffer; another unit is independent", async () => {
  const { d, c, other, times, slot, second, reserve } = setup();
  const b = await reserve();
  assert.equal(second.start, slot.start);
  assert.notEqual(second.staff, slot.staff);
  await assert.rejects(reserve({}, other, second), /unavailable|busy/);
  const turnaround = times().find((s) => s.start === b.end && s.staff === second.staff);
  assert.ok(turnaround);
  await assert.rejects(reserve({}, other, turnaround), /unavailable|busy/);
  assert.ok(
    times({ vehicleRef: "A1" }).every((s) => s.start >= b.end + d.schedule.buffer * minute),
  );
  await assert.rejects(reserve({ vehicleRef: "A2" }, c, second), /reserved/);
  const independent = await reserve({ vehicleRef: "A2" }, other, second);
  assert.equal(independent.unit, "A2");
});

test("hold pins the unit and branch until conversion or exact expiry", async () => {
  const { d, c, other, io, times, second, reserve } = setup();
  const [choice] = times({ vehicleRef: "A1" });
  assert.equal(choice.branch, "North");
  const h = await x.holdTime(d, c, choice, io, now);
  assert.equal(h.unit, "A1");
  await assert.rejects(x.holdTime(d, other, { ...second, vehicleRef: "A1" }, io, now), /busy/);
  await assert.rejects(reserve({}, other, second), /unavailable|busy/);
  await assert.rejects(reserve({ hold: h.id, vehicleRef: "A2" }));
  await assert.rejects(reserve({ hold: h.id }, other));
  d.business.items[0].area = "South";
  await assert.rejects(reserve({ hold: h.id }), /branch/);
  d.business.items[0].area = "North";
  assert.ok(!h.closed);
  await reserve({ hold: h.id });
  assert.equal(h.closed, "converted");
  await assert.rejects(reserve({ hold: h.id }));
  const next = await x.holdTime(d, other, times({ vehicleRef: "A1" })[0], io, now);
  assert.equal(cal.expire(d, next.expires - 1).length, 0);
  cal.expire(d, next.expires);
  assert.equal(next.closed, "expired");
  assert.ok(times({ vehicleRef: "A1" }).some((s) => s.start === next.start));
});

test("paid drives require selection, valid stock, owner approval and real credit", async () => {
  const { d, c, reserve, slot, io } = setup();
  await assert.rejects(reserve({ fee: 10000 }), /deposit/);
  x.pay(d, c, 2000, "demo-payment", true);
  for (const bad of [
    { vehicleRef: undefined },
    { vehicleRef: "gone" },
    { vehicleRef: "S1" },
    { unit: "alias" },
    { branch: "South" },
    { approved: false },
    { meet: true },
  ])
    await assert.rejects(reserve({ fee: 10000, ...bad }));
  await assert.rejects(x.holdTime(d, c, slot, io, now));
  await assert.rejects(reserve({ approved: false }));
  assert.equal(c.bookings?.length || 0, 0);
  d.schedule.deposit = 0;
  await assert.rejects(reserve({ fee: 10000 }), /deposit/);
  d.schedule.deposit = 20;
  const b = await reserve({ fee: 10000 });
  assert.equal(b.unit, "A1");
  assert.equal(b.deposit, 2000);
  assert.deepEqual(b.funding, [{ payment: c.sales[0].id, cents: 2000 }]);
  assert.equal(d.events.filter((e) => e.topic === "deposit.received").length, 1);
});

test("regular paid appointments remain independent of demo stock; non-dealers cannot book free", async () => {
  for (const kind of ["Car sales", "General"]) {
    const { d, c, reserve } = setup();
    d.business.kind = kind;
    const visit = { service: "Finance consultation", vehicleRef: undefined };
    await assert.rejects(reserve(visit));
    if (kind === "General") await assert.rejects(reserve());
    x.pay(d, c, 2000, "real-credit", true);
    const b = await reserve({ ...visit, fee: 10000 });
    assert.equal(b.sync, "Verified");
    assert.equal(b.unit, undefined);
    assert.equal(b.deposit, 2000);
  }
});

test("manual approved demo only verifies an available, enabled local calendar slot", async () => {
  const { d, c, other, slot, second, io } = setup();
  const manual = (changes = {}, start = slot.start) =>
    x.book(d, c, start, 30, true, now, {
      service: drive.service,
      authorized: true,
      exception: "Dealer approval",
      vehicleRef: "A1",
      staff: slot.staff,
      ...changes,
    });
  assert.throws(() => manual({ authorized: false }));
  assert.throws(() => manual({ vehicleRef: undefined }));
  assert.throws(() => manual({ vehicleRef: "S1" }));
  assert.throws(() => manual({}, now + minute));
  d.schedule.enabled = false;
  assert.throws(() => manual());
  d.schedule.enabled = true;
  d.schedule.sources = ["google:demo"];
  assert.throws(() => manual());
  d.schedule.sources = [];
  const h = await x.holdTime(d, other, { ...second, vehicleRef: "A1" }, io, now);
  assert.throws(() => manual());
  cal.expire(d, h.expires);
  d.schedule.staff = [slot.staff];
  const b = manual({ staff: undefined });
  assert.equal(b.sync, "Verified");
  assert.equal(b.unit, "A1");
  assert.equal(b.staff, slot.staff);
  assert.throws(() => x.cancel(d, c, b.id, true));
  x.finishVisit(d, c, b, "completed", b.end);
  assert.equal(b.done, "completed");
});

test("moves bind to original demo, respect other advisors' holds and release only on verified cancel", async () => {
  const { d, c, other, times, reserve, io } = setup();
  const b = await reserve(),
    original = b.start;
  const [to, simultaneous] = times({ vehicleRef: b.vehicleRef });
  const move = (slot, approved = true) => x.changeTime(d, c, b, slot, approved, io, now);
  await assert.rejects(move(to, false));
  await assert.rejects(move({ ...to, vehicleRef: "A2", unit: "A2", branch: "South" }));
  const h = await x.holdTime(d, other, simultaneous, io, now);
  const plain = { start: to.start, end: to.end, staff: to.staff };
  await assert.rejects(move(plain));
  cal.expire(d, h.expires);
  d.business.items[0].status = "Sold";
  await assert.rejects(move(plain));
  assert.equal(b.start, original);
  d.business.items[0].status = "Available";
  await move(plain);
  assert.equal(b.start, to.start);
  assert.equal(b.previous[0].start, original);
  assert.equal(b.unit, "A1");
  assert.ok(!times({ vehicleRef: "A1" }).some((s) => s.start === to.start));
  await assert.rejects(x.cancelTime(d, other, b, true, io));
  await x.cancelTime(d, c, b, true, io);
  await assert.rejects(x.cancelTime(d, c, b, true, io));
  assert.ok(times({ vehicleRef: "A1" }).some((s) => s.start === to.start));
});

test("stock and customer state are rechecked after async calendar reads, before writing", async () => {
  const { d, c, io, reserve, times, slot } = setup();
  const source = "google:demo";
  d.schedule.sources = [source];
  io.rpc = async () => ({ busy: [{ ...slot, source }] });
  await assert.rejects(reserve(), /unavailable/);
  io.rpc = async () => {
    d.business.items[0].status = "Sold";
    return { busy: [] };
  };
  await assert.rejects(reserve(), /available catalogue/);
  assert.equal(c.bookings?.length || 0, 0);
  d.business.items[0].status = "Available";
  io.rpc = async () => ({ busy: [] });
  const b = await reserve();
  const target = times({ vehicleRef: "A1" })[0];
  for (const mutate of [
    () => c.rev++,
    () => x.bump(d),
    () => {
      b.done = "noshow";
    },
    () => {
      d.business.items[0].status = "Sold";
    },
  ]) {
    io.rpc = async () => {
      mutate();
      return { busy: [] };
    };
    await assert.rejects(x.changeTime(d, c, b, target, true, io, now));
    assert.equal(b.start, slot.start);
    delete b.done;
  }
});

test("unverified insert keeps the demo locked; no blind retry or false confirmation", async () => {
  const { d, c, other, io, second, reserve } = setup();
  d.schedule.sources = [(d.schedule.destination = "google:demo")];
  let writes = 0;
  io.rpc = async (req) => {
    if (req.operation === "busy") return { busy: [] };
    writes++;
    throw Error("offline");
  };
  await assert.rejects(reserve(), /offline/);
  await assert.rejects(reserve({}, other, second), /unavailable/);
  assert.equal(writes, 1);
  assert.equal(c.bookings[0].sync, "Check calendar");
  assert.ok(!d.events.some((e) => e.topic === "booking.confirmed"));
});

test("stock changing during provider write keeps the pending demo blocked for reconciliation", async () => {
  const { d, c, io, reserve, times } = setup();
  d.schedule.sources = [(d.schedule.destination = "google:demo")];
  io.rpc = async (req) => {
    if (req.operation === "busy") return { busy: [] };
    d.business.items[0].status = "Sold";
    return { verified: true, key: req.key };
  };
  await assert.rejects(reserve());
  const b = c.bookings[0];
  assert.equal(b.sync, "Check calendar");
  assert.ok(!d.events.some((e) => e.topic === "booking.confirmed"));
  d.business.items[0].status = "Available";
  assert.ok(!times({ vehicleRef: "A1" }).some((s) => s.start === b.start));
});

test("a stale move must not commit or free either slot if the provider already acted", async () => {
  const { d, c, io, reserve, slot, times } = setup();
  d.schedule.sources = [(d.schedule.destination = "google:demo")];
  io.rpc = async (req) => {
    if (req.operation === "busy") return { busy: [] };
    if (req.operation === "move") c.rev++;
    return { verified: true, key: req.key };
  };
  const b = await reserve(),
    next = times({ vehicleRef: "A1" })[0];
  await assert.rejects(x.changeTime(d, c, b, next, true, io, now));
  assert.equal(b.start, slot.start);
  assert.equal(b.sync, "Check calendar");
  assert.ok(!times({ vehicleRef: "A1" }).some((s) => [slot.start, next.start].includes(s.start)));
});

test("approval cannot consume an altered or removed hold after a calendar read", async () => {
  for (const change of [
    (c, h) => {
      h.unit = "A2";
    },
    (c) => {
      c.holds = [];
    },
    (c, h) => {
      h.staff = "Advisor B";
    },
  ]) {
    const { d, c, io, times, reserve } = setup();
    const h = await x.holdTime(d, c, times({ vehicleRef: "A1" })[0], io, now);
    d.schedule.sources = ["google:demo"];
    io.rpc = async () => {
      change(c, h);
      return { busy: [] };
    };
    await assert.rejects(reserve({ hold: h.id }));
    assert.ok(!h.closed);
    assert.equal(c.bookings?.length || 0, 0);
  }
});

test("held dealer consultations retain paid credit checks and don't occupy a vehicle", async () => {
  const { d, c, io, slot, second, times, reserve } = setup();
  const h = await x.holdTime(d, c, { ...slot, appointment: true }, io, now);
  const terms = { vehicleRef: undefined, service: "Trade-in valuation", fee: 10000, hold: h.id };
  await assert.rejects(reserve(terms), /deposit/);
  assert.ok(!h.closed);
  x.pay(d, c, 2000, "credit-valuation", true);
  const b = await reserve(terms);
  assert.equal(b.sync, "Verified");
  assert.equal(b.vehicleRef, undefined);
  assert.ok(
    times({ vehicleRef: "A1" }).some((s) => s.start === second.start && s.staff === second.staff),
  );
});
