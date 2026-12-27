import { DealPage } from "../_components/deal-page";

export const metadata = { title: "Deal" };

export default async function Page({ params }: PageProps<"/deals/[id]">) {
  const { id } = await params;
  return <DealPage key={id} id={id} />;
}
