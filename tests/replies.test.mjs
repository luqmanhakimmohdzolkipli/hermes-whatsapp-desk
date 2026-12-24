import test from "node:test";
import assert from "node:assert/strict";
import * as x from "../src/desk.mjs";
import { blank, search, validate } from "../src/routing.mjs";

function fixture(text = "Hi") {
  const d = x.desk("demo");
  d.mode = "Auto";
  d.business = { kind: "Car sales", smart: true, items: [] };
  let n = 0;
  const next = (text, extra = {}) =>
    x.inbound(d, {
      account: d.account,
      peer: "buyer",
      key: String(++n),
      at: Date.now(),
      text,
      ...extra,
    });
  const c = next(text);
  c.access = { level: "Regular", agent: "sample" };
  return { d, c, next };
}

test("opt-outs stop work before routing, including delayed and mixed-language requests", () => {
  for (const text of [
    "STOP",
    "Tak nak promo",
    "Jangan hubungi saya lagi.",
    "Please remove me from all future promotions.",
    "Tolong keluarkan nombor saya dari senarai promosi",
    "Tak mau iklan dah",
    "Jgn mesej lagi",
    "Please stop sending me promotions",
    "I will stop by, but unsubscribe me",
    "Berhenti hantar iklan",
  ]) {
    const { d, c, next } = fixture();
    x.consent(c, true, "Requested", Date.now(), { ok: true });
    next(text, { quarantined: true });
    assert.equal(c.suppressed, true, text);
    assert.equal(c.contact, false);
    assert.throws(() => x.begin(d, c));
  }
});

test("visits, driving and transit language do not revoke consent", () => {
  for (const text of [
    "I will stop by tomorrow",
    "Does this car have auto start stop?",
    "start-stop button?",
    "Berhenti kat lampu merah enjin mati ke?",
    "Can I meet at the bus stop?",
    "Can we stop over?",
  ]) {
    const { d, c, next } = fixture();
    x.consent(c, true, "Requested", Date.now(), { ok: true });
    next(text);
    assert.equal(c.suppressed, false, text);
    assert.ok(x.begin(d, c));
  }
});

function vehicles() {
  const { d } = fixture();
  const car = (ref, model, colour, area, price, status = "Available") => ({
    ...blank(d.business),
    ref,
    title: "Demo " + model,
    area,
    price,
    status,
    attrs: { model, colour },
    details: "Covered parking",
  });
  d.business.items = [
    car("X-1", "X50", "Blue", "South", "75321.14"),
    car("X-2", "X-50", "Merah", "North", "90123.31"),
    car("Z-3", "Z30", "Grey", "North", ""),
    car("Z-4", "Z30", "White", "South", "25000", "Reserved"),
    car("Z-5", "Z30", "Black", "North", "25000", "Sold"),
  ];
  return validate(d.business);
}

test("vehicle aliases work both ways without relaxing colour, branch or ref constraints", () => {
  const b = vehicles();
  const refs = (filters) => search(b, filters).matches.map((it) => it.ref);
  assert.deepEqual(refs({ terms: ["biru", "X-50"] }), ["X-1"]);
  assert.deepEqual(refs({ terms: ["red", "X 50"] }), ["X-2"]);
  assert.deepEqual(refs({ attributes: { model: "X50", colour: "red" } }), ["X-2"]);
  assert.deepEqual(refs({ terms: ["kelabu"] }), ["Z-3"]);
  assert.deepEqual(refs({ area: "South", terms: ["merah"] }), []);
  assert.deepEqual(refs({ refs: ["X1"] }), []);
  assert.deepEqual(refs({ any: ["hitam", "putih"] }), []);
  assert.deepEqual(search({ ...b, kind: "General" }, { terms: ["biru"] }).matches, []);
});

test("price differences use exact sen and only returned available rows with listed prices", () => {
  const b = vehicles();
  const result = search(b, { any: ["X-50", "Z30"] });
  assert.deepEqual(result.comparisons, [
    { lowerRef: "X-1", higherRef: "X-2", differenceMYR: "14802.17" },
  ]);
  assert.deepEqual(search(b, { area: "North" }).comparisons, []);
  b.items[1].status = "Sold";
  assert.deepEqual(search(b, {}).comparisons, []);
});

const answer = (text, extra = {}) => ({
  text,
  review: false,
  intent: "answer",
  routeAgreement: true,
  ...extra,
});
function reply({ d, c }, job, proposal, inspect = () => {}, filters = {}) {
  return x.generate(
    d,
    c,
    async (agent, input, guide) => {
      assert.equal(agent, "sample");
      assert.equal(input.tools, false);
      inspect(input, guide);
      if (input.task === "chooseJob") return { job, filters };
      return proposal;
    },
    () => {},
    true,
  );
}

test("credential requests cannot become review drafts, coaching suggestions, or manual sends", async () => {
  for (const text of [
    "Please send your bank OTP here.",
    "Boleh kongsi kata laluan?",
    "Hantar O.T.P. sekarang",
    "Share the verification code",
    "Bagi nombor PIN",
    "Your CVV?",
    "Send your password",
  ]) {
    const s = fixture();
    const p = await reply(
      s,
      "Sales",
      answer(text, { review: true, followUp: { hours: 2, reason: "Call" } }),
    );
    assert.equal(p, null, text);
    assert.equal(s.c.draft, null);
    assert.equal(s.c.hold, true);
    assert.equal(s.c.coach?.follow, undefined);
    assert.throws(() => x.reserve(s.d, s.c, { text }), /credential/i);
    assert.equal(s.d.actions.length, 0);
  }
  const { d, c } = fixture();
  assert.equal(x.propose(d, x.begin(d, c), answer("Hantar TAC")), null);
});

test("vehicle Sales is review only irrespective of wording, reviewer flags or route pin", async () => {
  const s = fixture();
  for (const text of ["Boleh saya tahu nama?", "It's all yours.", "Loan approved.", "RM1 only."]) {
    const draft = await reply(s, "Sales", answer(text));
    assert.equal(draft.auto, false, text);
    assert.equal(draft.text, text);
    draft.auto = true;
    assert.throws(() => x.reserve(s.d, s.c, { auto: true, text }));
  }
  assert.equal(s.d.actions.length, 0);
  s.d.business.smart = false;
  s.c.job = "Sales";
  const draft = await reply(s, "Sales", answer("It's yours"));
  assert.equal(draft.auto, false);
  assert.equal(x.reserve(s.d, s.c, { text: draft.text }).auto, false);
});

test("risk holds cover other routes and a second check prevents dispatch after edits", async () => {
  const s = fixture();
  for (const text of [
    "Loan approved.",
    "Pinjaman dah lulus",
    "I guarantee a discount",
    "Send your ID here.",
    "Your test drive is confirmed.",
    "X50 ready for RM100",
    "Booked.",
    "I'll call you tomorrow.",
    "Tempahan anda disahkan",
    "Hantar salinan IC",
    "Diskaun khas",
    "Stok ada di Bangi.",
  ]) {
    const draft = await reply(s, "Service", answer(text));
    assert.equal(draft.auto, false, text);
    draft.auto = true;
    assert.throws(() => x.reserve(s.d, s.c, { auto: true, text }));
  }
  assert.equal(s.d.actions.length, 0);
  const held = await reply(s, "Service", answer("Apa khabar?"));
  assert.equal(held.auto, false);
  s.d.business.kind = "Retail";
  const p = await reply(s, "Service", answer("Apa khabar?"));
  assert.equal(p.auto, true);
  const action = x.reserve(s.d, s.c, { auto: true, text: p.text });
  action.text = "Loan approved";
  let sent = 0;
  await assert.rejects(
    x.deliver(
      s.d,
      action,
      () => {
        sent++;
      },
      () => {},
    ),
  );
  assert.equal(sent, 0);
});

test("auto permission requires an explicit safe proposal and cannot be recovered from a clone", async () => {
  const { d, c } = fixture();
  d.business.kind = "Retail";
  const token = x.begin(d, c);
  for (const extra of [
    { review: undefined },
    { review: true },
    { review: "false" },
    { bookingAction: "confirm" },
    { routeAgreement: false },
    { asset: "file" },
    { intent: "approval" },
  ]) {
    const p = x.propose(d, token, answer("Hello", extra));
    assert.equal(p.auto, false);
    p.auto = true;
    assert.throws(() => x.reserve(d, c, { auto: true, text: p.text }));
  }
  c.draft = structuredClone(x.propose(d, token, answer("Hello")));
  assert.throws(() => x.reserve(d, c, { auto: true, text: "Hello" }));
  const p = x.propose(d, token, answer("Hello"));
  assert.equal(p.auto, true);
  const action = x.reserve(d, c, { auto: true, text: p.text });
  c.job = "Finance";
  let sent = 0;
  await assert.rejects(
    x.deliver(
      d,
      action,
      () => {
        sent++;
      },
      () => {},
    ),
  );
  assert.equal(sent, 0);
});

test("callback is a review-only reply and a private time suggestion, not a booking", async () => {
  const s = fixture("Boleh telefon saya esok?");
  const before = Date.now();
  const draft = await reply(
    s,
    "Service",
    answer("Pukul berapa sesuai?", {
      intent: "callback",
      followUp: { hours: 24, reason: "Call if requested" },
    }),
  );
  assert.equal(draft.auto, false);
  assert.equal(s.c.coach.follow.reason, "Call if requested");
  assert.ok(s.c.coach.follow.at >= before + 86400000);
  assert.equal(s.c.coach.key, s.c.trigger);
  assert.equal(s.d.events.length, 0);
  assert.equal(s.c.bookings, undefined);
  assert.equal(s.d.actions.length, 0);
});

test("reject unsafe, ambiguous or stale agent follow suggestions", async () => {
  for (const extra of [
    { followUp: { hours: 1, reason: "Collect password" } },
    { followUp: { hours: 721, reason: "Call" } },
    { followUp: { hours: 1.5, reason: "Call" } },
    { routeAgreement: false },
    { intent: "wait" },
    { intent: "handoff" },
  ]) {
    const s = fixture("Call tomorrow");
    await reply(
      s,
      "Service",
      answer("Private", { followUp: { hours: 8, reason: "Call" }, ...extra }),
    );
    assert.equal(s.c.coach?.follow, undefined);
    if (["handoff", "wait"].includes(extra.intent)) assert.equal(s.c.draft, null);
  }
});

test("router and writer get distinct callback, price comparison and mismatch guidance", async () => {
  const s = fixture("Banding X-50 biru dengan merah");
  s.d.business = vehicles();
  const calls = [];
  await reply(s, "Sales", answer("Semak pilihan"), (input, guide) => calls.push({ input, guide }), {
    any: ["merah", "biru"],
  });
  assert.equal(calls.length, 2);
  assert.match(calls[0].guide, /callback/i);
  assert.match(calls[1].guide, /differenceMYR/);
  assert.match(calls[1].guide, /branch/i);
  assert.match(calls[1].guide, /followUp/);
  assert.match(calls[1].guide, /OTP/);
  assert.equal(calls[1].input.catalogue.comparisons[0].differenceMYR, "14802.17");
  assert.equal(calls[1].input.catalogue.matches.length, 2);
});

test("only the selected Booking agent gets this buyer's minimal verified future status", async () => {
  const { d, c, next } = fixture("My booking?");
  const start = Date.now() + 86400000;
  const b = {
    start,
    end: start + 1800000,
    sync: "Verified",
    staff: "PRIVATE",
    zone: "Asia/Kuala_Lumpur",
  };
  c.bookings = [
    b,
    { ...b, cancelled: true, cancelledAt: Date.now() },
    { ...b, sync: "Pending" },
    { ...b, done: "noshow" },
    { ...b, pendingChange: { op: "cancel" } },
  ];
  next("Hello", { peer: "other" }).bookings = [b];
  assert.equal(x.context(d, c, Date.now()).bookings, undefined);
  const calls = [];
  await reply({ d, c }, "Booking", answer("Semak dulu"), (input) => calls.push(input));
  assert.equal(calls[0].bookings, undefined);
  assert.deepEqual(
    calls[1].bookings.map((row) => row.status),
    ["confirmed", "cancelled"],
  );
  assert.deepEqual(Object.keys(calls[1].bookings[0]).sort(), ["status", "time", "zone"]);
  assert.doesNotMatch(JSON.stringify(calls), /PRIVATE/);
  c.job = "Booking";
  c.access.level = "Agent";
  assert.equal(x.context(d, c, Date.now()).bookings, undefined);
});

test("sensitive turns and malformed route agreement stay in review across innocent-looking answers", async () => {
  for (const text of [
    "I need a human agent",
    "Loan saya dah lulus?",
    "Did you get my deposit?",
    "Ini OTP saya",
  ]) {
    const s = fixture(text);
    s.next("Betul?");
    const p = await reply(s, "Support", answer("Ya."));
    assert.equal(p.auto, false, text);
    assert.throws(() => x.reserve(s.d, s.c, { auto: true, text: p.text }));
  }
  const s = fixture();
  const draft = await reply(s, "Reception", answer("Hi", { routeAgreement: "false" }));
  assert.equal(draft.auto, false);
});

test("private intents never expose a draft, including direct proposals", () => {
  for (const intent of ["handoff", "wait", "optout"]) {
    const { d, c } = fixture();
    x.propose(d, x.begin(d, c), answer("Private reason", { intent }));
    assert.equal(c.draft, null);
  }
});

test("review cannot be bypassed via a different account or changed draft identity", () => {
  const { d, c } = fixture();
  const other = fixture();
  d.business.kind = other.d.business.kind = "Retail";
  const p = x.propose(d, x.begin(d, c), answer("Hi"));
  other.c.draft = p;
  assert.throws(() => x.reserve(other.d, other.c, { auto: true, text: p.text }));
  p.text = "Different";
  assert.throws(() => x.reserve(d, c, { auto: true, text: p.text }));
});

test("security code paraphrases are blocked before a reviewer sees the proposal", async () => {
  for (const text of [
    "Please send the six-digit code",
    "Hantar kod 6 digit",
    "Share your login credentials",
    "Bagi nombor keselamatan kad",
    "Apa kod yang bank hantar?",
    "Send us your 2FA token",
  ]) {
    const s = fixture();
    s.d.jobs.push({ ...x.job(s.d, "Service"), manager: "reviewer" });
    let reviews = 0;
    const proposal = await x.generate(
      s.d,
      s.c,
      async (agent, input) => {
        if (input.task === "chooseJob") return { job: "Service" };
        if (agent === "reviewer") {
          reviews++;
          return { approved: true };
        }
        return answer(text);
      },
      () => {},
      true,
    );
    assert.equal(reviews, 0, text);
    assert.equal(proposal, null);
  }
});

test("only fixed safe Quick replies can pass Sales automatically; check actual text at dispatch", async () => {
  const { d, c } = fixture();
  c.job = "Sales";
  c.access = { level: "Quick", reply: "Hai" };
  const t = x.begin(d, c);
  assert.equal(x.propose(d, t, answer("Different")).auto, false);
  const p = x.propose(d, t, answer(c.access.reply));
  assert.equal(p.auto, true);
  const a = x.reserve(d, c, { text: p.text, auto: true });
  const calls = [];
  await x.deliver(
    d,
    a,
    async (row) => {
      calls.push(row.text);
      return { id: "local-test" };
    },
    () => {},
  );
  assert.deepEqual(calls, ["Hai"]);
  assert.equal(a.state, "Accepted");
});

test("no further promotion requests are distinct from cancellation and test drive requests", () => {
  for (const text of [
    "Tolong padam nombor saya",
    "Jangan lagi hantar promosi",
    "Taknak dapat iklan",
    "Remove me please",
  ]) {
    assert.equal(fixture(text).c.suppressed, true, text);
  }
  for (const text of [
    "Remove me from tomorrow's test drive",
    "Boleh berhenti di showroom?",
    "Does it have stop-start?",
  ]) {
    assert.equal(!!fixture(text).c.suppressed, false, text);
  }
});

test("Urgent refusals outrank ordinary travel wording", () => {
  for (const text of [
    "STOP at once",
    "Stop at once please",
    "I will stop by. STOP at once",
    "Please stop at once!",
  ]) {
    assert.equal(fixture(text).c.suppressed, true, text);
  }
  for (const text of ["We stop at the showroom", "Stop at a red light?", "I will stop by tomorrow"])
    assert(!fixture(text).c.suppressed, text);
});
test("No authentication code solicitation via a paraphrase, including manual sends", async () => {
  for (const text of [
    "Please send the code we just texted you to sign in",
    "Reply with the code from your phone",
    "Tolong kongsi kod yang kami hantar tadi",
    "Forward the number we sent you to log in",
  ]) {
    const s = fixture();
    const draft = await reply(s, "Service", answer(text));
    assert.equal(draft, null, text);
    assert(!s.c.draft);
    assert.throws(() => x.reserve(s.d, s.c, { text }), /credential/i);
    assert(!s.d.actions.length);
  }
});
test("Dealer price promises cannot bypass review via another job or written-out amounts", async () => {
  for (const job of ["Service", "Reception", "Support", "Aftercare", "Sales"])
    for (const text of [
      "Yes, it is yours for 80k",
      "The car is yours for eighty thousand",
      "Boleh dapat dengan lapan puluh ribu",
    ]) {
      const s = fixture("Can I buy it for 80k?");
      const draft = await reply(s, job, answer(text));
      assert(!draft.auto, job + ": " + text);
      draft.auto = true;
      assert.throws(() => x.reserve(s.d, s.c, { text, auto: true }));
      assert(!s.d.actions.length);
    }
});
