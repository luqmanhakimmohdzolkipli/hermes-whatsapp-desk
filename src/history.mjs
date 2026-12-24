// Persist large histories as immutable fragments. Commit the small head last.
export const WARNING = 1200000;
const WIDTH = 240000;
const prefix = (account) => `desk-history/${account}/`;
const problem = () => {
  throw Error("History is incomplete. Keep this workspace offline and open a verified backup.");
};
export function hydrate(store, raw, account) {
  if (raw?.version !== 2) return raw;
  if (
    raw.account !== account ||
    !Array.isArray(raw.pages) ||
    !raw.pages.length ||
    raw.pages.length > 8192
  )
    problem();
  const text = raw.pages
    .map((p, i) => {
      if (typeof p !== "string" || !p.startsWith(prefix(account))) problem();
      const row = store.get(p, null);
      if (
        !row ||
        row.position !== i ||
        row.id !== p ||
        typeof row.text !== "string" ||
        row.text.length > WIDTH
      )
        problem();
      return row.text;
    })
    .join("");
  if (text.length !== raw.length) problem();
  const { history, rest = raw.settings } = JSON.parse(text);
  if (
    !history ||
    !rest ||
    rest.account !== account ||
    rest.serial !== raw.serial ||
    rest.version !== 1
  )
    problem();
  return { ...rest, ...history };
}
export function commit(store, key, prior, next) {
  const { chats, actions, seen, events, ...rest } = next;
  const settings = JSON.stringify(rest).length < WIDTH ? rest : undefined;
  const text = JSON.stringify({
    history: { chats, actions, seen, events },
    rest: settings ? undefined : rest,
  });
  const prev = prior?.version === 2 ? prior.pages : [];
  if (text.length + JSON.stringify(settings || {}).length < WARNING && !prev.length) {
    store.set(key, structuredClone(next));
    if (store.get(key, null)?.serial !== next.serial) throw Error("Could not verify saved changes");
    return;
  }
  const pages = [],
    created = [];
  if (text.length > WIDTH * 8192)
    throw Error("Local storage limit reached. Back up before continuing.");
  let head = false;
  try {
    for (let pos = 0; pos < text.length; pos += WIDTH) {
      const i = pages.length,
        part = text.slice(pos, pos + WIDTH),
        old = prev[i];
      if (old?.startsWith(prefix(next.account)) && store.get(old, null)?.text === part) {
        pages.push(old);
        continue;
      }
      const id = prefix(next.account) + crypto.randomUUID();
      created.push(id);
      store.set(id, { position: i, id, text: part });
      const check = store.get(id, null);
      if (check?.text !== part || check?.position !== i || check?.id !== id)
        throw Error("History write failed");
      pages.push(id);
    }
    if ((store.get(key, null)?.serial || 0) !== (prior?.serial || 0))
      throw Error("Another window changed this workspace. Reopen Desk.");
    const ref = {
      version: 2,
      account: next.account,
      serial: next.serial,
      length: text.length,
      pages,
      settings: settings ? structuredClone(settings) : undefined,
    };
    head = true;
    store.set(key, ref);
    if (JSON.stringify(store.get(key, null)) !== JSON.stringify(ref))
      throw Error("Could not verify history index");
  } catch (error) {
    // A failed acknowledgement may still have committed. Never delete potentially live fragments.
    try {
      if (!head || JSON.stringify(store.get(key, null)) === JSON.stringify(prior))
        for (const p of created) store.remove?.(p);
    } catch {}
    throw error;
  }
  const keep = new Set(pages);
  for (const old of prev)
    if (old.startsWith(prefix(next.account)) && !keep.has(old)) {
      try {
        store.remove?.(old);
      } catch {}
    }
}

// Backups never enter the connected session. Restore into a private, read-only viewer.
const encoding = new TextEncoder(),
  label = encoding.encode("WhatsApp Desk records v1");
export const maxBackup = 256 * 1024 * 1024;
export function detached(d) {
  const copy = structuredClone(d);
  for (const k of [
    "connection",
    "continuity",
    "removal",
    "line",
    "lease",
    "grants",
    "token",
    "session",
    "credentials",
    "pending",
    "hooks",
    "photo",
  ])
    delete copy[k];
  copy.hooks = [];
  copy.mode = "Manual";
  copy.mediaAI = false;
  for (const c of copy.chats) {
    for (const k of ["access", "ticket", "pending", "draft", "permission", "grant"]) delete c[k];
    c.mode = "Manual";
    c.hold = true;
    for (const m of c.messages)
      if (m.media) m.media = m.media.map((f) => ({ type: f.type, unavailable: true }));
  }
  for (const e of copy.events) {
    e.priorStatus = e.status;
    e.status = "Archived";
  }
  for (const k of copy.campaigns || []) {
    k.previouslyApproved = !!k.approved;
    delete k.approved;
  }
  return copy;
}
export async function seal(d, readFile) {
  const workspace = detached(d),
    files = [];
  let size = 0;
  for (const a of workspace.assets) {
    if (!a.file || files.some((v) => v.id === a.file.id)) continue;
    const bytes = await readFile(workspace.account, a.file.id);
    if (!bytes || typeof bytes !== "string" || atob(bytes).length !== a.file.size)
      throw Error("Missing Library file. Restore or remove the unavailable item first.");
    if ((size += bytes.length) > maxBackup)
      throw Error("Backup exceeds the 256 MB local export limit.");
    files.push({ id: a.file.id, bytes });
  }
  const data = encoding.encode(JSON.stringify({ version: 1, workspace, files, saved: Date.now() }));
  if (data.byteLength + 28 > maxBackup)
    throw Error("Backup exceeds the 256 MB local export limit.");
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: label },
    key,
    data,
  );
  const packed = new Uint8Array(12 + sealed.byteLength);
  packed.set(iv);
  packed.set(new Uint8Array(sealed), 12);
  return { data: packed, key: new Uint8Array(await crypto.subtle.exportKey("raw", key)) };
}
export async function openCopy(data, key) {
  try {
    if (key.byteLength !== 32 || data.byteLength > maxBackup || data.byteLength <= 28)
      throw Error();
    const secret = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
    const clear = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: data.slice(0, 12), additionalData: label },
      secret,
      data.slice(12),
    );
    const result = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(clear));
    const d = result.workspace;
    if (
      result.version !== 1 ||
      d.version !== 1 ||
      d.mode !== "Manual" ||
      d.connection ||
      !Array.isArray(result.files) ||
      !Array.isArray(d.chats) ||
      !Array.isArray(d.actions) ||
      !Array.isArray(d.assets)
    )
      throw Error();
    if (
      d.chats.some(
        (c) => !Array.isArray(c.messages) || c.access || c.ticket || c.draft || c.mode !== "Manual",
      )
    )
      throw Error();
    for (const a of d.assets)
      if (a.file && atob(result.files.find((f) => f.id === a.file.id).bytes).length !== a.file.size)
        throw Error();
    return result;
  } catch {
    throw Error("Cannot verify this backup. Check that both files match.");
  }
}
