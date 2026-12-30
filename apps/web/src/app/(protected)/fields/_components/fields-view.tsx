"use client";

import type { TField, TFieldKind, TFieldSubject } from "@palaloe/contracts";
import { useState } from "react";
import { ErrorState } from "@/components/error-state";
import { KINDS, KindMenu, KindOptions } from "@/components/field-kind";
import { Icon } from "@/components/icon";
import { Page, Section } from "@/components/page";
import { Skeleton } from "@/components/ui/skeleton";
import { AddWord, WordList } from "@/components/word-list";
import { t } from "@/i18n";
import { useAllFields, useFieldActions } from "@/services/fields";

/** What the shop wants to know that nobody else asks. */
export function FieldsView() {
  const { data, isError, refetch } = useAllFields();
  return (
    <Page narrow>
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load them")}
          onRetry={() => void refetch()}
        />
      ) : !data ? (
        <Skeleton className="mt-6 h-64 w-full rounded-2xl" />
      ) : (
        <>
          <Section id="contact-fields" title={t("Contacts")}>
            <Fields subject="contact" all={data} />
          </Section>
          <Section id="company-fields" title={t("Companies")}>
            <Fields subject="company" all={data} />
          </Section>
          <Section id="deal-fields" title={t("Deals")}>
            <Fields subject="deal" all={data} />
          </Section>
        </>
      )}
    </Page>
  );
}

function Fields({ subject, all }: { subject: TFieldSubject; all: TField[] }) {
  const actions = useFieldActions();
  const [kind, setKind] = useState<TFieldKind>("text");
  const [options, setOptions] = useState<string[]>([]);
  return (
    <WordList
      words={all.filter((field) => field.subject === subject)}
      mark={(field) => (
        <span
          title={KINDS()[field.kind].label}
          className="touch:size-10 grid size-7 shrink-0 place-items-center"
        >
          <Icon
            icon={KINDS()[field.kind].icon}
            className="text-muted-foreground size-4"
            aria-label={KINDS()[field.kind].label}
          />
        </span>
      )}
      side={(field) =>
        field.kind === "choice" ? (
          <KindOptions
            name={field.name}
            value={field.options}
            onChange={(next) =>
              actions.change.mutate({ id: field.id, options: next })
            }
          />
        ) : null
      }
      loses={() => t("Everything filled in there goes with it.")}
      onOrder={(ids) => actions.order.mutate({ subject, ids })}
      onChange={({ id }, { name }) => actions.change.mutate({ id, name })}
      onRemove={({ id }) => actions.remove.mutateAsync(id)}
    >
      <AddWord
        label={t("Add a field")}
        isReady={kind !== "choice" || options.length > 0}
        onAdd={async (name) => {
          await actions.add.mutateAsync({ subject, name, kind, options });
          setKind("text");
          setOptions([]);
        }}
      >
        <KindMenu value={kind} onChange={setKind} />
        {kind === "choice" ? (
          <KindOptions name="it" value={options} onChange={setOptions} isNew />
        ) : null}
      </AddWord>
    </WordList>
  );
}
