import { session, bonded } from "./runtime.mjs";
import { need } from "./desk.mjs";
// A window owns the session. A mounted page only subscribes to it.
export function owner(ctx, host) {
  const slots = new Map();
  let closed = false;
  function release(row) {
    if (slots.get(row.acct) !== row) return;
    slots.delete(row.acct);
    row.rt?.stop();
    row.unlock?.();
    row.views.clear();
  }
  function acquire(acct) {
    if (slots.has(acct)) return slots.get(acct);
    const row = { acct, views: new Set() };
    slots.set(acct, row);
    const run = async (lock) => {
      if (closed || slots.get(acct) !== row) return;
      need(lock, "This workspace is already open in another window.");
      const draw = () => {
        for (const v of row.views) v.paint();
      };
      row.rt = session(ctx, host, acct, draw);
      const held = new Promise((resolve) => (row.unlock = resolve));
      for (const v of row.views) v.ready(row.rt);
      row.rt.start().catch((e) => {
        row.rt.err = e.message;
        draw();
      });
      await held;
    };
    Promise.resolve()
      .then(() => {
        if (!navigator.locks && acct === "sample") return run(true);
        need(navigator.locks, "Storage lock unavailable");
        return navigator.locks.request("whatsapp-desk-v1-" + acct, { ifAvailable: true }, run);
      })
      .catch((e) => {
        for (const v of row.views) v.error(e.message);
        release(row);
      });
    return row;
  }
  const acct = ctx.storage.get("current", "business");
  const intent = ctx.storage.get("stay-" + acct, null);
  if (
    !bonded &&
    ctx.rest &&
    acct !== "sample" &&
    /^[a-z][a-z0-9_-]{1,45}$/.test(acct) &&
    intent?.on === true && intent.consent === true
  )
    acquire(acct);
  return {
    attach(acct, ready, paint, error) {
      need(!closed, "Reopen Desk");
      const row = acquire(acct),
        v = { ready, paint, error };
      row.views.add(v);
      if (row.rt) ready(row.rt);
      return () => {
        row.views.delete(v);
        queueMicrotask(() => {
          if (!row.views.size && !row.rt?.native && !row.rt?.connecting && !row.rt?.reconnecting)
            release(row);
        });
      };
    },
    close() {
      closed = true;
      for (const row of slots.values()) release(row);
    },
  };
}
