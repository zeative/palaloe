"use client";

import { ErrorState } from "@/components/error-state";
import { Page, Section } from "@/components/page";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AddWord,
  type TWord,
  WordList,
  nextColour,
} from "@/components/word-list";
import { useLabelActions, useLabels } from "@/services/labels";
import { plural } from "@/utils/format";

const people = (count: number) => plural(count, "contact");
const loses = ({ count }: TWord) =>
  count ? `${people(count)} will lose it.` : null;

/** The stages, in the order they come, and the tags. Each is changed where it is. */
export function LabelsView() {
  const { data: labels, isError, refetch } = useLabels();
  const actions = useLabelActions();
  return (
    <Page narrow>
      {isError && !labels ? (
        <ErrorState title="Couldn't load them" onRetry={() => void refetch()} />
      ) : !labels ? (
        <Skeleton className="mt-6 h-64 w-full rounded-2xl" />
      ) : (
        <>
          <Section id="stages" title="Stages">
            <WordList
              words={labels.stages.map(({ contacts, ...stage }) => ({
                ...stage,
                count: contacts,
              }))}
              loses={loses}
              countTitle={people}
              onOrder={actions.orderStages.mutate}
              onChange={({ id, colour }, next) =>
                actions.saveStage.mutate({
                  id,
                  name: next.name,
                  colour: next.colour ?? colour,
                })
              }
              onRemove={({ id }) => actions.removeStage.mutateAsync(id)}
            >
              <AddWord
                label="Add a stage"
                onAdd={(name) =>
                  actions.addStage.mutateAsync({
                    name,
                    colour: nextColour(labels.stages.map((one) => one.colour)),
                  })
                }
              />
            </WordList>
          </Section>
          <Section id="tags" title="Tags">
            <WordList
              canClear
              words={labels.tags.map(({ name, colour, contacts }) => ({
                id: name,
                name,
                colour,
                count: contacts,
              }))}
              loses={loses}
              countTitle={people}
              onChange={({ name }, next) =>
                actions.saveTag.mutate({ before: name, ...next })
              }
              onRemove={({ name }) => actions.removeTag.mutateAsync(name)}
            >
              <AddWord
                label="Add a tag"
                onAdd={(name) =>
                  actions.addTag.mutateAsync({
                    name,
                    colour: nextColour(labels.tags.map((one) => one.colour)),
                  })
                }
              />
            </WordList>
          </Section>
        </>
      )}
    </Page>
  );
}
