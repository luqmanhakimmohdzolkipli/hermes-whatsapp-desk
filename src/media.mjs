// Only formats supported by Desk delivery. Inspect bounded metadata in memory;
// never unpack Office entries, execute documents or decode media here.
const office = "application/vnd.openxmlformats-officedocument.";
export const types = {
  docx: office + "wordprocessingml.document",
  xlsx: office + "spreadsheetml.sheet",
  mp4: "video/mp4",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
};
const formats = {
  ...types,
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
};
export const accept = Object.keys(formats)
  .map((ext) => "." + ext)
  .join(",");
const aliases = {
  wav: ["audio/x-wav"],
  m4a: ["audio/x-m4a"],
  md: ["text/plain", "text/x-markdown"],
  csv: ["text/plain"],
};
const utf8 = new TextDecoder("utf-8", { fatal: true });
const ascii = new TextDecoder("latin1");
function check(ok) {
  if (!ok) throw Error("Unsupported, incomplete or mismatched file (10 MB limit)");
}

function officeParts({ n, tag, u16, u32 }, ext) {
  // Single disk ZIP, no encryption, ZIP64, duplicate names or overlapping records.
  let end = n - 22;
  while (end >= Math.max(0, n - 65557) && tag(end) !== "PK\x05\x06") end--;
  check(end >= 0 && tag(end) === "PK\x05\x06" && end + 22 + u16(end + 20) === n && !u32(end + 4));
  const count = u16(end + 10),
    start = u32(end + 16),
    names = new Set(),
    ranges = [];
  check(count >= 3 && count <= 4096 && u16(end + 8) === count && start + u32(end + 12) === end);
  let p = start,
    total = 0;
  for (let i = 0; i < count; i++) {
    check(p + 46 <= end && tag(p) === "PK\x01\x02");
    const flags = u16(p + 8),
      method = u16(p + 10),
      size = u32(p + 20),
      raw = u32(p + 24),
      len = u16(p + 28),
      local = u32(p + 42);
    check(len && len <= 512 && p + 46 + len <= end && !u16(p + 34) && !(flags & ~0x80e));
    const name = tag(p + 46, len);
    check(
      !names.has(name) && !/(^\/|\\|:|\p{C}|(?:^|\/)\.\.(?:\/|$)|vbaProject\.bin$)/iu.test(name),
    );
    check((method === 0 ? size === raw : method === 8) && (total += raw) <= 64 * 1024 * 1024);
    check(
      local + 30 <= start &&
        tag(local) === "PK\x03\x04" &&
        u16(local + 6) === flags &&
        u16(local + 8) === method &&
        u16(local + 26) === len &&
        tag(local + 30, len) === name,
    );
    let stop = local + 30 + len + u16(local + 28) + size;
    const descriptor = !!(flags & 8);
    const sizes = descriptor ? stop + (tag(stop) === "PK\x07\x08" ? 4 : 0) : local + 14;
    if (descriptor) stop = sizes + 12;
    check(
      stop <= start &&
        u32(sizes) === u32(p + 16) &&
        u32(sizes + 4) === size &&
        u32(sizes + 8) === raw,
    );
    ranges.push([local, stop]);
    check(name.endsWith("/") || (size && raw));
    names.add(name);
    p += 46 + len + u16(p + 30) + u16(p + 32);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  check(
    ranges.every(([pos], i) => pos === (i ? ranges[i - 1][1] : 0)) && ranges.at(-1)[1] === start,
  );
  check(
    p === end &&
      names.has("[Content_Types].xml") &&
      names.has("_rels/.rels") &&
      names.has("word/document.xml") === (ext === "docx") &&
      names.has("xl/workbook.xml") === (ext === "xlsx"),
  );
}
function tracks({ n, tag, be }, ext) {
  let audio = false,
    video = false,
    data = false,
    left = 16384;
  function boxes(p, end, level) {
    while (p < end) {
      check(--left && p + 8 <= end);
      const size = be(p),
        kind = tag(p + 4),
        next = p + size;
      check(size >= 8 && next <= end);
      if (!p)
        check(
          kind === "ftyp" &&
            size >= 16 &&
            /^(isom|iso[2-9]|mp4[12]|avc1|M4[AV] |dash)$/.test(tag(8)),
        );
      if (!level && kind === "mdat" && size > 8) data = true;
      if (kind === ["moov", "trak", "mdia"][level]) boxes(p + 8, next, level + 1);
      if (level === 3 && kind === "hdlr" && size >= 32) {
        audio ||= tag(p + 16) === "soun";
        video ||= tag(p + 16) === "vide";
      }
      p = next;
    }
  }
  boxes(0, n, 0);
  check(
    data && (ext === "mp4" ? video && tag(8) !== "M4A " : audio && !video && tag(8) !== "M4V "),
  );
}
function riff({ n, tag, u16, u32, b }, ext) {
  const wave = ext === "wav";
  check(tag(0) === "RIFF" && u32(4) === n - 8 && tag(8) === (wave ? "WAVE" : "WEBP"));
  let fmt = false,
    data = false;
  for (let p = 12, count = 0; p < n; count++) {
    check(count < 16384 && p + 8 <= n);
    const kind = tag(p),
      len = u32(p + 4),
      next = p + 8 + len + (len % 2);
    check(next <= n);
    if (wave) {
      if (kind === "fmt ")
        fmt = len >= 16 && u16(p + 8) && u16(p + 10) && u32(p + 12) && u16(p + 20);
      if (kind === "data" && fmt && len) data = true;
    } else if (kind === "VP8 " && len > 10 && tag(p + 11, 3) === "\x9d\x01*") data = true;
    else if (kind === "VP8L" && len > 5 && b[p + 8] === 47) data = true;
    p = next;
  }
  check(data);
}
function image({ n, tag, be, b }, ext) {
  if (ext === "png") {
    check(
      b[0] === 137 &&
        tag(1, 7) === "PNG\r\n\x1a\n" &&
        be(8) === 13 &&
        tag(12) === "IHDR" &&
        be(16) &&
        be(20),
    );
    let data = false;
    for (let p = 33, count = 0; p + 12 <= n && count < 16384; count++) {
      const len = be(p),
        kind = tag(p + 4);
      p += len + 12;
      if (kind === "IDAT" && len) data = true;
      if (kind === "IEND") return check(!len && p === n && data);
    }
    check(false);
  }
  check(b[0] === 255 && b[1] === 216 && b[n - 2] === 255 && b[n - 1] === 217);
  let frame = false;
  for (let p = 2; p + 4 < n;) {
    check(b[p++] === 255);
    while (b[p] === 255) p++;
    const kind = b[p++],
      len = b[p] * 256 + b[p + 1];
    check(len >= 2 && p + len < n - 2);
    if ([192, 193, 194].includes(kind))
      frame = len >= 11 && (b[p + 3] || b[p + 4]) && (b[p + 5] || b[p + 6]);
    if (kind === 218) return check(frame && len >= 8);
    p += len;
  }
  check(false);
}
function mp3({ b, tag, n }) {
  let p = 0,
    frames = 0;
  if (tag(0, 3) === "ID3") {
    check(n >= 10 && b[3] >= 2 && b[3] <= 4 && b.subarray(6, 10).every((x) => x < 128));
    p = 10 + b.subarray(6, 10).reduce((a, v) => a * 128 + v, 0);
  }
  while (p < n && !(n - p === 128 && tag(p, 3) === "TAG")) {
    const version = (b[p + 1] >> 3) & 3,
      index = b[p + 2] >> 4;
    check(b[p] === 255 && (b[p + 1] & 230) === 226 && version !== 1 && index && index !== 15);
    const rate =
      [44100, 48000, 32000][(b[p + 2] >> 2) & 3] / (version === 3 ? 1 : version === 2 ? 2 : 4);
    const kbps = (
      version === 3
        ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
        : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
    )[index];
    p += Math.floor(((version === 3 ? 144000 : 72000) * kbps) / rate) + ((b[p + 2] >> 1) & 1);
    check(p <= n);
    frames++;
  }
  check(frames > 0);
}
function ogg({ b, tag, n, u32 }) {
  let p = 0,
    pages = 0,
    done = false;
  while (p < n) {
    check(
      !done &&
        p + 27 <= n &&
        tag(p) === "OggS" &&
        !b[p + 4] &&
        u32(p + 14) === u32(14) &&
        u32(p + 18) === pages++,
    );
    done = !!(b[p + 5] & 4);
    const body = p + 27 + b[p + 26],
      size = b.subarray(p + 27, body).reduce((a, x) => a + x, 0);
    check(body + size <= n);
    if (!p)
      check(
        b[5] & 2 && size >= 19 && (tag(body, 8) === "OpusHead" || tag(body, 7) === "\x01vorbis"),
      );
    p = body + size;
  }
  check(done && pages >= 2);
}
function validate(ext, b) {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength),
    n = b.length,
    tag = (pos, len = 4) => ascii.decode(b.subarray(pos, pos + len)),
    f = {
      n,
      b,
      tag,
      u16: (p) => view.getUint16(p, true),
      u32: (p) => view.getUint32(p, true),
      be: (p) => view.getUint32(p),
    };
  switch (ext) {
    case "docx":
    case "xlsx":
      return officeParts(f, ext);
    case "mp4":
    case "m4a":
      return tracks(f, ext);
    case "webp":
    case "wav":
      return riff(f, ext);
    case "png":
    case "jpg":
    case "jpeg":
      return image(f, ext);
    case "ogg":
      return ogg(f);
    case "mp3":
      return mp3(f);
    case "pdf": {
      const tail = tag(Math.max(0, n - 1024), 1024),
        end = /startxref\s+(\d{1,10})\s+%%EOF\s*$/.exec(tail);
      check(/^%PDF-(1\.[0-7]|2\.0)[\r\n]/.test(tag(0, 10)) && end && +end[1] > 8 && +end[1] < n);
      const xref = tag(+end[1], 512);
      return check(
        (/^xref\s+\d+\s+\d+/.test(xref) && tail.includes("trailer")) ||
          (/^\d+\s+\d+\s+obj\b/.test(xref) && /\/Type\s*\/XRef\b/.test(xref)),
      );
    }
    default: {
      const text = utf8.decode(b);
      check(
        text.trim() &&
          !/[\x00-\x08\x0b\x0e-\x1f\x7f]/.test(text) &&
          !/^(MZ|%PDF-|OggS|RIFF|ID3)/.test(text),
      );
    }
  }
}
export function checkFile(name, mime, b, legacy = false) {
  const ext = name.split(".").pop().toLowerCase();
  check(
    name.length <= 128 &&
      /^[\p{L}\p{N}_ ().-]+\.[a-z0-9]+$/iu.test(name) &&
      Object.hasOwn(formats, ext),
  );
  const type = formats[ext];
  check(
    type === mime ||
      aliases[ext]?.includes(mime) ||
      (legacy &&
        mime === "application/octet-stream" &&
        ["docx", "xlsx", "txt", "csv", "md"].includes(ext)),
  );
  check(b instanceof Uint8Array && b.length && b.length <= 10485760);
  try {
    validate(ext, b);
  } catch {
    check(false);
  }
  return { name, ext, type, size: b.length };
}
export function binaryType(name, mime, data) {
  const ext = name.split(".").pop().toLowerCase();
  if (!Object.hasOwn(types, ext) && !Object.values(types).includes(mime)) return "";
  check(Object.hasOwn(types, ext) && types[ext] === mime && data.length <= 13981016);
  return checkFile(
    name,
    mime,
    Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
  ).ext;
}
async function dbOp(key, file) {
  const db = await new Promise((ok, no) => {
    const q = indexedDB.open("hermes-workflow-files", 1);
    q.onupgradeneeded = () => q.result.createObjectStore("files");
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction("files", file === undefined ? "readonly" : "readwrite"),
        store = tx.objectStore("files"),
        q =
          file === undefined
            ? store.get(key)
            : file === null
              ? store.delete(key)
              : store.put(file, key);
      tx.oncomplete = () => ok(q.result);
      tx.onabort = () => no(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function persistFiles(files) {
  return Promise.all(
    files.map(async (f) => {
      const key = crypto.randomUUID();
      await dbOp(key, f);
      return { name: f.name, key, mime: f.mime };
    }),
  );
}
export async function savedFile(ref) {
  const f = await dbOp(ref.key);
  if (!f || f.name !== ref.name) throw Error("Reattach missing file: " + ref.name);
  return f;
}
export function routed(n, inputs) {
  const texts = [],
    fields = {};
  for (const s of inputs) {
    const opt = n.receive?.[s.node] || {};
    if (opt.text !== false) texts.push(s.output);
    if (opt.structured === false) continue;
    const allowed = opt.fields?.trim() ? opt.fields.split(",").map((k) => k.trim()) : null;
    for (const [k, v] of Object.entries(s.context || {}))
      if (!allowed || allowed.includes(k)) fields[k] = v;
  }
  return {
    input:
      texts.length === 1 ? texts[0] : texts.map((s, i) => `Input ${i + 1}:\n\n${s}`).join("\n\n"),
    fields,
  };
}
export function incoming(r, n) {
  return r.flow.edges
    .filter((e) => e[2] === n.id)
    .map(([id, p]) =>
      r.steps.findLast(
        (s) => s.node === id && s.port === p && ["done", "approved"].includes(s.status),
      ),
    )
    .filter(Boolean);
}
export function forwards(opt, mime) {
  return !!(mime?.startsWith("image/") ? (opt?.images ?? opt?.files) : opt?.files);
}
export async function collect(r, n, uploads) {
  const result = [],
    seen = new Set(),
    included = new Set();
  async function visit(x, img = true, other = true) {
    if (!x || !(img || other)) return;
    const label = JSON.stringify([x.id, img, other]);
    if (seen.has(label)) return;
    seen.add(label);
    const accepts = (f) => (f.mime?.startsWith("image/") ? img : other);
    if (r.fileTargets?.includes(x.id) && !uploads?.[x.id])
      throw Error("Run attachments expired after reload. Start again with the files.");
    for (const f of uploads?.[x.id] || [])
      if (accepts(f) && !included.has(f)) {
        included.add(f);
        result.push(f);
      }
    for (const ref of x.assets || [])
      if (accepts(ref) && !included.has(ref.key)) {
        included.add(ref.key);
        result.push(await savedFile(ref));
      }
    for (const s of incoming(r, x)) {
      const opt = x.receive?.[s.node];
      if (!opt) continue;
      for (const ref of s.artifacts || [])
        if (accepts(ref) && forwards(opt, ref.mime) && !included.has(ref.key)) {
          included.add(ref.key);
          result.push(await savedFile(ref));
        }
      await visit(
        r.flow.nodes.find((a) => a.id === s.node),
        img && forwards(opt, "image/png"),
        other && !!opt.files,
      );
    }
  }
  await visit(n);
  if (
    result.length > 10 ||
    result.reduce((t, x) => t + (x.data?.split(",").pop()?.length || 0), 0) >
      4 * Math.ceil(25000000 / 3)
  )
    throw Error("Reduce combined attachments to 10 files and 25 MB.");
  return result;
}
