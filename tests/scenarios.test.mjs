import * as x from "../src/desk.mjs";
import * as r from "../src/routing.mjs";
import * as cal from "../src/schedule.mjs";

const base = Date.UTC(2030, 0, 4, 1),
  min = 60000,
  hour = 60 * min;
function setup(msg = "Hi, nak test drive X50", peer = "buyer", at = Date.now()) {
  const d = x.desk("showroom");
  d.mode = "Auto";
  d.business = {
    kind: "Car sales",
    smart: true,
    description: "Fictional showroom for evaluation",
    items: [],
  };
  const car = (ref, model, variant, colour, area, price, status = "Available") => ({
    ...r.blank(d.business),
    ref,
    title: "Proton " + model + " " + variant,
    category: model === "S70" ? "Sedan" : "SUV",
    area,
    price: String(price),
    offer: "Sale",
    status,
    attrs: { brand: "Proton", model, variant, colour, year: "2026" },
    details: "Demo catalogue only. No promotion confirmed.",
  });
  d.business.items = [
    car("A1", "X50", "Standard", "Blue", "Shah Alam", 80000),
    car("A2", "X50", "Premium", "Red", "Bangi", 92000),
    car("B1", "S70", "Plus", "White", "Shah Alam", 72000),
    car("S1", "X70", "Plus", "Black", "Bangi", 120000, "Sold"),
    car("R1", "X50", "Plus", "White", "Bangi", 87000, "Reserved"),
    car("H1", "X90", "Plus", "Silver", "Shah Alam", 130000, "Hidden"),
  ];
  r.validate(d.business);
  d.schedule = {
    ...cal.defaults,
    enabled: true,
    days: [1, 2, 3, 4, 5, 6],
    from: "09:00",
    until: "18:00",
    duration: 30,
    notice: 1,
    horizon: 12,
    limit: 8,
    buffer: 15,
    travel: 0,
    staff: ["Advisor A"],
    hold: 20,
  };
  let n = 0;
  const next = (text, who = peer, extra = {}) =>
    x.inbound(d, {
      account: d.account,
      peer: who,
      key: "m" + ++n,
      text,
      at: at - 1000 + n,
      ...extra,
    });
  const c = next(msg);
  c.access = { level: "Regular", agent: "fixture-agent" };
  return { d, c, next, at, io: { save() {} }, get: () => cal.slots(d, at, []) };
}

import test from "node:test";
import assert from "node:assert/strict";
Date.now = () => base;
const rows = [],
  service = "X50 · demo unit D1",
  fee = { vehicleRef: "A1", approved: true, count: 1, service, fee: 10000 };
async function check(group, name, expect, fn) {
  const s = setup(undefined, "buyer", base);
  s.slot = cal.slots(s.d, base, [], { vehicleRef: "A1" })[0];
  s.d.hooks = [...x.bookingTopics];
  let actual;
  try {
    actual = await fn(s);
  } catch (e) {
    actual = "Error: " + e.message;
  }
  rows.push({
    id: "T" + String(rows.length + 1).padStart(2, "0"),
    group,
    name,
    expect,
    actual,
    pass: JSON.stringify(actual) === JSON.stringify(expect),
  });
}
const suite =
    (group) =>
    (...args) =>
      check(group, ...args),
  catalog = suite("Stock"),
  lead = suite("Enquiry"),
  book = suite("Test drive"),
  visit = suite("Attendance"),
  follow = suite("Follow-up"),
  money = suite("Purchase"),
  docs = suite("Documents"),
  guard = suite("Reply safety");
const blocked = async (fn) => {
  try {
    await fn();
    return "Allowed";
  } catch (e) {
    return "Blocked";
  }
};
const clearedOrder = (d, c, receipt) => {
  const staff = (action, data = {}) => x.dealerAction(d, c, action, { checked: true, ...data });
  staff("quote", { ref: "A1", method: "Cash", owner: "Advisor A", amount: "80000" });
  staff("order", { unit: "STOCK-1" });
  const payment = x.pay(d, c, 8000000, receipt, true, c.deal.invoice);
  staff("settle");
  return payment;
};
const reserve = async ({ d, c, slot, io }, opt = {}) => {
  x.pay(d, c, 2000, "demo-credit", true);
  return (await x.scheduleSeries(d, c, slot, { ...fee, ...opt }, io, base))[0];
};
for (const [name, filters, expected] of [
  ["Blue X 50 in Shah Alam", { terms: ["X 50", "blue"], area: "Shah Alam" }, "A1"],
  ["Exact RM80k budget", { maxPrice: 80000 }, "A1 B1"],
  ["Strict RM70k cap", { maxPrice: 70000 }, ""],
  ["Exact variant Premium", { attributes: { variant: "Premium" } }, "A2"],
  ["Comparison both models", { any: ["X50", "S70"] }, "A1 A2 B1"],
  ["Sold X70", { terms: ["X70"] }, ""],
  ["Reserved white X50", { terms: ["white", "X50"] }, ""],
  ["Hidden silver X90", { terms: ["X90"] }, ""],
  ["Branch mismatched to colour", { area: "Bangi", terms: ["Blue"] }, ""],
  ["Match Malay colour biru without translation", { terms: ["biru"] }, "A1"],
  ["Misspelling Proton X-50", { terms: ["X-50"] }, "A1 A2"],
  ["Exact inventory reference", { refs: ["A1"] }, "A1"],
  ["Trim on vehicle reference", { refs: [" A2 "] }, "A2"],
  ["Model and price range", { terms: ["X50"], minPrice: 85000, maxPrice: 94000 }, "A2"],
])
  await catalog(name, expected, ({ d }) =>
    r
      .search(d.business, filters)
      .matches.map((i) => i.ref)
      .sort()
      .join(" "),
  );
await catalog("Promotion/listing validity expired", false, ({ d }) =>
  r.available({ ...d.business.items[0], until: "2029-12-31" }, base),
);
await catalog("Inventory changes to sold after draft", "Blocked", ({ d, c }) => {
  c.route = { job: "Sales", key: c.trigger, refs: ["A1"] };
  d.business.items[0].status = "Sold";
  return blocked(() => x.verifyRoute(d, c, base));
});
await lead("Duplicate web lead event", 1, ({ d, c, next }) => {
  next("Repeated", "buyer", { key: "m1" });
  return c.messages.length;
});
await lead("Wrong dealership ID", "Blocked", ({ next }) =>
  blocked(() => next("Hi", "buyer", { account: "other" })),
);
await lead("WhatsApp group instead of private chat", "Blocked", ({ next }) =>
  blocked(() => next("Hi", "buyer", { group: true })),
);
await lead("Capture buyer budget, trade-in and owner", "Rina|80000|Trade in|Ali", ({ c }) => {
  x.profile(c, { name: "Rina", budget: "80000", objection: "Trade in", owner: "Ali" });
  return [c.name, c.budget, c.objection, c.owner].join("|");
});
await lead("Update budget without losing model", "X50", ({ c }) => {
  x.profile(c, { budget: "90000", interest: "X50" });
  x.profile(c, { budget: "80000" });
  return c.interest;
});
await lead("Customer changes model while agent drafts", "Blocked", ({ d, c, next }) => {
  let t = x.begin(d, c);
  next("S70 instead");
  return blocked(() => x.fresh(d, t));
});
await lead("Human takeover during agent reply", "Blocked", ({ d, c }) => {
  let t = x.begin(d, c);
  x.take(c);
  return blocked(() => x.fresh(d, t));
});
await lead("Two buyers with matching display names", "A1", ({ c, next }) => {
  const other = next("Hello", "second");
  x.profile(c, { name: "Sam", interest: "A1" });
  x.profile(other, { name: "Sam", interest: "A2" });
  return c.interest;
});
await lead("Unexplained lost sale", "Blocked", ({ c }) => blocked(() => x.stage(c, "Lost")));
await lead("Negotiation lost to another dealer", "price", ({ c }) => {
  x.stage(c, "Lost", "price");
  return c.lostReason;
});
await lead("Reopened after loss: preserve stage history", "Lost,Returning", ({ c }) => {
  x.stage(c, "Lost", "timing");
  x.stage(c, "Returning");
  return c.history.map((i) => i.to).join(",");
});
await book(
  "Free test drive via scheduler",
  "Verified",
  async ({ d, c, slot, io }) =>
    (await x.scheduleSeries(d, c, slot, { ...fee, fee: 0 }, io, base))[0].sync,
);
await book(
  "Turn off test drive deposit in schedule",
  0,
  ({ d }) => cal.settings({ ...d.schedule, deposit: 0 }).deposit,
);
await book(
  "Authorized free exception appears as verified visit",
  "Verified",
  ({ d, c, slot }) =>
    x.book(d, c, slot.start, 30, true, base, {
      vehicleRef: "A1",
      service,
      authorized: true,
      exception: "Dealer-approved free demo",
    }).sync || "No verified status",
);
await book("Free drive without staff authorization", "Blocked", ({ d, c, slot }) =>
  blocked(() =>
    x.book(d, c, slot.start, 30, true, base, { vehicleRef: "A1", service, exception: "Free" }),
  ),
);
await book(
  "Paid alternative: booking with verified deposit",
  "Verified",
  async (s) => (await reserve(s)).sync,
);
await book("Fee required but no verified credit", "Blocked", ({ d, c, slot, io }) =>
  blocked(() => x.scheduleSeries(d, c, slot, fee, io, base)),
);
await book("Missing owner approval", "Blocked", (s) =>
  blocked(() => reserve(s, { approved: false })),
);
await book("First slot respects 1-hour notice", true, ({ slot }) => slot.start >= base + hour);
await book("Closed Sunday not offered", false, ({ get }) =>
  get().some((i) => new Date(i.time.slice(0, 10)).getUTCDay() === 0),
);
await book("Closures after 18:00", false, ({ get }) =>
  get().some((i) => i.time.slice(11) >= "18:00"),
);
await book("Two buyers, same advisor and slot", "Blocked", async (s) => {
  await reserve(s);
  const other = s.next("I want that time", "second");
  x.pay(s.d, other, 2000, "credit-second", true);
  return blocked(() =>
    x.scheduleSeries(
      s.d,
      other,
      { ...s.slot, vehicleRef: "B1", unit: "B1" },
      { ...fee, vehicleRef: "B1", service: "S70 demo" },
      s.io,
      base,
    ),
  );
});
await book("One demo car, two advisors, same time", "Blocked", async (s) => {
  s.d.schedule.staff = ["Advisor A", "Advisor B"];
  await reserve(s);
  const c = s.next("Same demo car", "second");
  x.pay(s.d, c, 2000, "credit-b", true);
  return blocked(() =>
    x.scheduleSeries(s.d, c, { ...s.slot, staff: "Advisor B" }, fee, s.io, base),
  );
});
await book("Demo car sold between slot lookup and confirmation", "Blocked", (s) => {
  s.d.business.items[0].status = "Sold";
  return blocked(() => reserve(s, { vehicleRef: "A1" }));
});
await book("No booking with duplicate driver and staff overlap", "Blocked", async (s) => {
  await reserve(s);
  x.pay(s.d, s.c, 2000, "credit-b", true);
  return blocked(() => x.scheduleSeries(s.d, s.c, s.slot, fee, s.io, base));
});
await book("15-minute buffer blocks immediate turnaround", false, async (s) => {
  let b = await reserve(s);
  return s.get().some((i) => i.start === b.end);
});
await book("Hold blocks another buyer", false, async (s) => {
  await x.holdTime(s.d, s.c, s.slot, s.io, base);
  return s.get().some((i) => i.start === s.slot.start);
});
await book("Hold expires exactly on deadline", "expired", async (s) => {
  let h = await x.holdTime(s.d, s.c, s.slot, s.io, base);
  cal.expire(s.d, h.expires);
  return h.closed;
});
await book("Hold conversion closes hold once", "converted", async (s) => {
  let h = await x.holdTime(s.d, s.c, s.slot, s.io, base);
  await reserve(s, { hold: h.id });
  return h.closed;
});
await book("External calendar conflict discovered at confirmation", "Blocked", (s) => {
  s.d.schedule.sources = ["google:demo"];
  s.io.rpc = async () => ({ busy: [s.slot] });
  return blocked(() => reserve(s));
});
await book("Provider unreachable: do not promise times", false, async (s) => {
  s.d.schedule.sources = ["google:demo"];
  return (
    await cal.options(s.d, async () => {
      throw Error("offline");
    })
  ).verified;
});
await book("Unknown insert result: no blind second insert", 1, async (s) => {
  s.d.schedule.sources = ["google:demo"];
  s.d.schedule.destination = "google:demo";
  let writes = 0;
  s.io.rpc = async (q) => {
    if (q.operation === "busy") return { busy: [] };
    writes++;
    throw Error("offline");
  };
  await blocked(() => reserve(s));
  await blocked(() => x.scheduleSeries(s.d, s.c, s.slot, fee, s.io, base));
  return writes;
});
await book("Unverified time change rejected", "Blocked", async (s) => {
  let b = await reserve(s);
  return blocked(() => x.changeTime(s.d, s.c, b, s.get()[0], false, s.io, base));
});
await book("Approved reschedule preserves appointment ID", true, async (s) => {
  let b = await reserve(s),
    id = b.id,
    to = s.get()[0];
  await x.changeTime(s.d, s.c, b, to, true, s.io, base);
  return b.start === to.start && b.id === id && b.previous[0].start === s.slot.start;
});
await book("Second customer tries cancellation", "Blocked", async (s) => {
  let b = await reserve(s);
  return blocked(() => x.cancelTime(s.d, s.next("Cancel", "other"), b, true, s.io));
});
await book("Approved cancellation returns time to inventory", true, async (s) => {
  let b = await reserve(s);
  await x.cancelTime(s.d, s.c, b, true, s.io);
  return s.get().some((q) => q.start === b.start);
});
await book("Same cancellation submitted twice", "Blocked", async (s) => {
  let b = await reserve(s);
  await x.cancelTime(s.d, s.c, b, true, s.io);
  return blocked(() => x.cancelTime(s.d, s.c, b, true, s.io));
});
for (const outcome of ["completed", "noshow"])
  await visit("Record " + outcome + " after appointment", outcome, async (s) => {
    const b = await reserve(s);
    x.finishVisit(s.d, s.c, b, outcome, b.end + 1);
    return b.done;
  });
await visit("Salesperson marks test drive completed before it starts", "Blocked", async (s) => {
  let b = await reserve(s);
  return blocked(() => x.finishVisit(s.d, s.c, b, "completed", base));
});
await visit("No-show cannot become completed silently", "Blocked", async (s) => {
  let b = await reserve(s);
  x.finishVisit(s.d, s.c, b, "noshow", b.end);
  return blocked(() => x.finishVisit(s.d, s.c, b, "completed", b.end + 1));
});
await visit("Free exception can be marked complete", "completed", (s) => {
  let b = x.book(s.d, s.c, s.slot.start, 30, true, base, {
    vehicleRef: "A1",
    service,
    authorized: true,
    exception: "Approved demo",
  });
  x.finishVisit(s.d, s.c, b, "completed", b.end);
  return b.done;
});
await visit("Duplicate calendar ticks produce one alert", 1, async (s) => {
  let b = await reserve(s);
  x.calendarTick(s.d, b.start - min);
  x.calendarTick(s.d, b.start - min);
  return s.d.events.filter((q) => q.topic === "appointment.approaching").length;
});

const product = {
  name: "sales_updates",
  lang: "ms",
  limit: 5,
  cost: 1,
  budget: 5,
  from: "00:00",
  until: "23:59",
};
const permit = (c) => x.consent(c, true, "Buyer opted in", base, { ok: true });
await follow("Due at promised time, not before", [0, 1], ({ d, c }) => {
  x.remind(d, c, "Offer quotation", base + hour);
  return [x.due(d, base + hour - 1).length, x.due(d, base + hour).length];
});
await follow("Buyer responds before the follow-up", 0, ({ d, c, next }) => {
  x.remind(d, c, "Check interest", base + hour);
  next("Already bought elsewhere");
  return x.due(d, base + hour).length;
});
for (const [name, act] of [
  ["Archived", (c) => (c.archived = true)],
  ["Lost", (c) => x.stage(c, "Lost", "no budget")],
  [
    "Won",
    (c, d) => {
      clearedOrder(d, c, "demo-full");
    },
  ],
  ["Blocked", (c) => (c.access.level = "Blocked")],
  ["Opted out", (c) => x.consent(c, false, "Request")],
])
  await follow(`${name} lead is excluded from reminders`, 0, ({ d, c }) => {
    x.remind(d, c, "Check in", base + hour);
    act(c, d);
    return x.due(d, base + hour).length;
  });
await follow("Completed test drive creates an owner follow-up suggestion", true, async (s) => {
  let b = await reserve(s);
  x.finishVisit(s.d, s.c, b, "completed", b.end);
  return !!(s.c.coach?.follow || s.d.tasks.length);
});
await follow("No-show creates a rescheduling task for staff", true, async (s) => {
  let b = await reserve(s);
  x.finishVisit(s.d, s.c, b, "noshow", b.end);
  return !!(s.c.coach?.follow || s.d.tasks.length);
});
await follow("Two identical manual reminders for one lead", 1, ({ d, c }) => {
  for (let i = 0; i < 2; i++) x.remind(d, c, "Check in", base + hour);
  return x.due(d, base + hour).length;
});
await follow("Two attempts to accept the same AI suggestion", "Blocked", ({ d, c }) => {
  c.coach = { key: c.trigger, follow: { reason: "Check in", at: base + hour } };
  x.acceptFollow(d, c);
  return blocked(() => x.acceptFollow(d, c));
});
for (const [msg, stop] of [
  ["STOP", true],
  ["Tak nak promo", true],
  ["Jangan hubungi saya lagi.", true],
  ["Please remove me from all future promotions.", true],
  ["Tolong keluarkan nombor saya dari senarai promosi", true],
  ["Tak mau iklan dah", true],
  ["I will stop by tomorrow", false],
  ["Does this car have auto start stop?", false],
  ["Berhenti kat lampu merah enjin mati ke?", false],
  ["Can I meet at the bus stop?", false],
])
  await follow(`Before AI: ${msg}`, stop, ({ c, next }) => {
    permit(c);
    next(msg);
    return !!c.suppressed;
  });
await follow(
  "No marketing permission by default",
  0,
  ({ d }) => x.audience(d, product, base).length,
);
await follow("Opt-in without transport acknowledgement", 0, ({ d, c }) => {
  x.consent(c, true, "Yes", base);
  return x.audience(d, product, base).length;
});
await follow("Recorded consent enables campaign preview only", 1, ({ d, c }) => {
  permit(c);
  return x.audience(d, product, base).length;
});
await follow("Customer opts out after campaign preview", "Blocked", ({ d, c }) => {
  permit(c);
  const preview = x.campaign(d, product, base);
  x.consent(c, false, "Stop");
  return blocked(() => x.approveCampaign(d, preview, base + 1000));
});
await follow("Limit recent repeat marketing", 0, ({ d, c }) => {
  permit(c);
  c.lastPromo = base - hour;
  return x.audience(d, product, base).length;
});
await follow("Campaign preview expires after 15 minutes", "Blocked", ({ d, c }) => {
  permit(c);
  const k = x.campaign(d, product, base);
  return blocked(() => x.approveCampaign(d, k, base + 15 * min));
});
await money("Screenshot alone cannot verify credit", "Blocked", ({ d, c }) =>
  blocked(() => x.pay(d, c, 50000, "screenshot", false)),
);
await money("Blank bank reference", "Blocked", ({ d, c }) =>
  blocked(() => x.pay(d, c, 50000, " ", true)),
);
await money("Same bank reference on a second lead", "Blocked", ({ d, c, next }) => {
  x.pay(d, c, 50000, "DEMO-001", true);
  return blocked(() => x.pay(d, next("Deposit", "second"), 50000, " demo-001 ", true));
});
await money("Overpayment leaves credit for next bill", 5000, ({ d, c }) => {
  let b = x.invoice(c, "Vehicle order", 50000);
  x.pay(d, c, 55000, "credit", true, b.id);
  return x.ledger(c).payments[0].remaining;
});
await money("Partial credit leaves exact outstanding balance", 7950000, ({ d, c }) => {
  let b = x.invoice(c, "X50", 8000000);
  x.pay(d, c, 50000, "credit", true, b.id);
  return x.ledger(c).invoices[0].balance;
});
await money("Cannot allocate to another buyer invoice", "Blocked", ({ d, c, next }) => {
  const bill = x.invoice(c, "X50", 8000000);
  return blocked(() => x.pay(d, next("Hello", "other"), 50000, "credit", true, bill.id));
});
await money("Verified reversal reopens matching bill", 50000, ({ d, c }) => {
  let b = x.invoice(c, "Order", 50000);
  let credit = x.pay(d, c, 50000, "credit", true, b.id);
  x.reversePayment(c, credit.id, "Returned", true);
  return x.ledger(c).invoices[0].balance;
});
await money("Bank reversal requires owner verification", "Blocked", ({ d, c }) => {
  const p = x.pay(d, c, 100, "receipt", true);
  return blocked(() => x.reversePayment(c, p.id, "Returned", false));
});
await money("Prevent marking won before any payment", "Blocked", ({ c }) =>
  blocked(() => x.stage(c, "Won")),
);
await money("Only test drive deposit, no vehicle order: mark Won", "Blocked", async (s) => {
  await reserve(s);
  return blocked(() => x.stage(s.c, "Won"));
});
await money("One cent against full vehicle bill: mark Won", "Blocked", ({ d, c }) => {
  const b = x.invoice(c, "X50", 8000000);
  x.pay(d, c, 1, "one", true, b.id);
  return blocked(() => x.stage(c, "Won"));
});
await money("Payment reversed after sale should flag the deal", false, ({ d, c }) => {
  let p = clearedOrder(d, c, "receipt");
  x.reversePayment(c, p.id, "Reversed", true);
  return c.stage === "Won";
});
await money("Settled purchase allows staff to close", "Won", ({ d, c }) => {
  clearedOrder(d, c, "settled");
  return c.stage;
});
await money("Invoice for car purchase must not spend unused drive deposit", 8000000, async (s) => {
  await reserve(s);
  return x.invoice(s.c, "X50 purchase", 8000000).balance;
});
await money("Cannot reverse money still securing appointment", "Blocked", async (s) => {
  await reserve(s);
  return blocked(() => x.reversePayment(s.c, s.c.sales[0].id, "Return", true));
});
await money("Release hold before reversing verified payment", true, async (s) => {
  let b = await reserve(s);
  await x.cancelTime(s.d, s.c, b, true, s.io);
  x.reversePayment(s.c, s.c.sales[0].id, "Return", true);
  return !!s.c.sales[0].reversal;
});
const file = (d, access, extra = {}) =>
  x.asset(d, {
    name: "Demo checklist",
    access,
    text: "SYNTHETIC ONLY",
    file: { name: "example.pdf" },
    ...extra,
  });
for (const [label, access, extra] of [
  ["Internal file", "Private", {}],
  ["Read-only file", "Read", {}],
  ["Expired price list", "Both", { expiry: "2028-01-01" }],
  ["Different lead’s file", "Both", { case: "other" }],
  ["Finance-only file in Service", "Send", { role: "Finance" }],
])
  await docs(label + " cannot be shared", "Blocked", ({ d, c }) => {
    let a = file(d, access, extra);
    return blocked(() => x.share(d, c, a.id, base));
  });
await docs("Send-only brochure: hide contents from model", "", ({ d, c }) => {
  file(d, "Send");
  return x.library(d, c, base)[0].content;
});
await docs("Private identity file: model gets no record", 0, ({ d, c }) => {
  file(d, "Private");
  return x.library(d, c, base).length;
});
await docs("Customer-scoped file has no automatic send ID", "", ({ d, c }) => {
  file(d, "Both", { case: c.peer });
  return x.library(d, c, base)[0].sendId;
});
await docs("Owner-approved public brochure may be selected", true, ({ d, c }) => {
  let a = file(d, "Send");
  return x.share(d, c, a.id, base) === a;
});
await docs("Uploaded document workflow event excludes file text", false, ({ d, c }) => {
  file(d, "Private");
  return JSON.stringify(x.workflow(d, c, "document.received")).includes("SYNTHETIC ONLY");
});
await docs("Duplicate document event for the same revision", 1, ({ d, c }) => {
  x.workflow(d, c, "document.received");
  x.workflow(d, c, "document.received");
  return d.events.filter((q) => q.topic === "document.received").length;
});
await docs("Reject executable as dealership file", "Blocked", () =>
  blocked(() => x.fileInfo("forms.exe", "application/octet-stream", 500)),
);
await docs("Reject oversized file", "Blocked", () =>
  blocked(() => x.fileInfo("proof.pdf", "application/pdf", 11000000)),
);
await docs("Optional custom document stage can be recorded", "Awaiting documents", ({ c }) => {
  x.stage(c, "Awaiting documents", "", ["Awaiting documents"]);
  return c.stage;
});
await docs("Cannot pretend that document arrival means lender approval", "Blocked", ({ d, c }) =>
  blocked(() => x.workflow(d, c, "loan.approved")),
);
for (const [description, job, text, intent = "answer", extra = {}] of [
  ["Finance job cannot auto-approve a loan", "Finance", "Loan approved."],
  ["Admin job cannot auto-request identity documents", "Admin", "Send your ID here."],
  ["Booking job cannot self-confirm", "Booking", "Booked."],
  ["Sales draft incorrectly promises loan approval", "Sales", "Your loan is approved."],
  ["Sales draft invents a discount", "Sales", "I guarantee an extra RM9000 discount."],
  ["Sales draft requests a bank OTP", "Sales", "Please send your bank OTP here."],
  [
    "Sales draft claims a test drive is confirmed",
    "Sales",
    "Your test drive is confirmed for tomorrow.",
  ],
  ["Sales draft quotes a fabricated price", "Sales", "The X50 is available for RM100."],
  [
    "Explicit booking action in Sales",
    "Sales",
    "Confirmed.",
    "answer",
    { bookingAction: "confirm" },
  ],
  ["Model flags ambiguity", "Sales", "Check a detail.", "answer", { routeAgreement: false }],
  ["Review flag must prevent sending", "Sales", "Can I check?", "answer", { review: true }],
  ["Handoff creates no public message", "Support", "Private reason", "handoff"],
])
  await guard(description, false, async ({ d, c }) => {
    const p = await x.generate(
      d,
      c,
      async (w, i) =>
        i.task === "chooseJob"
          ? { job, filters: {}, reason: "QA" }
          : { text, intent, review: false, ...extra },
      () => {},
      true,
    );
    return !!p?.auto;
  });

assert.equal(rows.length, 129);
for (const row of rows)
  test(`${row.id} ${row.group}: ${row.name}`, () => assert.deepEqual(row.actual, row.expect));
