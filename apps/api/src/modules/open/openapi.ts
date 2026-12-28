import { OPEN_BASE, openShapes } from "@palaloe/contracts";
import { z } from "zod";
import { VERSION } from "$modules/updates/service";
import { ENDPOINTS, type TEndpoint } from "./endpoints";

/** The open API as an OpenAPI 3.1 file, for tools that make a client out of one. */

type TSchema = Record<string, unknown>;
const at = (id: string) => `#/components/schemas/${id}`;

/** A named one is referred to; the rest is written out where it stands. */
function schemaOf(schema: z.ZodType, io: "input" | "output"): TSchema {
  const { $schema: _, ...json } = z.toJSONSchema(schema, {
    io,
    unrepresentable: "any",
    override: ({ zodSchema, jsonSchema }) => {
      const id = openShapes.get(zodSchema as unknown as z.ZodType)?.id;
      if (!id) return;
      for (const key of Object.keys(jsonSchema)) delete jsonSchema[key];
      jsonSchema.$ref = at(id);
    },
  }) as TSchema;
  return json;
}

const REFUSALS = {
  "400": "Something in it does not fit",
  "401": "There is no such key",
  "403": "This key may not do that",
  "404": "It is not here",
  "409": "Someone else has that already",
  "422": "It cannot be done, and why",
  "429": "Too much at once: wait as long as Retry-After says",
};

function operationOf(endpoint: TEndpoint) {
  const { path, group, about, needs, query, body, answers, makes } = endpoint;
  const inPath = path.includes("{id}")
    ? [
        {
          name: "id",
          in: "path",
          required: true,
          schema: { type: "string" },
        },
      ]
    : [];
  const asked = query ? schemaOf(query, "input") : {};
  const required = (asked.required ?? []) as string[];
  const inQuery = Object.entries(
    (asked.properties ?? {}) as Record<string, TSchema>
  ).map(([name, { description, ...schema }]) => ({
    name,
    in: "query",
    required: required.includes(name),
    ...(description ? { description } : {}),
    schema,
  }));
  const once =
    endpoint.method === "post"
      ? [
          {
            name: "Idempotency-Key",
            in: "header",
            required: false,
            description:
              "Anything of your own, once for each thing to do: sent again within a day, it is answered the same and done once",
            schema: { type: "string", maxLength: 200 },
          },
        ]
      : [];
  const good = {
    description: "Done",
    ...(answers
      ? {
          content: {
            "application/json": { schema: schemaOf(answers, "output") },
          },
        }
      : {}),
  };
  return {
    summary: about,
    tags: [group],
    ...(needs
      ? { description: `The key needs ${needs[0]}: ${needs[1]}.` }
      : {}),
    parameters: [...inPath, ...inQuery, ...once],
    ...(body
      ? {
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: schemaOf(body, "input") },
            },
          },
        }
      : {}),
    responses: {
      ...(makes === "always" ? {} : { "200": good }),
      ...(makes ? { "201": { ...good, description: "Made" } } : {}),
      ...Object.fromEntries(
        Object.entries(REFUSALS).map(([status, description]) => [
          status,
          {
            description,
            content: {
              "application/json": { schema: { $ref: at("Error") } },
            },
          },
        ])
      ),
    },
  };
}

function componentsOf(): Record<string, TSchema> {
  const { schemas } = z.toJSONSchema(openShapes, {
    uri: at,
    unrepresentable: "any",
  });
  return Object.fromEntries(
    Object.entries(schemas).map(([id, schema]) => {
      const { $schema: _, $id: __, ...rest } = schema as TSchema;
      return [id, rest];
    })
  );
}

let made: unknown = null;
export function openapi() {
  if (made) return made;
  const paths: Record<string, Record<string, unknown>> = {};
  for (const endpoint of ENDPOINTS) {
    paths[endpoint.path] = {
      ...paths[endpoint.path],
      [endpoint.method]: operationOf(endpoint),
    };
  }
  paths["/messages/{id}/file"] = {
    get: {
      summary: "The file of a message",
      description: "The key needs inbox: view.",
      tags: ["Chats"],
      parameters: [
        { name: "id", in: "path", required: true, schema: { type: "string" } },
      ],
      responses: {
        "200": {
          description: "The file itself",
          content: { "*/*": { schema: { type: "string", format: "binary" } } },
        },
        "403": { description: "The file is dangerous, or the key may not" },
        "404": { description: "There is none" },
      },
    },
  };
  made = {
    openapi: "3.1.0",
    info: {
      title: "Palaloe",
      version: VERSION,
      description:
        "Everything goes by the names the shop uses. Make a key under Settings, API keys.",
    },
    servers: [{ url: OPEN_BASE }],
    security: [{ key: [] }],
    components: {
      securitySchemes: { key: { type: "http", scheme: "bearer" } },
      schemas: componentsOf(),
    },
    paths,
  };
  return made;
}
