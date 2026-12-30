"use client";

import {
  CALL_WORDS_MAX,
  type TCrmAiAudience,
  callWordsSchema,
} from "@palaloe/contracts";
import { Chips } from "@/components/chips";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { SettingRow } from "@/components/page";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { inWords, t } from "@/i18n";
import { useGroups, useSetGroups } from "@/services/ai-reach";

export type TReach = {
  id: string;
  name: string;
  answersTo: TCrmAiAudience;
  answersGroups: boolean;
  answersNewGroups: boolean;
  callWords: string[];
};
export type TReachPatch = Partial<Omit<TReach, "id" | "name">>;

const WHO = inWords((): { value: TCrmAiAudience; label: string }[] => [
  { value: "EVERYONE", label: t("Everyone") },
  { value: "TEAM", label: t("Your team") },
]);

/** "Your team, in groups": in a word, what is behind the button. */
export const reachOf = ({
  type,
  answersTo,
  answersGroups,
}: Pick<TReach, "answersTo" | "answersGroups"> & { type: string }) =>
  [
    WHO().find(({ value }) => value === answersTo)?.label,
    answersGroups && (type === "DISCORD" ? t("in channels") : t("in groups")),
  ]
    .filter(Boolean)
    .join(", ");

const callWord = (text: string) =>
  callWordsSchema.safeParse([text]).data?.[0] ?? null;

/** Whom the AI answers on one account. Each is saved as it is changed. */
export function ReachDialog({
  channel,
  hasGroups,
  hasTeam,
  isServer,
  onChange,
  onClose,
}: {
  channel: TReach;
  /** Its groups come in at all. */
  hasGroups: boolean;
  /** Someone is in the list of the shop's own people. */
  hasTeam: boolean;
  /** Its groups are the channels of a server. */
  isServer: boolean;
  onChange: (patch: TReachPatch) => void;
  onClose: () => void;
}) {
  const { answersTo, answersGroups, answersNewGroups, callWords } = channel;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[85vh] max-w-md flex-col gap-3"
      >
        <DialogHeader className="pb-1">
          <DialogTitle>{channel.name}</DialogTitle>
        </DialogHeader>
        <div>
          <SettingRow
            label={t("Private chats")}
            hint={
              answersTo !== "TEAM"
                ? undefined
                : hasTeam
                  ? t("The others wait for you")
                  : t("Nobody is in it yet: add them below")
            }
          >
            <Segmented
              label={t("Private chats")}
              options={WHO()}
              value={answersTo}
              onChange={(next) => onChange({ answersTo: next })}
            />
          </SettingRow>
          {hasGroups ? (
            <SettingRow
              label={isServer ? t("Server channels") : t("Groups")}
              hint={answersGroups ? t("When tagged or replied to") : undefined}
            >
              <Switch
                aria-label={t("The AI answers in groups")}
                checked={answersGroups}
                onCheckedChange={(on) => onChange({ answersGroups: on })}
              />
            </SettingRow>
          ) : null}
        </div>
        {hasGroups && answersGroups ? (
          <>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{t("Also called by")}</span>
              <Chips
                label={t("A word that calls it")}
                value={callWords}
                onChange={(next) => onChange({ callWords: next })}
                read={callWord}
                wrong={t("A word has 2 to 30 letters")}
                max={CALL_WORDS_MAX}
                maxLength={60}
                placeholder={t("kak bot")}
              />
            </div>
            <Groups
              channelId={channel.id}
              title={isServer ? t("Which channels") : t("Which groups")}
              joinsNew={answersNewGroups}
              onJoinsNew={(on) => onChange({ answersNewGroups: on })}
            />
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Which of them, and what about those to come. */
function Groups({
  channelId,
  title,
  joinsNew,
  onJoinsNew,
}: {
  channelId: string;
  title: string;
  joinsNew: boolean;
  onJoinsNew: (on: boolean) => void;
}) {
  const { data } = useGroups(channelId, true);
  const set = useSetGroups(channelId);
  const some = data?.some(({ isOn }) => isOn);
  return (
    <div className="flex min-h-0 flex-col gap-1.5">
      <div className="flex h-6 items-center justify-between">
        <span className="text-sm font-medium">{title}</span>
        {data && data.length > 1 ? (
          <button
            type="button"
            className="tap text-muted-foreground hover:text-foreground text-xs"
            onClick={() => set.mutate({ isOn: !some })}
          >
            {some ? t("None") : t("All")}
          </button>
        ) : null}
      </div>
      <ul className="custom-scrollbar min-h-0 overflow-y-auto rounded-xl border">
        <li className="touch:min-h-12 flex min-h-11 items-center justify-between gap-3 px-3 text-sm">
          {t("New ones")}
          <Switch
            aria-label={t("Also in groups that come later")}
            checked={joinsNew}
            onCheckedChange={onJoinsNew}
          />
        </li>
        {data ? (
          data.map(({ id, name, avatarUrl, isOn }) => (
            <li
              key={id}
              className="touch:min-h-12 flex min-h-11 items-center gap-2.5 border-t px-3 text-sm"
            >
              <ContactAvatar name={name} src={avatarUrl} size={24} />
              <span className="min-w-0 flex-1 truncate">{name}</span>
              <Switch
                aria-label={name}
                checked={isOn}
                onCheckedChange={(next) =>
                  set.mutate({ ids: [id], isOn: next })
                }
              />
            </li>
          ))
        ) : (
          <li className="border-t p-3">
            <Skeleton className="h-5 w-1/2" />
          </li>
        )}
      </ul>
    </div>
  );
}
