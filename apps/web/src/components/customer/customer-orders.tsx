"use client";

import { useQuery } from "@tanstack/react-query";
import type { TCrmCustomerLink, TCrmCustomerOrder } from "@palaloe/contracts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getContactCustomer } from "@/services/customer";

const MATCHED_BY: Record<TCrmCustomerLink["matchedBy"][number], string> = {
  phone: "phone number",
  email: "email",
};

export const money = (amount: number, currency: string) =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);

/** The year only when it is another one: the panel is narrow. */
function dayOf(iso: string) {
  const date = new Date(iso);
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() === new Date().getFullYear()
      ? {}
      : { year: "numeric" }),
  });
}

/** Two lines and two columns: which and how it stands, how much and when. */
function OrderRow({ order }: { order: TCrmCustomerOrder }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5">
      <span className="truncate text-sm font-medium">{order.orderNumber}</span>
      <span className="text-right text-sm tabular-nums">
        {money(order.totalAmount, order.currency)}
      </span>
      <span className="text-muted-foreground truncate text-xs">
        {order.status}
      </span>
      <span className="text-muted-foreground text-right text-xs">
        {dayOf(order.createdAt)}
      </span>
    </li>
  );
}

/** The store account and orders behind a contact. Shared cache: ask as often as needed. */
export function useContactCustomer(contactId?: string) {
  return useQuery({
    queryKey: ["contact-customer", contactId],
    enabled: !!contactId,
    staleTime: 60_000,
    queryFn: async () => (await getContactCustomer(contactId!)).content,
  });
}

/**
 * The shop side of a chat: the orders in the connected store that share this
 * contact's number or email. A match is a lead, not proof of identity: when the
 * store knows them by another name, it says so.
 */
export function CustomerOrders({
  contactId,
  name,
}: {
  contactId: string;
  /** What the contact is called here. */
  name: string;
}) {
  const { data, isLoading, isError, isFetching, refetch } =
    useContactCustomer(contactId);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (isError) {
    return (
      <div className="text-muted-foreground flex items-center justify-between gap-2 text-sm">
        Couldn&apos;t load the orders
        <Button
          variant="ghost"
          size="xs"
          onClick={() => refetch()}
          disabled={isFetching}
        >
          Retry
        </Button>
      </div>
    );
  }
  if (!data || (data.matchedBy.length === 0 && data.orderCount === 0)) {
    return <p className="text-subtle-foreground text-sm">None yet</p>;
  }

  const known = data.customer?.name;
  return (
    <>
      <ul className="flex flex-col gap-3.5">
        {data.orders.map((order) => (
          <OrderRow key={order.id} order={order} />
        ))}
      </ul>
      {known && known.toLowerCase() !== name.toLowerCase() ? (
        <p className="text-subtle-foreground text-xs break-words">
          {known} in the store, with the same{" "}
          {data.matchedBy.map((how) => MATCHED_BY[how]).join(" and ")}
        </p>
      ) : null}
    </>
  );
}
