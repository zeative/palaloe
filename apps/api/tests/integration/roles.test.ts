import { beforeEach, describe, expect, test } from "bun:test";
import {
  accessOf,
  apiUrl,
  type TAccess,
  type TAiProviders,
  type TCrmConversation,
  type TPage,
  type TTeamRoleInUse,
  type TUser,
} from "@palaloe/contracts";
import * as Providers from "$modules/crm/ai-providers.service";
import { prisma } from "$pkg/prisma";
import { stubFetch } from "../stub-fetch";
import {
  addPerson,
  type as,
  PASSWORD,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

useDatabase();

const { crm, team, auth, connections, domain, onboarding, site } = apiUrl;
let owner: ReturnType<typeof as>;

const person = async (role: string) => {
  const email = `${role.toLowerCase()}@shop.test`;
  const { id } = await addPerson(role, email);
  return { id, email, call: (await signIn(email)).call };
};

beforeEach(async () => {
  Providers.forget();
  owner = (await person("OWNER")).call;
});

type TTry = readonly ["GET" | "POST" | "PUT" | "PATCH" | "DELETE", string];
/**
 * What comes back when a role stands in the way, and only then. A refusal is JSON,
 * so an answer that is not (a file) is none.
 */
const isRefused = async (call: ReturnType<typeof as>, [method, path]: TTry) =>
  await call(method, path, method === "GET" ? undefined : {}).then(
    ({ status }) => status === 403,
    () => false
  );

describe("a role", () => {
  test("opens what it names, and nothing else", async () => {
    const { call } = await person("AGENT");
    const may: TTry[] = [
      ["GET", crm.conversations],
      ["POST", crm.conversationMessages("x")],
      ["GET", crm.callsNow],
      ["POST", crm.contacts],
      ["GET", crm.contactsExport],
      ["GET", crm.knowledge],
      ["GET", crm.templates],
      ["GET", crm.labels],
      ["GET", crm.channels],
      ["GET", crm.aiProviders],
      ["GET", onboarding.status],
      ["GET", team.list],
      ["GET", site.realtime],
    ];
    const mayNot: TTry[] = [
      ["POST", crm.knowledge],
      ["POST", crm.templates],
      ["GET", crm.broadcasts],
      ["GET", crm.automations],
      ["GET", crm.analyticsOverview],
      ["GET", crm.aiConfig],
      ["GET", crm.aiVoices],
      ["POST", crm.stages],
      ["GET", crm.contactsOnPhone],
      ["PUT", crm.aiProviderById("groq")],
      ["GET", connections.root],
      ["GET", domain.root],
      ["GET", team.roles],
      ["POST", team.list],
      ["POST", onboarding.sample],
    ];
    for (const one of may)
      expect([one, await isRefused(call, one)]).toEqual([one, false]);
    for (const one of mayNot)
      expect([one, await isRefused(call, one)]).toEqual([one, true]);
  });

  test("that only looks changes nothing, and takes no list along", async () => {
    const { call } = await person("VIEWER");
    await receiveWhatsapp({ from: "6281234567890", text: "Hi" });
    const { content } = await call<TPage<TCrmConversation>>(
      "GET",
      crm.conversations
    );
    const [chat] = content.entries;
    for (const one of [
      ["POST", crm.conversationMessages(chat!.id)],
      ["POST", crm.conversationRead(chat!.id)],
      ["PATCH", crm.conversationStatus(chat!.id)],
      ["PUT", crm.contactById(chat!.contactId)],
      ["GET", crm.contactsExport],
      ["POST", crm.uploads],
      ["DELETE", crm.automationById("x")],
    ] as TTry[])
      expect([one, await isRefused(call, one)]).toEqual([one, true]);
    // A question, though it is asked with a POST.
    expect(await isRefused(call, ["POST", crm.knowledgeSearch])).toBe(false);
  });

  test("tells the app what to show", async () => {
    const { call } = await person("MARKETING");
    const { content } = await call<{ user: TUser }>("GET", auth.session);
    expect(content.user).toMatchObject({
      role: "MARKETING",
      roleName: "Marketing",
      access: { campaigns: "edit", inbox: "view", app: "none" },
    });
  });

  test("without the inbox hears nothing live", async () => {
    await owner("PATCH", team.roleById("VIEWER"), {
      access: { inbox: "none" },
    });
    const { call } = await person("VIEWER");
    expect((await call("GET", site.realtime)).status).toBe(403);
  });

  test("may run the AI without seeing the keys", async () => {
    stubFetch(() => ({ data: [{ id: "llama" }] }));
    await owner("PUT", crm.aiProviderById("groq"), { key: "gsk_secret_7777" });
    const { call } = await person("TRAINER");
    const chosen = await call<TAiProviders>("PUT", crm.aiEmbeddings, {
      model: "words",
    });
    expect(chosen.status).toBe(200);
    expect(JSON.stringify(chosen.body)).not.toContain("7777");
    expect(chosen.content.connections.map(({ id }) => id)).toContain("groq");
  });
});

describe("the owner's roles", () => {
  const list = async () =>
    (await owner<TTeamRoleInUse[]>("GET", team.roles)).content;

  test("are made, changed at once for whoever has them, and thrown away", async () => {
    const made = await owner<TTeamRoleInUse>("POST", team.roles, {
      name: "Night shift",
      access: { inbox: "view", dashboard: "edit" },
    });
    expect(made.status).toBe(201);
    const { id, access } = made.content;
    // There is nothing to change on a dashboard.
    expect(access).toMatchObject({
      inbox: "view",
      dashboard: "view",
      calls: "none",
    });
    expect((await list()).at(-1)).toMatchObject({ id, people: 0 });

    const { content: added } = await owner<TUser>("POST", team.list, {
      fullName: "Rani",
      email: "rani@shop.test",
      role: id,
      password: PASSWORD,
    });
    expect(added.roleName).toBe("Night shift");
    const { call } = await signIn("rani@shop.test");
    expect(await isRefused(call, ["GET", crm.snippets])).toBe(false);
    expect(await isRefused(call, ["POST", crm.snippets])).toBe(true);
    // Only what is named changes.
    const changed = await owner<TTeamRoleInUse>("PATCH", team.roleById(id), {
      access: { snippets: "edit" },
    });
    expect(changed.content.access).toMatchObject({
      inbox: "view",
      snippets: "edit",
    });
    expect(await isRefused(call, ["POST", crm.snippets])).toBe(false);

    expect((await owner("DELETE", team.roleById(id))).status).toBe(409);
    await owner("PATCH", team.byId(added.id), { role: "AGENT" });
    expect((await owner("DELETE", team.roleById(id))).status).toBe(200);
    expect((await owner("DELETE", team.roleById(id))).status).toBe(404);
  });

  test("have a name of their own, and the owner's stays", async () => {
    const same = await owner("POST", team.roles, { name: "Agent", access: {} });
    expect(same.status).toBe(409);
    expect(same.body.errors?.[0]?.field).toBe("name");
    for (const [method, body] of [
      ["PATCH", { access: { inbox: "none" } }],
      ["DELETE", undefined],
    ] as const)
      expect((await owner(method, team.roleById("OWNER"), body)).status).toBe(
        422
      );
    // Whatever the database says of it.
    await prisma.teamRole.update({
      where: { id: "OWNER" },
      data: { access: { inbox: "none" } as Partial<TAccess> },
    });
    expect((await owner("GET", crm.conversations)).status).toBe(200);
    expect(accessOf("OWNER", {}).app).toBe("edit");
  });

  test("are the owner's to change, whoever runs the team", async () => {
    const { call } = await person("MANAGER");
    expect((await call("GET", team.roles)).status).toBe(200);
    for (const [method, path] of [
      ["POST", team.roles],
      ["PATCH", team.roleById("AGENT")],
      ["DELETE", team.roleById("AGENT")],
    ] as TTry[])
      expect(await isRefused(call, [method, path])).toBe(true);
  });
});

describe("whoever runs the team", () => {
  const someone = (role: string, email = "new@shop.test") => ({
    fullName: "Someone new",
    email,
    role,
    password: PASSWORD,
  });

  test("stays within what they may do themselves", async () => {
    const { call, id } = await person("MANAGER");
    const admin = await person("ADMIN");
    for (const role of ["OWNER", "ADMIN", "TRAINER"])
      expect((await call("POST", team.list, someone(role))).status).toBe(403);
    expect((await call("POST", team.list, someone("GONE"))).status).toBe(422);
    const agent = await call<TUser>("POST", team.list, someone("AGENT"));
    expect(agent.status).toBe(201);
    const theirs = team.byId(agent.content.id);
    expect((await call("PATCH", theirs, { role: "VIEWER" })).status).toBe(200);
    expect((await call("PATCH", theirs, { role: "ADMIN" })).status).toBe(403);

    // Not by way of someone else's account either.
    for (const body of [{ password: "another one 1" }, { email: "x@y.test" }])
      expect((await call("PATCH", team.byId(admin.id), body)).status).toBe(403);
    expect((await call("DELETE", team.byId(admin.id))).status).toBe(403);
    expect((await call("PATCH", team.byId(id), { role: "AGENT" })).status).toBe(
      422
    );
    expect((await call("DELETE", theirs)).status).toBe(200);
  });
});
