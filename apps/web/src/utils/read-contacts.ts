import type { TCrmImportContactsRequest, TField } from "@palaloe/contracts";
import Papa from "papaparse";

export type TImportRow = TCrmImportContactsRequest["rows"][number];

/**
 * What the columns are called: by our own export, Google Contacts, Outlook, a
 * shop's customer list, in English and Indonesian. Compared without spaces and
 * signs, so "No. WhatsApp" and "no_whatsapp" are one.
 */
const NAMES: Record<
  | "name"
  | "first"
  | "last"
  | "phone"
  | "instagram"
  | "email"
  | "tags"
  | "company",
  string[]
> = {
  name: ["name", "fullname", "nama", "namalengkap", "displayname", "customer"],
  first: ["firstname", "givenname", "namadepan"],
  last: ["lastname", "familyname", "namabelakang"],
  phone: [
    "whatsapp",
    "nowhatsapp",
    "wa",
    "nowa",
    "phone",
    "phonenumber",
    "phone1value",
    "mobile",
    "mobilephone",
    "nohp",
    "hp",
    "nomor",
    "nomorhp",
    "nomorwhatsapp",
    "telepon",
    "notelepon",
    "telp",
    "notelp",
  ],
  instagram: ["instagram", "instagramusername", "ig", "usernameinstagram"],
  email: ["email", "emailaddress", "email1value", "surel"],
  tags: ["tags", "tag", "labels", "label", "groupmembership", "grup"],
  company: [
    "company",
    "companyname",
    "organization",
    "organizationname",
    "organization1name",
    "perusahaan",
    "namaperusahaan",
    "instansi",
  ],
};

const plain = (header: string) =>
  header.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const list = (text: string) =>
  text
    // Google puts ":::" between its labels, and "* " before its own.
    .split(/:::|[,;|]/)
    .map((tag) => tag.replace(/^\s*\*\s*/, "").trim())
    .filter((tag) => tag && tag !== "myContacts");

function fromCsv(text: string, fields: readonly TField[]): TImportRow[] {
  // The separator is found by looking: Excel writes ";" in Indonesia.
  const { data } = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
  const [head = [], ...lines] = data;
  const headers = head.map((name) => plain(String(name)));
  const column = Object.fromEntries(
    Object.entries(NAMES).map(([key, names]) => [
      key,
      names.map((name) => headers.indexOf(name)).find((at) => at >= 0) ?? -1,
    ]),
  ) as Record<keyof typeof NAMES, number>;
  // The shop's own fields, by the names the shop gave them.
  const own = fields.flatMap(({ id, name }) => {
    const at = headers.indexOf(plain(name));
    return at >= 0 && !Object.values(column).includes(at) ? [{ id, at }] : [];
  });
  if (column.phone < 0 && column.instagram < 0 && column.email < 0) {
    // No header at all: a list of names and numbers.
    const at = head.findIndex((value) => /^[+\d][\d\s().-]{7,}$/.test(value));
    if (at < 0) return [];
    return data.map((line) => ({
      name: line.find((value, i) => i !== at && value.trim())?.trim() ?? "",
      phone: line[at],
    }));
  }
  return lines.map((line) => {
    const read = (key: keyof typeof NAMES) =>
      String(line[column[key]] ?? "").trim();
    return {
      name: read("name") || [read("first"), read("last")].join(" ").trim(),
      // Google writes two numbers of one person as "a ::: b"; Excel guards one
      // that starts with "+" by a quote.
      phone: read("phone").split(":::")[0].replace(/^'/, "").trim(),
      instagram: read("instagram").replace(/^'/, ""),
      email: read("email").split(":::")[0].trim(),
      tags: list(read("tags")),
      company: read("company").replace(/^'/, ""),
      fields: Object.fromEntries(
        own.flatMap(({ id, at }) => {
          const value = String(line[at] ?? "")
            .replace(/^'/, "")
            .trim();
          return value ? [[id, value.slice(0, 2000)]] : [];
        }),
      ),
    };
  });
}

/** The file a phone's contacts app shares. One person can have several numbers. */
function fromVcard(text: string): TImportRow[] {
  // A long line goes on in the next one, after a space.
  const cards = text.replace(/\r?\n[ \t]/g, "").split(/BEGIN:VCARD/i);
  return cards.slice(1).map((card) => {
    const read = (field: string) => {
      const found = new RegExp(
        `^(?:item\\d+\\.)?${field}((?:;[^:\\r\\n]*)?):(.*)$`,
        "im",
      ).exec(card);
      if (!found) return "";
      const [, options, value] = found;
      return (/quoted-printable/i.test(options) ? unquote(value) : value)
        .replace(/\\([,;\\])/g, "$1")
        .trim();
    };
    const [last = "", first = ""] = read("N").split(";");
    return {
      name: read("FN") || [first, last].join(" ").trim(),
      phone: read("TEL").replace(/^tel:/i, ""),
      email: read("EMAIL"),
      tags: list(read("CATEGORIES")),
      company: read("ORG").split(";")[0],
    };
  });
}

/** "=C3=A9" is é: how old phones write names. */
function unquote(value: string) {
  try {
    return decodeURIComponent(
      value.replace(/%/g, "%25").replace(/=([0-9A-F]{2})/gi, "%$1"),
    );
  } catch {
    return value;
  }
}

/** Everyone in a CSV or vCard file who can be reached. */
export function readContacts(
  text: string,
  /** The shop's own, to find among its columns. */
  fields: readonly TField[] = [],
): {
  rows: TImportRow[];
  unreachable: number;
} {
  const clean = text.replace(/^\uFEFF/, "");
  const all = /^\s*BEGIN:VCARD/i.test(clean)
    ? fromVcard(clean)
    : fromCsv(clean, fields);
  const rows = all
    .filter(({ phone, instagram, email }) => phone || instagram || email)
    .map((row) => ({
      ...row,
      name: row.name.slice(0, 300),
      phone: row.phone?.slice(0, 60) || undefined,
      instagram: row.instagram?.slice(0, 60) || undefined,
      email: row.email?.slice(0, 300) || undefined,
      tags: row.tags?.slice(0, 50).map((tag) => tag.slice(0, 100)),
      company: row.company?.slice(0, 300) || undefined,
    }));
  return { rows, unreachable: all.length - rows.length };
}
