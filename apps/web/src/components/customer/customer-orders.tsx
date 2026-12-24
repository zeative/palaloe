"use client";

import { useQuery } from "@tanstack/react-query";
import type { TCrmCustomerLink, TCrmCustomerOrder } from "@palaloe/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getContactCustomer } from "@/services/customer";

const MATCHED_BY: Record<TCrmCustomerLink["matchedBy"][number], string> = {
  phone: "phone number",
  email: "email",
};

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function OrderRow({ order }: { order: TCrmCustomerOrder }) {
  return (
    <li className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium tabular-nums">
          {order.orderNumber}
        </span>
        <Badge variant="secondary">{order.status}</Badge>
      </div>
      <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs tabular-nums">
        <span>
          {formatDate(order.createdAt)} · {order.itemCount}{" "}
          {order.itemCount === 1 ? "item" : "items"}
        </span>
        <span>{money(order.totalAmount, order.currency)}</span>
      </div>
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
 * The shop side of a chat: the customer and orders in the connected store that
 * share this contact's WhatsApp number or email. A match is a lead, not proof of
 * identity, so it says how it was made.
 */
export function CustomerOrders({ contactId }: { contactId: string }) {
  const { data, isLoading, isError, isFetching, refetch } =
    useContactCustomer(contactId);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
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
    return (
      <p className="text-subtle-foreground text-sm">
        No order uses this number or email
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium tabular-nums">
          {data.orderCount} {data.orderCount === 1 ? "order" : "orders"}
        </span>
        {data.paidTotal ? (
          <span className="text-muted-foreground tabular-nums">
            {money(data.paidTotal.amount, data.paidTotal.currency)} paid
          </span>
        ) : null}
      </div>
      {data.orders.length > 0 ? (
        <ul className="divide-y">
          {data.orders.map((order) => (
            <OrderRow key={order.id} order={order} />
          ))}
        </ul>
      ) : null}
      <p className="text-subtle-foreground text-xs break-words">
        {data.customer
          ? `${[data.customer.name, data.customer.email].filter(Boolean).join(", ")}. `
          : null}
        Matched by {data.matchedBy.map((how) => MATCHED_BY[how]).join(", ")}.
      </p>
    </div>
  );
}
