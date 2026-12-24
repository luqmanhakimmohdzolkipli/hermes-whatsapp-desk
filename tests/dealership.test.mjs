import test from "node:test";
import assert from "node:assert/strict";
import * as x from "../src/desk.mjs";
import { phase } from "../src/dealership.mjs";
function sample() {
  const d = x.desk("sample"),
    now = Date.now();
  d.business = {
    kind: "Car sales",
    items: [
      {
        ref: "BLUE",
        title: "Blue SUV",
        area: "West",
        price: "80000",
        offer: "Sale",
        status: "Available",
      },
    ],
  };
  let key = 0;
  const receive = (peer = "buyer") =>
    x.inbound(d, {
      account: d.account,
      peer,
      key: String(++key),
      at: now - 1000 + key,
      text: "Tell me about the SUV",
    });
  const c = receive();
  c.owner = "Advisor A";
  c.access = { level: "Regular" };
  return { d, c, now, receive };
}
for (const outcome of ["completed", "noshow"])
  test("Advisor task: " + outcome, () => {
    const { d, c, now, receive } = sample();
    const b = { id: "booking", vehicleRef: "BLUE", sync: "Verified", end: now };
    c.bookings = [b];
    x.finishVisit(d, c, b, outcome, now);
    const tasks = x.due(d, Infinity);
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].owner, c.owner);
    assert.equal(tasks[0].booking, b.id);
    assert.match(tasks[0].text, outcome === "noshow" ? /reschedule/i : /interest/i);
    assert.equal(d.actions.length, 0);
    receive();
    assert.equal(x.due(d, Infinity).length, 0);
  });
test("Duplicate reminders collapse only within one buyer and turn", () => {
  const { d, c, now, receive } = sample();
  const t = now + 3600000;
  for (const k of [c, c, receive("other")]) x.remind(d, k, "Call back", t);
  assert.equal(x.due(d, t).length, 2);
  x.consent(c, false, "withdrawn");
  assert.equal(x.due(d, t).length, 1);
});
test("Dealer follow-up: current agent suggestion becomes a private reminder, never an outgoing action", () => {
  const { d, c, now } = sample();
  c.coach = { key: c.trigger, follow: { at: now + 3600000, reason: "Buyer requested a callback" } };
  x.queueCallback(d, c);
  assert.equal(x.due(d, Infinity).length, 1);
  assert.equal(d.actions.length, 0);
  assert(!c.coach.follow);
});
test("No auto task for generic, stale, past or paused AI choices", () => {
  for (const mode of ["generic", "stale", "past", "paused", "suppressed"]) {
    const { d, c, now } = sample();
    c.coach = { key: c.trigger, follow: { at: now + 3600000, reason: "Return call" } };
    if (mode === "generic") d.business.kind = "Retail";
    if (mode === "stale") c.coach.key = "older";
    if (mode === "past") c.coach.follow.at = now - 1;
    if (mode === "paused") c.hold = true;
    if (mode === "suppressed") c.suppressed = true;
    x.queueCallback(d, c);
    assert.equal(d.tasks.length, 0);
  }
});
function lead(finance = false, trade = false) {
  const s = sample(),
    { d, c } = s;
  const doIt = (action, payload = {}) =>
    x.dealerAction(d, c, action, { checked: true, ...payload });
  doIt("quote", {
    ref: "BLUE",
    amount: "80000",
    method: finance ? "Finance" : "Cash",
    trade,
    owner: "Sam",
  });
  return { ...s, doIt };
}
function order() {
  const s = lead();
  s.doIt("order", { unit: "STOCK-A" });
  const { d, c } = s;
  const pay = (amount, key) => x.pay(d, c, amount, key, true, c.deal.invoice);
  return { ...s, pay };
}
function verified(s) {
  for (const row of s.c.deal.docs) {
    s.doIt("document", { id: row.id, status: "Received" });
    s.doIt("document", { id: row.id, status: "Verified" });
  }
}
function application() {
  const s = lead(true);
  verified(s);
  s.doIt("consent", { lender: "Lender A", proof: "OK-1" });
  s.doIt("submit", { proof: "APP-1" });
  return s;
}
test("No deal: booking credit cannot be counted as sale", () => {
  const { c, d } = sample();
  x.pay(d, c, 2000, "drive", true);
  assert.throws(() => x.stage(c, "Won"));
});
test("Generic businesses retain existing Won behaviour", () => {
  const { d, receive } = sample();
  d.business.kind = "Retail";
  const c = receive("store");
  x.pay(d, c, 2000, "sale", true);
  x.stage(c, "Won");
  assert.equal(c.stage, "Won");
});
test("Only approved discounts and active stock; rejection leaves no partial deal", () => {
  const { d, c } = sample();
  const q = { ref: "BLUE", method: "Cash", amount: "75000", checked: true, owner: "Sam" };
  assert.throws(() => x.dealerAction(d, c, "quote", q));
  assert(!c.deal);
  d.business.items[0].status = "Sold";
  assert.throws(() => x.dealerAction(d, c, "quote", { ...q, proof: "AUTH-5" }));
  assert(!c.deal);
});
for (const offer of ["Rent", "Rental", undefined]) {
  test(`Retail quote rejects ${offer ?? "missing"} offer`, () => {
    const { d, c } = sample();
    const it = d.business.items[0];
    if (offer) it.offer = offer;
    else delete it.offer;
    const q = { ref: it.ref, amount: it.price, method: "Cash", owner: "Sam", checked: true };
    assert.throws(() => x.dealerAction(d, c, "quote", q));
    assert(!c.deal);
  });
  test(`Retail order rejects a matching legacy quote with ${offer ?? "missing"} offer`, () => {
    const { d, c, doIt } = lead();
    const it = d.business.items[0];
    if (offer) it.offer = offer;
    else delete it.offer;
    c.deal.snapshot = JSON.stringify([it.ref, it.title, it.area, it.price, it.offer, it.attrs]);
    assert.throws(() => doIt("order", { unit: "STOCK-A" }));
    assert(!c.invoices?.length);
    assert(!c.deal.unit);
  });
}
test("Trade-in must be checked before order, cancellation does not invent refund", () => {
  const { doIt, c } = lead(false, true);
  assert.throws(() => doIt("order", { unit: "RETAIL-2" }));
  doIt("appraisal", { proof: "VAL-2" });
  doIt("order", { unit: "RETAIL-2" });
  assert.equal(c.deal.unit, "RETAIL-2");
  assert.throws(() => doIt("cancel"));
});
test("One retail unit per order, including other advisors and duplicate clicks", () => {
  const { d, c, receive, doIt } = order();
  assert.throws(() => doIt("order", { unit: "STOCK-B" }));
  assert.equal(c.invoices.length, 1);
  const other = receive("buyer2");
  x.dealerAction(d, other, "quote", {
    checked: true,
    method: "Cash",
    owner: "Chris",
    amount: "80000",
    ref: "BLUE",
  });
  assert.throws(() => x.dealerAction(d, other, "order", { checked: true, unit: "stock-a" }));
  assert(!other.invoices?.length);
});
test("Unrelated credit, partial payment and unallocated receipt cannot close", () => {
  const { doIt, c, d } = lead();
  x.pay(d, c, 50000, "drive", true);
  doIt("order", { unit: "A" });
  assert.equal(c.invoices[0].balance, 8000000);
  x.pay(d, c, 1, "small", true, c.deal.invoice);
  x.pay(d, c, 8000000, "unallocated", true);
  assert.throws(() => x.applyCredit(c, c.deal.invoice));
  assert.throws(() => x.stage(c, "Won"));
  assert.throws(() => doIt("settle"));
  assert.throws(() => doIt("register", { proof: "REG-1" }));
});
test("Reversal reopens won deal and retains handover history", () => {
  const { doIt, c, pay } = order();
  let p = pay(8000000, "car");
  doIt("settle");
  assert.equal(c.stage, "Won");
  doIt("register", { proof: "REG-2" });
  doIt("deliver", { proof: "DEL-2", collector: "Buyer" });
  x.reversePayment(c, p.id, "Returned", true);
  assert.equal(c.stage, "Awaiting payment");
  assert(c.deal.delivery);
  assert(c.deal.review);
  assert.throws(() => x.stage(c, "Won"));
});
test("Expired document blocks submission; rejected bank cannot reuse consent", () => {
  const s = lead(true),
    { doIt, c } = s;
  verified(s);
  const id = c.deal.docs[0].id;
  doIt("document", { id, status: "Expired" });
  doIt("consent", { lender: "Bank X", proof: "C-2" });
  assert.throws(() => doIt("submit", { proof: "FILE-2" }));
  doIt("document", { id, status: "Received" });
  doIt("document", { id, status: "Verified" });
  doIt("submit", { proof: "FILE-2" });
  doIt("reject", { proof: "DEC-3" });
  assert.throws(() => doIt("submit", { proof: "FILE-3" }));
  assert.throws(() => doIt("order", { unit: "S" }));
  doIt("consent", { lender: "Bank Y", proof: "C-3" });
  assert.equal(c.deal.applications.length, 2);
});
test("Withdrawal locks approval, no file sharing or leakage into agent input", () => {
  const { doIt, c, d } = application();
  doIt("withdraw");
  assert.throws(() => doIt("approve", { proof: "YES-1" }));
  assert.throws(() => doIt("order", { unit: "A" }));
  assert(!JSON.stringify(x.context(d, c, Date.now())).match(/Lender A|APP-1|OK-1/));
  assert.equal(d.actions.length, 0);
  assert.equal(d.assets.length, 0);
});
test("Finance: explicit consent, submission, decision, registration, delegated pickup and aftercare", () => {
  const { doIt, c, d } = application();
  assert.throws(() => doIt("approve", { checked: false, proof: "DEC-5" }));
  doIt("approve", { proof: "DEC-5" });
  doIt("order", { unit: "RETAIL-5" });
  x.pay(d, c, 8000000, "cleared", true, c.deal.invoice);
  doIt("settle");
  assert.throws(() => doIt("deliver", { collector: "Buyer", proof: "SIGN-5" }));
  doIt("register", { proof: "REG-5" });
  assert.throws(() => doIt("deliver", { collector: "Representative", proof: "SIGN-5" }));
  doIt("deliver", { proof: "SIGN-5", collector: "Representative", authority: "AUTH-5" });
  assert.throws(() => doIt("deliver", { proof: "REPEAT", collector: "Buyer" }));
  doIt("ticket", { category: "Service" });
  assert.equal(c.deal.ticket.status, "Open");
  doIt("resolve");
  assert.equal(c.deal.ticket.status, "Closed");
  assert.equal(d.actions.length, 0);
});
test("No loss or stage shortcut on open orders; cleared cancellation releases only an unpaid unit", () => {
  const { doIt, c, pay } = order();
  assert.throws(() => x.stage(c, "Lost", "customer changed mind"));
  const p = pay(10000, "booking");
  assert.throws(() => doIt("cancel", { proof: "VOID-1" }));
  x.reversePayment(c, p.id, "Refund verified", true);
  doIt("cancel", { proof: "VOID-2" });
  assert.equal(c.stage, "Lost");
  assert(!x.ledger(c).invoices.some((b) => b.balance > 0));
});
test("Only current buyer; changed stock and stale approvals stop the order", () => {
  const { d, c, doIt } = lead();
  assert.throws(() => x.dealerAction(d, structuredClone(c), "order", { checked: true, unit: "A" }));
  d.business.items[0].price = "90000";
  assert.throws(() => doIt("order", { unit: "A" }));
  assert(!c.invoices?.length);
});
test("A new buyer message invalidates old permission until manually reviewed", () => {
  const { doIt, receive, c } = application();
  receive();
  assert.throws(() => doIt("approve", { proof: "BANK-1" }));
  doIt("withdraw");
  assert.equal(c.deal.applications[0].status, "Withdrawn");
});
test("Verified zero-paid cancellation closes the reversed order's review before requoting", () => {
  const { doIt, pay, c } = order();
  const p = pay(8000000, "cleared");
  doIt("settle");
  x.reversePayment(c, p.id, "Bank return", true);
  assert.equal(phase(c), "Payment review");
  const history = structuredClone(c.deal.history);
  assert.throws(() => doIt("cancel", { checked: false, proof: "VOID-A" }));
  assert(c.deal.review);
  doIt("cancel", { proof: "VOID-A" });
  doIt("quote", { ref: "BLUE", owner: "Sam", method: "Cash", amount: "80000" });
  assert.equal(phase(c), "Purchase decision");
  const old = c.pastDeals[0];
  assert(old.cancelled && !old.review);
  assert.deepEqual(old.history.slice(0, -1), history);
  assert.equal(old.history.at(-1).proof, "VOID-A");
});
test("Reversing a delivered prior order flags it, not the new quote", () => {
  const { doIt, pay, c } = order();
  const p = pay(8000000, "cleared");
  doIt("settle");
  doIt("register", { proof: "REG-A" });
  doIt("deliver", { collector: "Buyer", proof: "SIGN-A" });
  doIt("quote", { ref: "BLUE", owner: "Sam", method: "Cash", amount: "80000" });
  x.reversePayment(c, p.id, "Bank return", true);
  assert(c.pastDeals[0].review);
  assert.equal(c.stage, "Quotation");
  doIt("cancel", { proof: "VOID-B" });
  assert(c.pastDeals[0].review);
  assert.equal(phase(c), "Payment review");
});
test("Fresh staff acknowledgement required after a changed customer turn", () => {
  const { doIt, receive, c } = lead();
  const rev = c.rev;
  receive();
  assert.throws(() => doIt("order", { rev, unit: "S1" }));
  assert(!c.invoices?.length);
});
test("A different customer cannot inherit a deal on disk; no access to staff proofs in model input", () => {
  const { d, c, receive } = application();
  receive("other");
  const map = new Map(),
    store = { get: (k, f) => map.get(k) ?? f, set: (k, v) => map.set(k, v) };
  x.save(store, d);
  let copy = x.load(store, d.account);
  assert.equal(copy.chats[0].deal.applications[0].status, "Submitted");
  assert(!copy.chats[1].deal);
  assert(!JSON.stringify(x.context(d, c, Date.now())).includes("APP-1"));
});
test("Saving deal changes clears an old draft and invalidates its revision", () => {
  const { c, doIt } = lead();
  c.draft = { text: "old" };
  const rev = c.rev;
  doIt("order", { unit: "B1" });
  assert(c.rev > rev);
  assert(!c.draft);
});
test("A delivery after a change of buyer is never implicit", () => {
  const { doIt, pay, c, receive } = order();
  pay(8000000, "car");
  doIt("settle");
  doIt("register", { proof: "REG-1" });
  const rev = c.rev;
  receive();
  assert.throws(() => doIt("deliver", { collector: "Buyer", proof: "SIGN-3", rev }));
  assert(!c.deal.delivery);
});

import * as calendar from "../src/schedule.mjs";
test("Before sending a slot, verify its actual demo car again", async () => {
  const { d, c, now } = sample();
  d.schedule = {
    ...calendar.defaults,
    enabled: true,
    notice: 0,
    duration: 30,
    days: [1, 2, 3, 4, 5, 6, 0],
    staff: ["A", "B"],
  };
  const slot = calendar.slots(d, now, [], { vehicleRef: "BLUE", visit: true })[0];
  c.slotOffer = {
    key: c.trigger,
    vehicleRef: "BLUE",
    minutes: 30,
    checked: now,
    times: [slot.time],
  };
  await x.checkOffer(d, c, null, now);
  d.business.items[0].status = "Sold";
  await assert.rejects(x.checkOffer(d, c, null, now));
});
test("Callback date is interpreted in the showroom timezone, not host time", () => {
  const now = Date.UTC(2026, 11, 24, 2);
  assert.equal(
    x.callbackTime("2026-12-28 15:30", "Asia/Kuala_Lumpur", now),
    Date.UTC(2026, 11, 28, 7, 30),
  );
  assert.equal(x.callbackTime("2026-12-22 15:30", "Asia/Kuala_Lumpur", now), null);
  assert.equal(x.callbackTime("2026-11-01 01:30", "America/New_York", Date.UTC(2026, 9, 29)), null);
});
test("AI callback with clear permission writes one operator reminder, never a booking or message", async () => {
  const { d, c, now } = sample();
  d.mode = "Auto";
  d.business.smart = true;
  c.access.agent = "local-sales";
  const local = calendar.wall(now + 3600000, "Asia/Kuala_Lumpur");
  const draft = await x.generate(
    d,
    c,
    async (_, input) =>
      input.task === "chooseJob"
        ? { job: "Service", filters: {} }
        : {
            intent: "callback",
            review: true,
            text: "Monday noted",
            followUp: { local, reason: "Follow up on Monday" },
          },
    () => {},
    true,
  );
  assert(!draft.auto);
  assert.equal(x.due(d, Infinity).length, 1);
  assert.equal(d.actions.length, 0);
  assert(!c.bookings?.length);
});

test("Only a verified fee-free drive can disclose that specific visit has no charge", () => {
  const { c, d, now } = sample();
  c.job = "Booking";
  const visit = {
    vehicleRef: "BLUE",
    start: now + 3600000,
    end: now + 7200000,
    zone: "Asia/Kuala_Lumpur",
    sync: "Verified",
  };
  c.bookings = [
    { ...visit, freeDrive: true },
    { ...visit, freeDrive: false },
  ];
  const rows = x.context(d, c, now).bookings;
  assert.equal(rows[0].freeTestDrive, true);
  assert(!("freeTestDrive" in rows[1]));
  c.job = "Sales";
  assert.equal(x.context(d, c, now).bookings, undefined);
});
