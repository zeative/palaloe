"use client";

import { formatWhatsappNumber } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { StagePicker, TagBadge } from "@/components/labels";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { OpenRow, RowActions, RowMenu, SkeletonRows } from "@/components/list";
import { Time } from "@/components/time";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";
import type { ContactRow } from "../../_types/contact";
import { ChannelLogo, type ContactChannel } from "../contact-shared";
import { MessageButton, MessageItem } from "../message-from";

const TAGS_SHOWN = 2;

/** How to reach them: their number, or their name on Instagram. */
function Handle({
  contact,
  channel,
}: {
  contact: ContactRow;
  channel?: ContactChannel;
}) {
  const { noWhatsapp: phone } = contact;
  const by = channel ?? contact.category;
  const names: Partial<Record<string, string | null>> = {
    INSTAGRAM: contact.instagramUsername,
    TIKTOK: contact.tiktokUsername,
    DISCORD: contact.discordUsername,
  };
  const username = names[by];
  const handle =
    username !== undefined
      ? username && `@${username}`
      : by === "EMAIL"
        ? contact.email
        : by === "WHATSAPP"
          ? phone && formatWhatsappNumber(phone)
          : contact.marketplaceUsername;
  if (!handle && channel)
    return <span className="text-subtle-foreground">—</span>;
  return (
    <span className="text-muted-foreground flex min-w-0 items-center gap-2 tabular-nums max-md:gap-1.5">
      {channel ? null : <ChannelLogo category={contact.category} />}
      <span className="truncate">{handle}</span>
    </span>
  );
}

export function ContactsTable({
  rows,
  channel,
  loading,
  busy,
  highlightId,
  onOpen,
  onDelete,
  onStage,
}: {
  rows: ContactRow[];
  channel?: ContactChannel;
  loading: boolean;
  busy: boolean;
  highlightId?: string | null;
  onOpen: (contact: ContactRow) => void;
  onDelete: (contact: ContactRow) => void;
  onStage: (contact: ContactRow, stageId: string) => void;
}) {
  return (
    <Table flush aria-busy={busy}>
      <TableHeader className="max-md:hidden">
        <TableRow className="hover:bg-transparent">
          <TableHead>{t("Name")}</TableHead>
          <TableHead>{t("Stage")}</TableHead>
          <TableHead className="max-sm:hidden">
            {channel === "INSTAGRAM" || channel === "DISCORD"
              ? t("Username")
              : channel === "WHATSAPP"
                ? t("Number")
                : channel === "EMAIL"
                  ? t("Address")
                  : t("Channel")}
          </TableHead>
          <TableHead className="max-lg:hidden">{t("Tags")}</TableHead>
          <TableHead className="max-md:hidden">{t("Updated")}</TableHead>
          <TableHead className="w-16">
            <span className="sr-only">{t("Actions")}</span>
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
            const name = contact.name || t("Unnamed contact");
            const tags = contact.tags ?? [];
            return (
              <OpenRow
                key={contact.id}
                label={t("Open {name}", { name })}
                onOpen={() => onOpen(contact)}
                className={cn(
                  highlightId === contact.id && "bg-accent duration-700",
                )}
              >
                <TableCell className="max-w-72 max-md:w-full max-md:max-w-0 max-md:py-2.5">
                  <span className="flex items-center gap-2.5 max-md:gap-3">
                    <ContactAvatar
                      name={name}
                      src={contact.avatarUrl}
                      size={24}
                      className="max-md:size-11! max-md:text-[0.9375rem]!"
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium max-md:text-base max-md:leading-6">
                        {name}
                      </span>
                      <span className="text-xs md:hidden">
                        <Handle contact={contact} />
                      </span>
                    </span>
                    {(contact.company?.name ?? contact.email) ? (
                      <span className="text-subtle-foreground truncate text-xs max-xl:hidden">
                        {contact.company?.name ?? contact.email}
                      </span>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell>
                  {/* What happens in here is not a click on the row. */}
                  <div
                    className="-ml-2 w-fit max-md:-mr-2 max-md:ml-auto"
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    <StagePicker
                      label={t("Stage of {name}", { name })}
                      value={contact.stageId ?? null}
                      onChange={(stageId) => onStage(contact, stageId)}
                    />
                  </div>
                </TableCell>
                <TableCell className="max-md:hidden">
                  <Handle contact={contact} channel={channel} />
                </TableCell>
                <TableCell className="max-lg:hidden">
                  <span className="flex items-center gap-1">
                    {tags.slice(0, TAGS_SHOWN).map((tag) => (
                      <TagBadge key={tag} name={tag} className="max-w-32" />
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
                <TableCell className="max-md:hidden">
                  <RowActions>
                    <MessageButton
                      contact={contact}
                      variant="ghost"
                      size="icon-xs"
                      title={t("Message|write to them")}
                      aria-label={t("Message {name}", { name })}
                    />
                    <RowMenu label={t("Actions for {name}", { name })}>
                      <MessageItem contact={contact} />
                      <DropdownMenuItem onSelect={() => onOpen(contact)}>
                        <Icon
                          icon="solar:user-rounded-linear"
                          className="size-4"
                          aria-hidden
                        />
                        {t("Open")}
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
                        {t("Delete")}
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
