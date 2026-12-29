import { afterEach, describe, expect, test } from "bun:test";
import { fetchOutside, gate, isOutside } from "$lib/outside";

const lets = gate.lets;
afterEach(() => {
  gate.lets = lets;
});

describe("what is outside", () => {
  test.each(["1.1.1.1", "172.67.219.120", "2606:4700::6810:84e5"])(
    "%s is",
    (ip) => expect(isOutside(ip)).toBe(true)
  );
  test.each([
    "127.0.0.1",
    "10.1.2.3",
    "100.100.100.200",
    "169.254.169.254",
    "172.17.0.1",
    "192.168.1.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "64:ff9b::7f00:1",
    "2002:7f00:1::",
    "fe80::1",
    "fd00:ec2::254",
    "ff02::1",
    "not an address",
  ])("%s is not", (ip) => expect(isOutside(ip)).toBe(false));
});

describe("fetching from outside", () => {
  const serve = (answer: (url: URL) => Response) => {
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: (request) => answer(new URL(request.url)),
    });
    return { server, at: `http://127.0.0.1:${server.port}` };
  };
  const way = { most: 1000, timeoutMs: 2000 };

  test("nothing in here, by number, name or redirect", async () => {
    let asked = 0;
    const { server, at } = serve(() => {
      asked++;
      return new Response("inside");
    });
    try {
      const { port } = server;
      for (const host of [
        "127.0.0.1",
        "localhost",
        "[::1]",
        "0.0.0.0",
        "2130706433",
      ]) {
        await expect(
          fetchOutside(`http://${host}:${port}/`, way)
        ).rejects.toThrow();
      }
      expect(asked).toBe(0);
      // From one that is let through, to one that is not.
      const door = serve(() => {
        gate.lets = lets;
        return Response.redirect(`${at}/`, 302);
      });
      gate.lets = () => true;
      await expect(fetchOutside(door.at, way)).rejects.toThrow(
        "not on the internet"
      );
      expect(asked).toBe(0);
      door.server.stop(true);
    } finally {
      server.stop(true);
    }
  });

  test("what it is, and what it is to be called", async () => {
    gate.lets = () => true;
    const { server, at } = serve(
      () =>
        new Response(Bun.gzipSync("a,b"), {
          headers: {
            "content-type": "text/csv; charset=UTF-8",
            // Whether it was asked for or not.
            "content-encoding": "gzip",
            "content-disposition": `attachment; filename="prices.csv"`,
          },
        })
    );
    const found = await fetchOutside(`${at}/x`, way);
    expect(new TextDecoder().decode(found.bytes)).toBe("a,b");
    expect(found).toMatchObject({
      isWhole: true,
      type: "text/csv",
      charset: "utf-8",
      filename: "prices.csv",
      url: `${at}/x`,
    });
    server.stop(true);
  });

  test("the beginning of one that is too large, for who asks", async () => {
    gate.lets = () => true;
    const { server, at } = serve(({ pathname }) =>
      pathname === "/says"
        ? new Response(new Uint8Array(50_000))
        : new Response(
            new ReadableStream({
              pull: (c) => c.enqueue(new Uint8Array(400)),
            })
          )
    );
    for (const path of ["/says", "/says-not"]) {
      const { bytes, isWhole } = await fetchOutside(`${at}${path}`, {
        ...way,
        takesPart: true,
      });
      expect(isWhole).toBe(false);
      expect(bytes.length).toBeGreaterThan(900);
      expect(bytes.length).toBeLessThan(5_000);
    }
    server.stop(true);
  });

  test("not more than was asked for, and not for ever", async () => {
    gate.lets = () => true;
    const { server, at } = serve(({ pathname }) => {
      if (pathname === "/slow") {
        return new Response(
          new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(1)) })
        );
      }
      if (pathname === "/round") return Response.redirect("/round", 302);
      if (pathname === "/gone") return new Response("", { status: 404 });
      return new Response(
        new ReadableStream({
          pull: (c) => c.enqueue(new Uint8Array(400)),
        })
      );
    });
    await expect(fetchOutside(`${at}/large`, way)).rejects.toThrow("too large");
    await expect(
      fetchOutside(`${at}/slow`, { ...way, timeoutMs: 100 })
    ).rejects.toThrow("in time");
    await expect(fetchOutside(`${at}/round`, way)).rejects.toThrow(
      "without end"
    );
    await expect(fetchOutside(`${at}/gone`, way)).rejects.toThrow("(404)");
    server.stop(true);
  });
});
