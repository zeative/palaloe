import { notFound } from "next/navigation";

/**
 * Turned off: the backend does not serve comment-to-DM automations yet. The page stays in the tree so it
 * can be turned back on once the backend has its endpoints; until then it is
 * a 404.
 */
export default function Layout() {
  notFound();
}
