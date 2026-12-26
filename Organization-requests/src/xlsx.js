// Minimal standards-based XLSX writer: uncompressed ZIP and inline text cells.
// User-entered text is always stored as text, never as an Excel formula.
const encoder = new TextEncoder();
const xml = (s) =>
  Array.from(String(s ?? ""))
    .filter((c) => {
      const n = c.codePointAt(0);
      return (
        n === 9 ||
        n === 10 ||
        n === 13 ||
        (n >= 32 && n <= 0xd7ff) ||
        (n >= 0xe000 && n <= 0xfffd) ||
        (n >= 0x10000 && n <= 0x10ffff)
      );
    })
    .join("")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function header(size, fields) {
  const bytes = new Uint8Array(size),
    v = new DataView(bytes.buffer);
  for (const [offset, value, width] of fields)
    width === 2
      ? v.setUint16(offset, value, true)
      : v.setUint32(offset, value, true);
  return bytes;
}
function zip(entries) {
  const chunks = [],
    central = [];
  let offset = 0,
    centralSize = 0;
  for (const [name, content] of Object.entries(entries)) {
    const n = encoder.encode(name),
      data = encoder.encode(content),
      crc = crc32(data);
    const local = header(30, [
      [0, 0x04034b50, 4],
      [4, 20, 2],
      [6, 0x800, 2],
      [12, 33, 2],
      [14, crc, 4],
      [18, data.length, 4],
      [22, data.length, 4],
      [26, n.length, 2],
    ]);
    const directory = header(46, [
      [0, 0x02014b50, 4],
      [4, 20, 2],
      [6, 20, 2],
      [8, 0x800, 2],
      [14, 33, 2],
      [16, crc, 4],
      [20, data.length, 4],
      [24, data.length, 4],
      [28, n.length, 2],
      [42, offset, 4],
    ]);
    chunks.push(local, n, data);
    central.push(directory, n);
    offset += local.length + n.length + data.length;
    centralSize += directory.length + n.length;
  }
  const count = Object.keys(entries).length;
  return new Blob(
    [
      ...chunks,
      ...central,
      header(22, [
        [0, 0x06054b50, 4],
        [8, count, 2],
        [10, count, 2],
        [12, centralSize, 4],
        [16, offset, 4],
      ]),
    ],
    {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
  );
}
const col = (n) => {
  let s = "";
  for (n++; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};
const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export function workbook(headers, rows) {
  const cells = [headers, ...rows]
    .map(
      (row, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        row
          .map((raw, j) => {
            const ref = col(j) + (i + 1),
              isDuration =
                raw && typeof raw === "object" && Object.hasOwn(raw, "minutes");
            const value = isDuration ? raw.minutes : raw;
            if (value == null) return '<c r="' + ref + '"/>';
            if (typeof value === "number" && Number.isFinite(value))
              return (
                '<c r="' +
                ref +
                '" s="' +
                (isDuration ? 2 : 0) +
                '"><v>' +
                (isDuration ? value / 1440 : value) +
                "</v></c>"
              );
            return (
              '<c r="' +
              ref +
              '" t="inlineStr" s="' +
              (i === 0 ? 1 : 0) +
              '"><is><t xml:space="preserve">' +
              xml(value) +
              "</t></is></c>"
            );
          })
          .join("") +
        "</row>",
    )
    .join("");
  const entries = {
    "[Content_Types].xml":
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    "_rels/.rels":
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
      rel +
      '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml":
      '<workbook xmlns="' +
      ns +
      '" xmlns:r="' +
      rel +
      '"><sheets><sheet name="گزارش کارکرد" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels":
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
      rel +
      '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' +
      rel +
      '/styles" Target="styles.xml"/></Relationships>',
    "xl/styles.xml":
      '<styleSheet xmlns="' +
      ns +
      '"><numFmts count="1"><numFmt numFmtId="164" formatCode="[h]:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><name val="Tahoma"/><color rgb="FFFFFFFF"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF17343B"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    "xl/worksheets/sheet1.xml":
      '<worksheet xmlns="' +
      ns +
      '"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
      headers
        .map(
          (h, i) =>
            '<col min="' +
            (i + 1) +
            '" max="' +
            (i + 1) +
            '" width="' +
            (h.includes("مأموریت") && h.includes("مرخصی")
              ? 55
              : i === 0
                ? 28
                : 21) +
            '" customWidth="1"/>',
        )
        .join("") +
      "</cols><sheetData>" +
      cells +
      '</sheetData><autoFilter ref="A1:' +
      col(headers.length - 1) +
      (rows.length + 1) +
      '"/></worksheet>',
  };
  return zip(entries);
}
export function downloadWorkbook(headers, rows, name) {
  const url = URL.createObjectURL(workbook(headers, rows));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name + ".xlsx";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
