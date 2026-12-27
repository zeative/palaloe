import "server-only";

/**
 * The address the browser has in its bar. A proxy in front says so; without
 * one, the request does. Asked for each request: an install can be reached by
 * its number and by a name, and a name can be added while it runs.
 */
export function originOf(headers: Headers): { isSafe: boolean; host: string } {
  // A chain of proxies adds to the list; the first is where they came in.
  const first = (name: string) => headers.get(name)?.split(",")[0].trim();
  return {
    isSafe: first("x-forwarded-proto") === "https",
    host: first("x-forwarded-host") || headers.get("host") || "localhost",
  };
}
