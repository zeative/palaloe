import type { Metadata } from "next";
import { SignInWays } from "./_components/ways";

export const metadata: Metadata = { title: "Sign-in" };

export default function Page() {
  return <SignInWays />;
}
