import { redirect } from "next/navigation";
import { currentUser } from "@/server/session";

/** `/` has nothing of its own to show. */
export default async function Home() {
  redirect((await currentUser()) ? "/dashboard" : "/login");
}
