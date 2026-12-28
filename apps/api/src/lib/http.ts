import type { TFieldError, TResponse } from "@palaloe/contracts";
import type { Context, Handler, MiddlewareHandler } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";
import type { Result } from "./result";
import { storable } from "./storable";

/** The one place a JSON answer is built, so every endpoint has one shape. */
function answer<T>(
  c: Context,
  status: ContentfulStatusCode,
  content: T | null,
  message: string,
  errors: TFieldError[] = []
): Response {
  return c.json({ content, message, errors } satisfies TResponse<T>, status);
}

export const refuse = (
  c: Context,
  status: ContentfulStatusCode,
  message: string,
  errors?: TFieldError[]
) => answer(c, status, null, message, errors);

/** Sends a service's result: its data with `status`, or its failure. */
export function send<T>(
  c: Context,
  result: Result<T>,
  message = "OK",
  status: 200 | 201 = 200
): Response {
  if (!result.ok) {
    return refuse(c, result.status, result.message, result.fields);
  }
  return answer(c, status, result.data ?? null, message);
}

/** What Zod says by itself of something left out, in words for a programmer. */
const LEFT_OUT = /^Invalid input: expected .+, received undefined$/;

/** A Zod failure as field errors: `buttons.0.url`, or `body` for the whole. */
export function fieldErrors(error: z.ZodError): TFieldError[] {
  return error.issues.flatMap((issue) => {
    const at = issue.path.join(".");
    if (issue.code === "unrecognized_keys") {
      return issue.keys.map((key) => ({
        field: at ? `${at}.${key}` : key,
        message: "This field is not accepted",
      }));
    }
    const message = LEFT_OUT.test(issue.message)
      ? "This is missing"
      : issue.message;
    return [{ field: at || "body", message }];
  });
}

const invalid = (c: Context, error: z.ZodError) => {
  const errors = fieldErrors(error);
  return refuse(c, 400, errors[0]?.message ?? "Check the request", errors);
};

const BODY = "validBody";

/** Refuses a request whose JSON body does not fit `schema`. */
export function withBody(schema: z.ZodType): MiddlewareHandler {
  return async (c, next) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return refuse(c, 400, "The request body is not valid JSON");
    }
    const parsed = schema.safeParse(storable(raw));
    if (!parsed.success) return invalid(c, parsed.error);
    c.set(BODY, parsed.data);
    await next();
  };
}

/**
 * The body `withBody(schema)` accepted, after its transforms and defaults.
 * Pass the same schema: it only gives the value its type.
 */
export function bodyOf<S extends z.ZodType>(
  c: Context,
  _schema: S
): z.output<S> {
  return c.get(BODY) as z.output<S>;
}

/** Runs `handle` with the query string parsed by `schema`, or answers 400. */
export function withQuery<S extends z.ZodType>(
  schema: S,
  handle: (c: Context, query: z.output<S>) => Response | Promise<Response>
): Handler {
  return (c) => {
    const parsed = schema.safeParse(storable(c.req.query()));
    return parsed.success ? handle(c, parsed.data) : invalid(c, parsed.error);
  };
}

export const idOf = (c: Context) => c.req.param("id") as string;
