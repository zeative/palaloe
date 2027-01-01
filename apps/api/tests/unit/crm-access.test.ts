import { describe, expect, test } from "bun:test";
import {
  apiPaths,
  can,
  DEFAULT_ROLES,
  FEATURES,
  isWithin,
  OWNER,
} from "@palaloe/contracts";
import { needFor } from "$modules/crm/crm.access";
import { thingAt } from "$modules/crm/sight";
import { createApp } from "../../src/server";

describe("what a path of the CRM needs", () => {
  test("every route there is has a rule, or is meant to be public", () => {
    const { base } = apiPaths.crm;
    const open = createApp()
      .routes.filter(
        ({ path, method }) => path.startsWith(`${base}/`) && method !== "ALL"
      )
      .map(({ path }) => path.slice(base.length))
      .filter((path) => !needFor(path));
    expect(open.length).toBeGreaterThan(0);
    expect(open.filter((path) => !path.startsWith("/webhooks/"))).toEqual([]);
  });

  test("every id in a path is known to be of an account, or of the whole shop", () => {
    const unknown = Object.values(apiPaths.crm).filter(
      (path) =>
        path.includes("/:") &&
        !path.startsWith("/webhooks/") &&
        thingAt(path) === undefined
    );
    expect(unknown).toEqual([]);
  });

  test("a path that is spelled out goes before one that takes anything", () => {
    expect(needFor("/contacts/export")).toMatchObject({ isGuarded: true });
    expect(needFor("/contacts/01ABC")?.see).toEqual(["contacts", "inbox"]);
    expect(needFor("/ai/providers/voices")?.see).toEqual(["ai"]);
    expect(needFor("/ai/providers/groq")?.change).toEqual(["connections"]);
    expect(needFor("/nothing/like/it")).toBeNull();
  });
});

describe("the roles an install starts with", () => {
  test("are a few, each with less than the owner", () => {
    expect(DEFAULT_ROLES.map(({ name }) => name)).toEqual([
      "Owner",
      "Admin",
      "Manager",
      "Agent",
      "Marketing",
      "AI trainer",
      "Viewer",
    ]);
    const [owner, ...others] = DEFAULT_ROLES;
    for (const { access } of others) {
      expect(isWithin(access, owner!.access)).toBe(true);
      expect(isWithin(owner!.access, access)).toBe(false);
      expect(Object.keys(access)).toEqual([...FEATURES]);
    }
    expect(owner?.id).toBe(OWNER);
  });

  test("are the ones the migration puts there", async () => {
    const sql = await Bun.file(
      new URL(
        "../../prisma/migrations/20270102000000_roles/migration.sql",
        import.meta.url
      )
    ).text();
    for (const { id, name, access } of DEFAULT_ROLES) {
      const row = new RegExp(`\\('${id}', '${name}', '(\\{.*?\\})'`).exec(sql);
      const first = JSON.parse(row?.[1] ?? "null");
      // Deals and tasks came later (20270108000000_crm), as with contacts.
      const { contacts } = first;
      expect(
        id === OWNER ? first : { ...first, deals: contacts, tasks: contacts }
      ).toEqual(id === OWNER ? {} : access);
    }
  });

  test("a viewer changes nothing", () => {
    const viewer = DEFAULT_ROLES.find(({ id }) => id === "VIEWER")!;
    expect(FEATURES.filter((one) => can(viewer.access, one, "edit"))).toEqual(
      []
    );
  });
});
