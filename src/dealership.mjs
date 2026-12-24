// Staff records only. No document bytes, network calls, agent authority or bank credentials.
import { available } from "./routing.mjs";
import { need, clip, id, ledger, invoice, stage } from "./desk.mjs";
export const dealership = (d) => d.business?.kind === "Car sales";
export const milestones = [
  "New enquiry",
  "Qualification",
  "Recommendation",
  "Test drive",
  "Appointment",
  "Post-drive",
  "Negotiation",
  "Purchase decision",
  "Documents",
  "Financing",
  "Vehicle order",
  "Registration",
  "Delivery",
  "After-sales",
];
export const documentStates = ["Missing", "Received", "Verified", "Expired", "Rejected"];
export const categories = ["Service", "Warranty", "Feedback", "Referral request"];
export function phase(c) {
  const a = c.deal;
  if (c.pastDeals?.some((row) => row.review)) return "Payment review";
  if (c.stage === "Lost" || a?.cancelled) return "Lost";
  if (a?.review) return "Payment review";
  if (a?.delivery) return "After-sales";
  if (a?.registration) return "Delivery";
  if (a?.settled) return "Registration";
  if (a?.invoice) return "Vehicle order";
  if (a?.method === "Finance") return ready(a) ? "Financing" : "Documents";
  if (a) return "Purchase decision";
  if (c.stage === "Won") return "Legacy sale";
  if (["Negotiating", "Quotation", "Awaiting payment"].includes(c.stage)) return "Negotiation";
  const visit = (c.bookings || []).filter((b) => !b.cancelled).sort((a, b) => b.start - a.start)[0];
  if (visit?.done === "completed") return "Post-drive";
  if (visit?.sync === "Verified" && !visit.done) return "Appointment";
  if (visit?.done === "noshow" || c.stage === "Booking") return "Test drive";
  return c.stage === "Qualified"
    ? "Recommendation"
    : c.stage === "Interested"
      ? "Qualification"
      : "New enquiry";
}
const ready = (a) => a.docs.length > 0 && a.docs.every((row) => row.status === "Verified");
export const lastApplication = (a) => a?.applications?.at(-1);
export function paid(c) {
  const a = c.deal;
  if (!a?.invoice || a.cancelled) return false;
  const bill = ledger(c).invoices.find((b) => b.id === a.invoice && b.order === a.id);
  return (
    !!bill &&
    !bill.voided &&
    bill.amount === a.amount &&
    bill.amount > 0 &&
    bill.opening === 0 &&
    bill.balance === 0
  );
}
const identity = (it) => JSON.stringify([it.ref, it.title, it.area, it.price, it.offer, it.attrs]);
export const saleVehicle = (it) => !!it.ref && it.offer === "Sale" && available(it);
function listing(d, ref) {
  const rows = d.business.items.filter((it) => it.ref === ref);
  need(rows.length === 1 && saleVehicle(rows[0]), "Select an available vehicle for sale");
  return rows[0];
}
function amount(text) {
  need(
    typeof text === "string" && /^\d{1,12}(?:\.\d{1,2})?$/.test(text),
    "Enter the amount in RM, up to two decimal places",
  );
  const [whole, fraction = ""] = text.split(".");
  const n = Number(whole + fraction.padEnd(2, "0"));
  need(Number.isSafeInteger(n) && n > 0, "Enter a positive amount");
  return n;
}
function code(text) {
  need(
    typeof text === "string" &&
      /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$/.test(text) &&
      !/^\d{8,}$/.test(text),
    "Use a short internal reference, not a personal or bank number",
  );
  return text;
}
function label(text) {
  need(
    clip(text, 60) && text.trim().length <= 60 && !/\d{6}/.test(text),
    "Enter a short label without personal numbers",
  );
  return text.trim();
}
function docs() {
  return ["Identity check", "Income evidence", "Application form"].map((name) => ({
    id: id(),
    name,
    status: "Missing",
  }));
}
function audit(a, action, proof, detail) {
  a.history.push({ at: Date.now(), action, proof, detail, owner: a.owner });
}
export function dealerAction(d, c, action, p = {}) {
  need(d.chats.includes(c) && (dealership(d) || c.deal), "Open the correct vehicle customer");
  need(p.checked === true, "Confirm the staff check before saving");
  need(p.rev === undefined || p.rev === c.rev, "Customer changed. Review again.");
  let a = c.deal;
  const proof = () => code(p.proof);
  if (action === "quote") {
    need(
      dealership(d) &&
        (!a || a.cancelled || (a.delivery && !a.review && a.ticket?.status !== "Open")),
      "Finish the current order first",
    );
    const it = listing(d, p.ref),
      total = amount(p.amount),
      owner = label(p.owner);
    need(["Cash", "Finance"].includes(p.method), "Choose Cash or Finance");
    need(!p.snapshot || p.snapshot === JSON.stringify(it), "Vehicle changed. Select it again");
    const approval = it.price && total === amount(String(it.price)) ? "" : proof();
    if (a) (c.pastDeals ??= []).push(a);
    a = c.deal = {
      id: id(),
      ref: it.ref,
      title: it.title,
      branch: it.area,
      snapshot: identity(it),
      amount: total,
      owner,
      method: p.method,
      trade: p.trade === true,
      approval,
      docs: p.method === "Finance" ? docs() : [],
      applications: [],
      history: [],
    };
    c.owner = owner;
    c.dealer = true;
    stage(c, "Quotation");
    audit(a, "Quote approved", approval);
  } else {
    need(a && !a.cancelled, "Start a vehicle quote first");
    const app = lastApplication(a),
      finance = a.method === "Finance",
      before = !a.invoice;
    const checkDocs = () =>
      need(finance && before && app?.status !== "Submitted", "Check the application status first");
    if (finance && ["submit", "approve", "order"].includes(action))
      need(
        app?.turn === c.trigger && !c.suppressed && !c.archived && c.access?.level !== "Blocked",
        "Recheck permission after the latest buyer message",
      );
    switch (action) {
      case "recheck":
        need(
          before &&
            app &&
            ["Consented", "Submitted", "Approved"].includes(app.status) &&
            !c.suppressed &&
            !c.archived &&
            c.access?.level !== "Blocked",
          "Check current consent first",
        );
        audit(a, "Permission rechecked", proof(), app.lender);
        app.turn = c.trigger;
        break;
      case "appraisal":
        need(before && a.trade && !a.appraisal, "Check the trade-in");
        a.appraisal = proof();
        audit(a, "Trade-in and settlement checked", a.appraisal);
        break;
      case "addDoc": {
        checkDocs();
        need(
          !app || ["Rejected", "Withdrawn"].includes(app.status),
          "Close the current lender request first",
        );
        const name = label(p.name);
        need(
          a.docs.length < 20 && !a.docs.some((r) => r.name.toLowerCase() === name.toLowerCase()),
          "Use a unique checklist item, maximum 20",
        );
        a.docs.push({ id: id(), name, status: "Missing" });
        audit(a, "Requirement added", null, name);
        break;
      }
      case "removeDoc": {
        checkDocs();
        need(
          !app && a.docs.length > 1 && a.docs.some((r) => r.id === p.id && r.status === "Missing"),
          "Only an unused requirement can be removed",
        );
        const row = a.docs.find((r) => r.id === p.id);
        a.docs = a.docs.filter((r) => r !== row);
        audit(a, "Requirement removed", null, row.name);
        break;
      }
      case "document": {
        need(before && finance, "Open a finance quote first");
        const row = a.docs.find((r) => r.id === p.id);
        need(
          row && documentStates.includes(p.status) && row.status !== p.status,
          "Check document status",
        );
        need(
          p.status !== "Verified" || row.status === "Received",
          "Record receipt before verification",
        );
        if (["Approved", "Submitted"].includes(app?.status)) app.status = "Review";
        row.status = p.status;
        row.at = Date.now();
        audit(a, "Document: " + row.status, null, row.name);
        break;
      }
      case "consent": {
        need(
          finance && before && (!app || ["Withdrawn", "Rejected"].includes(app.status)),
          "Close the previous application first",
        );
        const lender = label(p.lender),
          ref = proof();
        need(
          !a.applications.some((k) => k.consent === ref),
          "Record fresh permission for this lender",
        );
        a.applications.push({
          lender,
          consent: ref,
          turn: c.trigger,
          status: "Consented",
          at: Date.now(),
        });
        audit(a, "Permission checked", ref, lender);
        break;
      }
      case "withdraw":
        need(app && app.status !== "Withdrawn", "No active permission");
        app.status = "Withdrawn";
        app.withdrawn = Date.now();
        audit(
          a,
          "Permission withdrawn. Stop sharing and notify recipient manually.",
          null,
          app.lender,
        );
        break;
      case "submit":
        need(
          before && app?.status === "Consented" && ready(a),
          "Verify every document and lender permission first",
        );
        app.receipt = proof();
        app.status = "Submitted";
        audit(a, "External submission recorded", app.receipt, app.lender);
        break;
      case "approve":
      case "reject":
        need(
          before && app?.status === "Submitted" && ready(a),
          "Record the submission and verify documents first",
        );
        app.decision = proof();
        app.status = action === "approve" ? "Approved" : "Rejected";
        audit(a, "Lender: " + app.status, app.decision, app.lender);
        break;
      case "order": {
        need(
          before && dealership(d) && identity(listing(d, a.ref)) === a.snapshot,
          "Stock or price changed. Review the quote again",
        );
        need(!a.trade || a.appraisal, "Verify the trade-in first");
        need(!finance || (ready(a) && app?.status === "Approved"), "Verify financing first");
        const unit = code(p.unit).toUpperCase();
        need(
          !d.chats.some((k) =>
            [k.deal, ...(k.pastDeals || [])].some(
              (other) => other && !other.cancelled && other.unit === unit,
            ),
          ),
          "This stock unit is already allocated",
        );
        const bill = invoice(c, `Vehicle ${a.ref} / ${unit}`, a.amount, a.id);
        a.invoice = bill.id;
        a.unit = unit;
        stage(c, "Awaiting payment");
        audit(a, "Order reserved locally", unit);
        break;
      }
      case "settle":
        need(!a.settled && paid(c), "Verify full payment against this order");
        a.settled = Date.now();
        a.review = false;
        stage(c, "Won");
        audit(a, "Payment cleared");
        break;
      case "register":
        need(a.settled && paid(c) && !a.registration, "Verify payment and registration status");
        a.registration = proof();
        audit(a, "Registration checked", a.registration);
        break;
      case "deliver": {
        need(
          a.registration && a.settled && paid(c) && !a.delivery,
          "Check settlement, registration and prior handover",
        );
        need(["Buyer", "Representative"].includes(p.collector), "Verify the collector");
        const authority = p.collector === "Representative" ? code(p.authority) : null;
        a.delivery = { at: Date.now(), proof: proof(), collector: p.collector, authority };
        audit(a, "Handover signed", a.delivery.proof, p.collector);
        break;
      }
      case "ticket":
        need(
          a.delivery && a.ticket?.status !== "Open" && categories.includes(p.category),
          "Check delivery or existing ticket",
        );
        a.ticket = {
          id: id(),
          status: "Open",
          category: p.category,
          owner: a.owner,
          at: Date.now(),
        };
        audit(a, "After-sales opened", a.ticket.id, p.category);
        break;
      case "resolve":
        need(a.ticket?.status === "Open", "No open ticket");
        a.ticket.status = "Closed";
        audit(a, "After-sales closed", a.ticket.id);
        break;
      case "cancel": {
        const ref = proof();
        need(!a.registration && !a.delivery, "Escalate registered orders to a manager");
        if (a.invoice) {
          const bill = ledger(c).invoices.find((b) => b.id === a.invoice && b.order === a.id);
          need(
            bill && bill.paid === 0,
            "Verify all refunds or reversals before releasing the unit",
          );
          Object.assign(
            c.invoices.find((b) => b.id === bill.id),
            { voided: ref, balance: 0 },
          );
          a.review = false;
        }
        if (app && app.status !== "Withdrawn") app.status = "Withdrawn";
        a.cancelled = Date.now();
        stage(c, "Lost", "Order cancelled by staff");
        audit(a, "Cancelled locally. Check external records.", ref);
        break;
      }
      default:
        throw Error("Unknown dealership action");
    }
  }
  c.rev++;
  c.draft = null;
  delete c.ticket;
  return a;
}
