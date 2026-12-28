import { describe, expect, test } from "bun:test";
import {
  inputsAsJson,
  ownToolSchema,
  serviceUrlSchema,
  toolInputSchema,
  toolKeyOf,
} from "../src";

describe("the address of a company's own service", () => {
  const read = (text: string) => {
    const parsed = serviceUrlSchema.safeParse(text);
    return parsed.success ? parsed.data : null;
  };

  test("over HTTPS, or at home", () => {
    expect(read("acme.com/hook")).toBe("https://acme.com/hook");
    expect(read("https://acme.com/hook?x=1#top")).toBe(
      "https://acme.com/hook?x=1"
    );
    expect(read("http://acme.com/hook")).toBeNull();
    expect(read("http://[2001:db8::1]/hook")).toBeNull();
    for (const home of [
      "http://localhost:3000/",
      "http://crm-service/",
      "http://192.168.1.10/",
      "http://172.20.0.3:8080/",
      "http://n8n.local/",
      "http://[::1]:3000/",
    ]) {
      expect(read(home)).toBe(home);
    }
  });

  test("never where a cloud keeps its passwords, however it is written", () => {
    for (const never of [
      "http://169.254.169.254/latest/meta-data",
      "http://2852039166/",
      "http://0xa9.0xfe.0xa9.0xfe/",
      "http://metadata.google.internal/",
      "http://100.100.100.200/",
      "http://[fe80::1]/",
      "http://[fd00:ec2::254]/",
      "http://[::ffff:169.254.169.254]/",
    ]) {
      expect(read(never)).toBeNull();
    }
  });
});

describe("tools", () => {
  test("a name is a word a model can call", () => {
    expect(toolKeyOf("Cek member")).toBe("cek_member");
    expect(toolKeyOf("  Réserver: une table! ")).toBe("reserver_une_table");
    expect(toolKeyOf("预约")).toBe("");
  });

  test("two inputs with one name are one too many", () => {
    const tool = {
      name: "Book",
      when: "They want to",
      url: "https://acme.com",
      inputs: [
        { name: "Day", kind: "date" as const },
        { name: "day", kind: "text" as const },
      ],
    };
    expect(ownToolSchema.safeParse(tool).success).toBe(false);
    tool.inputs.pop();
    expect(ownToolSchema.safeParse(tool).success).toBe(true);
  });

  test("inputs become a schema for the model", () => {
    const inputs = [
      { name: "Day", kind: "date" as const, about: "When to come" },
      {
        name: "Room",
        kind: "choice" as const,
        options: ["Big", "Small"],
        isRequired: false,
      },
    ].map((one) => toolInputSchema.parse(one));
    const schema: unknown = inputsAsJson(inputs);
    expect(schema).toEqual({
      type: "object",
      properties: {
        day: { type: "string", description: "When to come" },
        room: { type: "string", enum: ["Big", "Small"] },
      },
      required: ["day"],
      additionalProperties: false,
    });
  });
});
