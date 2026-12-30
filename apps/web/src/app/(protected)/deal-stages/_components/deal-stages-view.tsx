"use client";

import { COMMON_CURRENCIES } from "@palaloe/contracts";
import { useMemo } from "react";
import { Page, Section } from "@/components/page";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AddWord, WordList, nextColour } from "@/components/word-list";
import { t } from "@/i18n";
import {
  useCurrency,
  useDealStageActions,
  useDealStages,
} from "@/services/deals";
import { useCanEdit } from "@/stores/auth";

/** What a deal goes through, and what its amount is in. */
export function DealStagesView() {
  const stages = useDealStages();
  const actions = useDealStageActions();
  return (
    <Page narrow>
      <Section id="deal-stages" title={t("Stages")}>
        <WordList
          words={stages}
          // Someone may have deals there: they are moved, and nothing is lost.
          loses={() => t("Deals there go to the first stage that is left.")}
          onOrder={actions.order.mutate}
          onChange={({ id, colour }, next) =>
            actions.save.mutate({
              id,
              name: next.name,
              colour: next.colour ?? colour,
            })
          }
          onRemove={({ id }) => actions.remove.mutateAsync(id)}
        >
          <AddWord
            label={t("Add a stage")}
            onAdd={(name) =>
              actions.add.mutateAsync({
                name,
                colour: nextColour(stages.map(({ colour }) => colour)),
              })
            }
          />
        </WordList>
      </Section>
      <Section id="currency" title={t("Currency")}>
        <Currency onChange={actions.setCurrency.mutate} />
      </Section>
    </Page>
  );
}

const COMMON: readonly string[] = COMMON_CURRENCIES;

function Currency({ onChange }: { onChange: (code: string) => void }) {
  const currency = useCurrency();
  const canEdit = useCanEdit();
  const [names, others] = useMemo(() => {
    const names = new Intl.DisplayNames(["en"], { type: "currency" });
    return [
      names,
      Intl.supportedValuesOf("currency").filter((one) => !COMMON.includes(one)),
    ];
  }, []);
  const item = (code: string) => (
    <SelectItem key={code} value={code}>
      <span className="text-muted-foreground w-9 tabular-nums">{code}</span>
      {names.of(code)}
    </SelectItem>
  );
  return (
    <Select value={currency} onValueChange={onChange} disabled={!canEdit}>
      <SelectTrigger aria-label={t("Currency")} className="w-72 max-w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>{COMMON.map(item)}</SelectGroup>
        <SelectSeparator />
        <SelectGroup>{others.map(item)}</SelectGroup>
      </SelectContent>
    </Select>
  );
}
