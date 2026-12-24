import { zipSync, strToU8 } from "fflate";
import { headers, spec, importRows } from "./routing.mjs";
import { checkFile, types } from "./media.mjs";
const xml = (t) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + t;
const esc = (v) => v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const col = (i) => String.fromCharCode(65 + i);
const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
  office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export function workbook(b) {
  const h = headers(b),
    s = spec(b),
    last = col(h.length - 1);
  const zip = {},
    add = (name, t) => (zip[name] = strToU8(xml(t)));
  const rel = (rows) =>
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rows.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${office}/${type}" Target="${target}"/>`).join("")}</Relationships>`;
  add(
    "[Content_Types].xml",
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[
      ["workbook", "sheet.main"],
      ["styles", "styles"],
      ["worksheets/sheet1", "worksheet"],
      ["worksheets/sheet2", "worksheet"],
    ]
      .map(
        ([path, type]) =>
          `<Override PartName="/xl/${path}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`,
      )
      .join("")}</Types>`,
  );
  add("_rels/.rels", rel([["officeDocument", "xl/workbook.xml"]]));
  add(
    "xl/_rels/workbook.xml.rels",
    rel([
      ["worksheet", "worksheets/sheet1.xml"],
      ["worksheet", "worksheets/sheet2.xml"],
      ["styles", "styles.xml"],
    ]),
  );
  add(
    "xl/workbook.xml",
    `<workbook xmlns="${ns}" xmlns:r="${office}"><sheets><sheet name="${esc(b.kind)}" sheetId="1" r:id="rId1"/><sheet name="Guide" sheetId="2" r:id="rId2"/></sheets></workbook>`,
  );
  add(
    "xl/styles.xml",
    `<styleSheet xmlns="${ns}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF095845"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"><alignment vertical="center"/></xf><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  );
  const row = (n, values) =>
    `<row r="${n}" ht="26" customHeight="1">${values.map((v, i) => `<c r="${col(i)}${n}" t="inlineStr" s="${n === 1 ? 1 : 0}"><is><t>${esc(v)}</t></is></c>`).join("")}</row>`;
  const choices = (label, values) => {
    const a = col(h.indexOf(label));
    return `<dataValidation type="list" showErrorMessage="1" errorTitle="Choose an option" error="Use the dropdown list." sqref="${a}2:${a}2001"><formula1>"${values.join(",")}"</formula1></dataValidation>`;
  };
  add(
    "xl/worksheets/sheet1.xml",
    `<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${h.map((v, i) => `<col min="${i + 1}" max="${i + 1}" style="2" width="${Math.max(v.length + 6, i === 1 ? 32 : 19)}" customWidth="1"/>`).join("")}</cols><sheetData>${row(1, h)}</sheetData><autoFilter ref="A1:${last}2001"/><dataValidations count="2">${choices("Offer", s.offer)}${choices("Status", s.states)}</dataValidations></worksheet>`,
  );
  const guide = [
    ["WhatsApp Desk", b.kind + "  /  " + s.plural],
    [
      "Start here",
      "Enter one " +
        s.noun +
        " per row on the first sheet. Keep the sheet name and header unchanged.",
    ],
    [
      "Required",
      "Reference, " + s.title + ", Offer and Status. Use a unique reference such as A1.",
    ],
    ["Offer", s.offer.join(" or ")],
    ["Status", s.states.join(", ")],
    ["Pricing", "Use numbers only. Do not include RM or commas. Rent is monthly."],
    ["Dates", "Use YYYY-MM-DD as plain text. Leave unused optional fields blank."],
    ["Safety", "Public information only. No formulas, private data or multi-line cells."],
    [
      "Import",
      "Save as .xlsx. Choose the matching business, import, review and save. Maximum 2,000 items.",
    ],
    ["Files", "Link approved images or documents in Desk after importing."],
  ];
  add(
    "xl/worksheets/sheet2.xml",
    `<worksheet xmlns="${ns}"><cols><col min="1" max="1" width="24" customWidth="1"/><col min="2" max="2" width="115" customWidth="1"/></cols><sheetData>${guide.map((v, i) => row(i + 1, v)).join("")}</sheetData></worksheet>`,
  );
  return zipSync(zip);
}
export function download(b) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([workbook(b)], { type: types.xlsx }));
  link.download = "Desk - " + b.kind + ".xlsx";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
function check(v, m = "Use an unmodified Desk template with plain values only.") {
  if (!v) throw Error(m);
}
// Only inspect the expected workbook parts. Never open hyperlinks, formulas or embedded resources.
async function parts(file) {
  check(/\.xlsx$/i.test(file.name) && file.size <= 5242880, "Choose a Desk .xlsx file up to 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  checkFile("import.xlsx", types.xlsx, bytes);
  const v = new DataView(bytes.buffer),
    u16 = (i) => v.getUint16(i, true),
    u32 = (i) => v.getUint32(i, true),
    decode = (b) => new TextDecoder("utf-8", { fatal: true }).decode(b);
  let end = bytes.length - 22;
  while (end >= 0 && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
  check(end >= 0);
  let pos = u32(end + 16),
    budget = 12000000;
  const out = {};
  for (let index = 0; index < u16(end + 10); index++) {
    const start = u32(pos + 42),
      size = u32(pos + 20),
      raw = u32(pos + 24),
      method = u16(pos + 10),
      length = u16(pos + 28),
      name = decode(bytes.subarray(pos + 46, pos + 46 + length));
    pos += 46 + length + u16(pos + 30) + u16(pos + 32);
    if (
      ![
        "xl/worksheets/sheet1.xml",
        "xl/workbook.xml",
        "xl/sharedStrings.xml",
        "xl/_rels/workbook.xml.rels",
      ].includes(name)
    )
      continue;
    const off = start + 30 + u16(start + 26) + u16(start + 28);
    check(raw <= budget && raw > 0);
    budget -= raw;
    const payload = bytes.slice(off, off + size);
    let data = payload;
    if (method === 8) {
      const stream = new Blob([payload])
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"));
      data = new Uint8Array(raw);
      let n = 0;
      for await (const chunk of stream) {
        check(n + chunk.length <= raw);
        data.set(chunk, n);
        n += chunk.length;
      }
      check(n === raw);
    }
    const text = decode(data);
    check(!/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(text));
    const doc = new DOMParser().parseFromString(text, "application/xml");
    check(!doc.querySelector("parsererror"));
    out[name] = doc;
  }
  return out;
}
const nodes = (el, n) => Array.from(el.getElementsByTagNameNS("*", n));
export async function readSheet(b, file) {
  const partsByName = await parts(file);
  const book = partsByName["xl/workbook.xml"],
    sheet = partsByName["xl/worksheets/sheet1.xml"],
    rels = partsByName["xl/_rels/workbook.xml.rels"];
  check(book && sheet && rels);
  const first = nodes(book, "sheet")[0];
  check(first?.getAttribute("name") === b.kind, "Choose the " + b.kind + " template.");
  check(
    nodes(rels, "Relationship").some(
      (n) =>
        n.getAttribute("Id") === first.getAttributeNS(office, "id") &&
        ["/xl/worksheets/sheet1.xml", "worksheets/sheet1.xml"].includes(n.getAttribute("Target")) &&
        !n.hasAttribute("TargetMode"),
    ),
  );
  check(
    !nodes(sheet, "f").length && !nodes(sheet, "mergeCell").length,
    "Remove formulas and merged cells before importing.",
  );
  const shared = partsByName["xl/sharedStrings.xml"];
  const strings = shared
    ? nodes(shared, "si").map((n) =>
        nodes(n, "t")
          .map((t) => t.textContent)
          .join(""),
      )
    : [];
  const rows = nodes(sheet, "row");
  check(rows.length <= 2001 && rows.length >= 2, "Enter up to 2,000 rows below the header.");
  const fields = headers(b),
    result = [];
  for (const row of rows) {
    const line = fields.map(() => ""),
      used = new Set();
    for (const cell of nodes(row, "c")) {
      const type = cell.getAttribute("t") || "n",
        ref = cell.getAttribute("r"),
        raw = nodes(cell, "v")[0]?.textContent || "";
      check(/^[A-Z][1-9][0-9]*$/.test(ref));
      const i = ref.charCodeAt(0) - 65;
      check(i < line.length && !used.has(i));
      used.add(i);
      check(["inlineStr", "s", "n", "str"].includes(type));
      const value =
        type === "s"
          ? strings[Number(raw)]
          : type === "inlineStr"
            ? nodes(cell, "t")
                .map((n) => n.textContent)
                .join("")
            : raw;
      check(
        typeof value === "string" && value.length <= 600 && !/[\t\r\n]/.test(value),
        "Use plain text with no tabs or line breaks.",
      );
      line[i] = value;
    }
    if (line.some(Boolean)) {
      check(
        !["1", "true"].includes(row.getAttribute("hidden")),
        "Unhide rows or remove them before importing.",
      );
      result.push(line.join("\t"));
    }
  }
  return importRows(b, result.join("\n"), { legacy: false });
}
