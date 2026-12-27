import { describe, expect, test } from "bun:test";
import { apiUrl, type TUser } from "@palaloe/contracts";
import * as Auth from "$modules/auth/service";
import * as Sessions from "$modules/auth/sessions";
import { prisma } from "$pkg/prisma";
import { addPerson, as, PASSWORD, signIn, useDatabase } from "./harness";

useDatabase();

const session = apiUrl.auth.session;

describe("signing in", () => {
  test("a session says who it is, and ends when signed out", async () => {
    await addPerson("OWNER", "ana@shop.test");
    // The email is matched whatever its case.
    const { call } = await signIn("Ana@Shop.test");
    const me = await call<{ user: TUser }>("GET", session);
    expect(me.content.user.email).toBe("ana@shop.test");
    expect(JSON.stringify(me.body)).not.toContain("argon2");

    expect((await call("DELETE", session)).status).toBe(200);
    expect((await call("GET", session)).status).toBe(401);
  });

  test("a wrong password and an unknown email get the same answer", async () => {
    await addPerson("OWNER", "ana@shop.test");
    const wrong = await as()("POST", session, {
      email: "ana@shop.test",
      password: "nope-nope",
    });
    const unknown = await as()("POST", session, {
      email: "nobody@shop.test",
      password: "nope-nope",
    });
    expect(wrong.status).toBe(401);
    expect(unknown).toEqual(wrong);
  });

  test("the token is not in the database", async () => {
    await addPerson("OWNER", "ana@shop.test");
    const { token } = await signIn("ana@shop.test");
    const [row] = await prisma.session.findMany();
    expect(row?.tokenHash).not.toContain(token);
  });

  test("an expired session is refused, one in use is extended", async () => {
    await addPerson("OWNER", "ana@shop.test");
    const { call } = await signIn("ana@shop.test");
    const soon = new Date(Date.now() + 60_000);
    await prisma.session.updateMany({
      data: { expiresAt: soon, lastSeenAt: new Date(Date.now() - 86_400_000) },
    });
    expect((await call("GET", session)).status).toBe(200);
    const extended = await prisma.session.findFirstOrThrow();
    expect(extended.expiresAt.getTime()).toBeGreaterThan(soon.getTime());

    await prisma.session.updateMany({ data: { expiresAt: new Date(0) } });
    expect((await call("GET", session)).status).toBe(401);
  });
});

describe("passwords", () => {
  test("changing it keeps this session and ends the others", async () => {
    await addPerson("ADMIN", "budi@shop.test");
    const laptop = await signIn("budi@shop.test");
    const phone = await signIn("budi@shop.test");

    const wrong = await laptop.call("PUT", apiUrl.auth.password, {
      oldPassword: "not this one",
      newPassword: "a whole new one",
    });
    expect(wrong.status).toBe(422);
    expect(wrong.body.errors[0]?.field).toBe("oldPassword");

    const changed = await laptop.call("PUT", apiUrl.auth.password, {
      oldPassword: PASSWORD,
      newPassword: "a whole new one",
    });
    expect(changed.status).toBe(200);
    expect((await laptop.call("GET", session)).status).toBe(200);
    expect((await phone.call("GET", session)).status).toBe(401);
    expect(
      (await signIn("budi@shop.test", "a whole new one")).token
    ).toBeTruthy();
  });

  test("a reset link works once and signs every device out", async () => {
    const user = await addPerson("ADMIN", "budi@shop.test");
    const { call } = await signIn("budi@shop.test");
    const token = Sessions.newToken();
    await prisma.passwordReset.create({
      data: {
        id: "reset",
        tokenHash: Sessions.hashToken(token),
        userId: user.id,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const reset = { token, newPassword: "a whole new one" };
    expect((await as()("POST", apiUrl.auth.resetPassword, reset)).status).toBe(
      200
    );
    expect((await call("GET", session)).status).toBe(401);
    expect((await as()("POST", apiUrl.auth.resetPassword, reset)).status).toBe(
      422
    );
  });

  test("a reset link ends with the password or address it was for", async () => {
    const user = await addPerson("ADMIN", "budi@shop.test");
    const { call } = await signIn("budi@shop.test");
    const mailed = () =>
      prisma.passwordReset.create({
        data: {
          id: "reset",
          tokenHash: Sessions.hashToken(Sessions.newToken()),
          userId: user.id,
          expiresAt: new Date(Date.now() + 60_000),
        },
      });
    await mailed();
    await call("PUT", apiUrl.auth.password, {
      oldPassword: PASSWORD,
      newPassword: "a whole new one",
    });
    expect(await prisma.passwordReset.count()).toBe(0);
    await mailed();
    const moved = await call("PATCH", apiUrl.auth.me, {
      email: "new@shop.test",
    });
    expect(moved.status).toBe(200);
    expect(await prisma.passwordReset.count()).toBe(0);
  });

  test("an expired reset link changes nothing", async () => {
    const user = await addPerson("ADMIN", "budi@shop.test");
    const token = Sessions.newToken();
    await prisma.passwordReset.create({
      data: {
        id: "reset",
        tokenHash: Sessions.hashToken(token),
        userId: user.id,
        expiresAt: new Date(Date.now() - 1),
      },
    });
    const result = await Auth.resetPassword({
      token,
      newPassword: "a whole new one",
    });
    expect(result.ok).toBe(false);
    expect((await signIn("budi@shop.test")).token).toBeTruthy();
  });
});

describe("the team", () => {
  const newcomer = {
    fullName: "Citra",
    email: "citra@shop.test",
    role: "ADMIN",
    password: PASSWORD,
  };

  test("only an owner changes it; everyone can read it", async () => {
    await addPerson("OWNER", "ana@shop.test");
    const budi = await addPerson("ADMIN", "budi@shop.test");
    const owner = await signIn("ana@shop.test");
    const admin = await signIn("budi@shop.test");

    expect(
      (await admin.call<TUser[]>("GET", apiUrl.team.list)).content
    ).toHaveLength(2);
    expect((await admin.call("POST", apiUrl.team.list, newcomer)).status).toBe(
      403
    );
    // Nor may an admin promote themselves.
    expect(
      (await admin.call("PATCH", apiUrl.team.byId(budi.id), { role: "OWNER" }))
        .status
    ).toBe(403);
    expect(
      (await admin.call("PATCH", apiUrl.auth.me, { role: "OWNER" })).status
    ).toBe(400);

    expect((await owner.call("POST", apiUrl.team.list, newcomer)).status).toBe(
      201
    );
    expect((await owner.call("POST", apiUrl.team.list, newcomer)).status).toBe(
      409
    );
  });

  test("an owner cannot leave the team without one", async () => {
    const ana = await addPerson("OWNER", "ana@shop.test");
    const { call } = await signIn("ana@shop.test");
    const me = apiUrl.team.byId(ana.id);
    expect((await call("PATCH", me, { role: "ADMIN" })).status).toBe(422);
    expect((await call("DELETE", me)).status).toBe(422);
  });

  test("removing someone ends their session at once", async () => {
    await addPerson("OWNER", "ana@shop.test");
    const budi = await addPerson("ADMIN", "budi@shop.test");
    const owner = await signIn("ana@shop.test");
    const admin = await signIn("budi@shop.test");
    expect((await owner.call("DELETE", apiUrl.team.byId(budi.id))).status).toBe(
      200
    );
    expect((await admin.call("GET", session)).status).toBe(401);
  });
});
