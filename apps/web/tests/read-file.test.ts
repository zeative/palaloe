import { describe, expect, test } from "bun:test";
import { deflateRawSync } from "node:zlib";
import { readDocx, readXlsx } from "../src/utils/read-file/office";
import { type TPiece, pagesToText } from "../src/utils/read-file/pdf-text";
import { toTable } from "../src/utils/read-file/table";

/** A zip as Word and Excel write them, without the checksums nobody reads. */
function zip(files: Record<string, string>): Blob {
  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(Buffer.byteLength(text), 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    locals.push(local, Buffer.from(name), data);
    directory.push(entry, Buffer.from(name));
    at += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  return new Blob([
    new Uint8Array(Buffer.concat([...locals, ...directory, end])),
  ]);
}

const p = (text: string, style = "") =>
  `<w:p><w:pPr>${style}</w:pPr><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

describe("Word", () => {
  test("headings, lists and tables stay what they are", async () => {
    const cell = (text: string) =>
      `<w:tc><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
    const file = zip({
      "word/document.xml": `<w:document><w:body>${p("Sizes", '<w:pStyle w:val="Judul1"/>')}${p("Measured flat &amp; dry.")}${p("Shirts", "<w:numPr/>")}${p("Trousers", "<w:numPr/>")}<w:tbl><w:tr>${cell("Size")}${cell("Chest")}</w:tr><w:tr>${cell("M")}${cell("110")}</w:tr></w:tbl><w:p/>${p("Bye")}</w:body></w:document>`,
    });
    expect(await readDocx(file)).toBe(
      "## Sizes\n\nMeasured flat & dry.\n\n- Shirts\n- Trousers\n\n| Size | Chest |\n| --- | --- |\n| M | 110 |\n\nBye",
    );
  });

  test("something else says so", async () => {
    expect(readDocx(new Blob(["hello"]))).rejects.toThrow("damaged");
    expect(readDocx(zip({ "a.txt": "x" }))).rejects.toThrow("not a Word");
  });
});

test("Excel: shared texts, dates and empty columns", async () => {
  const file = zip({
    "xl/workbook.xml":
      '<workbook><sheets><sheet name="Prices" r:id="rId1"/><sheet name="Empty" r:id="rId2"/></sheets></workbook>',
    "xl/sharedStrings.xml":
      "<sst><si><t>Item</t></si><si><r><t>Linen </t></r><r><t>shirt</t></r></si><si><t>Until</t></si></sst>",
    "xl/styles.xml":
      '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
    "xl/worksheets/sheet1.xml":
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"/><c r="C2" s="1"><v>46387</v></c></row></sheetData></worksheet>',
    "xl/worksheets/sheet2.xml": "<worksheet><sheetData/></worksheet>",
  });
  expect(await readXlsx(file)).toBe(
    "## Prices\n\n| Item | Until |\n| --- | --- |\n| Linen shirt | 2026-12-31 |",
  );
});

test("rows as a table", () => {
  expect(
    toTable([
      ["a", "b"],
      ["1", "x|y"],
      ["", ""],
    ]),
  ).toBe("| a | b |\n| --- | --- |\n| 1 | x/y |");
  expect(toTable([["one"], ["two"]])).toBe("one\ntwo");
  expect(toTable([])).toBe("");
});

describe("PDF", () => {
  const at = (y: number, text: string, more: Partial<TPiece> = {}): TPiece => ({
    text,
    x: 50,
    y,
    width: 400,
    size: 10,
    ...more,
  });

  test("lines that run on are one paragraph, and a gap starts another", () => {
    expect(
      pagesToText([
        [
          at(700, "Delivery", { size: 18, width: 90 }),
          at(670, "Orders paid before two ship the same"),
          at(658, "day, Monday to Sat-"),
          at(646, "urday.", { width: 40 }),
          at(610, "Java takes 2 days."),
        ],
      ]),
    ).toBe(
      "## Delivery\n\nOrders paid before two ship the same day, Monday to Saturday.\n\nJava takes 2 days.",
    );
  });

  test("columns become a table", () => {
    const row = (y: number, left: string, right: string) => [
      at(y, left, { width: 60 }),
      at(y, right, { x: 300, width: 50 }),
    ];
    expect(
      pagesToText([
        [...row(700, "Item", "Price"), ...row(686, "Scarf", "129.000")],
      ]),
    ).toBe("| Item | Price |\n| --- | --- |\n| Scarf | 129.000 |");
  });

  test("what is printed on every page is left out", () => {
    const page = (n: number) => [
      at(800, "Senja price list", { width: 90 }),
      at(700, `Part ${"abc"[n]} of the text.`, { width: 200 }),
      at(20, `Page ${n + 1} of 3`, { width: 50 }),
    ];
    expect(pagesToText([page(0), page(1), page(2)])).toBe(
      "Part a of the text.\n\nPart b of the text.\n\nPart c of the text.",
    );
  });
});
