import type { Context } from "hono";

/** "attachments/01J….jpg", out of the two parts of its path. */
export const fileKey = (c: Context) =>
  `${c.req.param("folder")}/${c.req.param("name")}`;

/**
 * A file, or the stretch of it that was asked for: a video is watched from
 * wherever someone drops the slider.
 */
export function serveFile(c: Context, file: Bun.BunFile): Response {
  const { size } = file;
  const headers = new Headers({
    "Content-Type": file.type || "application/octet-stream",
    "Accept-Ranges": "bytes",
    // Its name is as random as its bytes are fixed.
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
  const [, first, last] =
    /^bytes=(\d*)-(\d*)$/.exec(c.req.header("range") ?? "") ?? [];
  if (first || last) {
    const start = first ? Number(first) : Math.max(0, size - Number(last));
    const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
    if (start > end) {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    headers.set("Content-Length", String(end - start + 1));
    return new Response(file.slice(start, end + 1), { status: 206, headers });
  }
  headers.set("Content-Length", String(size));
  return new Response(file, { headers });
}
