"use client";

import type { ReactNode } from "react";
import { Icon } from "@iconify/react";
import {
  ContactLabelBadge,
  type ContactLabel,
} from "@/components/contact-label-badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/utils/classname";
import type { ContactRow } from "../../_types/contact";
import {
  CONTACT_LABELS,
  ChannelLogo,
  ContactAvatar,
  ReachableStatus,
  formatWib,
  type ContactChannel,
} from "../contact-shared";

type ColumnId =
  | "contact"
  | "lifecycle"
  | "handle"
  | "reachable"
  | "tags"
  | "updated"
  | "actions";

type Column = { id: ColumnId; header: string; className?: string };

function columnsFor(channel?: ContactChannel): Column[] {
  const cols: Column[] = [
    { id: "contact", header: "Contact" },
    { id: "lifecycle", header: "Lifecycle" },
    {
      id: "handle",
      header:
        channel === "WHATSAPP"
          ? "WhatsApp number"
          : channel === "INSTAGRAM"
            ? "Instagram"
            : "Number / username",
    },
    { id: "reachable", header: "24h window" },
    { id: "tags", header: "Tags", className: "hidden lg:table-cell" },
  ];
  cols.push({
    id: "updated",
    header: "Updated (WIB)",
    className: "hidden md:table-cell",
  });
  cols.push({ id: "actions", header: "Actions", className: "w-12" });
  return cols;
}

function Dash() {
  return <span className="text-muted-foreground">—</span>;
}

function HandleCell({
  contact,
  channel,
}: {
  contact: ContactRow;
  channel?: ContactChannel;
}) {
  const phone = contact.noWhatsapp;
  const username = contact.instagramUsername;
  if (channel === "WHATSAPP")
    return phone ? (
      <span className="text-sm tabular-nums">{phone}</span>
    ) : (
      <Dash />
    );
  if (channel === "INSTAGRAM")
    return username ? <span className="text-sm">@{username}</span> : <Dash />;
  if (!phone && !username) return <Dash />;
  return (
    <div className="flex flex-col gap-1">
      {phone ? (
        <span className="inline-flex items-center gap-1.5 text-sm tabular-nums">
          <ChannelLogo category="WHATSAPP" className="size-3.5" />
          {phone}
        </span>
      ) : null}
      {username ? (
        <span className="inline-flex items-center gap-1.5 text-sm">
          <ChannelLogo category="INSTAGRAM" className="size-3.5" />@{username}
        </span>
      ) : null}
    </div>
  );
}

function LifecycleMenu({
  contact,
  onChange,
}: {
  contact: ContactRow;
  onChange: (label: ContactLabel) => void;
}) {
  const current = contact.label as ContactLabel | null | undefined;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="hover:bg-muted focus-visible:ring-ring inline-flex items-center gap-1 rounded-md p-0.5 transition-colors focus-visible:ring-2 focus-visible:outline-none"
          aria-label={`Lifecycle stage for ${contact.name || "contact"}: ${current ?? "none"}. Change`}
        >
          {current ? (
            <ContactLabelBadge label={current} />
          ) : (
            <span className="text-muted-foreground px-1 text-xs">No stage</span>
          )}
          <Icon
            icon="lucide:chevron-down"
            className="text-muted-foreground size-3.5"
            aria-hidden
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuLabel className="text-muted-foreground text-xs">
          Move to stage
        </DropdownMenuLabel>
        {CONTACT_LABELS.map((lb) => (
          <DropdownMenuItem
            key={lb.value}
            onSelect={() => lb.value !== current && onChange(lb.value)}
            className="justify-between"
          >
            <ContactLabelBadge label={lb.value} />
            {lb.value === current ? (
              <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
                <Icon icon="lucide:check" className="size-3.5" aria-hidden />
                Current
              </span>
            ) : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TagsCell({ tags }: { tags: string[] }) {
  if (!tags.length) return <Dash />;
  const visible = tags.slice(0, 3);
  const overflow = tags.length - visible.length;
  return (
    <div className="flex max-w-72 items-center gap-1 whitespace-nowrap">
      {visible.map((tag) => (
        <span
          key={tag}
          title={tag}
          className="bg-muted/50 text-foreground/80 max-w-32 truncate rounded-md border px-1.5 py-0.5 text-xs"
        >
          {tag}
        </span>
      ))}
      {overflow > 0 ? (
        <span
          title={tags.slice(3).join(", ")}
          className="text-muted-foreground text-xs tabular-nums"
        >
          +{overflow}
        </span>
      ) : null}
    </div>
  );
}

function RowActions({
  contact,
  onEdit,
  onDelete,
}: {
  contact: ContactRow;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Actions for ${contact.name || "contact"}`}
        >
          <Icon icon="lucide:more-horizontal" className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onSelect={onEdit}>
          <Icon icon="lucide:pencil" className="size-4" aria-hidden />
          Edit contact
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={onDelete}
          className="text-destructive focus:text-destructive"
        >
          <Icon icon="lucide:trash-2" className="size-4" aria-hidden />
          Delete contact
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SkeletonCell({ id }: { id: ColumnId }) {
  switch (id) {
    case "contact":
      return (
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-full" />
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-40" />
          </div>
        </div>
      );
    case "lifecycle":
      return <Skeleton className="h-5 w-24" />;
    case "actions":
      return <Skeleton className="ml-auto size-8" />;
    case "reachable":
      return <Skeleton className="h-4 w-20" />;
    default:
      return <Skeleton className="h-4 w-28" />;
  }
}

export function ContactsTable({
  rows,
  channel,
  loading,
  busy,
  highlightId,
  onEdit,
  onDelete,
  onUpdateLabel,
  empty,
}: {
  rows: ContactRow[];
  channel?: ContactChannel;
  loading: boolean;
  busy: boolean;
  highlightId?: string | null;
  onEdit: (contact: ContactRow) => void;
  onDelete: (contact: ContactRow) => void;
  onUpdateLabel: (contact: ContactRow, label: ContactLabel) => void;
  empty: ReactNode;
}) {
  const columns = columnsFor(channel);

  if (!loading && rows.length === 0) return <>{empty}</>;

  return (
    <div className="overflow-x-auto" aria-busy={busy}>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {columns.map((c) => (
              <TableHead
                key={c.id}
                className={cn(c.className, c.id === "actions" && "text-right")}
              >
                {c.id === "actions" ? (
                  <span className="sr-only">{c.header}</span>
                ) : (
                  c.header
                )}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading
            ? Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={i}>
                  {columns.map((c) => (
                    <TableCell key={c.id} className={c.className}>
                      <SkeletonCell id={c.id} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            : rows.map((contact) => {
                const updated = formatWib(
                  contact.updatedAt ?? contact.lastUpdated,
                );
                return (
                  <TableRow
                    key={contact.id}
                    className={cn(
                      "transition-colors duration-700",
                      highlightId === contact.id && "bg-primary/5",
                    )}
                  >
                    {columns.map((c) => (
                      <TableCell
                        key={c.id}
                        className={cn(
                          c.className,
                          c.id === "actions" && "text-right",
                        )}
                      >
                        {c.id === "contact" ? (
                          <div className="flex max-w-72 min-w-48 items-center gap-3">
                            <ContactAvatar contact={contact} />
                            <div className="flex min-w-0 flex-col">
                              <button
                                type="button"
                                onClick={() => onEdit(contact)}
                                className="focus-visible:ring-ring w-fit max-w-full truncate rounded text-left text-sm font-medium hover:underline focus-visible:ring-2 focus-visible:outline-none"
                              >
                                {contact.name || "Unnamed contact"}
                              </button>
                              {contact.email ? (
                                <span
                                  className="text-muted-foreground truncate text-xs"
                                  title={contact.email}
                                >
                                  {contact.email}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        ) : c.id === "lifecycle" ? (
                          <LifecycleMenu
                            contact={contact}
                            onChange={(label) => onUpdateLabel(contact, label)}
                          />
                        ) : c.id === "handle" ? (
                          <HandleCell contact={contact} channel={channel} />
                        ) : c.id === "reachable" ? (
                          <ReachableStatus contact={contact} />
                        ) : c.id === "tags" ? (
                          <TagsCell tags={contact.tags ?? []} />
                        ) : c.id === "updated" ? (
                          updated ? (
                            <span className="text-sm whitespace-nowrap tabular-nums">
                              {updated}
                            </span>
                          ) : (
                            <Dash />
                          )
                        ) : (
                          <RowActions
                            contact={contact}
                            onEdit={() => onEdit(contact)}
                            onDelete={() => onDelete(contact)}
                          />
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
        </TableBody>
      </Table>
    </div>
  );
}
