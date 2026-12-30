import { titled } from "@/i18n/server";
import { SignInWays } from "./_components/ways";

export const generateMetadata = titled("Sign-in");

export default function Page() {
  return <SignInWays />;
}
