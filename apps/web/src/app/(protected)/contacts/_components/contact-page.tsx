"use client";

import { type TCrmContact, formatWhatsappNumber } from "@palaloe/contracts";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  CustomerOrders,
  useContactCustomer,
} from "@/components/customer/customer-orders";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { StagePicker, TagPicker } from "@/components/labels";
import { RowMenu } from "@/components/list";
import { Page } from "@/components/page";
import { AiFill } from "@/components/records/ai-fill";
import { DealsOf, useAddDeal } from "@/components/records/deals";
import { Fact, OpenRecord } from "@/components/records/fact";
import { AddField, FieldRows } from "@/components/records/field-rows";
import { InlineText } from "@/components/records/inline";
import { PersonPicker } from "@/components/records/person-picker";
import { CompanyPicker } from "@/components/records/record-picker";
import {
  Part,
  RecordColumns,
  RecordSkeleton,
} from "@/components/records/record-page";
import { TasksOf } from "@/components/records/tasks";
import { Timeline } from "@/components/records/timeline";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { inWords, t } from "@/i18n";
import { useForget, useMemories } from "@/services/ai-reach";
import { useChangeContact, useContact } from "@/services/contacts";
import { useCanEdit, useMay } from "@/stores/auth";
import type { TApiError } from "@/utils/api";
import { money } from "@/utils/format";
import { ChannelLogo } from "./contact-shared";
import ConfirmDeleteContact from "./dialogs/confirm-delete";
import { MessageButton } from "./message-from";

const BACK = inWords(() => ({ href: "/contacts", label: t("Contacts") }));

/** Everything about one contact: who they are beside what happened with them. */
export function ContactPage({ id }: { id: string }) {
  const { data: contact, isLoading, error, refetch } = useContact(id);
  if (contact) return <Contact contact={contact} />;
  if (isLoading) return <RecordSkeleton back={BACK()} title={t("Contact")} />;
  const isGone = (error as TApiError | null)?.status === 404;
  return (
    <Page back={BACK()} title={t("Contact")}>
      {isGone ? (
        <EmptyState
          icon={
            <Icon icon="solar:user-cross-rounded-bold-duotone" aria-hidden />
          }
          title={t("This contact is gone")}
          action={{ label: t("All contacts"), href: BACK().href }}
        />
      ) : (
        <ErrorState
          title={t("Couldn't load this contact")}
          onRetry={() => void refetch()}
        />
      )}
    </Page>
  );
}

function Contact({ contact }: { contact: TCrmContact }) {
  const router = useRouter();
  const canEdit = useCanEdit();
  const may = useMay();
  const [isDeleting, setIsDeleting] = useState(false);
  const { id, name } = contact;

  return (
    <Page
      back={BACK()}
      title={name}
      actions={
        <>
          <AiFill inBar contact={contact} />
          {may("inbox", "edit") ? (
            <MessageButton contact={contact} size="sm">
              {t("Message|write to them")}
            </MessageButton>
          ) : null}
          <RowMenu label={t("More actions")}>
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => setIsDeleting(true)}
            >
              <Icon
                icon="solar:trash-bin-minimalistic-linear"
                className="size-4"
                aria-hidden
              />
              {t("Delete")}
            </DropdownMenuItem>
          </RowMenu>
        </>
      }
    >
      <RecordColumns
        head={<Head contact={contact} />}
        facts={<Facts contact={contact} canEdit={canEdit} />}
      >
        <Timeline subject="contact" id={id} about={{ contactId: id }} />
      </RecordColumns>
      <ConfirmDeleteContact
        open={isDeleting}
        onOpenChange={setIsDeleting}
        contact={contact}
        onDeleted={() => router.push(BACK().href)}
      />
    </Page>
  );
}

function Head({ contact }: { contact: TCrmContact }) {
  const change = useChangeContact();
  const canEdit = useCanEdit();
  const { id, name, category, noWhatsapp, email } = contact;
  const handle =
    category === "WHATSAPP" && noWhatsapp
      ? formatWhatsappNumber(noWhatsapp)
      : category === "INSTAGRAM" && contact.instagramUsername
        ? `@${contact.instagramUsername}`
        : category === "TIKTOK" && contact.tiktokUsername
          ? `@${contact.tiktokUsername}`
          : category === "DISCORD" && contact.discordUsername
            ? `@${contact.discordUsername}`
            : category === "THREADS" && contact.threadsUsername
              ? `@${contact.threadsUsername}`
              : category === "EMAIL"
                ? email
                : contact.marketplaceUsername;
  return (
    <div className="flex items-center gap-4">
      <ContactAvatar name={name} src={contact.avatarUrl} size={56} />
      <div className="flex min-w-0 flex-1 flex-col">
        <InlineText
          label={t("Name")}
          value={name}
          required
          max={120}
          readOnly={!canEdit}
          onSave={(next) => next && change.mutate({ id, name: next })}
          className="font-display touch:text-[1.625rem] -ml-2 field-sizing-content h-9! w-auto max-w-[calc(100%+1rem)] min-w-40 self-start text-[1.625rem] leading-9 font-bold tracking-[-0.03em]"
        />
        {handle && handle !== name ? (
          <p className="text-muted-foreground flex items-center gap-1.5 text-sm tabular-nums">
            <ChannelLogo category={category} />
            <span className="truncate">{handle}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Facts({
  contact,
  canEdit,
}: {
  contact: TCrmContact;
  canEdit: boolean;
}) {
  const change = useChangeContact();
  const may = useMay();
  const deal = useAddDeal({ contact });
  const { data: customer } = useContactCustomer(contact.id);
  const { id } = contact;
  const save = (changes: Omit<Parameters<typeof change.mutate>[0], "id">) =>
    change.mutate({ id, ...changes });
  return (
    <>
      <Part>
        <dl className="flex flex-col gap-1">
          <Fact label={t("Stage")}>
            <StagePicker
              label={t("Stage")}
              value={contact.stageId}
              onChange={(stageId) => save({ stageId })}
            />
          </Fact>
          <Fact label={t("Tags")}>
            <TagPicker
              value={contact.tags}
              onChange={(tags) => save({ tags })}
              className="px-2"
            />
          </Fact>
          <Fact label={t("Owner")}>
            <PersonPicker
              label={t("Owner")}
              value={contact.ownerId}
              disabled={!canEdit}
              onChange={(ownerId) => save({ ownerId })}
            />
          </Fact>
          <Fact label={t("Company")}>
            <CompanyPicker
              value={contact.company}
              disabled={!canEdit}
              onChange={(company) => save({ companyId: company?.id ?? null })}
            />
            {contact.company ? (
              <OpenRecord href={`/companies/${contact.company.id}`} />
            ) : null}
          </Fact>
          <Fact label="WhatsApp">
            <InlineText
              label={t("WhatsApp number")}
              inputMode="tel"
              value={
                contact.noWhatsapp && formatWhatsappNumber(contact.noWhatsapp)
              }
              readOnly={!canEdit}
              onSave={(noWhatsapp) => save({ noWhatsapp })}
              className="tabular-nums"
            />
          </Fact>
          <Fact label="Instagram">
            <InlineText
              label={t("Instagram username")}
              value={
                contact.instagramUsername && `@${contact.instagramUsername}`
              }
              readOnly={!canEdit}
              onSave={(instagramUsername) => save({ instagramUsername })}
            />
          </Fact>
          <Fact label="Email">
            <InlineText
              label="Email"
              type="email"
              value={contact.email}
              readOnly={!canEdit}
              onSave={(email) => save({ email })}
            />
          </Fact>
          <FieldRows
            subject="contact"
            values={contact.fields}
            disabled={!canEdit}
            onChange={(fields) => save({ fields })}
          />
          <AddField />
        </dl>
      </Part>
      {may("deals") ? (
        <Part title={t("Deals")} action={deal.button}>
          <DealsOf contactId={id} />
          {deal.dialog}
        </Part>
      ) : null}
      {may("tasks") ? (
        <Part title={t("Tasks")}>
          <TasksOf contactId={id} />
        </Part>
      ) : null}
      <Memories contactId={id} />
      {customer?.connected ? (
        <Part
          title={t("Orders")}
          count={customer.orderCount}
          action={
            customer.paidTotal ? (
              <span className="text-muted-foreground text-xs tabular-nums">
                {t("{amount} paid", {
                  amount: money(
                    customer.paidTotal.amount,
                    customer.paidTotal.currency,
                  ),
                })}
              </span>
            ) : null
          }
        >
          <CustomerOrders contactId={id} name={contact.name} />
        </Part>
      ) : null}
    </>
  );
}

/** What the AI knows them by, from what they told it. */
function Memories({ contactId }: { contactId: string }) {
  const may = useMay();
  const { data } = useMemories(contactId, may("inbox"));
  const forget = useForget(contactId);
  if (!data || data.length === 0) return null;
  return (
    <Part title={t("The AI remembers")} count={data.length}>
      <ul className="flex flex-col">
        {data.map(({ id, fact }) => (
          <li
            key={id}
            className="touch:min-h-11 group/row flex min-h-8 items-center gap-2 text-sm"
          >
            <span className="min-w-0 flex-1 break-words">{fact}</span>
            {may("inbox", "edit") ? (
              <button
                type="button"
                aria-label={t('Forget "{what}"', { what: fact })}
                onClick={() => forget.mutate(id)}
                className="text-subtle-foreground hover:text-foreground focus-visible:ring-ring/50 touch:size-9 grid size-7 shrink-0 place-items-center rounded-md focus-visible:ring-2 focus-visible:outline-none [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100"
              >
                <Icon
                  icon="solar:close-linear"
                  className="size-3.5"
                  aria-hidden
                />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </Part>
  );
}
