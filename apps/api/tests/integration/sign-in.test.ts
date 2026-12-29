import { beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  PROOF_NEEDED,
  type TActivityPage,
  type TAuthStatus,
  type TPasskey,
  type TPasskeyAsk,
  type TRecoveryCodes,
  type TSecondStep,
  type TSession,
  type TSignInWays,
  type TTwoStepStart,
  type TUser,
} from "@palaloe/contracts";
import { codeAt, stepAt } from "$lib/totp";
import * as Activity from "$modules/activity/service";
import { rescue } from "$modules/auth/rescue";
import { prisma } from "$pkg/prisma";
import { FakePhone } from "../fake-passkey";
import { addPerson, as, PASSWORD, signIn, useDatabase } from "./harness";

useDatabase();

const { auth, team, activity } = apiUrl;
/** WEB_URL of the tests (tests/setup.ts). */
const ORIGIN = "https://inbox.test";
const at = (token?: string, origin = ORIGIN) => as(token, { Origin: origin });

/** Signed in a while ago: nobody has said lately that it is still them. */
const longAgo = () =>
  prisma.session.updateMany({ data: { provenAt: new Date(0) } });

const kinds = async (token: string) =>
  (await as(token)<TActivityPage>("GET", activity.root)).content.entries.map(
    ({ kind, note }) => (note ? `${kind}: ${note}` : kind)
  );

let ana: TUser;
let token: string;
let call: ReturnType<typeof as>;
beforeEach(async () => {
  ana = await addPerson("OWNER", "ana@shop.test");
  ({ token } = await signIn("ana@shop.test"));
  call = at(token);
});

/** The app on a phone that scanned the code. */
function readsCodes({ secret }: TTwoStepStart) {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret]
    .map((letter) => letters.indexOf(letter).toString(2).padStart(5, "0"))
    .join("");
  const bytes = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2))
  );
  return (ahead = 0) => codeAt(bytes, stepAt(Date.now()) + ahead);
}

async function withTwoStep() {
  const started = await call<TTwoStepStart>("POST", auth.twoStep);
  const code = readsCodes(started.content);
  const on = await call<TRecoveryCodes>("PUT", auth.twoStep, { code: code() });
  expect(on.status).toBe(200);
  return { code, codes: on.content.codes };
}

const firstStep = async () =>
  (
    await as()<TSecondStep>("POST", auth.session, {
      email: "ana@shop.test",
      password: PASSWORD,
    })
  ).content;

async function withPasskey() {
  const phone = new FakePhone(ORIGIN);
  const asked = await call<TPasskeyAsk>("POST", auth.passkeyNew);
  const added = await call<TPasskey[]>(
    "POST",
    auth.passkeys,
    phone.make(asked.content)
  );
  expect(added.status).toBe(201);
  return { phone, passkey: added.content[0] as TPasskey };
}
const ask = async (origin = ORIGIN) =>
  (await at(undefined, origin)<TPasskeyAsk>("POST", auth.passkeyAsk)).content;

describe("the second step", () => {
  test("comes after the password, and only once it is on", async () => {
    const started = await call<TTwoStepStart>("POST", auth.twoStep);
    expect(started.content.link).toStartWith("otpauth://totp/Palaloe:ana");
    // Scanned and left: the password is still enough.
    expect((await firstStep()) as unknown as TSession).toHaveProperty("token");

    const code = readsCodes(started.content);
    const wrong = await call("PUT", auth.twoStep, { code: "000000" });
    expect(wrong.body.errors[0]?.field).toBe("code");
    // The same one twice, also when the half minute it is for ends in between.
    const used = code();
    expect((await call("PUT", auth.twoStep, { code: used })).status).toBe(200);

    const half = await firstStep();
    expect(Object.keys(half)).toEqual(["ticket"]);
    // What turned it on does not let anyone in as well.
    const again = await as()("POST", auth.sessionCode, {
      ...half,
      code: used,
    });
    expect(again.status).toBe(422);
    const inside = await as()<TSession>("POST", auth.sessionCode, {
      ...half,
      code: code(1),
    });
    expect(inside.status).toBe(201);
    expect((await as(inside.content.token)("GET", auth.session)).status).toBe(
      200
    );
    // The ticket is spent.
    expect(
      (await as()("POST", auth.sessionCode, { ...half, code: code(1) })).status
    ).toBe(401);
  });

  test("takes a recovery code, each of them once", async () => {
    const { codes } = await withTwoStep();
    expect(new Set(codes).size).toBe(10);
    const [first = ""] = codes;
    const enter = async (code: string) =>
      (await as()("POST", auth.sessionCode, { ...(await firstStep()), code }))
        .status;
    // However it is typed.
    expect(await enter(first.toUpperCase().replace("-", " "))).toBe(201);
    expect(await enter(first)).toBe(422);
    const ways = await call<TSignInWays>("GET", auth.ways);
    expect(ways.content.twoStep).toEqual({ isOn: true, codesLeft: 9 });

    const renewed = await call<TRecoveryCodes>("POST", auth.recoveryCodes);
    expect(await enter(codes[1] as string)).toBe(422);
    expect(await enter(renewed.content.codes[0] as string)).toBe(201);
    // Neither they nor the secret can be read in the database.
    const row = JSON.stringify(await prisma.twoStep.findFirst());
    for (const code of renewed.content.codes)
      expect(row).not.toContain(code.replace("-", ""));
  });

  test("cannot be guessed", async () => {
    await withTwoStep();
    const tries: number[] = [];
    let half = await firstStep();
    for (let i = 0; i < 12; i++) {
      if (i % 5 === 0) half = await firstStep();
      const { status } = await as()("POST", auth.sessionCode, {
        ...half,
        code: "000000",
      });
      tries.push(status);
    }
    // From twelve addresses: it counts for the account.
    expect(tries.slice(0, 10)).toEqual(Array(10).fill(422));
    expect(tries.slice(10)).toEqual([429, 429]);
  });

  test("ends one ticket after five wrong codes", async () => {
    await withTwoStep();
    const half = await firstStep();
    const enter = async () =>
      (await as()("POST", auth.sessionCode, { ...half, code: "000000" }))
        .status;
    for (let i = 0; i < 5; i++) expect(await enter()).toBe(422);
    expect(await enter()).toBe(401);
  });

  test("is turned off by its owner, or by who runs the team", async () => {
    await withTwoStep();
    expect((await call("DELETE", auth.twoStep)).status).toBe(200);
    expect(await firstStep()).toHaveProperty("token");

    const budi = await addPerson("AGENT", "budi@shop.test");
    const his = await signIn("budi@shop.test");
    const started = await his.call<TTwoStepStart>("POST", auth.twoStep);
    await his.call("PUT", auth.twoStep, {
      code: readsCodes(started.content)(),
    });

    const seen = await call<TUser[]>("GET", team.list);
    expect(seen.content.map((one) => one.hasTwoStep)).toEqual([false, true]);
    // An agent is not told whose account has none.
    const theirs = await his.call<TUser[]>("GET", team.list);
    expect(JSON.stringify(theirs.content)).not.toContain("hasTwoStep");
    expect((await his.call("DELETE", team.twoStep(ana.id))).status).toBe(403);

    expect((await call("DELETE", team.twoStep(budi.id))).status).toBe(200);
    expect((await signIn("budi@shop.test")).token).toBeTruthy();
  });

  test("has a way back from the server itself", async () => {
    await withTwoStep();
    expect(await rescue("nobody@shop.test")).toBe(1);
    expect(await rescue("Ana@shop.test")).toBe(0);
    expect(await firstStep()).toHaveProperty("token");
    expect(await prisma.passwordReset.count()).toBe(1);
  });
});

describe("a passkey", () => {
  test("signs in without a password, or a second step", async () => {
    const status = async () =>
      (await as()<TAuthStatus>("GET", auth.setup)).content.passkeys;
    expect(await status()).toBe(false);
    const { phone, passkey } = await withPasskey();
    expect(await status()).toBe(true);
    expect(passkey).toMatchObject({ host: "inbox.test", usedAt: null });
    await withTwoStep();

    const inside = await as()<TSession>(
      "POST",
      auth.sessionPasskey,
      phone.sign(await ask())
    );
    expect(inside.status).toBe(201);
    expect(inside.content.user.email).toBe("ana@shop.test");
    const ways = await call<TSignInWays>("GET", auth.ways);
    expect(ways.content.passkeys[0]?.usedAt).not.toBeNull();
  });

  test("answers one question once", async () => {
    const { phone } = await withPasskey();
    const answer = phone.sign(await ask());
    expect((await as()("POST", auth.sessionPasskey, answer)).status).toBe(201);
    expect((await as()("POST", auth.sessionPasskey, answer)).status).toBe(422);
    // Nor with the question that made it.
    const asked = await call<TPasskeyAsk>("POST", auth.passkeyNew);
    expect(
      (
        await as()(
          "POST",
          auth.sessionPasskey,
          phone.sign(asked.content, "inbox.test")
        )
      ).status
    ).toBe(422);
  });

  test("is refused from another site, another key, and a locked phone", async () => {
    const { phone } = await withPasskey();
    const enter = async (from: FakePhone, rpId?: string) =>
      (
        await as()(
          "POST",
          auth.sessionPasskey,
          from.sign(await ask(), rpId ?? "inbox.test")
        )
      ).status;

    const elsewhere = new FakePhone("https://inbox.test.evil.example");
    Object.assign(elsewhere, { id: phone.id });
    expect(await enter(elsewhere)).toBe(401);
    const other = new FakePhone(ORIGIN);
    Object.assign(other, { id: phone.id });
    expect(await enter(other)).toBe(401);
    expect(await enter(phone, "evil.example")).toBe(401);
    phone.isUnlocked = false;
    expect(await enter(phone)).toBe(401);
    phone.isUnlocked = true;
    expect(await enter(phone)).toBe(201);
  });

  test("needs a name to belong to", async () => {
    for (const origin of [
      "http://203.0.113.7",
      "https://203.0.113.7",
      "http://inbox.test",
      "https://other.test",
    ]) {
      const { status } = await at(token, origin)("POST", auth.passkeyNew);
      expect([origin, status]).toEqual([origin, 422]);
    }
  });

  test("is only taken away by whose it is", async () => {
    const { phone, passkey } = await withPasskey();
    await addPerson("ADMIN", "budi@shop.test");
    const budi = await signIn("budi@shop.test");
    const path = auth.passkeyById(passkey.id);
    expect((await budi.call("DELETE", path)).status).toBe(404);
    // Nor does it say that it is them.
    await longAgo();
    const proof = phone.sign(await ask());
    expect((await budi.call("POST", auth.proof, proof)).status).toBe(422);

    expect(
      (await call("POST", auth.proof, phone.sign(await ask()))).status
    ).toBe(200);
    expect((await call("DELETE", path)).status).toBe(200);
    expect(
      (await as()("POST", auth.sessionPasskey, phone.sign(await ask()))).status
    ).toBe(401);
  });
});

describe("a laptop that was left open", () => {
  test("does not give the account away", async () => {
    const budi = await addPerson("AGENT", "budi@shop.test");
    await longAgo();
    const newcomer = {
      fullName: "Me too",
      email: "thief@evil.test",
      role: "OWNER",
      password: PASSWORD,
    };
    for (const [method, path, body] of [
      ["PATCH", auth.me, { email: "thief@evil.test" }],
      ["POST", auth.twoStep, undefined],
      ["DELETE", auth.twoStep, undefined],
      ["POST", auth.passkeyNew, undefined],
      ["POST", team.list, newcomer],
      ["PATCH", team.byId(budi.id), { password: "another one 1" }],
      ["DELETE", team.byId(budi.id), undefined],
      ["PATCH", team.roleById("AGENT"), { access: { team: "edit" } }],
    ] as const) {
      const { status } = await call(method, path, body);
      expect([method, path, status]).toEqual([method, path, PROOF_NEEDED]);
    }
    const { email } = await prisma.user.findUniqueOrThrow({
      where: { id: ana.id },
    });
    expect(email).toBe("ana@shop.test");
    // The name on it is nothing to steal.
    expect(
      (
        await call("PATCH", auth.me, {
          fullName: "Ana Putri",
          email: "ana@shop.test",
        })
      ).status
    ).toBe(200);
  });

  test("believes the password, for a while", async () => {
    await longAgo();
    const wrong = await call("POST", auth.proof, { password: "not this one" });
    expect(wrong.body.errors[0]?.field).toBe("password");
    const moving = { email: "ana@new.test" };
    expect((await call("PATCH", auth.me, moving)).status).toBe(PROOF_NEEDED);
    expect(
      (await call("POST", auth.proof, { password: PASSWORD })).status
    ).toBe(200);
    expect((await call("PATCH", auth.me, moving)).status).toBe(200);
    expect(await kinds(token)).toContain(
      "email_changed: ana@shop.test to ana@new.test"
    );
  });

  test("can be signed out from another one", async () => {
    const phone = await signIn("ana@shop.test");
    await signIn("ana@shop.test");
    const { content } = await call<TSignInWays>("GET", auth.ways);
    expect(content.devices).toHaveLength(3);
    expect(content.devices.filter((one) => one.isThis)).toHaveLength(1);
    const theirs = await addPerson("ADMIN", "budi@shop.test");
    const budi = await signIn("budi@shop.test");
    const mine = content.devices.find((one) => one.isThis);
    await budi.call("DELETE", auth.deviceById(mine!.id));
    expect((await call("GET", auth.session)).status).toBe(200);

    const [first] = content.devices.filter((one) => !one.isThis);
    await call("DELETE", auth.deviceById(first!.id));
    expect(
      (await call<TSignInWays>("GET", auth.ways)).content.devices
    ).toHaveLength(2);
    await call("DELETE", auth.devices);
    expect((await phone.call("GET", auth.session)).status).toBe(401);
    expect((await call("GET", auth.session)).status).toBe(200);
    // Everyone else's stay.
    expect(await prisma.session.count({ where: { userId: theirs.id } })).toBe(
      1
    );
  });
});

describe("who did what", () => {
  test("says who, what and from where", async () => {
    const browser =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
    const from = as(token, {
      "User-Agent": browser,
      "X-Forwarded-For": "203.0.113.9",
    });
    const added = await from<TUser>("POST", team.list, {
      fullName: "Citra",
      email: "citra@shop.test",
      role: "AGENT",
      password: PASSWORD,
    });
    await from("PATCH", team.byId(added.content.id), { role: "MANAGER" });
    await from("PATCH", team.roleById("AGENT"), {
      access: { campaigns: "view" },
    });
    await from("PUT", apiUrl.crm.checks, { files: false });
    await from("DELETE", team.byId(added.content.id));

    const { content } = await call<TActivityPage>("GET", activity.root);
    expect(content.next).toBeNull();
    expect(content.entries[0]).toMatchObject({
      kind: "member_removed",
      who: { id: ana.id, name: "ana" },
      about: "Citra",
      device: "Chrome on Windows",
      address: "203.0.113.9",
    });
    expect(await kinds(token)).toEqual([
      "member_removed",
      "malware_check_off",
      "role_changed: campaigns: view",
      "member_changed: Agent to Manager",
      "member_added: Agent",
      "signed_in: Password",
    ]);
    const ofTeam = await call<TActivityPage>(
      "GET",
      `${activity.root}?group=team&who=${ana.id}`
    );
    expect(ofTeam.content.entries).toHaveLength(4);
  });

  test("counts who left with the list of contacts", async () => {
    await call("POST", apiUrl.crm.contacts, {
      name: "Sari",
      category: "WHATSAPP",
      noWhatsapp: "6281234567890",
    });
    await call("GET", apiUrl.crm.contactsExport).catch(() => undefined);
    expect(await kinds(token)).toContain("contacts_exported: 1");
  });

  test("notes who tried, without letting them fill the list", async () => {
    for (let i = 0; i < 8; i++) {
      await as()("POST", auth.session, {
        email: "ana@shop.test",
        password: "guess again",
      });
      await as()("POST", auth.session, {
        email: "nobody@shop.test",
        password: "guess again",
      });
    }
    const refused = (await kinds(token)).filter((one) =>
      one.startsWith("sign_in_refused")
    );
    expect(refused).toEqual(Array(5).fill("sign_in_refused: Wrong password"));
  });

  test("is for the owner, comes in pages, and goes after a year", async () => {
    await addPerson("ADMIN", "budi@shop.test");
    const budi = await signIn("budi@shop.test");
    expect((await budi.call("GET", activity.root)).status).toBe(403);

    for (let i = 0; i < 60; i++) await Activity.note("chat_cleared");
    const first = await call<TActivityPage>("GET", activity.root);
    expect(first.content.entries).toHaveLength(50);
    const rest = await call<TActivityPage>(
      "GET",
      `${activity.root}?before=${first.content.next}`
    );
    expect(rest.content.next).toBeNull();
    expect(first.content.entries.length + rest.content.entries.length).toBe(62);

    await Activity.prune(Date.now() + 366 * 24 * 60 * 60_000);
    expect(await prisma.activity.count()).toBe(0);
  });
});
