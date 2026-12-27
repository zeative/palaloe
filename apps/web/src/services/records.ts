import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { TApiError } from "@/utils/api";

/** What is known of customers beside their chats, in React Query's cache. */

export type TSubject = "contact" | "company" | "deal";
export type TAbout = {
  contactId?: string | null;
  companyId?: string | null;
  dealId?: string | null;
};

export const recordKeys = {
  contact: (id: string) => ["contacts", "one", id] as const,
  companies: ["companies"] as const,
  company: (id: string) => ["companies", "one", id] as const,
  deals: ["deals"] as const,
  board: ["deals", "board"] as const,
  deal: (id: string) => ["deals", "one", id] as const,
  dealStages: ["deal-stages"] as const,
  tasks: ["tasks"] as const,
  taskCounts: ["tasks", "counts"] as const,
  fields: ["fields"] as const,
  timeline: (subject: TSubject, id: string) =>
    ["timeline", subject, id] as const,
};

/** Something about them is new, here or on someone else's screen. */
export function refresh(
  client: QueryClient,
  { contactId, companyId, dealId }: TAbout,
) {
  const again = (queryKey: readonly unknown[]) =>
    void client.invalidateQueries({ queryKey });
  again(recordKeys.deals);
  again(recordKeys.tasks);
  if (contactId) again(recordKeys.timeline("contact", contactId));
  if (dealId) again(recordKeys.timeline("deal", dealId));
  if (companyId) {
    again(recordKeys.timeline("company", companyId));
    again(recordKeys.companies);
  }
}

export const onError = (error: unknown) =>
  toast.error((error as TApiError).message);
