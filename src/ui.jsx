import {
  Fragment,
  useState as state,
  useEffect as effect,
  useLayoutEffect,
  useRef,
  useReducer,
} from "react";
import {DealerBoard,VehicleDeal} from "./dealership.jsx";
import * as plan from "./planner.mjs";
import { host, ROUTES_AREA, SIDEBAR_NAV_AREA, PALETTE_AREA } from "@hermes/plugin-sdk";
import {
  MessagesSquare,
  Inbox as Tray,
  SlidersHorizontal,
  FolderOpen,
  LayoutGrid,
  Store,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Search,
  Pin,
  PinOff,
  Archive,
  ArchiveRestore,
  Paperclip,
  FileText,
  Plus,
  X,
  Send,
  UserRound,
  Users,
  Clock3,
  CalendarDays,
  ChartNoAxesColumn,
  Workflow,
  GraduationCap,
  PanelsTopLeft,
  LockKeyhole,
  Sparkles,
  Check,
  CheckCheck,
  ArrowRight,
  MessageCircle,
  Hand,
  Radio,
  BookOpen,
  Play,
  Pencil,
  Trash2,
  Download,
  Bell,
  Pause,
  Link2,
  Mic,
  Tag,
  Image as Picture,
} from "lucide-react";
import * as cal from "./schedule.mjs";
import * as x from "./desk.mjs";
import * as cat from "./routing.mjs";
import * as excel from "./catalogue-excel.mjs";
import { accept } from "./media.mjs";
import { owner } from "./background.mjs";
import { bonded, rights, blob, saveFile, un64, replyAgents } from "./runtime.mjs";
import css from "./style.css";
import { Recovery } from "./recovery.jsx";
import workspace from "../dashboard/workspace-rules.json";
const workspaceName = new RegExp(`^${workspace.pattern}$`),
  workspaceHint =
    "Use 2 to 46 characters: lowercase letters, numbers, underscores and hyphens. Start with a letter.";
const date = (t) =>
    new Date(t).toLocaleString("en-GB", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }),
  time = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
  money = (n) => "RM " + (n / 100).toFixed(2),
  modes = ["Manual", "Draft", "Auto"],
  roles = Object.keys(x.roles);
const destinations = {
  Overview: [LayoutGrid, "See your queue, reminders and workspace status."],
  Contacts: [UserRound, "Find customers and open their details."],
  Settings: [SlidersHorizontal, "Manage your business, access and workspace data."],
  "Teach agent": [GraduationCap, "Suggest a correction for review before it becomes a lesson."],
  Inbox: [Tray, "Read and answer customer messages."],
  Pipeline: [PanelsTopLeft, "See leads by sales stage and open customer records."],
  Bookings: [CalendarDays, "Manage appointments, invoices and payments."],
  "Follow-ups": [Clock3, "Track reminders and when to contact customers."],
  Catalogue: [BookOpen, "Manage products, services, properties and prices."],
  Library: [FolderOpen, "Choose which facts and files the AI can use."],
  Campaigns: [Radio, "Prepare marketing for opted-in customers."],
  Reports: [ChartNoAxesColumn, "Check activity, receipts, verified payments and backups."],
  Replies: [SlidersHorizontal, "Set up Auto Reply, jobs, tone and timing."],
  Learning: [GraduationCap, "Review suggested lessons before the AI uses them."],
  Workflows: [Workflow, "Choose which events to share with Workflows."],
  Accounts: [Users, "Connect WhatsApp and manage workspaces and access."],
  "Customer details": [UserRound, "Update this customer’s details, preferences and private notes."],
  "Who can chat": [LockKeyhole, "Choose who can use AI, receive replies or reach only you."],
  "Test chat": [Play, "Try saved instructions without sending a WhatsApp message."],
  "Add item": [Plus, "Add a fact or file and choose who can use it."],
  "Edit item": [Pencil, "Update content, access and expiry."],
};
const areas = [
  ["Workspace", ["Inbox", "Overview"]],
  ["Customers", ["Contacts", "Pipeline", "Follow-ups"]],
  ["Business", ["Catalogue", "Bookings"]],
  ["Automation", ["Replies", "Library", "Learning", "Workflows"]],
  ["Growth", ["Campaigns", "Reports"]],
  ["Settings", ["Accounts", "Settings"]],
];
const groupFor = (k) => areas.find(([g, list]) => list.includes(k))?.[0] || "Workspace";
function Hub({ page, rt, go, connected }) {
  const d = rt.d,
    [term, set] = state("");
  const link = (title, desc, action, Icon) => (
    <B key={title} className="whublink" i={Icon} onClick={action}>
      <span className="grow">
        <strong>{title}</strong>
        <small>{desc}</small>
      </span>
      <ChevronRight size={16} />
    </B>
  );
  if (page === "Overview")
    return (
      <>
        <h3>Today’s work</h3>
        <div className="whub">
          {[
            [
              "Inbox",
              d.chats.filter((a) => a.status === "Needs me").length + " need your attention",
            ],
            ["Follow-ups", x.due(d, Date.now()).length + " reminders due"],
            ["Bookings", "Appointments, invoices and payments"],
            ["Pipeline", d.chats.length + " customer conversations"],
          ].map(([k, s]) => link(k, s, () => go(k), destinations[k][0]))}
        </div>
        <h3>Workspace</h3>
        <div className="whub">
          {link(
            "WhatsApp",
            connected
              ? "Connected"
              : d.account === "sample"
                ? "Offline sample"
                : "Check your connection",
            () => go("Accounts"),
            MessagesSquare,
          )}
          {link(
            "AI agent",
            rt.active ? "Review active replies" : "Review your reply settings",
            () => go("Replies"),
            SlidersHorizontal,
          )}
        </div>
      </>
    );
  if (page === "Contacts")
    return (
      <>
        <F label="Find a customer" value={term} set={set} />
        <div className="whub">
          {d.chats
            .filter((a) =>
              [a.name, a.peer, ...a.labels]
                .join(" ")
                .toLowerCase()
                .includes(term.trim().toLowerCase()),
            )
            .map((a) => (
              <div className="wrow" key={a.peer}>
                <B className="whublink grow" onClick={() => go("Customer details", a.peer)}>
                  <Avatar c={a} />
                  <span className="grow">
                    <strong>{a.name}</strong>
                    <small>
                      {a.peer} · {a.status}
                    </small>
                  </span>
                </B>
                <B onClick={() => go("Inbox", a.peer)}>Open chat</B>
              </div>
            ))}
        </div>
        {!d.chats.length ? (
          <B onClick={() => go("Inbox")}>Go to Inbox</B>
        ) : (
          !d.chats.some((a) =>
            [a.name, a.peer, ...a.labels]
              .join(" ")
              .toLowerCase()
              .includes(term.trim().toLowerCase()),
          ) && <p>No matching contacts.</p>
        )}
      </>
    );
  return (
    <>
      <h3>Business and access</h3>
      <div className="whub">
        {link(
          "WhatsApp connection",
          "Connect or disconnect this inbox",
          () => go("Accounts"),
          MessagesSquare,
        )}
        {link(
          "Business profile",
          "Business type, description and catalogue",
          () => go("Catalogue"),
          Store,
        )}
        {link(
          "Access & permissions",
          "Who can chat and how Desk responds",
          () => go("Who can chat"),
          LockKeyhole,
        )}
        {link(
          "Workspaces",
          "Open or create a separate workspace",
          () => go("Accounts", null, "workspaces"),
          Users,
        )}
      </div>
      <h3>Data and activity</h3>
      <div className="whub">
        {link(
          "Backup & recovery",
          "Export records or inspect a backup",
          () => go("Reports", null, "recovery"),
          Download,
        )}
        {link(
          "Activity logs",
          "Recent attempts and delivery status",
          () => go("Reports", null, "receipts"),
          Clock3,
        )}
      </div>
    </>
  );
}
const cleanTerm = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/s\b/g, "");
const taskIndex = [
  ["Bookings", "invoice", "Invoices", "invoice|invoice number|bill"],
  ["Bookings", "payment", "Payments", "payment|refund|payment reversal|deposit"],
  ["Bookings", "appointment", "Appointments", "appointment|booking service"],
  [
    "Bookings",
    "calendar",
    "Calendar settings",
    "calendar|calendar settings|availability|working days|booking hours",
  ],
  [
    "Bookings",
    "calendar-sources",
    "Calendar connections",
    "google calendar|apple calendar|connect calendar|calendar connections",
  ],
  [
    "Bookings",
    "calendar-rules",
    "Booking rules",
    "booking rules|deposit percentage|days off|travel time|booking limits",
  ],
  ["Accounts", "workspaces", "Workspaces", "workspace"],
  ["Reports", "recovery", "Backup & recovery", "backup|back up|recovery|restore"],
  ["Reports", "receipts", "Recent attempts", "activity logs|receipts|recent attempts"],
  ["Reports", "activity", "Activity", "activity"],
  [
    "Accounts",
    "Who can chat",
    "Who can chat",
    "agent access|access|permissions|who can chat|manage access",
  ],
  ["Replies", "Test chat", "Test chat", "test chat"],
  ["Replies", "job", "Job & agent", "job|agent|ai agent|job and agent"],
  ["Replies", "mode", "Auto Reply", "auto reply|automation|manual|drafts"],
  ["Replies", "timing", "Timing", "timing|reply timing"],
  ["Replies", "style", "Reply style", "style|tone|reply style"],
  ["Replies", "questions", "Questions", "questions"],
  ["Replies", "limits", "Hours & review", "hours|hours and review|business hours"],
  ["Library", "", "Knowledge library", "faq|media|files|knowledge"],
  [
    "Catalogue",
    "",
    "Business profile",
    "car|vehicle|property|property listings|stock|price|business profile|product|services",
  ],
  ["Contacts", "", "Contacts", "labels|contact"],
  ["Follow-ups", "", "Follow-ups", "follow ups|follow-up|reminder"],
  ["Pipeline", "", "Pipeline", "lead|sales"],
];
function Modules({ tab, go, directory = false, close, dues, compact, collapse }) {
  const [term, find] = state("");
  const filter = cleanTerm(term),
    task =
      filter &&
      taskIndex.find((row) => row[3].split("|").some((alias) => cleanTerm(alias) === filter));
  const groups = areas
    .map(([group, keys]) => [
      group,
      keys.filter((k) =>
        task
          ? k === task[0]
          : cleanTerm(
              group +
                " " +
                k +
                " " +
                destinations[k][1] +
                " " +
                taskIndex
                  .filter((r) => r[0] === k)
                  .map((r) => r[3])
                  .join(" "),
            ).includes(filter),
      ),
    ])
    .filter((a) => a[1].length);
  const keys = (e) => {
    if (!directory) return;
    if (
      e.key === "Enter" &&
      !e.nativeEvent.isComposing &&
      e.target.tagName === "INPUT" &&
      filter &&
      groups.flatMap((r) => r[1]).length === 1
    ) {
      e.preventDefault();
      e.currentTarget.querySelector(".wmodule")?.click();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      const els = [...e.currentTarget.querySelectorAll("button,input")];
      if (e.target === els.at(-1) && !e.shiftKey) {
        e.preventDefault();
        els[0].focus();
      } else if (e.target === els[0] && e.shiftKey) {
        e.preventDefault();
        els.at(-1).focus();
      }
    }
  };
  return (
    <div
      className={directory ? "wmenu" : "wrail" + (compact ? " compact" : "")}
      onKeyDown={keys}
      role={directory ? "dialog" : "navigation"}
      aria-label={directory ? "Find a module" : "Desk modules"}
      aria-modal={directory || undefined}
    >
      {directory && (
        <div className="wrow finder">
          <label className="wrow grow wsearch">
            <Search size={16} />
            <input
              autoFocus
              aria-label="Find a tool"
              placeholder="Find a tool, e.g. invoices"
              value={term}
              onChange={(e) => find(e.target.value)}
            />
          </label>
          <B i={X} className="icon" aria-label="Close tools" onClick={close} />
        </div>
      )}
      {!directory && (
        <B
          className="wcollapse"
          i={compact ? ChevronRight : ChevronLeft}
          aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
          title={compact ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => collapse(!compact)}
        >
          {!compact && "Collapse"}
        </B>
      )}
      {groups.map(([group, keys]) => (
        <section key={group} aria-label={group === "Settings" ? "Workspace settings" : group}>
          <div className="wgroup">{group}</div>
          {keys.map((k) => {
            const [I, desc] = destinations[k];
            return (
              <B
                key={k}
                className={
                  "wmodule " +
                  (["Inbox", "Replies", "Catalogue", "Library"].includes(k) ? "frequent" : "")
                }
                aria-label={k}
                aria-current={tab === k ? "page" : undefined}
                title={k + " · " + desc}
                onClick={() =>
                  task && ["Test chat", "Who can chat"].includes(task[1])
                    ? go(task[1])
                    : go(k, null, task?.[1])
                }
              >
                <I size={17} />
                <span className="grow">
                  {k}
                  {directory && <small>{task ? task[2] + " · " + desc : desc}</small>}
                </span>
                {k === "Follow-ups" && dues > 0 ? (
                  <span className="tag gold">{dues}</span>
                ) : (
                  tab === k && <ChevronRight className="wcaret" size={14} />
                )}
              </B>
            );
          })}
        </section>
      ))}
      {!groups.length && <p>No tools found. Try a different word.</p>}
    </div>
  );
}
function DeskHeading({ page }) {
  const [Icon, purpose] = destinations[page] || [MessagesSquare, "Manage this workspace."];
  return (
    <>
      <span className="wmark">
        <Icon size={22} />
      </span>
      <div className="grow">
        <h2>{page}</h2>
        <small className="purpose">{purpose}</small>
      </div>
    </>
  );
}
function B({ i: I, children, className = "", ...p }) {
  return (
    <button type="button" className={"wb " + className} {...p}>
      {I && <I size={16} />}
      {children}
    </button>
  );
}
function F({ label, value, set, opts, area, empty = "None", ...p }) {
  const props = {
    "aria-label": label,
    value: value ?? "",
    onChange: (e) => set(e.target.value),
    ...p,
  };
  return (
    <label className="wfld">
      {label}
      {opts ? (
        <select {...props}>
          {opts.map((a) => (
            <option key={a} value={a}>
              {a || empty}
            </option>
          ))}
        </select>
      ) : area ? (
        <textarea rows={area} {...props} />
      ) : (
        <input {...props} />
      )}
    </label>
  );
}
function Toggle({ label, value, set }) {
  return (
    <label className="wcheck">
      <input type="checkbox" checked={!!value} onChange={(e) => set(e.target.checked)} />
      {label}
    </label>
  );
}
function Avatar({ c }) {
  return (
    <span className={"wavatar col" + (c.name.charCodeAt(0) % 5)}>
      {c.name
        .split(/\s+/)
        .slice(0, 2)
        .map((a) => a[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
function Welcome({ go, switchTo, connected }) {
  return (
    <div className="wblank wstart">
      <div className="wintro">
        <span className="wgroup">Inbox setup</span>
        <h1>{connected ? "Ready for new conversations" : "Your inbox starts here"}</h1>
        <p>
          {connected
            ? "New messages from approved contacts will appear here."
            : "Connect your number to receive messages. You decide when the AI can reply."}
        </p>
        <div className="wrow wrap">
          <B className={connected ? "" : "solid"} i={Link2} onClick={() => go("Accounts")}>
            Connection settings
          </B>
          <B onClick={() => switchTo("sample")}>Try sample inbox</B>
        </div>
      </div>
      <div className="wstartlist">
        {[
          ["Catalogue", Store, "Products, services and prices", "Set up catalogue"],
          ["Library", FolderOpen, "FAQs, documents and images", "Build your library"],
          ["Replies", SlidersHorizontal, "Agent, job, timing and Auto Reply", "Set up replies"],
        ].map(([key, I, hint, name]) => (
          <B key={key} aria-label={name} onClick={() => go(key)}>
            <I size={20} />
            <span className="grow">
              {name}
              <small>{hint}</small>
            </span>
            <ChevronRight size={16} />
          </B>
        ))}
      </div>
    </div>
  );
}
function DeliveryReview({ rt, c, run, action }) {
  const [receipt, set] = state("");
  const review = (sent) => {
    if (
      window.confirm(
        `Record this message as ${sent ? "sent" : "not sent"}? Nothing will be resent.`,
      )
    )
      run(() =>
        rt.act(() =>
          x.reconcile(rt.d, c, {
            id: action.id,
            key: action.key,
            confirmed: true,
            sent,
            receipt,
          }),
        ),
      );
  };
  return (
    <div className="wdraft">
      <b>Delivery not confirmed. Check WhatsApp before continuing.</b>
      <p>{action.text || (action.asset ? "Attachment" : "Template")}</p>
      <small>
        {time(action.at)} · {action.id}
      </small>
      <F label="WhatsApp receipt ID if sent" value={receipt} set={set} />
      <B disabled={!receipt.trim()} onClick={() => review(true)}>
        Confirm sent
      </B>
      <B disabled={!!receipt.trim()} onClick={() => review(false)}>
        Confirm not sent
      </B>
      <small>AI stays paused until you resume it. No retry.</small>
    </div>
  );
}
function useUnsaved(ref, pending) {
  useLayoutEffect(() => {
    ref.current = !!pending;
    return () => {
      ref.current = false;
    };
  }, [ref, pending]);
}
function canLeave(ref) {
  return !ref.current || window.confirm("Discard unsaved changes?");
}
function Chat({ sessionView, rt, c, go, run, back, connected, mainDirty, filteredOut }) {
  const { d } = rt,
    restore = sessionView.drafts.get(c.peer),
    [text, edit] = state(restore?.text || ""),
    [file, attach] = state(restore?.file || ""),
    [source, copy] = state(restore?.source || null),
    draft = c.draft,
    stale = !!source && !x.currentDraft(d, c, source),
    length = Array.from(text).length,
    limit = x.replyLimit(file),
    [picker, pick] = state(false),
    end = useRef(null),
    mode = x.current(d, c),
    decision =
      c.replyDecision?.key === c.trigger && c.replyDecision?.rev === c.rev ? c.replyDecision : null,
    pinLabel = c.pin ? "Unpin chat" : "Pin chat",
    archiveLabel = c.archived ? "Restore chat" : "Archive chat",
    busy = rt.busy[c.peer],
    assets = d.assets.filter(
      (a) => a.file && ["Send", "Both"].includes(a.access) && x.allowed(a, c, Date.now()),
    ),
    selected = assets.find((a) => a.id === file),
    [, refresh] = useReducer((n) => n + 1, 0);
  effect(() => {
    if (!selected?.expiry) return;
    const ms = Date.parse(selected.expiry + "T23:59:59") + 1 - Date.now();
    if (ms > 2147483647) return;
    const timer = setTimeout(refresh, Math.max(0, ms));
    return () => clearTimeout(timer);
  });
  useLayoutEffect(() => {
    if (text || file) sessionView.drafts.set(c.peer, { text, file, source });
    else sessionView.drafts.delete(c.peer);
  }, [text, file, source, c.peer]);
  useUnsaved(mainDirty, !!(text || file));
  effect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [c.messages.length, c.draft, busy]);
  function cancelDraft() {
    const copied = source === draft;
    if (
      copied &&
      (text !== draft.text || file !== draft.asset) &&
      !window.confirm("Cancel this draft and discard your edits?")
    )
      return;
    run(() => {
      rt.act(() => {
        x.need(draft && draft === c.draft && !rt.busy[c.peer], "Draft changed. Review it again.");
        x.discardDraft(c);
      });
      if (copied) {
        copy(null);
        edit("");
        attach("");
      }
    }, "Draft cancelled. Nothing sent.");
  }
  const send = () =>
    run(async () => {
      x.need(!filteredOut, "Select a conversation in the current results.");
      await rt.send(c, { text, asset: file, source });
      copy(null);
      edit("");
      attach("");
    }, "Accepted by WhatsApp");
  return (
    <div className="wchat">
      <div className="wrow whead">
        <B className="icon back" aria-label="Conversations" i={ChevronLeft} onClick={back} />
        <Avatar c={c} />
        <div className="grow">
          <strong>{c.name}</strong>
          <small>
            {c.access ? levels[c.access.level] : c.job} · {c.stage}
          </small>
        </div>
        <B
          className="quiet"
          i={c.hold ? Play : Hand}
          onClick={() => run(() => (c.hold ? rt.act(() => x.resume(c)) : rt.manual(c)))}
        >
          {c.hold ? "Resume AI" : "Take over"}
        </B>
        <B
          className="wdetails"
          aria-label="Customer details"
          title="Customer details"
          i={UserRound}
          onClick={() => go("Customer details")}
        >
          <span>Details</span>
        </B>
      </div>
      <div className="wthread" role="region" aria-label="Conversation history">
        <div className="day">
          {new Date(c.created).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}
        </div>
        {[...c.messages, ...(c.quarantine || [])]
          .sort((a, b) => a.at - b.at)
          .map((m, i) => {
            const a = d.actions.find((a) => a.id === m.action);
            return (
              <div key={i} className={"bubble " + (m.kind === "in" ? "incoming" : "outgoing")}>
                {m.kind === "ai" && <small>Agent</small>}
                {m.text}
                {m.asset && <small>Attachment: {m.assetLabel || "Earlier attachment"}</small>}
                {m.media?.map((f, i) =>
                  !f.id ? (
                    <small key={i}>Attachment unavailable. Review on the phone.</small>
                  ) : (
                    <B
                      key={f.id}
                      i={Download}
                      onClick={() =>
                        run(async () => {
                          const r = await rt.api("media", {
                            account: d.account,
                            peer: c.peer,
                            id: f.id,
                          });
                          saveFile(
                            "customer-upload.bin",
                            un64(r.bytes),
                            "application/octet-stream",
                          );
                        })
                      }
                    >
                      {f.type || "Media"} · download
                    </B>
                  ),
                )}
                <span className="whour">
                  {time(m.at)} {a?.state || m.status}
                  {a?.state === "read" && <CheckCheck size={13} />}
                </span>
              </div>
            );
          })}
        {busy && (
          <div className="wactivity">
            <i />
            {busy === "Queued" ? "Waiting for the agent. Nothing sent yet." : busy}
          </div>
        )}
        {!busy && !draft && decision && c.messages.at(-1)?.kind === "in" && (
          <div role="status" className="wdraft" style={{ overflowWrap: "anywhere" }}>
            <b>
              {decision.intent === "handoff"
                ? "No reply sent. The agent needs your help."
                : "No reply sent. The agent chose to wait."}
            </b>
            {decision.reason && <p>{decision.reason}</p>}
            {decision.emptyLibrary && (
              <small>No Library entries were included for this reply.</small>
            )}
            <small>
              {c.hold
                ? "Reply here, then choose Resume AI for future messages."
                : "You can reply here or wait for a new message."}
            </small>
          </div>
        )}
        {d.actions
          .filter((a) => a.peer === c.peer && x.reviewable(a))
          .map((action) => (
            <DeliveryReview key={action.id} {...{ rt, c, run, action }} />
          ))}
        {c.suppressed && (
          <small>Marketing off. Review and reply to support requests manually.</small>
        )}
        {!busy &&
          d.submissions
            ?.filter((s) => s.peer === c.peer && s.state === "Unconfirmed")
            .map((s) => (
              <div className="wdraft" key={s.submission_id}>
                Task outcome unknown. Check {s.agent} in session {s.session_id}. Do not retry.
                <small>Private reference: {s.submission_id}</small>
                {s.admission_id && (
                  <B
                    onClick={() =>
                      run(() => rt.reconcile(s), "Receipt checked. Review the agent chat.")
                    }
                  >
                    Check receipt
                  </B>
                )}
              </div>
            ))}
        {c.ticket &&
          rt.native &&
          rt.bridge?.ready &&
          c.ticket.rev === c.rev &&
          c.ticket.key === c.trigger &&
          !busy && <TaskReview key={c.ticket.key} {...{ rt, c, run }} />}
        {draft && !c.reviewMedia && !busy && (
          <div className="wdraft">
            <b className="wrow">
              <Sparkles size={16} />
              Suggested reply
            </b>
            {rt.native && rt.active && rt.bridge?.auto && mode === "Auto" && !draft.auto && (
              <small role="status">Not sent. This reply needs your review.</small>
            )}
            <p>{draft.text}</p>
            {c.reason && <small>{c.reason}</small>}
            <div className="wrow wrap">
              <B
                onClick={() => {
                  copy(draft);
                  edit(draft.text);
                  attach(draft.asset);
                }}
              >
                Use draft
              </B>
              <B i={X} disabled={!!rt.readOnly} onClick={cancelDraft}>
                Cancel draft
              </B>
              <B className="link" onClick={() => go("Teach agent")}>
                Teach agent
              </B>
            </div>
          </div>
        )}
        <div ref={end} />
      </div>
      <div className="wcompose" role="region" aria-label="Reply to customer">
        {c.route?.key === c.trigger && c.route && (
          <small role="status">
            AI job: {c.route.job} · {c.route.count} {c.route.count === 1 ? "match" : "matches"}
            {c.route.reason ? " · " + c.route.reason : ""}
          </small>
        )}
        {c.openQuestions?.length > 0 && (
          <details>
            <summary>Questions to check · {c.openQuestions.length}</summary>
            {x.openQuestions(c).map((q) => (
              <p key={q.id}>{q.text}</p>
            ))}
          </details>
        )}
        {c.coach?.issue && c.coach.key === c.trigger && c.coach.issue !== decision?.reason && (
          <details>
            <summary>Reply review</summary>
            <p>{c.coach.issue}</p>
          </details>
        )}
        <ReplyContext d={d} c={c} />
        {rt.native && mode === "Auto" && (!rt.active || !rt.bridge?.auto) && (
          <div className="wrow wrap">
            <small>Auto Reply is off for this workspace.</small>
            <B className="link" onClick={() => go("Replies")}>
              Manage replies
            </B>
          </div>
        )}
        <div className="wrow wrap">
          <select
            aria-label="Conversation mode"
            disabled={c.hold}
            value={c.mode || ""}
            onChange={(e) => run(() => rt.act(() => x.mode(d, c, e.target.value || null)))}
          >
            <option value="">Default · {d.mode}</option>
            {modes.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <B
            className="link"
            i={Sparkles}
            disabled={
              !!busy ||
              !c.trigger ||
              !!c.reviewMedia ||
              c.suppressed ||
              c.hold ||
              ["Manual", "Blocked"].includes(c.access?.level)
            }
            onClick={() =>
              run(async () => {
                if (mode === "Manual") rt.act(() => x.mode(d, c, "Draft"));
                await rt.generate(c);
              })
            }
          >
            Draft reply
          </B>
          <span className="grow" />
          <B
            className="icon"
            aria-label="Chat reminders"
            title="Follow-ups"
            i={Bell}
            onClick={() => go("Follow-ups")}
          />
          <B
            className="icon"
            title={pinLabel}
            aria-label={pinLabel}
            aria-pressed={!!c.pin}
            i={c.pin ? PinOff : Pin}
            onClick={() => run(() => rt.act(() => (c.pin = !c.pin)))}
          />
          <B
            className="icon"
            title={archiveLabel}
            aria-label={archiveLabel}
            aria-pressed={!!c.archived}
            i={c.archived ? ArchiveRestore : Archive}
            onClick={() =>
              run(() =>
                rt.act(() => {
                  c.archived = !c.archived;
                  c.rev++;
                  c.draft = null;
                }),
              )
            }
          />
        </div>
        {picker && (
          <div className="wstack files">
            {assets.length ? (
              assets.map((a) => (
                <B
                  key={a.id}
                  i={FileText}
                  onClick={() => {
                    attach(a.id);
                    pick(false);
                  }}
                >
                  {a.name}
                </B>
              ))
            ) : (
              <B onClick={() => go("Library")}>Add a shareable file in Library</B>
            )}
          </div>
        )}
        {source && (
          <div className="wrow">
            <small>
              {text === source.text && file === source.asset ? "Copied draft" : "Edited draft"}
              {stale && ". Conversation or policy changed. Review a new draft before sending."}
            </small>
            <B
              onClick={() => {
                copy(null);
                edit("");
                attach("");
              }}
            >
              Discard draft copy
            </B>
          </div>
        )}
        {selected && <Thumb d={d} a={selected} />}
        {file && !selected && (
          <small role="alert">Attachment unavailable. Remove it before sending.</small>
        )}
        {file && (
          <B onClick={() => attach("")} i={X}>
            {selected?.name || "Remove file"}
          </B>
        )}
        <small id="chat-recipient" role="status" style={{ overflowWrap: "anywhere" }}>
          {filteredOut && <strong>Outside current results. Sending is disabled. </strong>}
          To: {c.name} ({c.peer})
        </small>
        <div className="wrow wbox">
          <B
            className="icon"
            i={Paperclip}
            aria-label="Attach file"
            onClick={() => pick(!picker)}
          />
          <textarea
            rows="2"
            aria-label="Message"
            placeholder="Write a message…"
            value={text}
            onChange={(e) => edit(e.target.value)}
          />
          <B
            className="solid"
            i={Send}
            disabled={
              filteredOut ||
              !connected ||
              (!!file && !selected) ||
              stale ||
              length > limit ||
              (!text.trim() && !file)
            }
            aria-describedby="chat-recipient"
            aria-label="Send message"
            onClick={send}
          />
        </div>
        <small>
          {length} / {limit} ·{" "}
          {length > limit
            ? "Shorten before sending."
            : d.account === "sample"
              ? "Sample conversations · Sending is disabled"
              : !connected
                ? "Offline · Sending is disabled"
                : c.hold
                  ? "You are replying. Choose Resume AI for new messages."
                  : rt.native && rt.active && mode === "Auto" && (text.trim() || file)
                    ? "Sending manually pauses AI for this chat. Choose Resume AI afterwards."
                    : "Review before sending. Enter adds a line."}
        </small>
      </div>
    </div>
  );
}
function Inbox({
  sessionView,
  rt,
  c,
  go,
  run,
  select,
  switchTo,
  connected,
  mainDirty,
  q,
  search,
  f,
  filter,
  chat,
  setChat,
}) {
  const d = rt.d,
    rows = x.inbox(d, q, f);
  if (!d.chats.length) return <Welcome {...{ go, switchTo, connected }} />;
  return (
    <div className={"winbox " + (chat ? "chatting" : "")}>
      <aside className="wlist">
        <div className="wrow">
          <h2>Conversations</h2>
          <span className="tag">{rows.length}</span>
        </div>
        <label className="wrow wsearch">
          <Search size={16} />
          <input
            aria-label="Search messages"
            placeholder="Search messages"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <div className="wtabs">
          {["All", "Needs me", "Waiting", "Archived"].map((k) => (
            <B
              key={k}
              aria-pressed={f === k}
              className={f === k ? "on" : ""}
              onClick={() => filter(k)}
            >
              {k}
            </B>
          ))}
        </div>
        <div className="wscroll">
          {rows.map((k) => (
            <button
              key={k.peer}
              aria-current={k === c ? "true" : undefined}
              className={"wperson " + (k === c ? "selected" : "")}
              onClick={() => {
                if (select(k.peer)) {
                  const root = document.activeElement.closest(".winbox");
                  setChat(true);
                  requestAnimationFrame(() => root?.querySelector(".back")?.focus());
                }
              }}
            >
              <Avatar c={k} />
              <div className="grow">
                <div className="wrow">
                  <strong className="ellipsis grow">{k.name}</strong>
                  <small>{k.pin ? "Pinned" : time(k.updated)}</small>
                </div>
                <div className="ellipsis">{k.messages.at(-1)?.text || "Attachment"}</div>
                <span className={"tag " + (k.status === "Needs me" ? "gold" : "")}>{k.status}</span>
              </div>
            </button>
          ))}
          {!rows.length && <p>No matching conversations</p>}
        </div>
      </aside>
      {c ? (
        <Chat
          key={c.peer}
          filteredOut={!rows.includes(c)}
          {...{ sessionView, rt, c, go, run, connected, mainDirty }}
          back={() => {
            const root = document.activeElement.closest(".winbox");
            setChat(false);
            requestAnimationFrame(() => root?.querySelector(".wperson.selected")?.focus());
          }}
        />
      ) : (
        <Welcome {...{ go, switchTo, connected }} />
      )}
    </div>
  );
}
function Behaviour({ value: v, set }) {
  const change = (k, val) => set({ ...v, [k]: val });
  const toggle = (label, k) => <Toggle label={label} value={v[k]} set={(val) => change(k, val)} />;
  const range = (label, k) => (
    <div className="wrange">
      <span>{label}</span>
      <div>
        {["minimum", "maximum"].map((end, i) => (
          <Fragment key={end}>
            {i === 1 && <small>to</small>}
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="20"
              step="1"
              aria-label={label + " " + end}
              value={v[k][i]}
              onChange={(e) =>
                change(
                  k,
                  v[k].map((a, j) =>
                    i === j ? (e.target.value === "" ? "" : Number(e.target.value)) : a,
                  ),
                )
              }
            />
          </Fragment>
        ))}
        <small>sec</small>
      </div>
    </div>
  );
  const custom = v.preset === "Custom";
  return (
    <section
      className="wcard wpacing"
      aria-label="Reply behaviour"
      data-area="timing"
      tabIndex={-1}
    >
      <div className="wrow wrap">
        <h2 className="wtitle grow">
          <Clock3 size={19} />
          Reply behaviour
        </h2>
        <small>Auto replies only</small>
      </div>
      <div role="group" aria-label="Reply timing" className="wtempo">
        {["Instant", "Fast", "Natural", "Custom"].map((k) => (
          <B
            key={k}
            aria-pressed={v.preset === k}
            onClick={() => set(k === "Custom" ? { ...v, preset: k } : x.preset(k, v))}
          >
            {k}
          </B>
        ))}
      </div>
      {custom ? (
        <>
          <div className="wgrid">
            {range("Before reading", "read")}
            {range("Before replying", "reply")}
          </div>
          <small>Use 0 to 20 seconds. Set both numbers to the same value for a fixed delay.</small>
        </>
      ) : (
        <div className="wtimeinfo">
          <Clock3 size={15} />
          <span>
            {
              {
                Instant: "No extra wait. Send as soon as the reply is ready.",
                Fast: "Wait up to 1s before reading, then 1 to 2s after drafting.",
                Natural:
                  "Wait 2 to 5s before reading, then 3 to 8s after drafting. Longer replies take more time.",
              }[v.preset]
            }
          </span>
        </div>
      )}
      <div className="wgrid">
        {toggle("Show typing indicator", "typing")}
        {toggle("Split long replies", "split")}
      </div>
      {custom && (
        <>
          <div className="wgrid">
            {toggle("Adjust delay to reply length", "adapt")}
            <F
              label="Typing speed"
              opts={["Slow", "Natural", "Fast"]}
              value={v.speed}
              set={(s) => change("speed", s)}
              disabled={!v.adapt}
            />
            {toggle("Wait for more messages", "group")}
            {toggle("Pause for new messages", "pause")}
          </div>
          <small>
            Waiting gives customers at least 1.6s to finish. Pause applies that minimum when a new
            message interrupts a reply. Desk always discards stale replies.
          </small>
        </>
      )}
      {v.split && (
        <>
          {custom && range("Between messages", "gap")}
          <small>
            Up to 3 messages at natural breaks, {v.gap[0]} to {v.gap[1]} seconds apart.
          </small>
        </>
      )}
      {v.typing && <small>On WhatsApp Cloud, showing typing also marks the message as read.</small>}
    </section>
  );
}
function catalogueFingerprint({ shelves = {}, ...current }) {
  const ordered = (row) => Object.entries(row).sort(([a], [b]) => a.localeCompare(b));
  const relevant = Object.entries(shelves)
    .filter(
      ([, v]) =>
        v.items.length ||
        v.description ||
        v.custom?.length ||
        Object.keys(v).some((k) => !["kind", "items", "description", "custom"].includes(k)),
    )
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([ordered(current), relevant.map(([k, v]) => [k, ordered(v)])]);
}
function Catalogue({ sessionView, rt, mainDirty, run, go, fromReplies, fromSettings }) {
  const d = rt.d,
    [business, setBusiness] = state(() => sessionView.inventory?.business || cat.settings(d)),
    [editing, setEditing] = state(sessionView.inventory?.editing || null),
    baseline = useRef(sessionView.inventory?.baseline || JSON.stringify(cat.settings(d)));
  const changed = catalogueFingerprint(business) !== catalogueFingerprint(cat.settings(d));
  useLayoutEffect(() => {
    if (!changed && !editing) baseline.current = JSON.stringify(cat.settings(d));
    sessionView.inventory =
      changed || editing ? { business, editing, baseline: baseline.current } : null;
  });
  useUnsaved(mainDirty, changed || !!editing);
  const save = () => {
    x.need(!rt.switching && !rt.connecting, "Wait for the connection check to finish.");
    x.need(!editing, "Finish editing the catalogue or cancel the open form first.");
    cat.validate(business);
    if (!changed) return;
    x.need(
      baseline.current === JSON.stringify(cat.settings(d)),
      "This catalogue changed. Review the saved version before editing again.",
    );
    if (
      !bonded &&
      d.account !== "sample" &&
      (rt.active || rt.savedMode() !== "Manual") &&
      !window.confirm(
        "Update the active catalogue and business details for new enquiries? Pending replies will be cancelled. Your current reply permissions will stay the same.",
      )
    )
      return false;
    if (bonded) rt.disarm();
    rt.act(() => {
      d.business = structuredClone(business);
      x.bump(d);
      rt.cancelPendingReplies();
    });
  };
  return (
    <article className="wpage winventory">
      <header className="wrow wrap wbar">
        <div className="grow">
          <h1>Catalogue</h1>
          <p>Products, services and listings for customer enquiries.</p>
        </div>
        {fromSettings && (
          <B i={ChevronLeft} onClick={() => go("Settings")}>
            Back to Settings
          </B>
        )}
        {fromReplies && (
          <B i={ChevronLeft} onClick={() => go("Replies", null, "business")}>
            Back to Replies
          </B>
        )}
        <Dirty value={!!editing || changed} />
        <B
          className="solid"
          disabled={rt.switching || rt.readOnly}
          onClick={() => run(save, "Catalogue saved")}
        >
          Save catalogue
        </B>
      </header>
      <BusinessSetup d={d} standalone {...{ business, setBusiness, editing, setEditing, run }} />
    </article>
  );
}
function Dirty({ value }) {
  return value ? (
    <span role="status" className="tag gold">
      Unsaved changes
    </span>
  ) : null;
}
function Shortcuts({ links, name }) {
  const ref = useRef(null),
    [active, mark] = state(Object.keys(links)[0]);
  useLayoutEffect(() => {
    const bar = ref.current,
      owner = bar.closest("main,.wbody"),
      header = owner.querySelector(".wbar,.wcounterparty");
    const measure = () => {
      const top =
        header && getComputedStyle(header).position === "sticky" ? header.offsetHeight : 0;
      bar.style.top = top + "px";
      owner.style.scrollPaddingTop = top + bar.offsetHeight + 12 + "px";
    };
    const focus = (e) => {
      let target = e.target.closest("[data-area]");
      if (target && links[target.dataset.area]) mark(target.dataset.area);
    };
    const track = () => {
      const sections = [...owner.querySelectorAll("[data-area]")].filter(
        (s) => links[s.dataset.area] && s.getClientRects().length,
      );
      const top = bar.getBoundingClientRect().bottom + 24;
      const current =
        sections.filter((s) => s.getBoundingClientRect().top <= top).at(-1) || sections[0];
      if (current) mark(current.dataset.area);
    };
    const layout = () => {
      measure();
      if (links.invoice) {
        const title = owner.querySelector('[data-area="invoice"]');
        if (title) {
          const prior = parseFloat(owner.style.getPropertyValue("--end-gap")) || 0;
          const tail =
            owner.scrollHeight -
            title.getBoundingClientRect().top +
            owner.getBoundingClientRect().top -
            owner.scrollTop -
            prior;
          owner.style.setProperty(
            "--end-gap",
            Math.max(
              0,
              Math.ceil(owner.clientHeight - parseFloat(owner.style.scrollPaddingTop) - tail + 1),
            ) + "px",
          );
        }
      }
    };
    let width = owner.clientWidth;
    const obs = new ResizeObserver(() => {
      layout();
      if (width !== owner.clientWidth) {
        width = owner.clientWidth;
        const selected = document.activeElement;
        if (selected?.dataset.area && owner.contains(selected))
          selected.scrollIntoView({ block: "start", inline: "nearest" });
        const b = bar.querySelector("[aria-current]");
        if (b) bar.scrollLeft = b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2;
      }
    });
    obs.observe(bar);
    obs.observe(owner);
    if (header) obs.observe(header);
    layout();
    if (links.invoice) owner.addEventListener("scroll", track);
    owner.addEventListener("focusin", focus);
    return () => {
      obs.disconnect();
      owner.removeEventListener("scroll", track);
      owner.removeEventListener("focusin", focus);
      owner.style.scrollPaddingTop = "";
      owner.style.removeProperty("--end-gap");
    };
  }, []);
  useLayoutEffect(() => {
    const b = ref.current.querySelector("[aria-current]");
    if (b) ref.current.scrollLeft = b.offsetLeft - (ref.current.clientWidth - b.offsetWidth) / 2;
  }, [active]);
  function jump(e, key) {
    const owner = ref.current.closest("main,.wbody"),
      section = owner.querySelector(`[data-area="${key}"]`);
    if (!section) return;
    mark(key);
    if (section.tagName === "DETAILS") section.open = true;
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: "start", inline: "nearest" });
  }
  return (
    <div ref={ref} role="navigation" aria-label={name} className="wjumps">
      {Object.entries(links).map(([k, n]) => (
        <B
          key={k}
          data-section={k}
          aria-current={active === k ? "location" : undefined}
          className="quiet"
          onClick={(e) => jump(e, k)}
        >
          {n}
        </B>
      ))}
    </div>
  );
}
function BusinessSetup({
  d,
  business: b,
  setBusiness,
  editing,
  setEditing,
  run,
  standalone = false,
}) {
  const open = true,
    [q, filter] = state(""),
    [limit, more] = state(15),
    [tab, choose] = state("All"),
    [attr, pick] = state(""),
    [expr, search] = state(""),
    [lookup, find] = state("");
  const { items } = b,
    cars = b.kind === "Car sales",
    property = b.kind === "Property",
    e = editing?.row,
    s = cat.spec(b),
    { noun, plural } = s,
    fields = cat.fieldsFor(b),
    apply = "Save catalogue";
  const bind = (k) => ({ value: b[k], set: (v) => setBusiness({ ...b, [k]: v }) });
  const change = (updates) => setEditing({ ...editing, row: { ...e, ...updates } });
  const field = (k) => ({ value: e?.[k] || "", set: (v) => change({ [k]: v }) });
  const linked = e?.fileIds || [],
    assets = d.assets.filter((a) => cat.linkable(a)),
    byId = new Map(assets.map((a) => [a.id, a]));
  const available = items.filter((it) => cat.available(it)).length;
  const reset = () => {
    filter("");
    choose("All");
    pick("");
    search("");
    more(15);
    find("");
  };
  const add = (row) => {
    find("");
    setEditing({ row: row || cat.blank(b), original: row });
  };
  function replace(rows) {
    cat.validate({ ...b, items: rows });
    setBusiness({ ...b, items: rows });
    setEditing(null);
    reset();
  }
  const get = (row) => ({
    ...Object.fromEntries([
      [s.category, row.category],
      [s.area, row.area],
      ["Reference", row.ref],
      ["Offer", row.offer],
      [s.price, row.price],
      ...(property ? [["Bedrooms", row.rooms]] : []),
    ]),
    ...cat.publicAttributes(b, row),
  });
  const filterFields = [
    s.category,
    s.area,
    ...Object.values(fields),
    ...(property ? ["Bedrooms"] : []),
    "Offer",
    s.price,
    "Reference",
  ];
  const match = (text, word) => text.toLowerCase().includes(word.trim().toLowerCase());
  const visible = items.filter((it) => {
    if (
      tab !== "All" &&
      !(tab === "Available"
        ? cat.available(it)
        : tab === "Not available"
          ? !cat.available(it)
          : it.status === tab)
    )
      return false;
    if (!q && !expr) return true;
    const props = get(it);
    return (
      (!expr || match(props[attr] || "", expr)) &&
      (!q || match([it.title, it.details, ...Object.values(props)].join(" "), q))
    );
  });
  const safeChoices = (list, value) => (value && !list.includes(value) ? [value, ...list] : list);
  const attachments = assets.filter(
    (a) => !linked.includes(a.id) && match(a.name + " " + a.file.name, lookup),
  );
  const uniqueStates = [...new Set([...s.states, ...items.map((it) => it.status)])];
  return (
    <section
      className="wcard wcatalogue"
      tabIndex={-1}
      data-area="business"
      aria-label="Business settings"
    >
      <div className="wrow wrap">
        <div className="grow">
          <h2 className="wtitle">
            <Store size={19} />
            My business
          </h2>
          <small>Choose what you sell and which catalogue to use.</small>
          {cars && <p>Give each demo car a unique reference. Save, then open Pipeline and choose a buyer for Vehicle deal. Staff review all AI-written replies, even with Auto on.</p>}
        </div>
      </div>
      <div className="wgrid">
        <F
          label="Business type"
          opts={cat.kinds}
          disabled={!!editing}
          value={b.kind}
          set={(kind) =>
            run(() => {
              setBusiness(cat.switchKind(b, kind));
              reset();
            })
          }
        />
        <F
          label="What do you offer?"
          placeholder={
            cars
              ? "New and used cars, trade-ins"
              : property
                ? "Homes for sale and rent"
                : "Your products or services"
          }
          maxLength={450}
          {...bind("description")}
        />
      </div>
      <small>
        Each business type keeps its own items. Only the type you save is used for enquiries.
        Library and replies are shared within this workspace.
      </small>

      {open && (
        <>
          <div className="wstock">
            <div className="wrow wrap">
              <h2 className="wtitle grow">{plural}</h2>
              <span className="tag usable">{available} available</span>
              <span>{items.length} total</span>
            </div>
            <small>Public details only. Choose {apply} to apply changes.</small>
            {standalone && !b.smart && (
              <p>
                AI matching is off. To use this catalogue, turn on “Let AI choose the job” in
                Replies.
              </p>
            )}
          </div>
          {!editing && (
            <>
              <div className="wrow wrap">
                <B className="solid" i={Plus} onClick={() => add()}>
                  Add {noun}
                </B>
                <B i={Download} onClick={() => run(() => excel.download(b))}>
                  Excel template
                </B>
                <B i={FileText} onClick={() => setEditing({ excel: true })}>
                  Import Excel
                </B>
                <B onClick={() => setEditing({ paste: "" })}>Paste rows</B>
              </div>
              {cat.extensible(b) && (
                <div className="wcustom47">
                  <div className="wrow wrap">
                    <strong className="grow">Custom fields</strong>
                    <B
                      i={Plus}
                      disabled={b.custom?.length >= 12}
                      onClick={() => setEditing({ custom: "" })}
                    >
                      Add field
                    </B>
                  </div>
                  <small>
                    Add public details such as material or finish before downloading the template.
                    Remove only unused fields.
                  </small>
                  <div className="wrow wrap">
                    {(b.custom || []).map((k) => (
                      <B
                        key={k}
                        disabled={items.some((it) => it.attrs?.[k])}
                        i={X}
                        aria-label={"Remove field " + k}
                        onClick={() => {
                          reset();
                          setBusiness({
                            ...b,
                            custom: b.custom.filter((f) => f !== k),
                            items: items.map((it) =>
                              it.attrs
                                ? {
                                    ...it,
                                    attrs: Object.fromEntries(
                                      Object.entries(it.attrs).filter(([id]) => id !== k),
                                    ),
                                  }
                                : it,
                            ),
                          });
                        }}
                      >
                        {k}
                      </B>
                    ))}
                  </div>
                </div>
              )}
              {!items.length ? (
                <div className="wempty47">
                  <Store size={23} />
                  <strong>Add your first {noun}</strong>
                  <small>
                    {[s.title, s.category, ...Object.values(fields).slice(0, 3), s.price].join(
                      " · ",
                    )}
                  </small>
                </div>
              ) : (
                <>
                  <div className="wfilters47">
                    <F label="Search catalogue" value={q} set={filter} />
                    <F
                      label="Availability"
                      value={tab}
                      opts={[
                        "All",
                        "Available",
                        "Not available",
                        ...uniqueStates.filter((v) => v !== "Available"),
                      ]}
                      set={choose}
                    />
                    <F
                      label="Filter by"
                      value={attr}
                      opts={["", ...filterFields]}
                      empty="Any field"
                      set={(v) => {
                        pick(v);
                        search("");
                      }}
                    />
                    {attr && (
                      <F label="Filter value" placeholder={attr} value={expr} set={search} />
                    )}
                  </div>
                  <div className="wrow wrap">
                    <small className="grow">
                      Showing {Math.min(limit, visible.length)} of {visible.length}
                    </small>
                    {(attr || q || tab !== "All") && <B onClick={reset}>Clear filters</B>}
                  </div>
                  {visible.slice(0, limit).map((it) => {
                    const docs = (it.fileIds || []).map((id) => byId.get(id)).filter(Boolean),
                      photo = docs.find((a) => a.file.type.startsWith("image/"));
                    return (
                      <div key={it.ref} className="wrow wrap wlisting">
                        {photo && <ImagePreview key={photo.id} d={d} a={photo} />}
                        <div className="grow">
                          <strong>{it.title}</strong>
                          <small>
                            {[
                              it.ref,
                              it.category,
                              it.area,
                              it.offer,
                              it.price &&
                                "RM " + it.price + (it.offer === "Rent" ? " / month" : ""),
                              it.rooms && it.rooms + " bedrooms",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                          <small>
                            {[
                              ...Object.entries(cat.publicAttributes(b, it))
                                .slice(0, 4)
                                .map(([k, v]) => k + ": " + v),
                              docs.length ? docs.length + " linked" : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </div>
                        <span className={"tag " + (cat.available(it) ? "usable" : "")}>
                          {it.status === "Available" && !cat.available(it)
                            ? "Not available"
                            : it.status}
                        </span>
                        <B aria-label={"Edit " + it.ref} onClick={() => add(it)}>
                          Edit
                        </B>
                        <B
                          className="danger"
                          aria-label={"Remove " + it.ref}
                          onClick={() =>
                            window.confirm("Remove " + it.ref + " when you save changes?") &&
                            replace(items.filter((v) => v !== it))
                          }
                        >
                          Remove
                        </B>
                      </div>
                    );
                  })}
                  {!visible.length && <small>No matches. Try another search.</small>}
                  {visible.length > limit && <B onClick={() => more(limit + 30)}>Show more</B>}
                </>
              )}
            </>
          )}
          {editing?.custom !== undefined && (
            <>
              <F
                label="Field name"
                maxLength={40}
                placeholder="Material"
                value={editing.custom}
                set={(custom) => setEditing({ custom })}
              />
              <div className="wrow wrap">
                <B
                  className="solid"
                  onClick={() =>
                    run(() => {
                      const next = { ...b, custom: [...(b.custom || []), editing.custom.trim()] };
                      cat.validate(next);
                      setBusiness(next);
                      setEditing(null);
                    })
                  }
                >
                  Keep field
                </B>
                <B onClick={() => setEditing(null)}>Cancel field</B>
              </div>
            </>
          )}
          {(editing?.excel || editing?.paste !== undefined) && (
            <>
              <h3>{editing.excel ? "Import Excel" : "Copy from a spreadsheet"}</h3>
              <small>
                Use the {b.kind} template. Include its header. Add up to 2,000 items in total, each
                with a unique reference. Use YYYY-MM-DD dates and numbers for RM.
              </small>
              <code>{cat.headers(b).join(" · ")}</code>
              <small>
                Offer: {s.offer.join(", ")}. Status: {s.states.join(", ")}.
              </small>
              {editing.excel ? (
                <>
                  <label className="wfld">
                    Excel file
                    <input
                      type="file"
                      accept=".xlsx"
                      disabled={editing.loading}
                      onChange={(ev) => {
                        const file = ev.target.files?.[0];
                        ev.target.value = "";
                        if (file)
                          run(async () => {
                            setEditing({ excel: true, loading: true });
                            try {
                              const rows = await excel.readSheet(b, file);
                              setEditing({ excel: true, rows });
                            } catch (err) {
                              setEditing({ excel: true });
                              throw err;
                            }
                          });
                      }}
                    />
                  </label>
                  {editing.loading && <span>Checking rows…</span>}
                  {editing.rows && (
                    <div className="wcustom47">
                      <strong>{editing.rows.length} ready to add</strong>
                      {editing.rows.slice(0, 5).map((row) => (
                        <small key={row.ref}>
                          {row.ref} · {row.title} · {row.status}
                        </small>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <F
                  label="Spreadsheet rows"
                  area={5}
                  value={editing.paste}
                  set={(paste) => setEditing({ paste })}
                />
              )}
              <div className="wrow wrap">
                <B
                  className="solid"
                  disabled={editing.excel && !editing.rows}
                  onClick={() =>
                    run(() =>
                      replace([...items, ...(editing.rows || cat.importRows(b, editing.paste))]),
                    )
                  }
                >
                  Add rows
                </B>
                <B disabled={editing.loading} onClick={() => setEditing(null)}>
                  Cancel import
                </B>
              </div>
            </>
          )}
          {e && (
            <div className="wed47">
              <div className="wrow wrap">
                <h3 className="grow">
                  {editing.original ? "Edit" : "New"} {noun}
                </h3>
                <small>{b.kind}</small>
              </div>
              <fieldset>
                <legend>1. Basic information</legend>
                <div className="wgrid">
                  <F label="Reference" maxLength={40} placeholder="A1" {...field("ref")} />
                  <F
                    label={s.title}
                    placeholder={cars ? "Optional if brand and model are filled" : "Public name"}
                    maxLength={120}
                    {...field("title")}
                  />
                  <F label={s.category} maxLength={120} {...field("category")} />
                  <F label={s.area} maxLength={120} {...field("area")} />
                </div>
              </fieldset>
              {(property || Object.keys(fields).length > 0) && (
                <fieldset>
                  <legend>2. Details</legend>
                  <div className="wgrid">
                    {property && <F label="Bedrooms" inputMode="numeric" {...field("rooms")} />}
                    {Object.entries(fields).map(([id, label]) => (
                      <F
                        key={id}
                        label={label}
                        type={id === "departure" ? "date" : "text"}
                        maxLength={180}
                        value={e.attrs?.[id] || ""}
                        set={(v) => change({ attrs: { ...e.attrs, [id]: v } })}
                      />
                    ))}
                  </div>
                </fieldset>
              )}
              <fieldset>
                <legend>
                  {property || Object.keys(fields).length ? "3" : "2"}. Pricing and availability
                </legend>
                <div className="wgrid">
                  {(s.offer.length > 1 || !s.offer.includes(e.offer)) && (
                    <F label="Offer" opts={safeChoices(s.offer, e.offer)} {...field("offer")} />
                  )}
                  <F
                    label={s.price}
                    inputMode="decimal"
                    placeholder={e.offer === "Rent" ? "Monthly rent" : "Numbers only"}
                    {...field("price")}
                  />
                  <F label="Status" opts={safeChoices(s.states, e.status)} {...field("status")} />
                  <F type="date" label="Available until" {...field("until")} />
                </div>
                <small>
                  {e.offer === "Rent" ? "Monthly rent. " : ""}Only available, unexpired items can
                  match.
                  {b.kind === "Retail"
                    ? " Zero stock is excluded."
                    : b.kind === "Travel agency"
                      ? " Past departures and zero seats are excluded."
                      : ""}
                </small>
                <F area={2} label="Public details" maxLength={600} {...field("details")} />
              </fieldset>
              <fieldset>
                <legend>Images and documents · {linked.length}/12</legend>
                <small>
                  Upload files in Library first. Link workspace-wide files here. The AI can match
                  files already approved for sending. Linking never grants access or sends a file.
                </small>
                {linked.map((id, i) => {
                  const a = byId.get(id);
                  return (
                    <div className="wrow wrap" key={id}>
                      {a?.file.type.startsWith("image/") && <ImagePreview a={a} d={d} />}
                      <span className="grow">
                        {a ? a.name + " · " + a.access : "File no longer available"}
                      </span>
                      <B
                        aria-label={"Unlink " + (a?.name || i + 1)}
                        onClick={() => change({ fileIds: linked.filter((v) => v !== id) })}
                      >
                        Unlink
                      </B>
                    </div>
                  );
                })}
                {assets.length > 0 && (
                  <>
                    <F label="Find Library files" value={lookup} set={find} />
                    {attachments.slice(0, 10).map((a) => (
                      <div className="wrow wrap" key={a.id}>
                        <span className="grow">
                          {a.name} · {a.file.name} · {a.access}
                        </span>
                        <B
                          i={Paperclip}
                          disabled={linked.length >= 12}
                          aria-label={"Link " + a.name}
                          onClick={() => change({ fileIds: [...linked, a.id] })}
                        >
                          Link
                        </B>
                      </div>
                    ))}
                    {attachments.length > 10 && <small>Search by name to narrow the list.</small>}
                  </>
                )}
              </fieldset>
              <div className="wrow wrap">
                <B
                  className="solid"
                  onClick={() =>
                    run(() => {
                      const done = cat.finish(b, e);
                      replace(
                        editing.original
                          ? items.map((it) => (it === editing.original ? done : it))
                          : [...items, done],
                      );
                    })
                  }
                >
                  Keep {noun}
                </B>
                <B onClick={() => setEditing(null)}>Cancel {noun}</B>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Replies({ rt, run, go, role, setRole, mainDirty }) {
  const d = rt.d,
    [business, setBusiness] = state(() => cat.settings(d)),
    changedBusiness = JSON.stringify(business) !== JSON.stringify(cat.settings(d)),
    [j, set] = state(() => x.job(d, role)),
    [m, choose] = state(d.mode),
    [timing, setTiming] = state(() => x.timing(d.timing)),
    [intake, setIntake] = state(!!d.intake),
    [attach, media] = state(!!d.mediaAI),
    bind = (k) => ({ value: j[k], set: (v) => set({ ...j, [k]: v }) });
  const changedJob = JSON.stringify(j) !== JSON.stringify(x.job(d, role));
  const nativeDesk = !bonded && d.account !== "sample";
  const online = rt.native && rt.bridge?.ready && rt.bridge.account === rt.acct;
  const resuming = !!(rt.reconnecting || rt.connecting);
  const auto =
    !!(rt.active && rt.bridge?.auto && online) || (resuming && rt.savedMode() === "Auto");
  const editing =
    intake !== !!d.intake ||
    changedBusiness ||
    changedJob ||
    attach !== !!d.mediaAI ||
    JSON.stringify(timing) !== JSON.stringify(x.timing(d.timing));
  async function changeReply(mode) {
    if (auto || (rt.active && mode === "Draft")) {
      rt.disarm();
      return;
    }
    x.need(!editing, "Save your changes before turning replies on.");
    if (
      mode === "Auto" &&
      !window.confirm(
        "Turn on Auto Reply for new messages from eligible contacts? " +
          (rt.reconnectEnabled
            ? "Replies will resume after automatic reconnects, including after restarts. "
            : "Replies will run for this connection only. ") +
          "Manual chats and access rules still apply.",
      )
    )
      return;
    await rt.selectReplyMode(mode);
    choose(d.mode);
  }
  useUnsaved(
    mainDirty,
    intake !== !!d.intake ||
      changedBusiness ||
      changedJob ||
      m !== d.mode ||
      attach !== !!d.mediaAI ||
      JSON.stringify(timing) !== JSON.stringify(x.timing(d.timing)),
  );
  function save() {
    const config = x.timing(timing),
      prev = x.job(d, role);
    x.need(!rt.switching && !rt.connecting, "Wait for the connection check to finish.");
    x.need(
      j.fields.every((a) => a.name.trim()) &&
        new Set(j.fields.map((f) => f.name.trim().toLowerCase())).size === j.fields.length,
      "Name each question once",
    );
    x.validateJob(j);
    cat.validate(business);
    const changed = [
      ["agent", "agent"],
      ["manager", "reviewer"],
      ["instructions", "instructions"],
      ["from", "hours"],
      ["until", "hours"],
      ["fields", "questions"],
      ["unknown", "unanswered questions"],
    ]
      .filter(([k]) => JSON.stringify(j[k]) !== JSON.stringify(prev[k]))
      .map(([, label]) => label);
    if (intake !== !!d.intake) changed.push("booking enquiries");
    if (changedBusiness) changed.push("business and catalogue");
    const firstUse = business.smart && !d.business?.smart;
    if (attach !== !!d.mediaAI) changed.push("media sharing");
    if (
      firstUse ||
      (nativeDesk &&
        changed.length &&
        (rt.active || rt.savedMode() !== "Manual" || (attach && !d.mediaAI)))
    ) {
      const details =
        (firstUse
          ? " Your reply agent will choose jobs for regular enquiries. It can use the selected job’s instructions, approved Library information and public listings. Access and review rules still apply."
          : "") +
        (attach && !d.mediaAI ? " Customer media may be sent to your model provider." : "");
      if (
        !window.confirm(
          `Apply changes to ${[...new Set(changed)].join(", ")}${changedBusiness ? "" : " for " + role}?${details} ${auto ? "Auto Reply will stay on for eligible new messages." : "This does not turn on Auto Reply."}`,
        )
      )
        return false;
    }
    if (
      !nativeDesk &&
      m === "Auto" &&
      d.mode !== "Auto" &&
      !window.confirm("Use Auto for eligible replies?")
    )
      return false;
    if (bonded) rt.disarm();
    rt.act(() => {
      x.configure(d, j);
      if (changedBusiness) d.business = structuredClone(business);
      rt.cancelPendingReplies();
      if (!nativeDesk && d.mode !== m) x.mode(d, null, m);
      d.intake = intake;
      d.mediaAI = attach;
      d.timing = config;
    });
    set(x.job(d, role));
  }
  return (
    <article className="wpage wsettings">
      <div className="wrow wrap wbar">
        <div className="grow">
          <h1>Replies</h1>
          <Dirty value={editing || m !== d.mode} />
        </div>
        {!bonded && d.account !== "sample" && (
          <B i={Users} onClick={() => go("Who can chat")}>
            Who can chat
          </B>
        )}
        <B i={Play} onClick={() => go("Test chat")}>
          Test chat
        </B>
        <B className="solid" disabled={rt.switching} onClick={() => run(save, "Replies saved")}>
          Save replies
        </B>
      </div>
      <Shortcuts
        name="Reply sections"
        links={{
          ...(nativeDesk ? { mode: "Auto Reply" } : {}),
          job: "Job & agent",
          business: "Business",
          timing: "Timing",
          style: "Style",
          questions: "Questions",
          limits: "Hours & review",
        }}
      />
      <section className="wcard">
        <Toggle label="Allow automatic booking enquiries" value={intake} set={setIntake} />
        <small>
          Regular contacts only. A second AI check reviews preferences, package details and open
          slots. Confirmations, payments and changes stay with you.
        </small>
      </section>
      {nativeDesk && (
        <section
          data-area="mode"
          aria-label="Sending permissions"
          tabIndex={-1}
          className={"wcard wauto" + (auto ? " enabled" : "")}
        >
          <div className="wrow">
            <div className="grow">
              <strong>
                {rt.switching
                  ? "Checking permissions…"
                  : auto
                    ? "Auto Reply is on"
                    : "Auto Reply is off"}
              </strong>
              <small>
                {resuming && auto
                  ? "Replies will resume after reconnecting. Switch off to stay paused."
                  : !online
                    ? "Connect WhatsApp to turn on replies."
                    : auto
                      ? "New eligible messages get a reply. Manual chats stay with you."
                      : rt.active
                        ? "Drafts only. You decide what to send."
                        : "You reply to messages yourself."}
              </small>
            </div>
            <button
              type="button"
              role="switch"
              aria-label="Auto Reply"
              aria-checked={auto}
              className="wa-switch"
              disabled={(!auto && (!online || resuming)) || rt.readOnly || rt.switching}
              onClick={() => run(() => changeReply("Auto"))}
            />
          </div>
          {!online ? (
            <B onClick={() => go("Accounts")}>Connection settings</B>
          ) : (
            !auto && (
              <B
                disabled={rt.switching || rt.readOnly}
                onClick={() => run(() => changeReply("Draft"))}
              >
                {rt.active ? "Pause drafts" : "Enable drafts"}
              </B>
            )
          )}
        </section>
      )}
      <section className="wcard" data-area="job" tabIndex={-1} aria-label="Job and agent">
        <div>
          <h2 className="wtitle">
            <UserRound size={19} />
            Job &amp; agent
          </h2>
          <small>Job is the task you’re editing. Agent is the AI that replies.</small>
        </div>
        <div className={nativeDesk ? "wgrid" : "wgrid three"}>
          {!nativeDesk && <F label="Reply mode" opts={modes} value={m} set={choose} />}
          <F label="Job" opts={roles} value={role} set={(v) => canLeave(mainDirty) && setRole(v)} />
          <F
            label="Agent"
            empty={
              nativeDesk && replyAgents(rt).includes(d.connection?.policy?.agent)
                ? "Account: " + d.connection.policy.agent
                : "None"
            }
            opts={["", ...replyAgents(rt)]}
            {...bind("agent")}
          />
        </div>
        <small>
          {nativeDesk
            ? "Approvals, sensitive requests and files stay with you."
            : m === "Manual"
              ? "You reply. AI stays quiet."
              : m === "Draft"
                ? "AI suggests replies. You decide what to send."
                : "Eligible answers only. Approvals, sensitive requests and files stay with you."}{" "}
          {business.smart
            ? "Job selects which instructions to edit. The approved contact agent stays the same."
            : "New customers start in Service. Modes apply across jobs."}
        </small>
      </section>
      <section className="wcard" data-area="business" tabIndex={-1}>
        <div className="wrow wrap">
          <div className="grow">
            <h2>My business</h2>
            <small>
              {business.kind} · {business.items.length} in catalogue
            </small>
          </div>
          <B i={BookOpen} onClick={() => go("Catalogue")}>
            Manage catalogue
          </B>
        </div>
        <Toggle
          label="Let AI choose the job"
          value={business.smart}
          set={(smart) => setBusiness({ ...business, smart })}
        />
        <small>
          Match enquiries with a job and available items. This does not turn on Auto Reply. Booking,
          finance and admin replies still need review.
        </small>
      </section>
      <Behaviour value={timing} set={setTiming} />
      <div className="wcard" role="group" aria-label="Reply style" data-area="style" tabIndex={-1}>
        <h2 className="wtitle">
          <Pencil size={18} />
          How should I reply?<span className="tag">{role}</span>
        </h2>
        <div className="wgrid three">
          <F
            label="Language"
            opts={["Match customer", "English", "Bahasa Melayu", "Mandarin", "Tamil"]}
            {...bind("language")}
          />
          <F
            label="Tone"
            opts={["Friendly", "Casual", "Professional", "Warm", "Direct"]}
            {...bind("tone")}
          />
          <F label="Length" opts={["Short", "Balanced", "Detailed"]} {...bind("length")} />
        </div>
        <F area={4} label="Instructions" {...bind("instructions")} />
        <div className="wrow wrap">
          <Toggle label="Ask one question at a time" {...bind("one")} />
          <Toggle label="Allow emojis" {...bind("emoji")} />
        </div>
      </div>
      <div
        className="wcard"
        role="group"
        aria-label="Questions"
        data-area="questions"
        tabIndex={-1}
      >
        <div className="wrow wrap">
          <h2 className="grow wtitle">What do you need to know?</h2>
          <B
            i={Plus}
            onClick={() => set({ ...j, fields: [...j.fields, { name: "", when: "Now" }] })}
          >
            Add question
          </B>
        </div>
        <small>Collect only missing details. The agent decides when to ask.</small>
        {j.fields.map((a, i) => (
          <div key={i} className="wrow">
            <F
              label={"Question " + (i + 1)}
              placeholder="e.g. Preferred day"
              value={a.name}
              set={(name) =>
                set({ ...j, fields: j.fields.map((f, n) => (i === n ? { ...f, name } : f)) })
              }
            />
            <F
              label="Needed"
              value={a.when}
              opts={["Now", "Booking", "Quotation", "Optional"]}
              set={(when) =>
                set({ ...j, fields: j.fields.map((f, n) => (i === n ? { ...f, when } : f)) })
              }
            />
            <B
              i={X}
              aria-label="Remove question"
              onClick={() => set({ ...j, fields: j.fields.filter((_, n) => i !== n) })}
            />
          </div>
        ))}
      </div>
      <details className="wcard" tabIndex={-1} data-area="limits">
        <summary>Hours, manager and media</summary>
        <div className="wgrid">
          <F label="From" type="time" {...bind("from")} />
          <F label="Until" type="time" {...bind("until")} />
          <F
            label="Manager review"
            opts={["", ...replyAgents(rt)]}
            {...bind("manager")}
          />
          <F label="If unsure" opts={["Ask me", "Ask for clarification"]} {...bind("unknown")} />
        </div>
        <Toggle
          label="Include supported customer images and clips in model requests for this account"
          value={attach}
          set={media}
        />
        <small>
          Uses local time. The agent receives chat context through its configured provider. Sessions
          may be retained by Hermes.
        </small>
        {j.history.length > 0 && (
          <B
            onClick={() =>
              run(() => {
                if (changedJob && !window.confirm("Discard unsaved job changes?")) return false;
                if (
                  nativeDesk &&
                  (rt.active || rt.savedMode() !== "Manual") &&
                  !window.confirm(
                    "Restore the previous instructions, hours and agent for new messages? Your current reply permissions will stay the same.",
                  )
                )
                  return false;
                rt.act(() => {
                  x.undo(d, role);
                  rt.cancelPendingReplies();
                });
                set(x.job(d, role));
              }, "Earlier version restored")
            }
          >
            Restore previous version
          </B>
        )}
      </details>
    </article>
  );
}

function Thumb({ d, a }) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(a?.file?.type) || !a.file.id) return null;
  return <ImagePreview key={[d.account, a.id, a.file.id, a.file.type].join(":")} d={d} a={a} />;
}
function ImagePreview({ d, a }) {
  const [url, set] = state("");
  effect(() => {
    let mounted = true;
    blob(d.account, a.file.id)
      .then((v) => {
        if (mounted && v) set("data:" + a.file.type + ";base64," + v);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [d.account, a.file.id, a.file.type]);
  return url ? <img className="thumb" alt={a.name} src={url} /> : null;
}
function ReplyContext({ d, c }) {
  const routed = c.route && c.route.key === c.trigger && c.route.job !== c.job;
  const { included, excluded, restricted, messages } = x.contextWindow(
    routed ? { ...d, assets: d.assets.filter((a) => !a.case || !a.role) } : d,
    routed ? { ...c, job: c.route.job } : c,
    Date.now(),
  );
  if (c.access && !["Regular", "Agent"].includes(c.access.level))
    return (
      <small>
        Reply context: No Library items or messages sent to a model for this access level.
      </small>
    );
  return (
    <details style={{ maxHeight: "10rem", overflow: "auto", overflowWrap: "anywhere" }}>
      <summary>
        Reply context · {c.name} · {included.length} of {included.length + excluded.length} eligible
        items · {messages.length} of {c.messages.length} messages ·{" "}
        {c.messages.length - messages.length} older excluded
      </summary>
      <p>
        Newest 32 eligible items and latest 18 messages. {restricted} excluded by access, job,
        customer or expiry.
      </p>
      <p>
        Included:{" "}
        {included.map((a) => a.name + (a.content ? "" : " (no facts)")).join(", ") || "None"}
      </p>
      <p>Excluded by limit: {excluded.join(", ") || "None"}</p>
    </details>
  );
}
function Library({ rt, c, go, run, editAsset }) {
  const { d } = rt,
    [q, set] = state(""),
    assets = d.assets.filter((a) =>
      (a.name + " " + a.description).toLowerCase().includes(q.toLowerCase()),
    );
  return (
    <article className="wpage wknowledge">
      <div className="wrow wrap wbar">
        <div className="grow">
          <h1>Library</h1>
          <p>Facts and files the AI can read or share. Put prices and listings in Catalogue.</p>
        </div>
        <B
          i={Plus}
          className="solid"
          onClick={() => {
            editAsset(null);
            go("Add item");
          }}
        >
          Add item
        </B>
      </div>
      {c && <ReplyContext d={d} c={c} />}
      <label className="wrow wsearch">
        <Search size={16} />
        <input
          aria-label="Search library"
          placeholder="Search library"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {assets.length ? (
        <div className="wgrid">
          {assets.map((a) => (
            <div key={a.id} className="wcard">
              <div className="wrow">
                <span className="wmark">
                  {a.access === "Private" ? <LockKeyhole /> : a.file ? <FileText /> : <BookOpen />}
                </span>
                <h3 className="grow">{a.name}</h3>
                <B
                  i={Pencil}
                  aria-label="Edit item"
                  onClick={() => {
                    editAsset(a);
                    go("Edit item");
                  }}
                />
              </div>
              <div className="wrow wrap">
                <span className={"tag " + (a.access === "Private" ? "gold" : "usable")}>
                  {a.access}
                </span>
                <small>
                  {
                    {
                      Read: "AI can read",
                      Send: "Can be shared",
                      Both: "Read and share",
                      Private: "Not shared with AI",
                    }[a.access]
                  }
                </small>
                {a.role || "All jobs"}
                {a.expiry && <small>Until {a.expiry}</small>}
              </div>
              <p>{a.description || (a.access !== "Private" && a.text.slice(0, 110))}</p>
              <Thumb d={d} a={a} />
              {a.file && (
                <B
                  i={Download}
                  onClick={() =>
                    run(async () =>
                      saveFile(
                        a.file.name,
                        un64(await blob(d.account, a.file.id)),
                        "application/octet-stream",
                      ),
                    )
                  }
                >
                  {a.file.name}
                </B>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="wblank">
          <span className="wmark">
            <FolderOpen />
          </span>
          <h2>{q ? "No results" : "Add your first item"}</h2>
          <p>
            Start with a price list, an FAQ or a photo. Files stay private until you choose how to
            use them.
          </p>
        </div>
      )}
    </article>
  );
}
function Asset({ rt, run, go, editing, formDirty }) {
  const d = rt.d,
    [a, set] = state(
      editing || { name: "", access: "Private", text: "", role: "", description: "" },
    ),
    [file, pick] = state(null),
    [decide, ask] = state(false),
    [removing, confirmRemoval] = state(false),
    [saving, busy] = state(false),
    [lifetime] = state(() => new AbortController()),
    bind = (k) => ({ value: a[k], set: (v) => set({ ...a, [k]: v }) });
  const initial = useRef(a);
  useUnsaved(formDirty, !!file || a !== initial.current);
  effect(() => () => lifetime.abort(), [lifetime]);
  const apply = async (remove = false) => {
    busy(true);
    try {
      await rt.changeAsset(editing, remove ? null : a, remove ? null : file, lifetime.signal);
      if (!lifetime.signal.aborted) {
        formDirty.current = false;
        go("");
      }
    } finally {
      busy(false);
    }
  };
  return (
    <>
      <F label="Name" {...bind("name")} placeholder="e.g. Course outline" />
      <F label="Access" opts={["Private", "Read", "Send", "Both"]} {...bind("access")} />
      <small>
        Read uses the approved information below. Send permits the file itself. Both allows both.
        Private keeps it out of replies.
      </small>
      <label className="wfld">
        File
        <input
          type="file"
          accept={accept}
          aria-label="File"
          onChange={(e) => {
            let v = e.target.files[0];
            pick(v);
            ask(!!(v && editing?.file && a.text.trim()));
            if (!a.name && v) set({ ...a, name: v.name });
          }}
        />
      </label>
      <small>
        {a.file?.name} Up to 10 MB: {accept.split(",").join(", ")}. Add a summary for documents.
        Plain text imports automatically.
      </small>
      {decide && (
        <div>
          <p>
            Keep the previous information for the replacement file? Replace clears it and imports
            plain text on save.
          </p>
          <B
            onClick={() => {
              set({ ...a, text: "" });
              ask(false);
            }}
          >
            Replace information
          </B>
          <B onClick={() => ask(false)}>Keep information</B>
        </div>
      )}
      <F area={4} label="Information" disabled={decide} {...bind("text")} />
      <F label="When should the agent use this?" {...bind("description")} />
      <div className="wgrid">
        <F label="Job (optional)" opts={["", ...roles]} {...bind("role")} />
        <F label="Expires" type="date" {...bind("expiry")} />
        <F label="Language" {...bind("language")} />
        <F label="One customer only" opts={["", ...d.chats.map((c) => c.peer)]} {...bind("case")} />
      </div>
      <div className="wrow">
        <B
          className="solid"
          disabled={decide || saving || removing}
          onClick={() => run(apply, "Saved in Library")}
        >
          Save item
        </B>
        {editing && !removing && (
          <B i={Trash2} disabled={saving} onClick={() => confirmRemoval(true)}>
            Remove
          </B>
        )}
        {removing && (
          <div>
            <p>Remove {editing.name} from the Library? Past messages keep the attachment label.</p>
            <B disabled={saving} onClick={() => confirmRemoval(false)}>
              Cancel removal
            </B>
            <B i={Trash2} disabled={saving} onClick={() => run(() => apply(true))}>
              Confirm removal
            </B>
          </div>
        )}
      </div>
    </>
  );
}
function TestChat({ rt, role, run, formDirty }) {
  const [msg, set] = state(""),
    [history, update] = state([]),
    [busy, work] = state(false),
    smart = rt.d.business?.smart,
    [route, setRoute] = state(null),
    j = x.job(rt.d, smart ? "Service" : role);
  useUnsaved(formDirty, !!msg);
  return (
    <>
      <p>
        {smart ? "AI chooses the job" : j.name} ·{" "}
        {(smart && rt.d.connection?.policy?.agent) || j.agent || "Choose and save an agent first"}.
        No delivery or business actions. Uses saved settings and approved Library information.
      </p>
      <ReplyContext
        d={rt.d}
        c={{ name: "Test chat", job: route?.job || j.name, messages: [...history, { text: msg }] }}
      />
      <div className="wrow wrap">
        {["How much is it?", "Boleh nego harga?", "I want a refund", "Can I talk to a person?"].map(
          (a) => (
            <B key={a} onClick={() => set(a)}>
              {a}
            </B>
          ),
        )}
      </div>
      {history.map((m) => (
        <div key={m.id} className={"bubble " + (m.kind === "in" ? "incoming" : "outgoing")}>
          {m.text}
        </div>
      ))}
      {route && (
        <small role="status">
          {route.job} · {route.count} {route.count === 1 ? "match" : "matches"}
          {route.reason ? " · " + route.reason : ""}
        </small>
      )}
      <F area={2} label="Test message" value={msg} set={set} />
      <B
        className="solid"
        disabled={busy || !msg.trim()}
        onClick={() =>
          run(async () => {
            work(true);
            try {
              const a = await x.practice(
                rt.d,
                role,
                msg,
                (p, guide, agent) => rt.ask(agent || j.agent, p, guide),
                history,
              );
              setRoute(a.route);
              update([
                ...history,
                { id: x.id(), text: msg, kind: "in" },
                { id: x.id(), text: a.text || "Action: " + a.intent, kind: "ai" },
              ]);
              set("");
            } finally {
              work(false);
            }
          })
        }
      >
        {busy ? "Testing…" : "Test reply"}
      </B>
    </>
  );
}
function Customer(props) {
  const {rt,c,formDirty}=props;
  const [opened,showDeal]=state(false);
  if(opened)return <VehicleDeal {...props} B={B} F={F} Toggle={Toggle} useUnsaved={useUnsaved} back={()=>showDeal(false)}/>;
  return <ProfileForm {...props} showDeal={()=>{if(canLeave(formDirty))showDeal(true)}}/>;
}
function ProfileForm({ rt, c, run, go, formDirty, showDeal }) {
  const d = rt.d,
    [p, set] = state({ ...c, labels: c.labels.join(", ") }),
    [memo, write] = state(""),
    [proof, proofSet] = state(""),
    [fields, answer] = state({}),
    saved = useRef({ p, fields }),
    j = x.job(d, p.job),
    bind = (k) => ({ value: p[k], set: (v) => set({ ...p, [k]: v }) });
  useUnsaved(
    formDirty,
    !!(memo || proof) || p !== saved.current.p || fields !== saved.current.fields,
  );
  return (
    <>
      <div className="wrow">
        <Avatar c={c} />
        <div>
          <h3>{c.name}</h3>
          <B onClick={() => go("Inbox", c.peer)}>Open chat</B>
          {(x.dealership(d)||c.deal)&&<B className="solid" onClick={showDeal}>Vehicle deal</B>}
          <small>
            {c.peer} · {date(c.created)}
          </small>
        </div>
      </div>
      <small>
        {[c.summary, c.sentiment, c.next, c.reason].filter(Boolean).join(" · ") ||
          "AI notes appear after a draft."}
      </small>
      <div className="wgrid">
        <F label="Name" {...bind("name")} />
        <F label="Owner" {...bind("owner")} />
        <F label="Job" opts={roles} {...bind("job")} />
        {d.business?.smart && p.job === "Service" && (
          <Toggle label="Keep this chat in Service" {...bind("fixedJob")} />
        )}
        <F
          label="Stage"
          opts={[...new Set([...x.stages, ...(d.custom || [])])]}
          {...bind("stage")}
        />
        <F label="Labels" {...bind("labels")} />
        <F label="Source" {...bind("source")} />
      </div>
      {p.stage === "Lost" && <F label="Lost reason" {...bind("lostReason")} />}
      {Object.keys(x.memory(c)).length > 0 && (
        <details>
          <summary>Customer preferences</summary>
          {Object.entries(x.memory(c)).map(([k, v]) => (
            <p key={k}>
              {k}: {v}
            </p>
          ))}
          <B
            onClick={() =>
              run(() =>
                rt.act(() => {
                  delete c.understanding;
                  c.rev++;
                  c.draft = null;
                }),
              )
            }
          >
            Clear preferences
          </B>
        </details>
      )}
      {c.opportunity && c.opportunity.key === c.trigger && (
        <p>
          Possible interest: {c.opportunity.signal} · {c.opportunity.next}
        </p>
      )}
      {c.suggestion && <small>Suggested stage: {c.suggestion}</small>}
      {j.fields.map((f) => (
        <F
          key={f.name}
          label={f.name + " · " + f.when}
          value={fields[f.name] ?? c.fields.find((a) => a.name === f.name)?.value}
          set={(v) => answer({ ...fields, [f.name]: v })}
        />
      ))}
      <details>
        <summary>Interests and preferences</summary>
        {["interest", "budget", "language", "preference", "objection", "email"].map((k) => (
          <F key={k} label={k} {...bind(k)} />
        ))}
      </details>
      <B
        className="solid"
        onClick={() =>
          run(() => {
            rt.act(() => {
              if(x.dealership(d)) c.dealer=true;
              x.stage(c, p.stage, p.lostReason, d.custom);
              x.profile(c, p);
              if (c.job !== p.job || !!c.fixedJob !== !!p.fixedJob) {
                c.rev++;
                c.draft = null;
                delete c.ticket;
                delete c.route;
                c.fixedJob = p.job === "Service" && !!p.fixedJob;
              }
              c.job = p.job;
              x.facts(
                c,
                j,
                Object.entries(fields).map(([name, value]) => ({ name, value })),
                true,
              );
            });
            saved.current = { p, fields };
          }, "Customer saved")
        }
      >
        Save customer
      </B>
      {c.fieldHistory?.length > 0 && (
        <details>
          <summary>Private answer history</summary>
          {c.fieldHistory.map((a, i) => (
            <p key={i}>
              {date(a.changedAt)} · {a.job} · {a.name} {a.removed ? "cleared" : "changed"}. Previous
              value: {a.value}
            </p>
          ))}
        </details>
      )}
      <h3>Private notes</h3>
      <F label="Note" value={memo} set={write} />
      <B
        onClick={() =>
          run(() => {
            rt.act(() => x.note(c, memo));
            write("");
          })
        }
      >
        Add note
      </B>
      {c.notes.map((n, i) => (
        <p key={i}>{n.text}</p>
      ))}
      <details>
        <summary>
          Marketing permission ·{" "}
          {c.contact ? (c.consents?.at(-1)?.synced ? "Opted in" : "Unconfirmed") : "Off"}
        </summary>
        {c.consents?.at(-1)?.synced === false && <small>Controller sync pending</small>}
        <F label="Consent source" value={proof} set={proofSet} />
        <B
          onClick={() =>
            run(async () => {
              await rt.marketingConsent(c, !c.contact, c.contact ? "Owner opt-out" : proof);
              proofSet("");
            }, "Preference recorded")
          }
        >
          {c.contact ? "Opt out" : "Record opt-in"}
        </B>
      </details>
      <div className="wrow wrap">
        {["Bookings", "Follow-ups", "Workflows"].map((a) => (
          <B key={a} onClick={() => go(a, c.peer)}>
            {a}
          </B>
        ))}
      </div>
    </>
  );
}
const weekNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  weekOrder = [1, 2, 3, 4, 5, 6, 0],
  lengths = [15, 30, 45, 60, 90, 120, 180, 240];
function spanLabel(n) {
  return n >= 60 && n % 60 === 0 ? `${n / 60} ${n === 60 ? "hour" : "hours"}` : `${n} min`;
}
function weekLabel(days) {
  const selected = weekOrder.filter((v) => days.includes(v));
  return (
    { 12345: "Mon to Fri", 60: "Sat and Sun", 1234560: "Every day" }[selected.join("")] ||
    selected.map((i) => weekNames[i].slice(0, 3)).join(", ") ||
    "No days selected"
  );
}
const fieldNames = {
  duration: "Session length in minutes",
  limit: "Daily limit",
  deposit: "Deposit (%)",
  notice: "Minimum notice (hours)",
  horizon: "Book ahead (days)",
  buffer: "Break between bookings (minutes)",
  travel: "Extra travel time (minutes)",
  hold: "Keep a slot on hold (minutes)",
  reminder: "Remind me before a booking (hours)",
};
function calendarIssue(cfg, dateOff, dealer) {
  const issue = (page, label, message) => ({ page, label, message });
  if (!cfg.days.length) return issue("Hours", "Monday", "Choose at least one working day.");
  if (!cfg.from || !cfg.until || cfg.until <= cfg.from)
    return issue(
      "Hours",
      cfg.from ? "End time" : "Start time",
      "End time must be later than start time.",
    );
  for (const [key, lower, max] of cal.limits) {
    const min = key === "deposit" && !dealer ? 1 : lower;
    const n = cfg[key];
    if (!Number.isInteger(n) || n < min || n > max)
      return issue(
        key === "duration" ? "Hours" : "Rules",
        fieldNames[key],
        `${fieldNames[key]} must be between ${min} and ${max}. Use a whole number.`,
      );
  }
  if (dateOff)
    return issue("Rules", "Date off", "Choose Add date or clear the date before saving.");
  const names = String(cfg.staff)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!names.length || names.length > 100 || new Set(names).size !== names.length)
    return issue(
      "Rules",
      "Staff names",
      "Enter 1 to 100 different staff names. Use Team for a single schedule.",
    );
  for (const [name, n] of Object.entries(cfg.packages || {}))
    if (!Number.isInteger(n) || n < 1 || n > 1440)
      return issue(
        "Rules",
        name + " · minutes",
        `Use 1 to 1440 minutes for ${name}, or leave it blank.`,
      );
  if (cfg.sources.length > 50) return issue("Calendars", "Calendars", "Select up to 50 calendars.");
}
function Availability({ cfg, update }) {
  const [custom, change] = state(!lengths.includes(cfg.duration)),
    days = cfg.days;
  const zones = [
    ...new Set([
      cfg.zone,
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      "UTC",
      ...Intl.supportedValuesOf("timeZone"),
    ]),
  ];
  return (
    <div className="wcstack">
      {cfg.windows ? (
        <>
          <WeekPreview cfg={cfg} />
          <B
            onClick={() => {
              if (
                confirm(
                  "Replace the separate shifts with the same hours on all working days? You can still discard before saving.",
                )
              )
                update("windows", undefined);
            }}
          >
            Use the same hours every day
          </B>
        </>
      ) : (
        <>
          <div className="wrow wrap">
            <b className="grow">Working days</b>
            <div className="wcpresets">
              {[
                ["Weekdays", weekOrder.slice(0, 5)],
                ["Weekends", [6, 0]],
                ["Every day", weekOrder],
              ].map(([label, values]) => (
                <B className="link" key={label} onClick={() => update("days", values)}>
                  {label}
                </B>
              ))}
            </div>
          </div>
          <div className="wcdays" role="group" aria-label="Working days">
            {weekOrder.map((i) => (
              <B
                key={i}
                aria-label={weekNames[i]}
                aria-pressed={days.includes(i)}
                onClick={() =>
                  update("days", days.includes(i) ? days.filter((n) => n !== i) : [...days, i])
                }
              >
                {weekNames[i].slice(0, 3)}
              </B>
            ))}
          </div>
          <div className="wcpair">
            <F label="Start time" type="time" value={cfg.from} set={(v) => update("from", v)} />
            <F label="End time" type="time" value={cfg.until} set={(v) => update("until", v)} />
          </div>
        </>
      )}
      <div className="wcpair">
        <label className="wfld">
          Session length
          <select
            aria-label="Session length"
            value={custom ? "other" : cfg.duration}
            onChange={(e) => {
              const other = e.target.value === "other";
              change(other);
              if (!other) update("duration", Number(e.target.value));
            }}
          >
            {lengths.map((n) => (
              <option key={n} value={n}>
                {spanLabel(n)}
              </option>
            ))}
            <option value="other">Custom length</option>
          </select>
        </label>
        <label className="wfld">
          Time zone
          <select
            aria-label="Time zone"
            value={cfg.zone}
            onChange={(e) => update("zone", e.target.value)}
          >
            {zones.map((z) => (
              <option key={z} value={z}>
                {z === "Asia/Kuala_Lumpur"
                  ? "Kuala Lumpur (Malaysia)"
                  : z.replaceAll("_", " ").split("/").reverse().join(", ")}
              </option>
            ))}
          </select>
        </label>
      </div>
      {custom && (
        <F
          type="number"
          label="Session length in minutes"
          value={cfg.duration}
          set={(v) => update("duration", v === "" ? "" : Number(v))}
        />
      )}
    </div>
  );
}
const appleAvailable = () => /^Mac/i.test(globalThis.navigator?.platform || "");

function CalendarSources({ cfg, rows, update, preview, editable, load }) {
  const people = String(cfg.staff)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    writable = rows.filter((r) => r.write && cfg.sources.includes(r.id)),
    missing = cfg.sources.filter((id) => !rows.some((r) => r.id === id)),
    bad = cfg.destination !== "local" && !writable.some((r) => r.id === cfg.destination),
    providerName = (p) => (p === "google" ? "Google" : "Apple");
  return (
    <>
      <div>
        <b>
          {cfg.sources.length
            ? `Desk + ${cfg.sources.length} external calendar${cfg.sources.length === 1 ? "" : "s"}`
            : "Desk only"}
        </b>
        <p>
          {cfg.sources.length
            ? "Busy times on selected calendars block bookings."
            : "Desk checks its own appointments and holds. Add calendars below if you also book elsewhere."}
        </p>
      </div>
      {!editable && (
        <small>
          {preview
            ? "This sample cannot connect to your calendars."
            : "Connect WhatsApp in Accounts to link calendars."}
        </small>
      )}
      {!appleAvailable() && <small>Apple Calendar requires macOS. Use Desk or Google Calendar here.</small>}
      {(appleAvailable() ? ["google", "apple"] : ["google"]).map((provider) => {
        const items = rows.filter((row) => row.provider === provider),
          title = providerName(provider);
        return (
          <div key={provider} className="wcsource">
            <div className="wrow wrap">
              <div className="grow">
                <b>{title} Calendar</b>
                <p>
                  {items.length
                    ? `${items.filter((i) => cfg.sources.includes(i.id)).length} of ${items.length} selected`
                    : provider === "google"
                      ? "Sign in with Google."
                      : "Allow Calendar access on this Mac."}
                </p>
              </div>
              {items.length > 0 && (
                <B
                  disabled={!editable}
                  aria-label={"Refresh " + title}
                  onClick={() => load(provider, "list")}
                >
                  Refresh
                </B>
              )}
              <B
                disabled={!editable}
                aria-label={"Connect " + title + " Calendar"}
                onClick={() => load(provider, "connect")}
              >
                {items.length ? "Reconnect" : "Connect"}
              </B>
            </div>
            {items.map((row) => {
              const on = cfg.sources.includes(row.id),
                dest = cfg.destination === row.id;
              return (
                <div key={row.id} className="wrow wrap">
                  <label className="wcheck grow">
                    <input
                      aria-label={title + " · " + row.title}
                      type="checkbox"
                      disabled={!editable || dest}
                      checked={on}
                      onChange={(e) =>
                        update(
                          "sources",
                          e.target.checked
                            ? [...cfg.sources, row.id]
                            : cfg.sources.filter((id) => id !== row.id),
                        )
                      }
                    />
                    {row.title}
                  </label>
                  {dest ? (
                    <small>Receives bookings</small>
                  ) : on && people.length > 1 ? (
                    <F
                      label={"Block time for " + row.title}
                      opts={["", ...new Set(people)]}
                      empty="Everyone"
                      value={cfg.assigned?.[row.id] || ""}
                      set={(v) => update("assigned", { ...cfg.assigned, [row.id]: v })}
                    />
                  ) : (
                    !row.write && <small>Checks availability only</small>
                  )}
                </div>
              );
            })}
            {provider === "google" && items.length > 0 && !items.some((r) => r.write) && (
              <B disabled={!editable} onClick={() => load("google", "create")}>
                Create Google booking calendar
              </B>
            )}
          </div>
        );
      })}
      {missing.map((id, i) => (
        <div className="wrow wrap" key={id}>
          <b className="grow">Unavailable calendar {i + 1}</b>
          <B
            disabled={!editable || cfg.destination === id}
            onClick={() =>
              update(
                "sources",
                cfg.sources.filter((k) => k !== id),
              )
            }
          >
            Remove from checks
          </B>
        </div>
      ))}
      {writable.length > 0 || bad ? (
        <>
          <label className="wfld">
            Save confirmed bookings to
            <select
              aria-label="Save confirmed bookings to"
              disabled={!editable}
              value={cfg.destination}
              onChange={(e) => update("destination", e.target.value)}
            >
              <option value="local">Desk only</option>
              {bad && (
                <option disabled value={cfg.destination}>
                  Unavailable. Choose another calendar
                </option>
              )}
              {writable.map((row) => (
                <option key={row.id} value={row.id}>
                  {providerName(row.provider)} · {row.title}
                </option>
              ))}
            </select>
          </label>
          <small>
            Choose one calendar to avoid duplicates. To stop checking it, change this choice first.
          </small>
        </>
      ) : (
        rows.length > 0 && (
          <small>Bookings stay in Desk. Select a writable calendar to save them there too.</small>
        )
      )}
    </>
  );
}
function clockName(t) {
  const [h, m] = t.split(":");
  return `${Number(h) % 12 || 12}${m === "00" ? "" : ":" + m} ${Number(h) < 12 ? "am" : "pm"}`;
}
function WeekPreview({ cfg }) {
  const rows = plan.preview(cfg),
    minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  return (
    <section className="wgweek" aria-label="Weekly schedule">
      <div className="wrow wrap">
        <b className="grow">Weekly hours</b>
        <small>{cfg.zone.replaceAll("_", " ")}</small>
      </div>
      {rows.map(({ day, ranges, capacity }) => (
        <div className="wgday" key={day} aria-label={weekNames[day]}>
          <b>{weekNames[day].slice(0, 3)}</b>
          <div className="wgtrack" aria-hidden="true">
            {ranges.map(({ from, until }) => (
              <i
                key={from}
                style={{
                  left: minutes(from) / 14.4 + "%",
                  width: (minutes(until) - minutes(from)) / 14.4 + "%",
                }}
              />
            ))}
          </div>
          <div>
            {ranges.length ? (
              ranges.map(({ from, until }) => (
                <div key={from}>
                  {clockName(from)} to {clockName(until)}
                </div>
              ))
            ) : (
              <small>Closed</small>
            )}
          </div>
          <small>{capacity ? `${capacity} max` : ranges.length ? "No fit" : ""}</small>
        </div>
      ))}
      <small>
        Per person, before existing bookings, days off and travel. These are not confirmed slots.
      </small>
    </section>
  );
}
function Review({ cfg }) {
  return (
    <>
      <WeekPreview cfg={cfg} />
      <div className="wgrules">
        <b>{spanLabel(cfg.duration)} per session</b>
        <span>{cfg.buffer ? spanLabel(cfg.buffer) + " break" : "No break"}</span>
        <span>{cfg.deposit}% deposit</span>
        <span>Daily limit: {cfg.limit} per person</span>
        <span>{cfg.notice ? `${cfg.notice}h minimum notice` : "No minimum notice"}</span>
        <span>Book {cfg.horizon} days ahead</span>
      </div>
      <small>
        {cfg.travel} min travel · {cfg.hold} min holds · Remind me {cfg.reminder}h before
      </small>
      {Object.keys(cfg.packages || {}).length > 0 && (
        <details>
          <summary>Service lengths override the default</summary>
          {Object.entries(cfg.packages).map(([name, n]) => (
            <p key={name}>
              {name}: {spanLabel(n)}
            </p>
          ))}
        </details>
      )}
    </>
  );
}
const exampleText =
  "Weekdays 7 pm to 11 pm, weekends 9 am to 10 pm. Each session lasts 4 hours. Leave an hour between customers. Deposit 20%.";
function SetupGuide({ rt, preview, manual, close, mark, apply, pending, rows, editable, load }) {
  const [text, type] = state(""),
    [result, setResult] = state(null),
    [busy, wait] = state(false),
    [error, fail] = state(""),
    [editing, revise] = state(false),
    box = useRef(null),
    flight = useRef(null),
    baseline = useRef(plan.stamp(rt));
  const agent = plan.agentFor(rt),
    available =
      !preview &&
      agent &&
      agent !== "default" &&
      agent !== rt.transport &&
      rt.agents.includes(agent) &&
      !rt.readOnly;
  const history = result?.history || [],
    review = result?.settings && !editing;
  const [choices, choose] = state({}),
    [selecting, toggle] = state(false),
    draft = review ? { ...result.settings, ...choices } : null;
  const destination =
    draft?.destination === "local"
      ? "Desk only"
      : rows.find((row) => row.id === draft?.destination)?.title || "Unavailable";
  useLayoutEffect(() => {
    mark(!!(text || result || busy));
  }, [text, result, busy]);
  useLayoutEffect(
    () => () => {
      flight.current?.abort();
      flight.current = null;
      mark(false);
    },
    [],
  );
  function reset() {
    choose({});
    toggle(false);
    flight.current?.abort();
    flight.current = null;
    type("");
    wait(false);
    fail("");
    setResult(null);
    revise(false);
    baseline.current = plan.stamp(rt);
  }
  async function ask() {
    if (!text.trim() || flight.current || !available) return;
    if (baseline.current !== plan.stamp(rt)) {
      fail("Workspace changed. Start over to use the latest settings.");
      return;
    }
    const controller = new AbortController();
    flight.current = controller;
    wait(true);
    fail("");
    try {
      const answer = await plan.next(rt, history, text, controller);
      if (controller.signal.aborted) return;
      setResult(answer);
      type("");
      revise(false);
      if (answer.question) requestAnimationFrame(() => box.current?.focus());
    } catch (e) {
      if (!controller.signal.aborted) fail(e.message);
    } finally {
      if (flight.current === controller) {
        flight.current = null;
        wait(false);
      }
    }
  }
  function leave(fn) {
    if (
      !(text || result || busy) ||
      confirm("Discard this draft? Your saved hours will not change.")
    ) {
      reset();
      fn();
    }
  }
  return (
    <div className="wgsetup wcstack" aria-label="Guided calendar setup" role="group">
      <div className="wrow wrap">
        <b className="grow">{review ? "Review your week" : "Set up with AI"}</b>
        {review && !preview ? (
          <B
            className="link"
            onClick={() => {
              if (plan.stamp(rt) !== result.id) {
                fail("Workspace changed. Start over to use the latest settings.");
                return;
              }
              manual({ ...draft, enabled: true }, result.id);
            }}
          >
            Fine-tune manually
          </B>
        ) : (
          <B className="link" onClick={() => leave(manual)}>
            Set up manually
          </B>
        )}
      </div>
      {review ? (
        <>
          <p>
            {preview
              ? "Example only. Nothing will be saved."
              : "Approval turns on scheduling for this workspace. You still confirm each booking."}
          </p>
          <Review cfg={draft} />
          <small>
            Rules you didn’t mention keep their saved or default values. Auto Reply stays unchanged.
          </small>
          <div className="wrow wrap">
            <div className="grow">
              <b>
                {draft.sources.length
                  ? "Check Desk and " + draft.sources.length + " calendars"
                  : "Desk only"}
              </b>
              <p>
                {draft.sources.length
                  ? "Save confirmed bookings to: " + destination
                  : `Add ${appleAvailable() ? "Google or Apple" : "Google"} if you book elsewhere.`}
              </p>
            </div>
            <B aria-expanded={selecting} onClick={() => toggle(!selecting)}>
              {selecting ? "Hide calendars" : "Choose calendars"}
            </B>
          </div>
          {selecting && (
            <div className="wcstack">
              <CalendarSources
                {...{ cfg: draft, rows, preview, editable, load }}
                update={(key, v) => choose((prev) => ({ ...prev, [key]: v }))}
              />
            </div>
          )}
          {preview ? (
            <small>Example only. Open your workspace to set up and save your own week.</small>
          ) : (
            <div className="wcfooter">
              <B
                onClick={() => {
                  toggle(false);
                  revise(true);
                  requestAnimationFrame(() => box.current?.focus());
                }}
              >
                Change my answer
              </B>
              <B className="solid" onClick={() => apply(result, choices)}>
                Approve and save
              </B>
            </div>
          )}
        </>
      ) : (
        <>
          {history.length > 0 && (
            <details>
              <summary>Previous answers ({history.length})</summary>
              {history.map((m, i) => (
                <div key={i}>
                  <p>{m.owner}</p>
                  {i < history.length - 1 && <small>{m.question}</small>}
                </div>
              ))}
            </details>
          )}
          <strong aria-live="polite">
            {editing
              ? "What would you like to change?"
              : result?.question || "When can customers book you?"}
          </strong>
          {!history.length && (
            <p>
              Start with your days and hours, or describe your whole week. I’ll ask about anything
              missing. No customer selection needed.
            </p>
          )}
          {available ? (
            <>
              <textarea
                ref={box}
                aria-label="Your schedule"
                rows={3}
                placeholder={
                  history.length
                    ? "Type your answer…"
                    : "For example: Weekdays after work and Saturday mornings."
                }
                value={text}
                disabled={busy}
                maxLength={2000}
                onChange={(e) => type(e.target.value)}
              />
              <div className="wrow wrap">
                <small aria-live="polite" className="grow">
                  {busy
                    ? "Preparing your schedule…"
                    : "Setup with " + agent + ". No customer messages."}
                </small>
                {busy ? (
                  <B
                    onClick={() => {
                      flight.current?.abort();
                      flight.current = null;
                      wait(false);
                    }}
                  >
                    Stop
                  </B>
                ) : (
                  <B className="solid" disabled={!text.trim()} onClick={ask}>
                    Ask AI
                  </B>
                )}
              </div>
            </>
          ) : (
            <small>
              {preview
                ? "Offline sample. Try the example below without connecting an agent."
                : "Choose your AI agent in Accounts or Replies → Booking, or use manual setup."}
            </small>
          )}
          {!history.length && !busy && (
            <details open={preview}>
              <summary>See an example</summary>
              <p>{exampleText}</p>
              {preview && (
                <B
                  className="solid"
                  onClick={() =>
                    setResult({
                      settings: plan.proposal(cal.defaults, {
                        windows: [
                          { days: [1, 2, 3, 4, 5], from: "19:00", until: "23:00" },
                          { days: [6, 0], from: "09:00", until: "22:00" },
                        ],
                        duration: 240,
                        buffer: 60,
                        deposit: 20,
                      }),
                    })
                  }
                >
                  Show example week
                </B>
              )}
              {available && (
                <B
                  onClick={() => {
                    type(exampleText);
                    box.current?.focus();
                  }}
                >
                  Use this example
                </B>
              )}
            </details>
          )}
          {editing && (
            <B
              disabled={busy}
              onClick={() => {
                revise(false);
                type("");
                fail("");
              }}
            >
              Back to review
            </B>
          )}
        </>
      )}
      {error && (
        <p className="wcerror" role="alert">
          {error}
        </p>
      )}
      <div className="wrow wrap">
        {(result || text || busy) && <B onClick={reset}>Start over</B>}
        <B className="quiet" onClick={() => leave(close)}>
          Cancel
        </B>
      </div>
    </div>
  );
}
function demoLabel(slot) {
  return slot.unit ? ` · Demo ${slot.unit}${slot.branch ? " · " + slot.branch : ""}` : "";
}
function CalendarPanel({ rt, c, run, mainDirty, pendingArea }) {
  const d = rt.d,
    preview = bonded || d.account === "sample",
    a = cal.settings(d.schedule),
    [open, show] = state(false),
    [guided, guideMode] = state(true),
    [draft, mark] = state(false),
    guidedStamp = useRef(null),
    [part, section] = state("Hours"),
    [dateOff, off] = state(""),
    [issue, warn] = state(null),
    editor = useRef(null),
    settingsButton = useRef(null),
    [cfg, set] = state(a),
    [changed, dirty] = state(false),
    [rows, list] = state(d.calendarNames || []),
    [view, choose] = state("Day"),
    [anchor, focus] = state(Date.now()),
    [found, options] = state(null),
    [idx, pick] = state(""),
    [pending, working] = state(false),
    dealer = d.business?.kind === "Car sales",
    [vehicle, chooseVehicle] = state(""),
    drive = dealer && vehicle !== ":other",
    [service, name] = state(""),
    [fee, price] = state(""),
    [count, repeat] = state(1),
    [visit, travel] = state(false),
    [meet, video] = state(false),
    [staff, person] = state(""),
    [note, say] = state(""),
    [held, selectHold] = state(""),
    lock = useRef(false);
  useLayoutEffect(() => {
    if (!open || !issue || pending || !editor.current || part !== issue.page) return;
    const target = Array.from(editor.current.querySelectorAll("[aria-label]")).find(
      (el) => el.getAttribute("aria-label") === issue.label,
    );
    const details = target?.closest("details");
    if (details) details.open = true;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "nearest" });
    }
  }, [issue, open, pending, part]);
  useLayoutEffect(() => {
    const dest = pendingArea?.current;
    if (dest === "calendar" || dest === "calendar-sources" || dest === "calendar-rules") {
      if (!draft && !changed && !dateOff) guideMode(dest === "calendar");
      show(true);
      section(
        dest === "calendar-sources" ? "Calendars" : dest === "calendar-rules" ? "Rules" : "Hours",
      );
    }
  });
  useUnsaved(mainDirty, draft || changed || !!dateOff || pending || !!fee || !!service);
  const update = (k, v) => {
      warn(null);
      say("");
      set({ ...cfg, [k]: v });
      dirty(true);
    },
    clear = () => {
      options(null);
      pick("");
      selectHold("");
    },
    selectVehicle = (ref) => {
      clear();
      chooseVehicle(ref);
      name(d.business.items?.find((item) => item.ref === ref)?.title || "");
      price("");
      video(false);
    },
    rpc = (req) => rt.rpc("calendar", req),
    io = { rpc, save: rt.save },
    act = (fn) =>
      run(async () => {
        if (lock.current) return false;
        lock.current = true;
        working(true);
        say("");
        try {
          await fn();
        } catch (e) {
          say(e.message);
          throw e;
        } finally {
          lock.current = false;
          working(false);
        }
      }),
    load = (provider, operation) =>
      act(async () => {
        if (operation === "create" && !confirm("Create a dedicated Google booking calendar?"))
          return;
        const res = await rpc({
          operation,
          provider,
          zone: cfg.zone,
          approved: operation === "create",
        });
        list([...rows.filter((r) => r.provider !== provider), ...res.rows]);
        say(
          res.rows.length
            ? "Choose the calendars you want Desk to check."
            : "No calendars found. Check your calendar permissions.",
        );
      });
  const save = (review, choices) =>
    act(async () => {
      if (guidedStamp.current && guidedStamp.current !== plan.stamp(rt))
        throw Error("Workspace changed. Discard the draft and start over.");
      const value = review ? { ...plan.approve(rt, review, true), ...choices } : cfg;
      const invalid = calendarIssue(value, dateOff, dealer);
      if (invalid) {
        section(invalid.page);
        warn(invalid);
        return;
      }
      warn(null);
      const clean = cal.settings({
        ...value,
        days: String(value.days)
          .split(",")
          .filter((v) => v.trim())
          .map(Number),
        staff: String(value.staff)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        blackouts: String(value.blackouts)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      if (clean.sources.length || a.sources.length) {
        if (
          clean.sources.some((id) => !rows.some((r) => r.id === id)) ||
          (clean.destination !== "local" &&
            !rows.some((r) => r.id === clean.destination && r.write))
        ) {
          section("Calendars");
          throw Error(
            "Refresh unavailable calendars or choose a different calendar before saving.",
          );
        }
        clean.assigned = Object.fromEntries(
          Object.entries(clean.assigned || {}).filter(
            ([key, v]) =>
              clean.sources.includes(key) && key !== clean.destination && clean.staff.includes(v),
          ),
        );
        x.need(!preview, "Use your connected workspace");
        const response = await rpc({
          operation: "select",
          sources: clean.sources,
          destination: clean.destination,
          assigned: clean.assigned || {},
          staff: clean.staff,
        });
        x.need(response.saved, "Check the calendar selection");
      }
      if (review || guidedStamp.current)
        x.need(
          (review?.id || guidedStamp.current) === plan.stamp(rt),
          "Workspace changed. Check calendar selections and start over.",
        );
      rt.act(() => {
        d.schedule = clean;
        d.calendarNames = rows;
        delete d.syncState;
        x.bump(d);
        rt.cancelPendingReplies();
      });
      guidedStamp.current = null;
      set(clean);
      dirty(false);
      clear();
      show(false);
      say("Calendar saved");
      person("");
      video(false);
      requestAnimationFrame(() => settingsButton.current?.focus());
    });
  const selected = held
    ? c?.holds?.find((h) => h.id === held && !h.closed && h.expires > Date.now())
    : found?.find((q) => String(q.start) + q.staff === idx);
  const lookup = () =>
    act(async () => {
      x.need(!changed, "Save calendar settings first");
      x.need(!drive || vehicle, "Select a vehicle or choose another paid appointment");
      clear();
      try {
        const times = await cal.query(d, rpc, {
          vehicleRef: drive ? vehicle : undefined,
          staff,
          duration: a.packages?.[service] || a.duration,
          visit,
        });
        options(times);
        rt.act(() => {
          cal.recordCheck(d, true);
        });
      } catch (e) {
        rt.act(() => {
          cal.recordCheck(d, false);
        });
        throw e;
      }
    });
  const now = Date.now(),
    calendar = cal.agenda(d, anchor, view, now),
    editable = !preview && !!rt.native && rt.bridge?.ready && rt.bridge.account === d.account;
  const num = (k, label) => (
    <F
      key={k}
      type="number"
      label={label}
      value={cfg[k]}
      set={(v) => update(k, v === "" ? "" : Number(v))}
    />
  );
  return (
    <section className="wcard wcal" data-area="calendar" tabIndex={-1}>
      <div className="wrow wrap">
        <b className="grow wctitle">Booking calendar</b>
        <B
          ref={settingsButton}
          i={CalendarDays}
          aria-expanded={open}
          disabled={pending}
          onClick={() => {
            if (!open) {
              say("");
              if (!changed && !dateOff) guideMode(true);
              section("Hours");
            } else if (draft && !confirm("Discard this draft? Your saved hours will not change."))
              return;
            show(!open);
          }}
        >
          Calendar settings
        </B>
      </div>
      {!open && (
        <small>
          {cal.status(d).replace("Scheduling off · Not checked yet", "Scheduling off")}
          {a.enabled
            ? ` · ${a.windows ? "Custom weekly hours" : weekLabel(a.days) + " · " + a.from + " to " + a.until} · ${spanLabel(a.duration)} · ${a.deposit}% deposit`
            : ""}
          {changed || dateOff ? " · Unsaved settings" : ""}
        </small>
      )}
      {note && <p role="status">{note}</p>}
      {pending && <small>Checking…</small>}
      {open && (
        <fieldset
          aria-label="Edit calendar settings"
          ref={editor}
          className="wcedit"
          disabled={pending}
        >
          {guided ? (
            <SetupGuide
              apply={save}
              {...{ rt, preview, mark, pending, rows, editable, load }}
              manual={(prepared, id) => {
                if (prepared) {
                  set(prepared);
                  dirty(true);
                  guidedStamp.current = id;
                  say("Draft only. Review your settings, then select Save calendar.");
                }
                guideMode(false);
                section("Hours");
              }}
              close={() => show(false)}
            />
          ) : (
            <div className="wcsetup">
              <div className="wcsummary">
                <Toggle
                  label="Use scheduling"
                  value={cfg.enabled}
                  set={(v) => update("enabled", v)}
                />
                <small>
                  {cfg.enabled
                    ? "Desk can find times. You confirm each booking."
                    : "Turn this on to find available times."}
                </small>
              </div>
              <div role="group" className="wcnav" aria-label="Calendar settings sections">
                {["Hours", "Calendars", "Rules"].map((v) => (
                  <B key={v} aria-pressed={part === v} onClick={() => section(v)}>
                    {v}
                  </B>
                ))}
              </div>
              {part === "Hours" && (
                <>
                  <Availability cfg={cfg} update={update} />
                  {cfg.enabled && (
                    <small>
                      {cfg.sources.length
                        ? `Desk will also check ${cfg.sources.length} selected calendar${cfg.sources.length === 1 ? "" : "s"}.`
                        : `Only Desk bookings and holds are checked. Add ${appleAvailable() ? "Google or Apple" : "Google"} under Calendars if you book elsewhere.`}
                    </small>
                  )}
                </>
              )}
              {part === "Calendars" && (
                <div className="wcstack">
                  <CalendarSources {...{ cfg, rows, update, preview, editable, load }} />
                </div>
              )}
              {part === "Rules" && (
                <div className="wcstack">
                  <div className="wcpair">
                    {num("limit", "Daily limit")}
                    {num("deposit", "Deposit (%)")}
                  </div>
                  <small>
                    Limit per person.{" "}
                    {cfg.deposit > 0 && cfg.deposit <= 100
                      ? `For a RM100 booking, verify RM${cfg.deposit} before confirming.`
                      : dealer && cfg.deposit === 0
                        ? "Only free test drives. Set a percentage to allow paid bookings."
                        : "Enter a deposit from 1% to 100%."}
                  </small>
                  <div className="wcpair">
                    {num("notice", "Minimum notice (hours)")}
                    {num("horizon", "Book ahead (days)")}
                  </div>
                  <div className="wcdate">
                    <F
                      label="Date off"
                      type="date"
                      value={dateOff}
                      set={(v) => {
                        off(v);
                        warn(null);
                      }}
                    />
                    <B
                      i={Plus}
                      disabled={!dateOff}
                      onClick={() => {
                        if (!cfg.blackouts.includes(dateOff))
                          update("blackouts", [...cfg.blackouts, dateOff].sort());
                        off("");
                      }}
                    >
                      Add date
                    </B>
                  </div>
                  {cfg.blackouts.length > 0 && (
                    <div className="wrow wrap">
                      {[...new Set(cfg.blackouts)].map((day) => (
                        <B
                          key={day}
                          i={X}
                          aria-label={"Remove " + day}
                          onClick={() =>
                            update(
                              "blackouts",
                              cfg.blackouts.filter((n) => n !== day),
                            )
                          }
                        >
                          {new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", {
                            timeZone: "UTC",
                            dateStyle: "medium",
                          })}
                        </B>
                      ))}
                    </div>
                  )}
                  <details>
                    <summary>Breaks, travel and reminders</summary>
                    <div className="wcpair">
                      {num("buffer", "Break between bookings (minutes)")}
                      {num("travel", "Extra travel time (minutes)")}
                      {num("hold", "Keep a slot on hold (minutes)")}
                      {num("reminder", "Remind me before a booking (hours)")}
                    </div>
                    <small>
                      Travel time applies to in-person visits. Reminders are private, not sent to
                      customers.
                    </small>
                  </details>
                  <details>
                    <summary>Staff and service lengths</summary>
                    <div className="wcstack">
                      <F
                        label="Staff names"
                        value={String(cfg.staff)}
                        set={(v) => update("staff", v)}
                      />
                      <small>Separate names with commas. Leave Team for a single schedule.</small>
                      <b>Service length in minutes</b>
                      <small>Leave a service blank to use the session length from Hours.</small>
                      {!d.business?.items?.length && <p>Add a service in Catalogue first.</p>}
                      {d.business?.items?.slice(0, 2000).map((i) => (
                        <F
                          key={i.ref}
                          label={i.title + " · minutes"}
                          type="number"
                          value={cfg.packages?.[i.title] ?? ""}
                          set={(v) => {
                            const p = { ...cfg.packages };
                            if (!v) delete p[i.title];
                            else p[i.title] = Number(v);
                            update("packages", p);
                          }}
                        />
                      ))}
                    </div>
                  </details>
                </div>
              )}
              <div className="wcfooter">
                {issue && (
                  <div className="wcerror" role="alert">
                    {issue.message}
                  </div>
                )}
                <small className="grow">
                  {changed || dateOff ? "Unsaved changes" : "Applies to all customers"}
                </small>
                <B
                  className="quiet"
                  onClick={() => {
                    guidedStamp.current = null;
                    set(a);
                    dirty(false);
                    show(false);
                    say("");
                    off("");
                    warn(null);
                    settingsButton.current?.focus();
                  }}
                >
                  {changed || dateOff ? "Discard settings" : "Cancel"}
                </B>
                <B className="solid" onClick={() => save()}>
                  Save calendar
                </B>
              </div>
            </div>
          )}
        </fieldset>
      )}
      {a.enabled && !open && (
        <>
          <div className="wrow wrap">
            {["Day", "Week", "Month"].map((v) => (
              <B key={v} aria-pressed={view === v} onClick={() => choose(v)}>
                {v}
              </B>
            ))}
            <B aria-label="Previous dates" onClick={() => focus(cal.shift(anchor, view, -1))}>
              Earlier
            </B>
            <B onClick={() => focus(Date.now())}>Today</B>
            <B aria-label="Next dates" onClick={() => focus(cal.shift(anchor, view, 1))}>
              Later
            </B>
          </div>
          <b>
            {cal.wall(anchor, a.zone).slice(0, 10)} · {a.zone}
          </b>
          {!calendar.length && <small>No Desk appointments in this period.</small>}
          {calendar.map((b) => (
            <small key={b.id}>
              {cal.wall(b.start, a.zone)} · {b.staff || "Team"} ·{" "}
              {b.expires ? "Hold" : b.done || b.sync || "Local"}{demoLabel(b)}
            </small>
          ))}
          <fieldset disabled={pending || changed}>
            <legend>{c ? "Schedule for " + c.name : "Check availability"}</legend>
            {dealer && (
              <label className="wfld">
                Test drive vehicle
                <select
                  aria-label="Test drive vehicle"
                  value={vehicle}
                  onChange={(e) => selectVehicle(e.target.value)}
                >
                  <option value="">Choose a demo unit</option>
                  {d.business.items?.filter((item) => cat.available(item, now)).map((item) => (
                    <option key={item.ref} value={item.ref}>
                      {item.title} · Demo {item.ref}{item.area ? " · " + item.area : ""}
                    </option>
                  ))}
                  <option value=":other">Other paid appointment (no vehicle)</option>
                </select>
              </label>
            )}
            <div className="wgrid">
              <F
                label="Staff member"
                value={staff}
                opts={["", ...a.staff]}
                empty="Any available"
                set={(v) => {
                  person(v);
                  clear();
                }}
              />
              <F
                label="Service or package"
                readOnly={drive}
                list={dealer ? undefined : "w-services"}
                value={service}
                set={(v) => {
                  name(v);
                  if (!held || !dealer) clear();
                }}
              />
              <datalist id="w-services">
                {d.business?.items?.map((i) => (
                  <option key={i.ref} value={i.title} />
                ))}
              </datalist>
            </div>
            <Toggle
              label="In person, allow travel time"
              value={visit}
              set={(v) => {
                travel(v);
                video(false);
                clear();
              }}
            />
            {!drive && !visit && a.destination.startsWith("google:") && (
              <Toggle label="Create Google Meet link" value={meet} set={video} />
            )}
            <B disabled={drive && !vehicle} onClick={lookup}>Find times</B>
            {found &&
              (!found.length ? (
                <p>No matching slots.</p>
              ) : (
                <label className="wfld">
                  Available times
                  <select
                    aria-label="Available times"
                    value={idx}
                    onChange={(e) => {
                      selectHold("");
                      pick(e.target.value);
                    }}
                  >
                    <option value="">Choose a time</option>
                    {found.map((q) => (
                      <option key={q.start + q.staff} value={String(q.start) + q.staff}>
                        {q.time} · {q.staff}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            {c && (
              <>
                {selected && !held && (
                  <B
                    onClick={() =>
                      act(async () => {
                        const h = await x.holdTime(d, c, { ...selected, appointment: !drive }, io);
                        clear();
                        selectHold(h.id);
                      })
                    }
                  >
                    Hold slot
                  </B>
                )}
                {c.holds
                  ?.filter((h) => !h.closed && h.expires > now)
                  .map((h) => (
                    <div key={h.id}>
                      <small>
                        {h.time}{demoLabel(h)} · Held until {new Date(h.expires).toLocaleString()}
                      </small>
                      <B
                        onClick={() => {
                          if (dealer && vehicle !== (h.vehicleRef || ":other"))
                            selectVehicle(h.vehicleRef || ":other");
                          selectHold(h.id);
                          travel(h.visit);
                        }}
                      >
                        Use held time
                      </B>
                    </div>
                  ))}
                {selected && (
                  <>
                    <p>
                      {selected.time} · {selected.staff} · {(selected.end - selected.start) / 60000}{" "}
                      minutes{demoLabel(selected)}
                    </p>
                    {drive && <small>Enter 0 for a free test drive or the full fee for a paid drive.</small>}
                    <div className="wgrid">
                      <F label="Package total (RM)" inputMode="decimal" value={fee} set={price} />
                      <F
                        label="Weekly sessions"
                        type="number"
                        value={count}
                        set={(v) => repeat(+v)}
                      />
                    </div>
                    <small>
                      {a.deposit
                        ? `${a.deposit}% deposit on paid bookings from verified payments. Weekly sessions share one deposit.`
                        : "Paid bookings require a deposit percentage in Calendar settings."}
                      {" "}No invitation is sent automatically.
                    </small>
                    <B
                      onClick={() =>
                        act(async () => {
                          x.need(/^\d{1,10}(\.\d{1,2})?$/.test(fee), "Check the full amount");
                          const [rm, sen = ""] = fee.split("."),
                            cents = Number(rm + sen.padEnd(2, "0"));
                          x.need(service.trim() && selected, "Choose the service and slot");
                          const free = drive && cents === 0;
                          const terms = free ? "Free test drive" : `Required deposit: ${money(cal.deposit(d, cents))}`;
                          if (
                            !confirm(
                              `Confirm ${count} session(s) for ${c.name} starting ${selected.time} with ${selected.staff}${demoLabel(selected)}? ${terms}. ${selected.visit ? "Confirm travel approval." : ""}`,
                            )
                          )
                            return;
                          await x.scheduleSeries(
                            d,
                            c,
                            selected,
                            {
                              approved: true, service, fee: cents, count, meet, hold: held,
                              vehicleRef: drive ? vehicle : undefined,
                            },
                            io,
                          );
                          clear();
                          price("");
                          name("");
                          chooseVehicle("");
                          say("Booking verified");
                        })
                      }
                    >
                      {drive && /^0+(\.0{1,2})?$/.test(fee)
                        ? "Confirm free test drive"
                        : "Confirm paid booking"}
                    </B>
                  </>
                )}
                {c.bookings
                  ?.filter((b) => !b.cancelled && b.sync)
                  .map((b) => (
                    <div key={b.id} className="wcard">
                      <b>
                        {b.service} · {cal.wall(b.start, a.zone)}
                      </b>
                      <small>
                        {b.staff} · {b.done || b.sync}{demoLabel(b)}
                      </small>
                      {b.sync === "Verified" && !b.done && (
                        <>
                          <div className="wrow wrap">
                            <B
                              onClick={() =>
                                saveFile("Appointment.ics", cal.ics(b), "text/calendar")
                              }
                            >
                              Download invite
                            </B>
                            {b.link && <span>{b.link}</span>}
                            {b.end <= now ? (
                              ["completed", "noshow"].map((k) => (
                                <B
                                  key={k}
                                  onClick={() => act(() => rt.act(() => x.finishVisit(d, c, b, k)))}
                                >
                                  {k === "noshow" ? "No show" : "Completed"}
                                </B>
                              ))
                            ) : (
                              <>
                                {selected && !held && selected.vehicleRef === b.vehicleRef && (
                                  <B
                                    onClick={() =>
                                      act(async () => {
                                        if (
                                          confirm("Move this session to " + selected.time + demoLabel(b) + "?")
                                        ) {
                                          await x.changeTime(d, c, b, selected, true, io);
                                          clear();
                                        }
                                      })
                                    }
                                  >
                                    Move to selected time
                                  </B>
                                )}
                                <B
                                  onClick={() =>
                                    act(async () => {
                                      if (
                                        confirm(
                                          "Cancel this appointment? This does not refund payment.",
                                        )
                                      )
                                        await x.cancelTime(d, c, b, true, io);
                                    })
                                  }
                                >
                                  Cancel appointment
                                </B>
                              </>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  ))}
              </>
            )}
          </fieldset>
        </>
      )}
    </section>
  );
}

function AppointmentAlert({ rt, c, b, go, run, sessionView }) {
  const [busy, set] = state(false),
    [preview, show] = state(null);
  const valid = () =>
    preview &&
    preview.start === b.start &&
    preview.rev === c.rev &&
    preview.policy === rt.d.policy &&
    cal.alerts(rt.d, Date.now()).some((a) => a.b === b && a.c === c);
  return (
    <div className="wcard">
      <b>Appointment reminder · {c.name}</b>
      <p>
        {b.service} · {cal.wall(b.start, b.zone || cal.settings(rt.d.schedule).zone)}
      </p>
      {valid() && <p>{preview.text}</p>}
      {rt.native && rt.bridge?.ready && c.access?.level === "Regular" && (
        <B
          disabled={busy}
          onClick={() =>
            run(async () => {
              set(true);
              try {
                const text = await x.reminderDraft(rt.d, c, b, rt.ask);
                show({ text, start: b.start, rev: c.rev, policy: rt.d.policy });
              } finally {
                set(false);
              }
            })
          }
        >
          Draft reminder
        </B>
      )}
      <B
        onClick={() =>
          run(() => {
            if (preview) {
              x.need(
                valid() && !sessionView.drafts.has(c.peer),
                "Review the current appointment or existing chat draft first.",
              );
              sessionView.drafts.set(c.peer, { text: preview.text });
            }
            go("Inbox", c.peer);
          })
        }
      >
        Review in chat
      </B>
      <B
        onClick={() =>
          run(() =>
            rt.act(() => {
              b.reminded = true;
            }),
          )
        }
      >
        Dismiss reminder
      </B>
    </div>
  );
}
function CasePage(props) {
  const { rt, page, target, chooseTarget, formDirty, go } = props,
    rows = rt.d.chats;
  if (page === "Pipeline") return <Business {...props} />;
  const chosen = rows.find((a) => a.peer === target),
    d = rt.d,
    names = new Set(),
    duplicates = new Set();
  for (const row of rows) {
    if (names.has(row.name)) duplicates.add(row.name);
    names.add(row.name);
  }
  return (
    <>
      <div className="wcounterparty">
        <strong>{chosen ? chosen.name : "Choose a customer"}</strong>
        {rows.length > 0 ? (
          <select
            aria-label="Choose customer"
            value={chosen?.peer || ""}
            onChange={(e) => {
              if (canLeave(formDirty) && canLeave(props.mainDirty)) chooseTarget(e.target.value);
            }}
          >
            <option value="" disabled>
              Select a conversation
            </option>
            {rows.map((a) => (
              <option key={a.peer} value={a.peer}>
                {a.name}
                {duplicates.has(a.name) ? " · " + a.peer : ""}
              </option>
            ))}
          </select>
        ) : (
          <B onClick={() => go("Inbox")}>Go to Inbox</B>
        )}
      </div>
      {page === "Bookings" && (
        <CalendarPanel
          key={chosen?.peer || "none"}
          rt={rt}
          c={chosen}
          pendingArea={props.pendingArea}
          run={props.run}
          mainDirty={props.mainDirty}
        />
      )}
      {page === "Follow-ups" && (
        <>
          {d.chats
            .filter(
              (k) =>
                k.coach?.follow &&
                k.coach.key === k.trigger &&
                x.canRemind(k) &&
                !k.hold &&
                k.coach.follow.at > Date.now(),
            )
            .map((k) => (
              <div className="wcard" key={k.peer}>
                <b>Suggested follow-up · {k.name}</b>
                <p>
                  {date(k.coach.follow.at)} · {k.coach.follow.reason}
                </p>
                <B onClick={() => props.run(() => rt.act(() => x.acceptFollow(d, k)))}>
                  Add private reminder
                </B>
                <B
                  onClick={() =>
                    props.run(() =>
                      rt.act(() => {
                        delete k.coach.follow;
                      }),
                    )
                  }
                >
                  Dismiss
                </B>
              </div>
            ))}
          {x.unanswered(d).map(({ c: k, q }) => (
            <div key={k.peer + q.id} className="wcard">
              <b>Check answer · {k.name}</b>
              <p>{q.text}</p>
              <B onClick={() => go("Inbox", k.peer)}>Open conversation</B>
              <B onClick={() => props.run(() => rt.act(() => x.closeQuestion(d, k, q.id)))}>
                Mark resolved
              </B>
            </div>
          ))}
          {cal.alerts(d, Date.now()).map(({ c: k, b }) => (
            <AppointmentAlert {...props} c={k} b={b} key={b.id} />
          ))}
          <h3>Reminder queue</h3>
          {!x.due(d, Infinity).length && <p>No pending reminders.</p>}{" "}
          {x.due(d, Infinity).map((t) => (
            <div key={t.id} className="wcard">
              <B onClick={() => go("Customer details", t.peer)}>{x.find(d, t.peer).name}</B>
              <b>
                {t.at < Date.now() ? "Overdue · " : ""}
                {date(t.at)}
              </b>
              {t.text}
              {t.owner && <small>Advisor: {t.owner} · Private reminder only</small>}
              <B
                onClick={() =>
                  props.run(
                    () =>
                      rt.act(() => {
                        t.done = true;
                      }),
                    "Saved",
                  )
                }
              >
                Done
              </B>
            </div>
          ))}
          <h3>Add a reminder</h3>
        </>
      )}
      {page === "Workflows" && (
        <>
          <h3>Workspace events</h3>
          <p>
            Workspace forwarding is separate from a customer event. It requires a connected
            workspace with forwarding available.
          </p>
          <B onClick={() => go("Accounts", null, "forwarding")}>Workspace forwarding</B>
          <h3>Customer event</h3>
        </>
      )}
      {chosen ? (
        <Business {...props} key={chosen.peer} c={chosen} />
      ) : (
        <p>
          {page === "Bookings"
            ? "Choose a customer only when you want to make a booking or record a payment."
            : "Select a conversation first. No customer has been selected for this task."}
        </p>
      )}
    </>
  );
}
function Business({ rt, c, page, run, go, formDirty, select }) {
  const d = rt.d,
    [form, set] = state({ duration: "60", total: "", amount: "", topic: "lead.qualified" }),
    bind = (k) => ({ value: form[k], set: (v) => set({ ...form, [k]: v }) }),
    saved = useRef({ ...form }),
    change = (cb, ...keys) =>
      run(() => {
        rt.act(cb);
        for (const key of keys) saved.current[key] = form[key];
      }, "Saved"),
    ts = Date.parse(form.start);
  const forward =
    !rt.native && rt.bridge?.ready && rt.bridge?.workflows && rt.bridge.account === d.account;
  const otherDirty = useRef(false);
  useUnsaved(
    page === "Bookings" ? otherDirty : formDirty,
    Object.keys(form).some((k) => (form[k] ?? "") !== (saved.current[k] ?? "")),
  );
  if (page === "Pipeline" && x.dealership(d)) return <DealerBoard {...{d,go,B}}/>;
  if (page === "Pipeline")
    return (
      <>
        <div className="wrow">
          <F label="Custom stage" {...bind("stage")} />
          <B
            i={Plus}
            onClick={() =>
              change(() => {
                const label = x.clip(form.stage, 36);
                x.need(label && !Object.hasOwn(x.pipeline(d), label), "Choose a unique stage");
                (d.custom ??= []).push(label);
              }, "stage")
            }
          >
            Add
          </B>
        </div>
        <div className="wgrid">
          {Object.entries(x.pipeline(d)).map(([s, cs]) => (
            <div className="wcard" key={s}>
              <b>
                {s} · {cs.length}
              </b>
              {cs.map((a) => (
                <B
                  key={a.peer}
                  onClick={() => {
                    go("Customer details", a.peer);
                  }}
                >
                  {a.name}
                </B>
              ))}
            </div>
          ))}
        </div>
      </>
    );
  if (!c) return <p>Select a conversation first.</p>;
  return (
    <>
      {page === "Workflows" ? (
        <>
          <p>
            Forward a private event to an enabled Workflows webhook. Includes only the event, case
            ID and revision. No direct customer delivery.
          </p>
          <F label="Trigger" opts={x.triggers} {...bind("topic")} />
          <small>Webhook topic: desk-{form.topic.replace(".", "-")}</small>
          {!forward && (
            <small>
              Generic forwarding unavailable. Native workflows require an Agent request and one-time
              approval in Inbox.
            </small>
          )}
          <B
            disabled={rt.native}
            onClick={() =>
              change(() => {
                const event = x.workflow(d, c, form.topic);
                x.need(event.status === "Ready", "Check the previous handoff first.");
              }, "topic")
            }
          >
            Prepare event
          </B>
          {forward && <small>Manage workspace-wide automatic forwarding in Accounts.</small>}
          {d.events
            .filter((e) => e.caseId === c.caseId)
            .map((e) => (
              <div key={e.id} className="wcard">
                <b>{e.topic}</b>
                <small>
                  {e.status} · {e.id} ·{" "}
                  {e.rev !== c.rev || e.until <= Date.now()
                    ? "Expired"
                    : `Expires ${date(e.until)}`}
                </small>
                {e.status === "Ready" && (
                  <B
                    disabled={!forward || !x.workflowReady(d, e)}
                    onClick={() =>
                      run(() =>
                        x.submitWorkflow(d, e, (payload) => rt.api("workflow", payload), rt.save),
                      )
                    }
                  >
                    Forward
                  </B>
                )}
                {e.status === "Unconfirmed" && !x.submitting(e) && (
                  <>
                    <small>
                      Check this ID in Workflows before preparing another event. Leave unconfirmed
                      if unsure.
                    </small>
                    <F label="Verification evidence" {...bind("proof-" + e.id)} />
                    {[true, false].map((received) => (
                      <B
                        key={String(received)}
                        onClick={() =>
                          change(() => x.reconcileWorkflow(d, e, received, form["proof-" + e.id]))
                        }
                      >
                        {received ? "Verified received" : "Verified not received"}
                      </B>
                    ))}
                  </>
                )}
                {e.status === "Received by Workflows" &&
                  e.rev === c.rev &&
                  e.until > Date.now() && (
                    <>
                      <F label="Reviewed result" {...bind("output-" + e.id)} />
                      <B
                        onClick={() =>
                          change(
                            () => x.workflowResult(d, e, form["output-" + e.id]),
                            "output-" + e.id,
                          )
                        }
                      >
                        Keep as private note
                      </B>
                    </>
                  )}
              </div>
            ))}
        </>
      ) : page === "Follow-ups" ? (
        <>
          <p>Private reminders only. A new reply cancels a pending reminder.</p>
          <F label="Remind me" {...bind("note")} />
          <F type="datetime-local" label="When" {...bind("start")} />
          {!x.canRemind(c) && <small>Reminders unavailable for this customer</small>}
          <B
            disabled={!x.canRemind(c)}
            className="solid"
            onClick={() => change(() => x.remind(d, c, form.note, ts), "note", "start")}
          >
            Add reminder
          </B>
        </>
      ) : (
        <Finance key={c.peer} d={d} c={c} change={change} formDirty={formDirty} />
      )}
    </>
  );
}

function Finance({ d, c, change: save, formDirty }) {
  const [form, set] = state({ duration: "60" });
  const committed = useRef({ duration: "60", target: "auto" });
  const unchecked = { verified: false, checked: false, authorized: false, corrected: false };
  useUnsaved(
    formDirty,
    Object.entries(form).some(
      ([k, v]) =>
        k !== "record" && (k in unchecked ? !!v : (v ?? "") !== (committed.current[k] ?? "")),
    ),
  );
  const bind = (k) => ({
    value: form[k],
    set: (v) =>
      set({
        ...form,
        ...(k === "checked" || k === "authorized"
          ? { verified: false, corrected: false }
          : unchecked),
        [k]: v,
      }),
  });
  const change = (cb) => {
    set({ ...form, ...unchecked });
    save(cb);
  };
  const ts = Date.parse(form.start);
  const amt = (k) => {
    const text = form[k]?.trim();
    x.need(/^\d+(?:\.\d{1,2})?$/.test(text), "Enter RM with at most two decimal places");
    const [rm, sen = ""] = text.split(".");
    const cents = Number(rm + sen.padEnd(2, "0"));
    x.need(Number.isSafeInteger(cents) && cents > 0, "Enter a positive amount in range");
    return cents;
  };
  const statement = x.ledger(c);
  const { payments, invoices } = statement;
  const stamp = (t) =>
    new Date(t).toLocaleString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  const selectRecord = (record) => set({ ...form, ...unchecked, record, reason: "" });
  return (
    <>
      <p>
        {d.schedule?.enabled
          ? "Check bank credit yourself before booking. Calendar times are rechecked at confirmation."
          : "Local records only. Check your bank and calendar independently before confirming."}
      </p>
      <Shortcuts
        name="Booking sections"
        links={{ payment: "Payments", appointment: "Appointments", invoice: "Invoices" }}
      />
      <h3 tabIndex={-1} data-area="payment" className="wtitle">
        <CheckCheck size={19} />
        Record payment
      </h3>
      <F label="Received (RM)" inputMode="decimal" {...bind("amount")} />
      <F label="Bank reference" {...bind("reference")} />
      <label className="wfld">
        Apply payment to
        <select
          aria-label="Apply payment to"
          value={form.target ?? "auto"}
          onChange={(e) => bind("target").set(e.target.value)}
        >
          <option value="auto">{c.deal ? "Oldest non-vehicle invoices first" : "Oldest unpaid invoices first"}</option>
          <option value="">Keep as credit</option>
          {invoices
            .filter((b) => b.balance)
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.service} · Due {money(b.balance)} · {b.id}
              </option>
            ))}
        </select>
      </label>
      <Toggle label="I verified actual credit" {...bind("verified")} />
      <B
        onClick={() =>
          change(() => {
            x.pay(
              d,
              c,
              amt("amount"),
              form.reference,
              form.verified,
              form.target === "auto" ? undefined : form.target,
            );
            set({ ...form, ...unchecked, target: "auto", amount: "", reference: "" });
          })
        }
      >
        Record payment
      </B>
      {payments.map((s) => {
        const { held, billable } = x.creditFor(c, statement, s);
        return (
          <section className="wcard" key={s.id} aria-label={"Payment " + s.id}>
            <b>
              {money(s.cents)} · {s.reference || s.ref}
            </b>
            <small>
              Payment {s.id} · {stamp(s.at)} · {s.source ?? "Unknown (legacy)"}
            </small>
            {s.allocations.map((a, i) => (
              <small key={i}>
                {s.reversal ? "Previously applied" : "Applied"} to invoice {a.invoice} ·{" "}
                {money(a.cents)}
              </small>
            ))}
            {s.reversal ? (
              <small>
                Reversed {stamp(s.reversal.at)} · {s.reversal.reason}
              </small>
            ) : (
              <>
                <small>
                  Available credit {money(billable)} · Booking deposit {money(held)}
                </small>
                {held > 0 ? (
                  <small>Cancel linked bookings before reversing this payment.</small>
                ) : form.record === s.id ? (
                  <>
                    <small>
                      Reverse the entire payment locally. This does not issue a bank refund.
                    </small>
                    <F label="Reversal reason" {...bind("reason")} />
                    <Toggle label="I verified the bank correction" {...bind("corrected")} />
                    <B
                      onClick={() =>
                        change(() => {
                          x.reversePayment(c, s.id, form.reason, form.corrected);
                          selectRecord(null);
                        })
                      }
                    >
                      Confirm reversal
                    </B>
                    <B onClick={() => selectRecord(null)}>Keep payment</B>
                  </>
                ) : (
                  <B onClick={() => selectRecord(s.id)}>Reverse payment</B>
                )}
              </>
            )}
          </section>
        );
      })}
      <h3 className="wtitle" data-area="appointment" tabIndex={-1}>
        <CalendarDays size={19} />
        Reserve a time
      </h3>
      {d.schedule?.enabled ? (
        <p>Use Booking calendar above for verified times.</p>
      ) : (
        <>
          {" "}
          <div className="wgrid">
            <F type="datetime-local" label="Start" {...bind("start")} />
            <F label="Minutes" type="number" {...bind("duration")} />
          </div>
          <div className="wgrid">
            <F label="Booking service" {...bind("bookingService")} />
            <F label="Required deposit (RM)" inputMode="decimal" {...bind("deposit")} />
          </div>
          <small>
            Use the service name on the invoice. Leave the deposit blank only with verified
            approval.
          </small>
          {!form.deposit && (
            <>
              <F label="Exception approval reference" {...bind("exception")} />
              <Toggle label="I verified deposit exception approval" {...bind("authorized")} />
            </>
          )}
          <Toggle label="I checked the calendar" {...bind("checked")} />
          <B
            onClick={() =>
              change(() => {
                x.book(d, c, ts, Number(form.duration), form.checked, Date.now(), {
                  service: form.bookingService,
                  deposit: form.deposit ? amt("deposit") : undefined,
                  exception: form.exception,
                  authorized: !form.deposit && form.authorized,
                });
                Object.assign(committed.current, {
                  duration: form.duration,
                  bookingService: form.bookingService,
                });
                set({ ...form, ...unchecked, start: "", exception: "", deposit: "" });
              })
            }
          >
            Book locally
          </B>
        </>
      )}
      {c.bookings?.map((b) => (
        <section className="wcard" key={b.id} aria-label={"Booking " + b.id}>
          <b>
            {b.service || "Booking"} ·{" "}
            {b.cancelled
              ? "Cancelled"
              : b.sync && b.sync !== "Verified"
                ? "Check calendar"
                : "Booked"}
          </b>
          <span>
            {stamp(b.start)} to {stamp(b.end)}
          </span>
          <small>Booking {b.id}</small>
          {b.exception && <small>Deposit exception · {b.exception}</small>}
          {payments.map((p) => {
            const amount =
              b.funding?.find((f) => f.payment === p.id)?.cents ??
              (p.booking === b.id ? p.cents : 0);
            return (
              amount > 0 && (
                <small key={p.id}>
                  {b.cancelled ? "Released deposit" : "Deposit"} {money(amount)} ·{" "}
                  {p.reference || p.ref} · {p.id}
                </small>
              )
            );
          })}
          {b.cancelledAt && <small>Cancelled {stamp(b.cancelledAt)}</small>}
          {!b.cancelled &&
            !b.sync &&
            (form.record === b.id ? (
              <>
                <small>
                  Cancel this booking and release its deposit hold? Invoice allocations remain. No
                  refund is sent.
                </small>
                <B
                  onClick={() =>
                    change(() => {
                      x.cancel(d, c, b.id, true);
                      selectRecord(null);
                    })
                  }
                >
                  Confirm cancellation
                </B>
                <B onClick={() => selectRecord(null)}>Keep booking</B>
              </>
            ) : (
              <B onClick={() => selectRecord(b.id)}>Cancel booking</B>
            ))}
        </section>
      ))}
      <h3 tabIndex={-1} data-area="invoice" className="wtitle">
        <FileText size={19} />
        Invoice
      </h3>
      <F label="Service" {...bind("service")} />
      <F label="Total (RM)" inputMode="decimal" {...bind("total")} />
      <B
        onClick={() =>
          change(() => {
            x.invoice(c, form.service, amt("total"));
            Object.assign(committed.current, { service: form.service, total: form.total });
          })
        }
      >
        Create invoice
      </B>
      <small>New invoices use available credit first.</small>
      {invoices.map((b) => (
        <div className="wcard" key={b.id}>
          <small>
            Invoice {b.id} · {stamp(b.at)} · Paid {money(b.paid)} of {money(b.amount)}
          </small>
          <B
            i={Download}
            onClick={() =>
              saveFile(
                "invoice.txt",
                `${b.voided ? "VOID · " : ""}Invoice ${b.id}\n${stamp(b.at)}\n${b.customer}\n${b.service}\nTotal ${money(b.amount)}\nPaid ${money(b.paid)}\nBalance ${money(b.balance)}`,
              )
            }
          >
            {b.service} · {b.voided ? "Void" : money(b.balance)+" due"}
          </B>
          {!b.order && b.balance > 0 &&
            payments.some(
              (p) => p.remaining && x.creditFor(c, statement, p, b.service).billable > 0,
            ) && (
              <B
                aria-label={"Apply credit to " + b.id}
                onClick={() => change(() => x.applyCredit(c, b.id))}
              >
                Apply credit
              </B>
            )}
        </div>
      ))}
    </>
  );
}

const levels = {
  Agent: "AI Agent",
  Regular: "Regular Auto Reply",
  Quick: "Quick Reply",
  Manual: "Manual",
  Blocked: "Blocked",
};
function Level({ label, value, set, unknown = false }) {
  return (
    <label className="wfld">
      {label}
      <select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
        {Object.entries(levels)
          .filter(([k]) => !unknown || ["Regular", "Manual", "Blocked"].includes(k))
          .map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
      </select>
    </label>
  );
}
function Access({ rt, go, run, formDirty }) {
  const [cfg, set] = state(() => structuredClone(routeDefaults(rt)));
  const initial = useRef(cfg);
  useUnsaved(formDirty, cfg !== initial.current);
  const p = cfg.policy,
    linked = cfg.route === "whatsapp",
    choices = rt.agents.filter((v) => v !== "default" && v !== cfg.profile);
  function update(values) {
    set({ ...cfg, policy: { ...p, ...values } });
  }
  function change(i, v) {
    update({ contacts: p.contacts.map((c, j) => (i === j ? { ...c, ...v } : c)) });
  }
  async function save() {
    x.need(p.agent && choices.includes(p.agent), "Select a business reply agent");
    const used = new Set();
    let owners = 0;
    const contacts = p.contacts.map((c) => {
      let peer = c.peer.trim();
      if (linked && /^\d+$/.test(peer)) peer += "@s.whatsapp.net";
      x.need(
        (linked ? /^\d{5,20}@(s\.whatsapp\.net|lid)$/ : /^\d{5,20}$/).test(peer) && !used.has(peer),
        "Enter a unique WhatsApp ID for each contact.",
      );
      used.add(peer);
      const out = { peer, level: c.level, rights: [] };
      if (c.level === "Quick") {
        x.need(c.reply?.trim() && c.reply.length <= 1500, "Enter a quick reply");
        out.reply = c.reply.trim();
      }
      if (c.level === "Agent") {
        if (c.role === "Owner") owners++;
        x.need(c.agent && choices.includes(c.agent), "Choose an agent for this contact");
        Object.assign(out, { role: c.role, agent: c.agent, rights: c.rights });
      }
      return out;
    });
    x.need(owners <= 1, "Choose only one owner");
    const reconnect = rt.native || rt.reconnecting;
    x.need(!rt.connecting, "Wait for the current connection check to finish.");
    if (
      (reconnect || p.unknown !== "Blocked" || contacts.some((c) => c.level === "Agent")) &&
      !window.confirm(
        "Apply this access list? Verify the numbers. Desk will cancel pending replies, pause automation and reconnect if needed for this session only. Automatic reconnect will be off.",
      )
    )
      throw Error("No changes saved");
    if (reconnect) await rt.disconnect();
    const next = { ...cfg, policy: { ...p, contacts, confirmUnknown: p.unknown === "Regular" } };
    rt.act(() => {
      rt.d.connection = next;
      x.bump(rt.d);
      for (const c of rt.d.chats) {
        c.ticket = null;
        c.access = { level: "Blocked" };
        c.draft = null;
      }
    });
    set(next);
    formDirty.current = false;
    go("Accounts");
    if (reconnect) await rt.connect(next);
  }
  return (
    <>
      <p>Only direct chats approved by Hermes can reach Desk. Groups are disabled.</p>
      <F
        label="Regular reply agent"
        value={p.agent}
        set={(agent) => update({ agent })}
        opts={["", ...choices]}
      />
      <Level
        label="Unknown contacts"
        value={p.unknown}
        set={(unknown) => update({ unknown })}
        unknown
      />
      <small>
        Regular replies use AI without tools. Quick replies use only your saved text. Unknown
        contacts are blocked by default. Use digits with country code, without +.
      </small>
      <small>
        Browser, file and terminal execution is disabled until resource limits can be enforced.
        Previous device grants now require manual review. Choose Manual for review only, without AI.
        Web research can make multiple searches and page requests per approved task.
      </small>
      <div className="wrow">
        <h3 className="grow">Contacts</h3>
        <B
          i={Plus}
          onClick={() =>
            update({
              contacts: [
                ...p.contacts,
                { level: "Regular", peer: "", rights: [], agent: p.agent, role: "Staff" },
              ],
            })
          }
        >
          Add contact
        </B>
      </div>
      {p.contacts.map((c, i) => (
        <div key={i} className="wcard waccess">
          <div className="wrow">
            <F
              label={"Chat ID " + (i + 1)}
              value={c.peer}
              placeholder={
                linked ? "Country code + number or exact LID" : "Digits with country code"
              }
              set={(peer) => change(i, { peer })}
            />
            <B
              i={X}
              className="icon"
              aria-label={"Remove contact " + (i + 1)}
              onClick={() => update({ contacts: p.contacts.filter((_, j) => i !== j) })}
            />
          </div>
          <Level
            label={"Access " + (i + 1)}
            value={c.level}
            set={(level) =>
              change(i, { level, role: "Staff", agent: p.agent, rights: [], reply: "" })
            }
          />
          {c.level === "Quick" && (
            <F
              label={"Quick reply " + (i + 1)}
              area
              maxLength={1500}
              value={c.reply}
              set={(reply) => change(i, { reply })}
            />
          )}
          {c.level === "Agent" && (
            <>
              <div className="wgrid">
                <F
                  label={"Role " + (i + 1)}
                  opts={["Staff", "Owner"]}
                  value={c.role}
                  set={(role) => change(i, { role, rights: [] })}
                />
                <F
                  label={"Agent " + (i + 1)}
                  opts={["", ...choices]}
                  value={c.agent}
                  set={(agent) => change(i, { agent })}
                />
              </div>
              <small>
                With permissions selected, each request waits for your approval in Inbox. Results
                stay in drafts. Without permissions this agent can only chat.
              </small>
              {Object.entries(rights)
                .filter(([k]) => c.role === "Owner" || !["messaging", "agents"].includes(k))
                .map(([k, [label]]) => (
                  <Toggle
                    key={k}
                    label={label}
                    value={c.rights.includes(k)}
                    set={(v) =>
                      change(i, { rights: v ? [...c.rights, k] : c.rights.filter((a) => a !== k) })
                    }
                  />
                ))}
            </>
          )}
        </div>
      ))}
      <B className="solid" onClick={() => run(save, "Access saved")}>
        Save access
      </B>
    </>
  );
}
function TaskReview({ rt, c, run }) {
  const [right, select] = state(c.access.rights[0]),
    [agent, pick] = state(""),
    [topic, event] = state("");
  return (
    <div className="wdraft wstack">
      <b>Review request from {c.peer}</b>
      <small>
        {c.access.role} · {c.access.agent} · Results are private until you send them.
      </small>
      <label className="wfld">
        Permission for this request
        <select
          aria-label="Permission for this request"
          value={right}
          onChange={(e) => select(e.target.value)}
        >
          {c.access.rights.map((r) => (
            <option key={r} value={r}>
              {rights[r][0]}
            </option>
          ))}
        </select>
      </label>
      {right === "agents" && (
        <F
          label="Ask agent"
          opts={[
            "",
            ...rt.agents.filter(
              (v) => v !== "default" && v !== rt.transport && v !== c.access.agent,
            ),
          ]}
          value={agent}
          set={pick}
        />
      )}
      {right === "workflows" && (
        <F label="Workflow event" value={topic} set={event} opts={["", ...x.triggers]} />
      )}
      <div className="wrow wrap">
        <B onClick={() => rt.manual(c)}>Decline</B>
        <B
          className="solid"
          disabled={(right === "agents" && !agent) || (right === "workflows" && !topic)}
          onClick={() => {
            const msg = c.messages.at(-1);
            const target =
              right === "workflows"
                ? `Workflows · ${topic}`
                : right === "agents"
                  ? agent
                  : c.access.agent;
            if (
              window.confirm(
                `Approve ${rights[right][0]} for ${c.peer}?\nTarget: ${target}\n${right === "web" ? "Web research may make multiple external requests. " : ""}The action may have real effects. Check the entire request first.\n\n${msg.text}`,
              )
            )
              run(() => rt.approve(c, right, { approved: true, key: msg.id, agent, topic }));
          }}
        >
          {right === "web" ? "Approve research task" : "Approve once"}
        </B>
      </div>
    </div>
  );
}

function routeDefaults(rt) {
  const choices = rt.agents.filter((v) => v !== "default");
  const agent = choices.length === 1 ? choices[0] : "";
  if (rt.d.connection) {
    const saved = rt.d.connection;
    return saved.route === "whatsapp" && !saved.profile ? { ...saved, profile: "@desk" } : saved;
  }
  return {
    profile: "@desk",
    route: "whatsapp",
    policy: { agent, unknown: "Blocked", contacts: [] },
  };
}
function NativeAccount({ rt, go, connected, profileDirty }) {
  const [cfg, set] = state(() => routeDefaults(rt)),
    [reconnect, setReconnect] = state(false),
    [open, expand] = state(false),
    [profiles, list] = state([]),
    [busy, lock] = state(false),
    [msg, say] = state(""),
    [qr, scan] = state(null),
    [linked, setLinked] = state(false),
    [other, showOther] = state(false),
    [audit, log] = state(null),
    [confirm, ask] = state(false),
    [digits, type] = state("");
  const pending = useRef(false),
    mounted = useRef(true),
    profile = cfg.profile,
    agent = cfg.policy.agent,
    managed = profile === "@desk" && cfg.route === "whatsapp",
    cloud = cfg.route === "whatsapp_cloud",
    meta = rt.d.line || {},
    match = meta.profile === profile && meta.route === cfg.route,
    removing = rt.d.removal?.profile === profile && rt.d.removal?.route === cfg.route,
    ready = connected && rt.native;
  const agents = rt.agents.filter((v) => v !== "default" && v !== profile);
  const edited = useRef(false);
  useUnsaved(profileDirty, edited.current && cfg !== rt.d.connection);
  function remember(next = cfg, identity = null) {
    rt.act(() => {
      rt.d.connection = next;
      if (identity)
        rt.d.line = {
          number: identity.number || "",
          name: identity.name || "",
          profile: next.profile,
          route: next.route,
          last: identity.last || 0,
        };
    });
  }
  function change(next) {
    if (next.profile !== profile || next.route !== cfg.route) setReconnect(false);
    edited.current = true;
    set(next);
    say("");
    ask(false);
    type("");
  }
  async function work(fn) {
    if (busy) return;
    lock(true);
    say("");
    try {
      await fn();
    } catch (e) {
      say(e.message || "Could not confirm this action.");
    } finally {
      lock(false);
    }
  }
  function finish(r) {
    if (["Starting", "Scan", "Verifying"].includes(r.state)) {
      scan(r);
      return;
    }
    pending.current = false;
    scan(null);
    if (r.state === "Linked") {
      if (managed) setLinked(true);
      remember(cfg, r);
      say("Linked successfully. Connect when ready. Replies stay off.");
    } else say(r.state);
  }
  effect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (pending.current) rt.rpc("disconnect").catch(() => {});
    };
  }, []);
  effect(() => {
    if (!qr) return;
    let active = true;
    const t = setTimeout(async () => {
      try {
        const r = await rt.rpc("scan");
        if (active) finish(r);
      } catch (e) {
        if (active) {
          pending.current = false;
          scan(null);
          say(e.message);
          rt.rpc("disconnect").catch(() => {});
        }
      }
    }, 2000);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [qr]);
  function pair() {
    work(async () => {
      remember();
      pending.current = true;
      try {
        const r = await rt.rpc("pair", { profile, route: cfg.route, confirm: "pair" });
        if (!mounted.current) {
          await rt.rpc("disconnect");
          return;
        }
        finish(r);
      } catch (e) {
        pending.current = false;
        throw e;
      }
    });
  }
  function connect() {
    work(async () => {
      remember();
      setReconnect(false);
      await rt.connect(cfg, { reconnect });
      if (rt.native) remember(cfg, rt.bridge);
      expand(false);
      if (rt.native) say("Connected. Automation is off.");
    });
  }
  const editAccess = () => {
    remember();
    profileDirty.current = false;
    go("Who can chat");
  };
  const load = () =>
    work(async () => {
      const r = await rt.rpc("profiles");
      x.need(
        r.easyLink === true && Array.isArray(r.profiles),
        "Connection service needs an update. Reopen Hermes, then try again.",
      );
      list(r.profiles);
      setLinked(r.linked === true);
      if (removing) ask("verify");
      showOther(!managed);
      expand(true);
    });
  const reconnectChoice = (
    <label className="wcheck">
      <input type="checkbox" checked={reconnect} disabled={busy}
        onChange={(e) => setReconnect(e.target.checked)} />
      Automatically reconnect this inbox after interruptions and when Hermes opens.
      If enabled later, Draft or Auto Reply will also resume.
    </label>
  );
  const missing =
    removing ||
    !profile ||
    !agents.includes(agent) ||
    busy ||
    cfg.policy.contacts.some((c) => c.level === "Agent" && !agents.includes(c.agent));
  return (
    <section className="wcard wnative" aria-label="Native connection">
      <div className="wrow">
        <label className="widentity" title="Choose a local account photo">
          {rt.d.photo?.startsWith("data:image/jpeg;base64,") ? (
            <img alt="Local account photo" src={rt.d.photo} />
          ) : (
            (meta.name || "WA").slice(0, 2).toUpperCase()
          )}
          <input
            aria-label="Choose account photo"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files[0];
              e.target.value = "";
              if (!file) return;
              work(async () => {
                x.need(
                  file.size <= 2000000 &&
                    ["image/png", "image/jpeg", "image/webp"].includes(file.type),
                  "Choose a PNG, JPEG or WebP under 2 MB.",
                );
                const bitmap = await createImageBitmap(file);
                try {
                  const canvas = document.createElement("canvas");
                  canvas.width = canvas.height = 88;
                  const side = Math.min(bitmap.width, bitmap.height);
                  canvas
                    .getContext("2d")
                    .drawImage(
                      bitmap,
                      (bitmap.width - side) / 2,
                      (bitmap.height - side) / 2,
                      side,
                      side,
                      0,
                      0,
                      88,
                      88,
                    );
                  rt.act(() => {
                    rt.d.photo = canvas.toDataURL("image/jpeg", 0.86);
                  });
                  say("Photo saved in Desk only.");
                } finally {
                  bitmap.close();
                }
              });
            }}
          />
        </label>
        <div className="grow">
          <h3>{meta.name || "WhatsApp"}</h3>
          <small>{meta.number || "Connect this inbox"}</small>
        </div>
        <span className="wtag">
          {ready ? "Connected" : rt.reconnecting ? "Reconnecting" : "Offline"}
        </span>
      </div>
      {rt.d.photo && (
        <B className="link" onClick={() => rt.act(() => delete rt.d.photo)}>
          Remove photo
        </B>
      )}
      {!!meta.last && <small>Last connected {date(meta.last)}</small>}
      {rt.reconnecting ? (
        <div className="wstack">
          <small role="status">
            {rt.retryIn
              ? `Connection interrupted. Retrying in ${rt.retryIn}s.`
              : "Restoring your connection…"}{" "}
            Replies are paused.
          </small>
          <B onClick={() => work(() => rt.disconnect())}>Disconnect</B>
        </div>
      ) : ready ? (
        <>
          <div className="wrow wrap">
            <span className="grow">{agent}</span>
            <b>
              {rt.active ? (rt.bridge?.auto ? "Auto enabled" : "Drafts only") : "Automation off"}
            </b>
          </div>
          {rt.bridge?.quarantined > 0 && (
            <small role="status">
              Waiting up to a minute to verify {rt.bridge.quarantined} message(s). No replies sent.
            </small>
          )}
          <div className="wrow wrap">
            <B
              disabled={busy}
              onClick={() =>
                work(async () => {
                  x.need((await rt.rpc("test")).tested, "Check failed");
                  say("Connection verified. No message sent.");
                })
              }
            >
              Test connection
            </B>
            <B
              disabled={busy}
              onClick={() =>
                work(async () => {
                  await rt.disconnect();
                  say("Disconnected. Pairing kept.");
                })
              }
            >
              Disconnect
            </B>
          </div>
          {rt.reconnectEnabled ? (
            <B disabled={busy} onClick={() => work(() => rt.forget())}>
              Turn off automatic reconnect
            </B>
          ) : (
            <small>Automatic reconnect is off.</small>
          )}
          {rt.active && <B onClick={() => rt.disarm()}>Pause automation</B>}
          <B disabled={busy} onClick={() => go("Replies")}>
            Manage replies
          </B>
          <small>Change Auto Reply in Replies. Pause keeps replies off across reconnects.</small>
          <B
            className="link"
            onClick={() => work(async () => log((await rt.rpc("history")).history))}
          >
            Activity log
          </B>
          {audit && (
            <small>
              {audit.length
                ? audit.map((r) => (
                    <div key={r.peer + (r.key || r.at)}>
                      {date(r.at)} · {r.peer} · {r.action}
                      {r.target && (
                        <>
                          {" "}
                          · {r.target} {r.topic && <> · {r.topic}</>}
                          <details>
                            <summary>Original request</summary>
                            {rt.d.chats
                              .find((c) => c.peer === r.peer)
                              ?.messages.find((m) => m.kind === "in" && m.id === r.key)?.text ||
                              "Request unavailable"}
                          </details>
                        </>
                      )}
                    </div>
                  ))
                : "No actions approved."}
            </small>
          )}
        </>
      ) : qr ? (
        <div className="wqr">
          <h3>
            {qr.state === "Scan"
              ? "Link your phone"
              : qr.state === "Starting"
                ? "Preparing your code…"
                : "Verifying device…"}
          </h3>
          {qr.matrix ? (
            <svg
              role="img"
              aria-label="Private pairing code"
              viewBox={`0 0 ${qr.matrix.length} ${qr.matrix.length}`}
              shapeRendering="crispEdges"
            >
              <rect width="100%" height="100%" fill="white" />
              <path
                fill="black"
                d={qr.matrix
                  .map((row, y) =>
                    Array.from(row, (v, i) => (v === "1" ? `M${i} ${y}h1v1h-1z` : "")).join(""),
                  )
                  .join("")}
              />
            </svg>
          ) : (
            <p>Keep this window open.</p>
          )}
          <p>WhatsApp on your phone → Linked Devices → Link a Device. Keep the code private.</p>
          <B
            onClick={() =>
              work(async () => {
                pending.current = false;
                scan(null);
                await rt.rpc("disconnect");
                say("Pairing cancelled.");
              })
            }
          >
            Cancel pairing
          </B>
        </div>
      ) : !open ? (
        <>
          <B className="solid" i={Link2} disabled={busy} onClick={load}>
            Connect WhatsApp
          </B>
          {profile && agent && meta.last > 0 && match && !removing && (
            <>
              {reconnectChoice}
              <B onClick={connect} disabled={busy}>
                Reconnect
              </B>
            </>
          )}
        </>
      ) : (
        <>
          {other && (
            <div className="wstack">
              <div className="wtempo two">
                {["whatsapp", "whatsapp_cloud"].map((v, i) => (
                  <B
                    key={v}
                    disabled={busy}
                    aria-pressed={!managed && cfg.route === v}
                    onClick={() => {
                      if (!managed && v === cfg.route) return;
                      const next = {
                        ...cfg,
                        route: v,
                        profile: "",
                        policy: {
                          ...cfg.policy,
                          contacts: [],
                          unknown: "Blocked",
                          confirmUnknown: false,
                        },
                      };
                      if (
                        cfg.policy.contacts.length &&
                        !window.confirm(
                          "Switch connection type? You will need to review contact access for this number.",
                        )
                      )
                        return;
                      change(next);
                    }}
                  >
                    {i ? "WhatsApp Cloud API" : "Existing link"}
                  </B>
                ))}
              </div>
              {!managed && (
                <>
                  <F
                    label="Connection profile"
                    value={profile}
                    opts={[...new Set(["", ...profiles])]}
                    disabled={busy}
                    set={(v) =>
                      change({
                        ...cfg,
                        profile: v,
                        policy: { ...cfg.policy, agent: v === agent ? "" : agent },
                      })
                    }
                  />
                  <small>Use a dedicated Hermes connection that is not running elsewhere.</small>
                </>
              )}
            </div>
          )}
          {managed && (
            <div className="wlinkstep">
              <div>
                <b>{linked ? "Phone linked" : "Link your phone"}</b>
                <small>
                  {linked
                    ? "You can change agents without scanning again."
                    : "Open WhatsApp on your phone, then Linked Devices → Link a Device."}
                </small>
              </div>
              {!linked && (
                <B className="solid" disabled={busy} onClick={pair}>
                  Scan QR code
                </B>
              )}
            </div>
          )}
          <F
            label="Choose AI Agent"
            value={agents.includes(agent) ? agent : ""}
            disabled={busy}
            set={(v) => change({ ...cfg, policy: { ...cfg.policy, agent: v } })}
            opts={["", ...agents]}
          />
          {!agents.length && (
            <small>No AI agents are available here. Open a local agent in Hermes first.</small>
          )}
          {reconnectChoice}
          {cloud ? (
            <>
              <small>
                Use an existing Hermes Cloud profile with verified webhook and credentials. No
                tokens are stored in Desk.
              </small>
              <B className="solid" disabled={missing} onClick={connect}>
                Connect Cloud
              </B>
            </>
          ) : (
            <>
              {!managed && (
                <B disabled={busy || !profile} onClick={pair}>
                  Scan QR code
                </B>
              )}
              {(!managed || linked) && (
                <B className="solid" disabled={missing} onClick={connect}>
                  {managed ? "Connect now" : "Use existing connection"}
                </B>
              )}
              {match && meta.number && (
                <>
                  {!confirm ? (
                    <B disabled={busy} className="link danger" onClick={() => ask(true)}>
                      Unpair
                    </B>
                  ) : (
                    <>
                      <p>
                        Unpair {meta.number} from this inbox? Request logout, then verify removal in
                        Linked Devices on your phone. Desk keeps pairing data until you confirm.
                      </p>
                      <F label="Confirm full number" value={digits} set={type} />
                      <B
                        disabled={busy || digits !== meta.number}
                        onClick={() =>
                          work(async () => {
                            rt.forget();
                            rt.act(() => {
                              rt.d.removal = { profile, route: cfg.route };
                            });
                            const result = await rt.rpc("unpair", {
                              profile,
                              route: cfg.route,
                              confirm: "unpair",
                              number: digits,
                              confirmation: confirm === "verify" ? "phone-verified" : undefined,
                            });
                            if (result.logout === "verified") {
                              if (managed) setLinked(false);
                              rt.act(() => {
                                delete rt.d.line;
                                delete rt.d.removal;
                              });
                            }
                            type("");
                            ask(result.logout === "verified" ? false : "verify");
                            say(result.state);
                          })
                        }
                      >
                        {confirm === "verify"
                          ? "I verified removal on my phone. Delete local pairing"
                          : "Confirm unpair"}
                      </B>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
      {open && !ready && !qr && (
        <B
          className="link"
          disabled={busy}
          aria-expanded={other}
          onClick={() => {
            if (!other) {
              showOther(true);
              return;
            }
            if (!managed) {
              if (
                cfg.policy.contacts.length &&
                !window.confirm(
                  "Return to phone setup? Review contact access before using a different connection.",
                )
              )
                return;
              change({
                ...cfg,
                profile: "@desk",
                route: "whatsapp",
                policy: { ...cfg.policy, contacts: [], unknown: "Blocked", confirmUnknown: false },
              });
            }
            showOther(false);
          }}
        >
          {other ? "Back to phone setup" : "Other ways to connect"}
        </B>
      )}
      {busy && <small role="status">Checking Hermes…</small>}
      {msg && (
        <p role="status" className="wtimeinfo">
          {msg}
        </p>
      )}
      {!qr && (
        <div className="wrow wrap">
          <B disabled={busy} onClick={editAccess}>
            Manage access
          </B>
          <small>{cfg.policy.contacts.length} contacts · Groups disabled</small>
        </div>
      )}
    </section>
  );
}

function Extras({
  rt,
  c,
  go,
  run,
  page,
  role,
  switchTo,
  storage,
  connected,
  formDirty,
  profileDirty,
}) {
  const d = rt.d,
    [input, set] = state(""),
    [agent, choose] = state(x.job(d, role).manager || x.job(d, role).agent),
    [p, update] = state({
      name: "",
      lang: "ms",
      from: "09:00",
      until: "18:00",
      tag: "",
      cost: 0,
      budget: 0,
      limit: 1,
    }),
    bind = (k) => ({
      value: p[k],
      set: (v) => update({ ...p, [k]: typeof p[k] === "number" ? Number(v) : v }),
    });
  const saved = useRef(p);
  useUnsaved(formDirty, !!input || p !== saved.current);
  if (page === "Accounts") {
    const b = rt.bridge,
      existing = () =>
        new Set([
          "business",
          "sample",
          d.account,
          ...(storage.get("accounts", []) || []),
          ...(b?.account ? [b.account] : []),
        ]);
    return (
      <>
        {!bonded && d.account !== "sample" ? (
          <NativeAccount {...{ rt, go, connected, profileDirty }} />
        ) : (
          <div className="wcard">
            <h3>
              {connected
                ? "Desk connected"
                : rt.routes.length
                  ? "Hermes connected"
                  : "Not connected"}
            </h3>
            <p>
              {rt.routes.length ? rt.routes.join(", ") + " detected. " : ""}
              {connected
                ? "Uses the dedicated pilot controller. Only incoming messages while active can trigger replies."
                : "An existing Hermes connection alone does not give Desk control over replies. Set up the optional foreground controller for a dedicated business profile."}
            </p>
            {connected ? (
              <>
                <B
                  className="solid"
                  onClick={() => run(() => (rt.active ? rt.disarm() : rt.enable()))}
                >
                  {rt.active ? "Pause automation" : "Enable this session"}
                </B>
                <small>
                  {b.auto
                    ? "Auto available for approved pilot contacts."
                    : "Auto delivery unavailable. Review drafts manually."}{" "}
                  Keep this page open.
                </small>
              </>
            ) : (
              <small>
                After connecting a dedicated profile in Hermes, open Start Desk.command in Documents
                / WhatsApp-Desk. No new QR code needed. This screen never starts a connection.
              </small>
            )}
          </div>
        )}
        <div tabIndex={-1} data-area="forwarding">
          {!(bonded && connected && b.workflows) && (
            <small>
              Workspace forwarding is unavailable for this connection. Use Workflows to review
              customer events.
            </small>
          )}
        </div>
        {bonded && connected && b.workflows && (
          <div className="wcard">
            <h3>Workspace forwarding · {d.account}</h3>
            <p>
              Forward these new events to Workflows for all eligible chats in this workspace while
              automation is active, including future contacts.
            </p>
            {[
              "message.received",
              "contact.new",
              "document.received",
              "voice.received",
              "image.received",
              ...x.bookingTopics,
            ].map((topic) => (
              <Toggle
                key={topic}
                label={topic}
                value={d.hooks?.includes(topic)}
                set={(on) =>
                  run(() =>
                    rt.act(() => {
                      d.hooks = on
                        ? [...new Set([...(d.hooks || []), topic])]
                        : d.hooks.filter((t) => t !== topic);
                    }),
                  )
                }
              />
            ))}
          </div>
        )}
        <h3 data-area="workspaces" tabIndex={-1}>
          Open existing workspace
        </h3>
        {[...existing()].map((k) => (
          <B
            key={k}
            disabled={k === d.account}
            className={k === d.account ? "on" : ""}
            aria-label={(k === d.account ? "Current workspace " : "Open existing ") + k}
            onClick={() => (input === k || canLeave(formDirty)) && switchTo(k)}
          >
            {k === "sample" ? "Sample inbox" : k === "business" ? "My business" : k}
            {k === d.account && <Check size={16} />}
          </B>
        ))}
        <F
          label="New workspace"
          aria-describedby="workspace-hint"
          placeholder="e.g. studio"
          value={input}
          set={set}
        />
        <small id="workspace-hint">{workspaceHint}</small>
        <B
          i={Plus}
          onClick={() =>
            run(() => {
              x.need(workspaceName.test(input), workspaceHint);
              x.need(!workspace.reserved.includes(input), "That workspace name is reserved.");
              x.need(
                !existing().has(input) && !storage.get("desk-v1-" + input, null),
                "Workspace already exists. Choose Open existing workspace instead.",
              );
              switchTo(input, () =>
                storage.set("accounts", [...(storage.get("accounts", []) || []), input]),
              );
            })
          }
        >
          Create workspace
        </B>
      </>
    );
  }
  if (page === "Reports") {
    const s = x.stats(d);
    return (
      <>
        <p>Current workspace · Verified credits only. Accepted does not mean delivered.</p>
        <Shortcuts
          name="Report sections"
          links={{
            activity: "Activity",
            receipts: "Recent attempts",
            recovery: "Backup & recovery",
          }}
        />
        <div
          className="wmetrics"
          data-area="activity"
          role="group"
          aria-label="Workspace activity"
          tabIndex={-1}
        >
          {Object.entries(s)
            .filter(([k]) => k !== "sources" && k !== "currentSources")
            .map(([k, v]) => (
              <div className="wcard" key={k}>
                <small>
                  {{
                    needs: "Needs me",
                    unknown: "Unknown delivery",
                    received: "Verified payments",
                  }[k] || k[0].toUpperCase() + k.slice(1)}
                </small>
                <h2>{k === "received" ? money(v) : v}</h2>
              </div>
            ))}
        </div>
        {Object.keys(s.sources).length > 0 && <h3>Source at payment</h3>}
        {Object.entries(s.sources).map(([k, v]) => (
          <p key={k}>
            {k} · {money(v)}
          </p>
        ))}
        {Object.keys(s.currentSources).length > 0 && <h3>Current customer source</h3>}
        {Object.entries(s.currentSources).map(([k, v]) => (
          <p key={k}>
            {k} · {money(v)}
          </p>
        ))}
        <h3 tabIndex={-1} data-area="receipts">
          Recent attempts
        </h3>
        {!d.actions.length && <small>No sending attempts recorded.</small>}
        {d.actions
          .slice(-20)
          .reverse()
          .map((a) => (
            <small key={a.id}>
              {date(a.at)} · {x.find(d, a.peer).name} · {a.state}
            </small>
          ))}
        <B i={Download} onClick={() => saveFile("desk-report.json", JSON.stringify(s, null, 2))}>
          Export report
        </B>
        <div tabIndex={-1} data-area="recovery">
          <Recovery rt={rt} />
        </div>
      </>
    );
  }
  if (page === "Campaigns") {
    const now = Date.now();
    return (
      <>
        <p>
          Approved Cloud templates only. Requires recorded marketing permission and a template
          enabled by the controller. Review each recipient individually.
        </p>
        {rt.native && (
          <small>
            {rt.bridge?.templates?.length
              ? `Enabled: ${rt.bridge.templates.join(", ")}`
              : "Native templates unavailable. No approved local inventory."}
          </small>
        )}
        <div className="wgrid">
          {Object.entries({
            name: "Template name",
            lang: "Language code",
            tag: "Label filter",
            limit: "Recipient limit",
            budget: "Budget (sen)",
            cost: "Estimated cost per send (sen)",
            from: "Start",
            until: "End",
          }).map(([a, n]) => (
            <F
              key={a}
              label={n}
              type={
                ["from", "until"].includes(a)
                  ? "time"
                  : typeof p[a] === "number"
                    ? "number"
                    : "text"
              }
              {...bind(a)}
            />
          ))}
        </div>
        <B
          className="solid"
          onClick={() =>
            run(() => {
              rt.act(() => x.campaign(d, p, Date.now()));
              saved.current = p;
            })
          }
        >
          Preview audience
        </B>
        {d.campaigns
          ?.slice()
          .reverse()
          .map((k, index) => {
            const start = k.approved || k.at,
              expiry = start + 900000,
              expired = now < start || now >= expiry;
            const params = k.params;
            return (
              <div className="wcard" key={k.id}>
                <b>
                  {index ? "Earlier preview" : "Latest preview"} · {params.name} · {params.lang} ·{" "}
                  {date(k.at)}
                </b>
                <small>
                  Label: {params.tag || "Any"} · Hours: {params.from} to {params.until} · Limit:{" "}
                  {params.limit}
                </small>
                <small>
                  {k.peers.length} eligible at preview · Estimated{" "}
                  {money(k.peers.length * params.cost)} at {money(params.cost)} each · Budget:{" "}
                  {money(params.budget)}. Not a billing cap. One promotion per week per contact.
                </small>
                <small>
                  {k.approved ? "Approved" : "Preview"} ·{" "}
                  {expired ? "Expired" : `${Math.ceil((expiry - now) / 60000)} min left`} · Expires{" "}
                  {date(expiry)}
                </small>
                {rt.native && !rt.templateAvailable(params) && <small>Template unavailable</small>}
                {k.peers.map(([peer], i) => {
                  const customer = d.chats.find((c) => c.peer === peer),
                    digits = peer.split("@")[0];
                  const attempts = d.actions.filter(
                    (a) => a.campaignId === k.id && a.peer === peer,
                  );
                  return (
                    <div className="wrow wrap" key={peer}>
                      <span>
                        #{i + 1}{" "}
                        {customer
                          ? customer.name.includes(digits)
                            ? "Customer"
                            : customer.name
                          : "Removed"}{" "}
                        · ****{digits.length > 4 ? digits.slice(-4) : ""}
                      </span>
                      {attempts.length ? (
                        attempts.map((a) => (
                          <small key={a.id}>
                            {a.state} · {date(a.at)}
                          </small>
                        ))
                      ) : (
                        <small>Not attempted</small>
                      )}
                      {!index && (
                        <B
                          disabled={
                            !connected ||
                            expired ||
                            !customer ||
                            !!attempts.length ||
                            !rt.templateAvailable(params) ||
                            !x.campaignReady(d, k, customer, now)
                          }
                          onClick={() =>
                            run(
                              () => rt.send(customer, { campaignId: k.id }),
                              "Accepted by WhatsApp",
                            )
                          }
                        >
                          Send template
                        </B>
                      )}
                    </div>
                  );
                })}
                {!index && !k.approved && (
                  <B
                    disabled={expired}
                    onClick={() => run(() => rt.act(() => x.approveCampaign(d, k, Date.now())))}
                  >
                    Approve audience
                  </B>
                )}
              </div>
            );
          })}
      </>
    );
  }
  return (
    <>
      <p>Suggestions stay private until you approve them.</p>
      <F label="Teach the agent" area={3} value={input} set={set} />
      <B
        onClick={() =>
          run(() => {
            rt.act(() => x.teach(d, input, page === "Teach agent" ? c.job : role));
            set("");
          })
        }
      >
        Save suggestion
      </B>
      {d.lessons.map((l) => (
        <div key={l.id} className="wcard">
          <b>{l.name}</b>
          {l.text}
          <B onClick={() => run(() => rt.act(() => x.learn(d, l.id)), "Added to instructions")}>
            Approve lesson
          </B>
          <B
            onClick={() => run(() => rt.act(() => (d.lessons = d.lessons.filter((o) => o !== l))))}
          >
            Dismiss
          </B>
        </div>
      ))}
      {d.chats
        .filter((k) => k.coach?.lesson && k.trigger === k.coach.key)
        .map((k) => (
          <div className="wcard" key={k.peer}>
            <b>{k.coach.job} · Suggested improvement</b>
            <p>{k.coach.lesson}</p>
            <B
              onClick={() =>
                run(() =>
                  rt.act(() => {
                    x.teach(d, k.coach.lesson, k.coach.job);
                    delete k.coach.lesson;
                  }),
                )
              }
            >
              Queue for approval
            </B>
            <B
              onClick={() =>
                run(() =>
                  rt.act(() => {
                    delete k.coach.lesson;
                  }),
                )
              }
            >
              Dismiss
            </B>
          </div>
        ))}
      <h3>Needs review</h3>
      {x.gaps(d).map((a, i) => (
        <p key={i}>
          {a.role} · {a.text}
        </p>
      ))}
      <F
        label="Review agent"
        opts={["", ...replyAgents(rt)]}
        value={agent}
        set={choose}
      />
      <B
        i={Sparkles}
        onClick={() =>
          run(async () => {
            await x.coach(d, (p) =>
              rt.ask(
                agent,
                p,
                'Review these private gaps and suggest one improvement for the first job. Do not disclose customer details. JSON only: {"lesson":"..."}',
              ),
            );
            rt.save();
          })
        }
      >
        Suggest an improvement
      </B>
    </>
  );
}
function Panel({ page, go, children, rt }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    ref.current.querySelector("button").focus();
  }, [page]);
  function handleKey(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      go("");
    } else if (e.key === "Tab") {
      const el = ref.current,
        list = Array.from(
          el.querySelectorAll("button,input,textarea,select,summary,a[href],[tabindex]"),
        ).filter(
          (a) =>
            a.tabIndex >= 0 &&
            !a.matches(":disabled") &&
            a.getClientRects().length &&
            getComputedStyle(a).visibility === "visible",
        );
      if (
        !list.includes(document.activeElement) ||
        document.activeElement === (e.shiftKey ? list[0] : list.at(-1))
      ) {
        e.preventDefault();
        (e.shiftKey ? list.at(-1) : list[0])?.focus();
      }
    }
  }
  return (
    <div
      className="wshade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) go("");
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        className="wmodal"
        data-pane={page}
        onKeyDown={handleKey}
        role="dialog"
        aria-modal="true"
        aria-label={page}
      >
        <div className="wrow whead">
          <DeskHeading page={page} />
          <B aria-label="Close" className="icon" i={X} onClick={() => go("")} />
        </div>
        {rt.active && (
          <div className="wactive">
            {rt.bridge?.auto ? "Auto Reply on" : "Drafts only"}
            <B i={Pause} onClick={rt.disarm}>
              Pause
            </B>
          </div>
        )}
        <div key={page} className="wstack wbody">
          {children}
        </div>
      </div>
    </div>
  );
}
function Screen({ ctx, acct, switchTo }) {
  if (!ctx.views.has(acct)) ctx.views.set(acct, { drafts: new Map() });
  const sessionView = ctx.views.get(acct);
  const [, paint] = useReducer((a) => a + 1, 0),
    [rt, setrt] = state(null),
    [page, setPage] = state(""),
    [detail, setDetail] = state(""),
    [tab, setTab] = state("Inbox"),
    [peer, select] = state(sessionView.peer || ""),
    [chat, setChat] = state(false),
    [q, search] = state(""),
    [f, filter] = state("All"),
    [target, chooseTarget] = state(""),
    [role, setRole] = state("Service"),
    [info, say] = state(""),
    [editing, editAsset] = state(null),
    [menu, show] = state(false),
    [compact, collapse] = state(false),
    more = useRef(null),
    opener = useRef(null),
    mainDirty = useRef(false),
    formDirty = useRef(false),
    profileDirty = useRef(false),
    timer = useRef(null),
    pendingArea = useRef(null),
    childDirty = useRef(false),
    previous = useRef("Inbox"),
    trail = useRef([]),
    tabs = Object.fromEntries(areas.flatMap(([g, list]) => list.map((k) => [k, true])));
  const closeTools = () => {
    opener.current = more.current;
    show(false);
  };
  effect(() => {
    const detach = ctx.owner.attach(acct, setrt, paint, say);
    const clock = setInterval(paint, 30000);
    return () => {
      clearInterval(clock);
      clearTimeout(timer.current);
      detach();
    };
  }, []);
  useLayoutEffect(() => {
    if (!menu && !page && opener.current) {
      (opener.current.isConnected && opener.current.getClientRects().length
        ? opener.current
        : more.current
      )?.focus();
      opener.current = null;
    }
  }, [page, menu, tab]);
  useLayoutEffect(() => {
    const root = more.current?.closest(".wdesk");
    if (!root) return;
    let last = null;
    const track = (e) => {
      last = e.target;
    };
    root.addEventListener("focusin", track);
    const observer = new ResizeObserver(() => {
      if (
        last?.isConnected &&
        !last.getClientRects().length &&
        !menu &&
        !page &&
        document.activeElement === document.body
      )
        more.current?.focus();
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
      root.removeEventListener("focusin", track);
    };
  }, [rt, menu, page]);
  useLayoutEffect(() => {
    const main = more.current?.closest(".wdesk")?.querySelector("main");
    if (!main) return;
    const scroller = main.querySelector(".wmodulepage>.wbody,.wlist .wscroll") || main;
    const saved = (sessionView.positions ??= new Map());
    const key = ["Bookings", "Workflows", "Follow-ups"].includes(tab) ? tab + ":" + target : tab;
    const old = saved.get(key);
    if (old && !pendingArea.current) {
      scroller.scrollTop = old.top;
      const current = scroller.querySelector(`[data-area="${old.section}"]`);
      if (current && old.top > 0) {
        current.focus({ preventScroll: true });
      }
    }
    const remember = () =>
      saved.set(key, {
        top: scroller.scrollTop,
        section: scroller.querySelector(".wjumps [aria-current]")?.dataset.section || "",
      });
    sessionView.remember = remember;
    scroller.addEventListener("scroll", remember);
    return () => {
      scroller.removeEventListener("scroll", remember);
      sessionView.remember = null;
    };
  }, [tab, rt, target]);
  useLayoutEffect(() => {
    if (!pendingArea.current || menu || page) return;
    const el = more.current
      ?.closest(".wdesk")
      ?.querySelector(
        `main [data-area="${pendingArea.current.startsWith("calendar-") ? "calendar" : pendingArea.current}"]`,
      );
    if (el) {
      pendingArea.current = null;
      if (el.tagName === "DETAILS") el.open = true;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "start" });
    } else
      more.current?.closest(".wdesk")?.querySelector('[aria-label="Choose customer"]')?.focus();
  });
  if (!rt)
    return (
      <div className="wblank">
        {info || "Opening Desk…"}
        {info && <Recovery />}
      </div>
    );
  const d = rt.d,
    c = d.chats.find((a) => a.peer === peer) || d.chats[0],
    connected = rt.bridge?.ready && rt.bridge.account === acct,
    dues = x.due(d, Date.now()).length;
  const choosePeer = (next) => {
    if (next !== c?.peer && tab === "Inbox" && !canLeave(mainDirty)) return false;
    if (next !== c?.peer && tab === "Inbox") sessionView.drafts.delete(c?.peer);
    sessionView.peer = next;
    select(next);
    return true;
  };
  const go = (v, nextPeer, area) => {
    if (menu) closeTools();
    if (page && !canLeave(childDirty)) return;
    const returning = !v && !page;
    if (returning) {
      opener.current =
        more.current?.closest(".wdesk")?.querySelector(".wrail [aria-current]") || more.current;
      v = previous.current;
    }
    if (Object.hasOwn(tabs, v) && tab !== v && (!canLeave(formDirty) || !canLeave(profileDirty)))
      return;
    if (Object.hasOwn(tabs, v) && tab !== v && !canLeave(mainDirty)) return;
    if (v === "Customer details") setDetail(nextPeer || c?.peer || "");
    if (v === "Inbox" && nextPeer && !choosePeer(nextPeer)) return;
    if (v === tab && nextPeer && v !== "Inbox" && nextPeer !== target && !canLeave(formDirty))
      return;
    if (["Bookings", "Follow-ups", "Workflows"].includes(v) && (v !== tab || nextPeer))
      chooseTarget(
        nextPeer || (tab === "Inbox" && c && x.inbox(d, q, f).includes(c) ? c.peer : ""),
      );
    if (v && v !== tab) say("");
    show(false);
    if (Object.hasOwn(tabs, v)) {
      if (menu) opener.current = more.current;
      if (tab !== v) {
        if (returning) trail.current.pop();
        else if (["Inbox", "Library", "Replies"].includes(v)) trail.current = [];
        else trail.current = [...trail.current.slice(-15), tab];
        previous.current = trail.current.at(-1) || "Inbox";
      }
      if (tab !== v) {
        if (tab === "Catalogue") sessionView.inventory = null;
        if (tab === "Inbox") sessionView.drafts.delete(c?.peer);
      }
      if (v === "Inbox") {
        setChat(!!nextPeer);
        if (nextPeer) {
          search("");
          filter("All");
        }
      }
      sessionView.remember?.();
      pendingArea.current = area;
      setTab(v);
      setPage("");
    } else {
      if (!page && v) opener.current = menu ? more.current : document.activeElement;
      setPage(v);
    }
  };
  async function run(fn, msg) {
    rt.err = "";
    try {
      const result = await fn();
      if (msg && result !== false) say(msg);
    } catch (e) {
      say(e.message || "Action not completed");
    } finally {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => say(""), 4400);
      paint();
    }
  }
  const props = {
    fromReplies: previous.current === "Replies",
    fromSettings: previous.current === "Settings",
    sessionView,
    q,
    search,
    f,
    filter,
    chat,
    setChat,
    target,
    chooseTarget,
    rt,
    c,
    go,
    run,
    mainDirty,
    pendingArea,
    formDirty,
    profileDirty,
    select: choosePeer,
    switchTo: (k, create) => {
      if (!canLeave(mainDirty) || !canLeave(profileDirty)) return;
      if (rt.native || rt.reconnecting || rt.connecting) {
        say("Disconnect in Accounts before changing workspaces.");
        return;
      }
      ctx.views.delete(acct);
      create?.();
      switchTo(k);
    },
    connected,
    page,
    role,
    setRole,
    editing,
    editAsset,
    storage: ctx.storage,
  };
  return (
    <>
      <div className="wtop" inert={!!page || menu}>
        <div className="wrow brand">
          <span className="wlogo">
            <MessagesSquare size={21} />
          </span>
          <strong>WhatsApp Desk</strong>
        </div>
        <div className="wlocation">
          <ChevronRight size={14} />
          {tab !== groupFor(tab) && (
            <span className="wcrumb">
              {groupFor(tab)} <ChevronRight size={13} />
            </span>
          )}
          {tab}
          {page && <> / {page}</>}
        </div>
        <div className="wrow wactions">
          {dues > 0 && (
            <B
              i={Bell}
              aria-label={dues + " reminders due"}
              title="Follow-ups due"
              onClick={() => go("Follow-ups")}
            >
              {dues}
            </B>
          )}
          <B className="status" onClick={() => go("Accounts")}>
            <span className={"wdot " + (connected ? "ready" : "")} />
            {acct === "sample"
              ? "Sample inbox"
              : rt.reconnecting
                ? "Reconnecting"
                : connected
                  ? acct
                  : rt.routes.length
                    ? "View connection"
                    : "Not connected"}
            <ChevronDown size={12} />
          </B>
          <B
            i={LayoutGrid}
            ref={more}
            aria-label="Tools"
            aria-haspopup="dialog"
            aria-expanded={menu}
            title="Find all tools"
            className="tools"
            onClick={() => show(true)}
          >
            Tools
          </B>
        </div>
      </div>
      {menu && (
        <>
          <div className="wcover" onClick={closeTools} />
          <Modules {...{ tab, go, dues }} directory close={closeTools} />
        </>
      )}
      {rt.active && (
        <div className="wactive" aria-hidden={!!page || menu} inert={!!page || menu}>
          {rt.bridge?.auto ? "Auto Reply on" : "Drafts only"}{" "}
          <B i={Pause} onClick={rt.disarm}>
            Pause
          </B>
        </div>
      )}
      {rt.readOnly ? (
        <div className="wactive" inert={!!page || menu} role="alert">
          Storage problem. Unsaved changes. <B onClick={() => go("Reports")}>Back up records</B>
        </div>
      ) : (
        rt.storageWarn && (
          <div className="wactive" inert={!!page || menu}>
            Large workspace. Save a recovery copy. <B onClick={() => go("Reports")}>Backup</B>
          </div>
        )
      )}
      <div
        className="wshell"
        onKeyDown={(e) => {
          if (
            e.key === "Escape" &&
            !page &&
            !menu &&
            !["Inbox", "Catalogue", "Library", "Replies"].includes(tab)
          ) {
            e.preventDefault();
            go("");
          }
        }}
        aria-hidden={page || menu ? true : undefined}
        inert={!!page || menu}
      >
        <Modules tab={tab} {...{ go, dues, compact, collapse }} />
        <main key={tab} aria-label={tab}>
          {tab === "Inbox" ? (
            <Inbox {...props} />
          ) : tab === "Catalogue" ? (
            <Catalogue {...props} />
          ) : tab === "Library" ? (
            <Library {...props} />
          ) : tab === "Replies" ? (
            <Replies key={role} {...props} />
          ) : (
            <div className="wmodulepage" data-pane={tab}>
              <div className="wrow whead">
                <DeskHeading page={tab} />
                <B
                  aria-label="Close"
                  title={"Return to " + previous.current}
                  i={ChevronLeft}
                  onClick={() => go("")}
                >
                  Back
                </B>
              </div>
              <div className="wstack wbody">
                {["Overview", "Contacts", "Settings"].includes(tab) ? (
                  <Hub {...props} page={tab} />
                ) : ["Pipeline", "Workflows", "Bookings", "Follow-ups"].includes(tab) ? (
                  <CasePage {...props} page={tab} />
                ) : (
                  <Extras {...props} page={tab} />
                )}
              </div>
            </div>
          )}
        </main>
      </div>
      {page && (
        <Panel page={page} go={go} rt={rt}>
          {["Add item", "Edit item"].includes(page) ? (
            <Asset {...props} formDirty={childDirty} />
          ) : page === "Who can chat" ? (
            d.account === "sample" || bonded ? (
              <>
                <h3>Access is managed in your connected workspace</h3>
                <p>
                  This view cannot change contact permissions. Open Accounts to review your
                  connection and workspace.
                </p>
                <B onClick={() => go("Accounts")}>Connection settings</B>
              </>
            ) : (
              <Access {...props} formDirty={childDirty} />
            )
          ) : page === "Test chat" ? (
            <TestChat {...props} formDirty={childDirty} />
          ) : page === "Customer details" ? (
            d.chats.some((a) => a.peer === detail) ? (
              <Customer key={detail}
                {...props}
                c={d.chats.find((a) => a.peer === detail)}
                formDirty={childDirty}
              />
            ) : (
              <p>Customer no longer available.</p>
            )
          ) : ["Pipeline", "Workflows", "Bookings", "Follow-ups"].includes(page) ? (
            <CasePage {...props} formDirty={childDirty} />
          ) : (
            <Extras {...props} formDirty={childDirty} />
          )}
        </Panel>
      )}
      {(info || rt.err) && (
        <div
          role="status"
          className="wtoast"
          onClick={() => {
            say("");
            rt.err = "";
            paint();
          }}
        >
          {info || rt.err}
        </div>
      )}
    </>
  );
}
function deskContext(ctx) {
  // An older companion cannot receive a direct action, even during a rolling update.
  const deskHost = {
    storage: ctx.storage,
    background: true,
    views: new Map(),
    async rest(path, options) {
      // SDK REST follows chat focus. Never send Desk data through that gateway.
      const desktop = globalThis.window?.hermesDesktop;
      if (typeof desktop?.api !== "function") throw Error("Local Desk companion unavailable");
      const response = await desktop.api({
        connectionId: "local",
        profile: "default",
        method: "POST",
        path: "/api/plugins/whatsapp-desk/desk/v41",
        body: { version: 41, op: path.split("/").at(-1), payload: options.body },
        timeoutMs: options.timeoutMs,
      });
      return response?.deskVersion === 41 || response?.error
        ? response
        : { error: "The Desk companion needs an update. Reopen Hermes before connecting." };
    },
  };
  deskHost.owner = owner(deskHost, host);
  ctx.onDispose?.(() => deskHost.owner.close());
  return deskHost;
}
function App({ ctx }) {
  const [acct, choose] = state(() => ctx.storage.get("current", "business"));
  const switchTo = (k) => {
    ctx.storage.set("current", k);
    choose(k);
  };
  return (
    <div className="wdesk">
      <style>{css}</style>
      <Screen key={acct} {...{ ctx, acct, switchTo }} />
    </div>
  );
}
export default {
  id: "whatsapp-desk",
  name: "WhatsApp Desk",
  register(ctx) {
    const path = "/whatsapp-desk",
      desk = deskContext(ctx);
    ctx.register({
      id: "page",
      area: ROUTES_AREA,
      data: { path },
      render: () => <App ctx={desk} />,
    });
    ctx.register({
      id: "side",
      area: SIDEBAR_NAV_AREA,
      data: { path, label: "WhatsApp Desk", codicon: "comment-discussion" },
    });
  },
};
