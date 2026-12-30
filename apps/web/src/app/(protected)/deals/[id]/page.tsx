import { titled } from "@/i18n/server";
import { DealPage } from "../_components/deal-page";

export const generateMetadata = titled("Deal");

export default async function Page({ params }: PageProps<"/deals/[id]">) {
  const { id } = await params;
  return <DealPage key={id} id={id} />;
}
