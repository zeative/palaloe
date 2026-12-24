import { Suspense } from "react";
import Container from "./_components/container";

export const metadata = {
  title: "Automations | Palaloe",
  description: "Instagram DM and comment automation rules",
};

export default function InstagramAutomationsPage() {
  // The container reads ?channel and ?rule, which needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <Container />
    </Suspense>
  );
}
