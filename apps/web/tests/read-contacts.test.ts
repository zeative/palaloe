import { describe, expect, test } from "bun:test";
import type { TField } from "@palaloe/contracts";
import { readContacts } from "@/utils/read-contacts";

const people = (text: string) =>
  readContacts(text).rows.map(({ name, phone }) => [name, phone]);

describe("contacts from a file", () => {
  test("our own export comes back in", () => {
    const { rows, unreachable } = readContacts(
      '\uFEFFName,WhatsApp,Instagram,Email,Tags,Stage,Added\r\nSari,+62 855-5000-1111,,sari@shop.test,"vip, kantor",new lead,2026-12-27\r\nHana,,hana.putri,,,,\r\nRina,,,x@y.test,,,\r\nNobody,,,,,,\r\n',
    );
    expect(rows[0]).toMatchObject({
      name: "Sari",
      phone: "+62 855-5000-1111",
      email: "sari@shop.test",
      tags: ["vip", "kantor"],
    });
    expect(rows[1]?.instagram).toBe("hana.putri");
    expect(rows[2]?.email).toBe("x@y.test");
    expect(unreachable).toBe(1);
  });

  test("its company, and the shop's own fields by their names", () => {
    const field = (id: string, name: string): TField => ({
      id,
      name,
      subject: "contact",
      kind: "text",
      options: [],
    });
    const { rows } = readContacts(
      "Name,WhatsApp,Company,Added,Ukuran Baju,Kota\nSari,0812 3456 7890,Hotel Senja,2026-12-27,M,\n",
      [field("size", "Ukuran baju"), field("city", "Kota"), field("x", "Name")],
    );
    expect(rows[0]?.company).toBe("Hotel Senja");
    // Empty is not there, and a name of ours is never theirs.
    expect(rows[0]?.fields).toEqual({ size: "M" });
  });

  test("Google Contacts, with names in two columns", () => {
    expect(
      people(
        "First Name,Last Name,Labels,Phone 1 - Value\nBudi,Santoso,* myContacts ::: Toko,0812 3456 7890 ::: 021 555 000\n",
      ),
    ).toEqual([["Budi Santoso", "0812 3456 7890"]]);
  });

  test("Excel in Indonesian, with semicolons", () => {
    expect(people("Nama;No. HP\nAndi;0813-1111-2222\n")).toEqual([
      ["Andi", "0813-1111-2222"],
    ]);
  });

  test("someone with an email address alone", () => {
    const { rows, unreachable } = readContacts(
      "Name,Email\nSari,sari@pelanggan.com\nNobody,",
    );
    expect(rows).toMatchObject([{ name: "Sari", email: "sari@pelanggan.com" }]);
    expect(unreachable).toBe(1);
  });

  test("a list without a header", () => {
    expect(people("Andi,081311112222\nRina,081311113333\n")).toEqual([
      ["Andi", "081311112222"],
      ["Rina", "081311113333"],
    ]);
  });

  test("a phone's own file", () => {
    expect(
      people(
        "BEGIN:VCARD\r\nVERSION:2.1\r\nN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:;=52=C3=A9mi;;;\r\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=52=C3=A9mi\r\nTEL;CELL:+62 811-222-333\r\nEND:VCARD\r\nBEGIN:VCARD\r\nVERSION:3.0\r\nFN:Toko Maju\\, Jaya\r\nitem1.TEL;type=pref:081299998888\r\nEND:VCARD\r\n",
      ),
    ).toEqual([
      ["Rémi", "+62 811-222-333"],
      ["Toko Maju, Jaya", "081299998888"],
    ]);
  });

  test("a file with nobody to reach is just empty", () => {
    expect(readContacts("a,b\n1,2\n").rows).toEqual([]);
  });
});
