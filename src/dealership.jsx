import { useState } from "react";
import {
  lastApplication,
  milestones,
  documentStates,
  categories,
  phase,
  dealership,
  saleVehicle,
} from "./dealership.mjs";
import * as x from "./desk.mjs";
const rm = (n) =>
  "RM " + (n / 100).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function DealerBoard({ d, go, B }) {
  const groups = new Map(
    [...milestones, "Payment review", "Lost", "Legacy sale"].map((s) => [s, []]),
  );
  for (const c of d.chats) groups.get(phase(c)).push(c);
  return (
    <section className="wd-board">
      <h3>Car sales</h3>
      <p>
        Select a buyer, then open Vehicle deal. Earlier stages use the chat, lead stage and test
        drive. Staff approve orders and handover.
      </p>
      <details>
        <summary>How the 14 stages work</summary>
        <ol>
          {milestones.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ol>
      </details>
      <div className="wgrid">
        {[...groups]
          .filter(([, people]) => people.length)
          .map(([s, people]) => (
            <div key={s} className="wcard">
              <b>
                {s} · {people.length}
              </b>
              {people.map((c) => (
                <div key={c.peer} className="wd-person">
                  <B onClick={() => go("Customer details", c.peer)}>{c.name}</B>
                  <small>
                    {c.peer} · {c.owner || "Unassigned"}
                    {c.deal?.ticket?.status === "Open" ? " · Open ticket" : ""}
                  </small>
                </div>
              ))}
            </div>
          ))}
      </div>
    </section>
  );
}
export function VehicleDeal({ rt, c, go, run, formDirty, useUnsaved, B, F, Toggle, back }) {
  const d = rt.d,
    a = c.deal,
    app = lastApplication(a),
    [f, set] = useState({}),
    [again, restart] = useState(false);
  const quoting = !a || a.cancelled || again,
    finance = a?.method === "Finance",
    pre = !quoting && !a.invoice;
  const bill = a?.invoice ? x.ledger(c).invoices.find((b) => b.id === a.invoice) : null;
  const stock = dealership(d) ? d.business.items.filter(saleVehicle) : [];
  const change = (k, v, other = {}) =>
    set({ ...f, rev: f.rev ?? c.rev, checked: false, ...other, [k]: v });
  const bind = (k, init = "") => ({ value: f[k] ?? init, set: (v) => change(k, v) });
  const ref = (
    <F
      label="Internal reference"
      maxLength={40}
      placeholder="Staff record ID only"
      {...bind("proof")}
    />
  );
  const checked = f.checked && f.rev === c.rev;
  const dirty = Object.keys(f).length > 0;
  useUnsaved(formDirty, dirty);
  const leave = () => !dirty || window.confirm("Discard unsaved changes?");
  const submit = (action, title, other = {}, secondary = false) => (
    <B
      className={secondary ? "" : "solid"}
      disabled={!checked}
      onClick={() =>
        run(() => {
          rt.act(() => {
            x.need(f.checked && f.rev === c.rev, "Review the latest customer details");
            if (action === "pay") {
              x.need(
                bill?.balance &&
                  a.invoice === bill.id &&
                  /^\d{1,12}(\.\d{1,2})?$/.test(f.cleared || ""),
                "Check payment and amount",
              );
              const [whole, cents = ""] = f.cleared.split("."),
                n = Number(whole + cents.padEnd(2, "0"));
              x.need(n > 0 && n <= bill.balance, "Enter up to the balance due");
              x.pay(d, c, n, f.payment, true, bill.id);
            } else x.dealerAction(d, c, action, { ...f, ...other });
          });
          set({});
          restart(false);
        }, "Saved in Desk")
      }
    >
      {title}
    </B>
  );
  const current = f.doc && a?.docs.find((r) => r.id === f.doc);
  return (
    <section className="wd-deal" aria-label="Vehicle deal">
      <div className="wrow">
        <B
          onClick={() => {
            if (leave()) back();
          }}
        >
          Customer details
        </B>
        <B onClick={() => go("Bookings", c.peer)}>Test drive</B>
        <B onClick={() => go("Follow-ups", c.peer)}>Follow-ups</B>
      </div>
      <div className="wd-banner">
        <small>
          {c.name} · {c.peer}
        </small>
        <h3>{quoting ? "New vehicle quote" : phase(c)}</h3>
        {!quoting && (
          <>
            <b>
              {a.title} · {rm(a.amount)}
            </b>
            <small>
              {[a.ref, a.branch, a.owner, a.method, a.unit].filter(Boolean).join(" · ")}
            </small>
          </>
        )}
      </div>
      <p>
        Private staff record. Confirm one step at a time. Nothing is sent to a customer, bank or
        registry.
      </p>
      <div className="wd-verify">
        <Toggle label="I verified this step" {...bind("checked", false)} />
        {dirty && <B onClick={() => set({})}>Reset</B>}
      </div>
      {dirty && f.rev !== c.rev && (
        <strong role="alert">Customer changed. Reset, then review again.</strong>
      )}
      {c.pastDeals?.some((k) => k.review) && (
        <strong role="alert">
          A previous vehicle payment was reversed. Review the invoice with your manager.
        </strong>
      )}
      {quoting ? (
        <>
          {!stock.length ? (
            <p>Add an available vehicle with a reference and set its offer to Sale in Catalogue.</p>
          ) : (
            <>
              <label className="wfld">
                Vehicle listing
                <select
                  aria-label="Vehicle listing"
                  value={f.ref || ""}
                  onChange={(e) => {
                    const it = stock.find((v) => v.ref === e.target.value);
                    change("ref", e.target.value, {
                      amount: it?.price || "",
                      proof: "",
                      snapshot: JSON.stringify(it),
                    });
                  }}
                >
                  <option value="">Choose a vehicle</option>
                  {stock.map((it) => (
                    <option value={it.ref} key={it.ref}>
                      {it.ref} · {it.title} · {it.area}
                    </option>
                  ))}
                </select>
              </label>
              <F label="Sales advisor" {...bind("owner", c.owner)} />
              <F label="Agreed price (RM)" inputMode="decimal" {...bind("amount")} />
              <F label="Purchase method" opts={["Cash", "Finance"]} {...bind("method", "Cash")} />
              <Toggle label="Trade-in required" {...bind("trade", false)} />
              {f.ref && f.amount !== stock.find((v) => v.ref === f.ref)?.price && (
                <>
                  <small>Record manager approval for a different price.</small>
                  {ref}
                </>
              )}
              {submit("quote", "Save approved quote", {
                owner: f.owner ?? c.owner,
                method: f.method || "Cash",
              })}
            </>
          )}
          {again && (
            <B
              onClick={() => {
                restart(false);
                set({});
              }}
            >
              Back to previous order
            </B>
          )}
        </>
      ) : (
        <>
          {pre && a.trade && !a.appraisal && (
            <div className="wcard">
              <b>Check valuation and outstanding finance</b>
              <F label="Appraisal reference" {...bind("valuation")} />
              {submit("appraisal", "Verify trade-in", { proof: f.valuation })}
            </div>
          )}
          {pre && finance && (
            <div className="wcard">
              <b>
                Document checklist · {a.docs.filter((r) => r.status === "Verified").length}/
                {a.docs.length} verified
              </b>
              <p>
                Adapt this list to your dealership. Check originals via the approved channel. Never
                enter document contents or bank codes here.
              </p>
              {a.docs.map((r) => (
                <div key={r.id}>
                  <F
                    label={r.name}
                    opts={documentStates}
                    value={f.doc === r.id ? f.status : r.status}
                    set={(status) => change("doc", r.id, { status })}
                  />
                  {current === r && submit("document", "Save document status", { id: r.id })}
                </div>
              ))}
              <details>
                <summary>Edit requirements</summary>
                <F label="New requirement" {...bind("name")} />
                {submit("addDoc", "Add requirement")}
                {!app &&
                  a.docs
                    .filter((r) => r.status === "Missing")
                    .map((r) => (
                      <div key={r.id}>
                        {submit("removeDoc", "Remove " + r.name, { id: r.id }, true)}
                      </div>
                    ))}
              </details>
            </div>
          )}
          {finance && (
            <div className="wcard">
              <b>Financing · {app?.status || "Not started"}</b>
              {a.applications.map((k) => (
                <small key={k.consent}>
                  {k.lender} · {k.status} · {new Date(k.at).toLocaleDateString()}
                </small>
              ))}
              {pre && (!app || ["Rejected", "Withdrawn"].includes(app.status)) && (
                <>
                  <p>Verify fresh permission for this lender before recording an application.</p>
                  <F label="Lender" {...bind("lender")} />
                  {ref}
                  {submit("consent", "Record permission")}
                </>
              )}
              {pre && app?.status === "Consented" && (
                <>
                  <p>After external submission, enter its receipt reference.</p>
                  {ref}
                  {submit("submit", "Record submission")}
                </>
              )}
              {pre && app?.status === "Submitted" && (
                <>
                  <p>Record a verified decision only.</p>
                  {ref}
                  <div className="wrow">
                    {submit("approve", "Record approval")}
                    {submit("reject", "Record rejection", {}, true)}
                  </div>
                </>
              )}
              {app?.status === "Review" && (
                <p>
                  Documents changed. Check with the lender and withdraw the old permission before
                  restarting.
                </p>
              )}
              {pre &&
                ["Consented", "Submitted", "Approved"].includes(app?.status) &&
                app.turn !== c.trigger && (
                  <>
                    <strong>New message. Check for a withdrawal before proceeding.</strong>
                    <F label="Permission check reference" {...bind("checkRef")} />
                    {submit("recheck", "Recheck permission", { proof: f.checkRef })}
                  </>
                )}
              {app &&
                app.status !== "Withdrawn" &&
                submit("withdraw", "Withdraw permission", {}, true)}
              {app?.status === "Withdrawn" && (
                <strong>Stop sharing. Notify the lender separately.</strong>
              )}
            </div>
          )}
          {pre && (!finance || app?.status === "Approved") && (!a.trade || a.appraisal) && (
            <div className="wcard">
              <b>Reserve a retail unit</b>
              <p>
                Check stock first. Use the internal unit ID, not the demo appointment or licence
                plate.
              </p>
              <F label="Stock unit" {...bind("unit")} />
              {submit("order", "Create vehicle order")}
            </div>
          )}
          {bill && (
            <div className="wcard">
              <b>{rm(bill.balance)} due</b>
              <small>Vehicle invoice · {bill.id}</small>
              {a.review && (
                <strong role="alert">
                  Payment reversed. Review the order and any prior handover before continuing.
                </strong>
              )}
              {bill.balance > 0 ? (
                <>
                  <F label="Cleared amount (RM)" inputMode="decimal" {...bind("cleared")} />
                  <F label="Payment reference" {...bind("payment")} />
                  <small>Verify actual credit, not a screenshot.</small>
                  {submit("pay", "Record vehicle payment")}
                </>
              ) : !a.settled ? (
                submit("settle", "Mark settled")
              ) : (
                <b>Payment settled</b>
              )}
              <B onClick={() => go("Bookings", c.peer, "payment")}>Payments and reversals</B>
            </div>
          )}
          {a.settled && !a.registration && (
            <>
              <p>Check the registration record before delivery.</p>
              {ref}
              {submit("register", "Record registration")}
            </>
          )}
          {a.settled && a.registration && !a.delivery && (
            <>
              <p>Verify identity and the signed handover receipt.</p>
              <F
                label="Collector"
                opts={["Buyer", "Representative"]}
                {...bind("collector", "Buyer")}
              />
              {f.collector === "Representative" && (
                <F label="Authority reference" {...bind("authority")} />
              )}
              {ref}
              {submit("deliver", "Record handover", { collector: f.collector || "Buyer" })}
            </>
          )}
          {a.delivery && (
            <div className="wcard">
              <b>Delivered · {new Date(a.delivery.at).toLocaleDateString()}</b>
              <small>
                {a.owner} · {a.ticket?.status || "No ticket"}
              </small>
              {a.ticket?.status === "Open" ? (
                <>
                  <b>{a.ticket.category}</b>
                  {submit("resolve", "Resolve ticket")}
                </>
              ) : (
                <>
                  <F label="After-sales topic" opts={categories} {...bind("category", "Service")} />
                  {submit("ticket", "Open support ticket", { category: f.category || "Service" })}
                  {!a.review && (
                    <B
                      onClick={() => {
                        if (leave()) {
                          restart(true);
                          set({});
                        }
                      }}
                    >
                      Start another quote
                    </B>
                  )}
                </>
              )}
            </div>
          )}
          {!a.registration && (
            <details>
              <summary>Cancel or change vehicle</summary>
              <p>
                Confirm cancellation and resolve payments first. This does not refund money or move
                deposits.
              </p>
              <F label="Cancellation reference" {...bind("cancelRef")} />
              {submit("cancel", "Close order", { proof: f.cancelRef }, true)}
            </details>
          )}
        </>
      )}
      {[...(c.pastDeals || []), ...(a ? [a] : [])].reverse().map((row) => (
        <details key={row.id}>
          <summary>
            Activity · {row.title} · {row.cancelled ? "Cancelled" : row.unit || row.ref}
          </summary>
          {row.history
            .slice()
            .reverse()
            .map((v, i) => (
              <p key={i}>
                {new Date(v.at).toLocaleString()} ·{" "}
                {[v.owner, v.action, v.detail, v.proof].filter(Boolean).join(" · ")}
              </p>
            ))}
        </details>
      ))}
    </section>
  );
}
