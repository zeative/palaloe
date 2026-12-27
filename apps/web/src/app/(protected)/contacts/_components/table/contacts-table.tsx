"use client";

import { formatWhatsappNumber } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import {
  ContactLabelBadge,
  type ContactLabel,
} from "@/components/contact-label-badge";
import { CRM_CONTACT_LABELS } from "@palaloe/contracts";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { OpenRow, RowActions, RowMenu, SkeletonRows } from "@/components/list";
import { Time } from "@/components/time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { ChannelLogo, type ContactChannel } from "../contact-shared";

const TAGS_SHOWN = 2;

function StageMenu({
  contact,
  onChange,
}: {
  contact: ContactRow;
  onChange: (label: ContactLabel) => void;
}) {
  const current = contact.label as ContactLabel | null | undefined;
  return (
    // What happens in here is not a click on the row.
    <div
      className="w-fit"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Stage of ${contact.name || "contact"}`}
            className="group/stage hover:bg-accent data-[state=open]:bg-accent focus-visible:ring-ring/50 -ml-2 flex h-7 items-center gap-1.5 rounded-md px-2 transition-colors focus-visible:ring-2 focus-visible:outline-none"
          >
            {current ? (
              <ContactLabelBadge label={current} />
            ) : (
              <span className="text-subtle-foreground">—</span>
            )}
            <Icon
              icon="solar:alt-arrow-down-linear"
              className="text-subtle-foreground size-3 opacity-0 transition-opacity group-hover/stage:opacity-100 group-data-[state=open]/stage:opacity-100"
              aria-hidden
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44">
          {CRM_CONTACT_LABELS.map((label) => (
            <DropdownMenuItem
              key={label}
              onSelect={() => label !== current && onChange(label)}
              className="justify-between"
            >
              <ContactLabelBadge label={label} />
              {label === current ? (
                <Icon
                  icon="solar:check-linear"
                  className="size-3.5"
                  aria-label="Now"
                />
              ) : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** How to reach them: their number, or their name on Instagram. */
function Handle({
  contact,
  channel,
}: {
  contact: ContactRow;
  channel?: ContactChannel;
}) {
  const { noWhatsapp: phone, instagramUsername: username } = contact;
  const by = channel ?? contact.category;
  const handle =
    by === "INSTAGRAM"
      ? username && `@${username}`
      : by === "EMAIL"
        ? contact.email
        : phone && formatWhatsappNumber(phone);
  if (!handle) return <span className="text-subtle-foreground">—</span>;
  return (
    <span className="text-muted-foreground flex items-center gap-2 tabular-nums">
      {channel ? null : <ChannelLogo category={contact.category} />}
      {handle}
    </span>
  );
}

export function ContactsTable({
  rows,
  channel,
  loading,
  busy,
  highlightId,
  onEdit,
  onDelete,
  onChat,
  onUpdateLabel,
}: {
  rows: ContactRow[];
  channel?: ContactChannel;
  loading: boolean;
  busy: boolean;
  highlightId?: string | null;
  onEdit: (contact: ContactRow) => void;
  onDelete: (contact: ContactRow) => void;
  /** Goes to their chat. */
  onChat: (contact: ContactRow) => void;
  onUpdateLabel: (contact: ContactRow, label: ContactLabel) => void;
}) {
  return (
    <Table flush aria-busy={busy}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Name</TableHead>
          <TableHead>Stage</TableHead>
          <TableHead className="max-sm:hidden">
            {channel === "INSTAGRAM"
              ? "Username"
              : channel === "WHATSAPP"
                ? "Number"
                : channel === "EMAIL"
                  ? "Address"
                  : "Channel"}
          </TableHead>
          <TableHead className="max-lg:hidden">Tags</TableHead>
          <TableHead className="max-md:hidden">Updated</TableHead>
          <TableHead className="w-16">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading ? (
          <SkeletonRows
            rows={12}
            widths={["w-40", "w-20", "w-28", "w-24", "w-14", ""]}
          />
        ) : (
          rows.map((contact) => {
            const name = contact.name || "Unnamed contact";
            const tags = contact.tags ?? [];
            return (
              <OpenRow
                key={contact.id}
                label={`Edit ${name}`}
                onOpen={() => onEdit(contact)}
                className={cn(
                  highlightId === contact.id && "bg-accent duration-700",
                )}
              >
                <TableCell className="max-w-72">
                  <span className="flex items-center gap-2.5">
                    <ContactAvatar
                      name={name}
                      src={contact.avatarUrl}
                      size={24}
                    />
                    <span className="truncate font-medium">{name}</span>
                    {contact.email ? (
                      <span className="text-subtle-foreground truncate text-xs max-xl:hidden">
                        {contact.email}
                      </span>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell>
                  <StageMenu
                    contact={contact}
                    onChange={(label) => onUpdateLabel(contact, label)}
                  />
                </TableCell>
                <TableCell className="max-sm:hidden">
                  <Handle contact={contact} channel={channel} />
                </TableCell>
                <TableCell className="max-lg:hidden">
                  <span className="flex items-center gap-1">
                    {tags.slice(0, TAGS_SHOWN).map((tag) => (
                      <Badge
                        key={tag}
                        variant="outline"
                        className="text-muted-foreground max-w-32"
                      >
                        <span className="truncate">{tag}</span>
                      </Badge>
                    ))}
                    {tags.length > TAGS_SHOWN ? (
                      <span
                        title={tags.slice(TAGS_SHOWN).join(", ")}
                        className="text-subtle-foreground text-xs tabular-nums"
                      >
                        +{tags.length - TAGS_SHOWN}
                      </span>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell className="text-muted-foreground max-md:hidden">
                  <Time value={contact.lastUpdated ?? contact.updatedAt} />
                </TableCell>
                <TableCell>
                  <RowActions>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      title="Message"
                      aria-label={`Message ${name}`}
                      onClick={() => onChat(contact)}
                    >
                      <Icon icon="solar:chat-round-dots-linear" aria-hidden />
                    </Button>
                    <RowMenu label={`Actions for ${name}`}>
                      <DropdownMenuItem onSelect={() => onChat(contact)}>
                        <Icon
                          icon="solar:chat-round-dots-linear"
                          className="size-4"
                          aria-hidden
                        />
                        Message
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => onEdit(contact)}>
                        <Icon
                          icon="solar:pen-linear"
                          className="size-4"
                          aria-hidden
                        />
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onSelect={() => onDelete(contact)}
                        className="text-destructive focus:text-destructive"
                      >
                        <Icon
                          icon="solar:trash-bin-minimalistic-linear"
                          className="size-4"
                          aria-hidden
                        />
                        Delete
                      </DropdownMenuItem>
                    </RowMenu>
                  </RowActions>
                </TableCell>
              </OpenRow>
            );
          })
        )}
      </TableBody>
    </Table>
  );
}
