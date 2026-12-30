"use client";

import { Icon } from "@/components/icon";
import { type TSound, trySound } from "@/components/notifications/audio";
import {
  type TTold,
  type TWhose,
  requestNotificationPermission,
  useNotificationPermission,
  useNotificationPrefs,
} from "@/components/notifications/notification-prefs";
import { Notice, Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { inWords, t } from "@/i18n";
import { cn } from "@/utils/classname";

const WHOSE = inWords((): { value: TWhose; label: string }[] => [
  { value: "mine", label: t("Mine") },
  { value: "open", label: t("Mine and unassigned") },
  { value: "all", label: t("Everyone's") },
]);

/** The same columns for the names above and the switches under them. */
const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_3.5rem_3.5rem] items-center gap-x-2 sm:grid-cols-[minmax(0,1fr)_5rem_5rem]";

/** What this browser tells you of, and how: seen, heard, or neither. */
export function NotificationsView() {
  const [prefs, update] = useNotificationPrefs();
  const permission = useNotificationPermission();
  const canShow = permission === "granted";

  return (
    <Page
      narrow
      meta={
        <span className="text-subtle-foreground text-sm">
          {t("in this browser")}
        </span>
      }
    >
      {canShow ? null : (
        <Notice
          icon="solar:bell-off-linear"
          action={
            permission === "default" ? (
              <Button
                size="xs"
                onClick={() => void requestNotificationPermission()}
              >
                {t("Allow")}
              </Button>
            ) : null
          }
        >
          {permission === "default"
            ? t("Banners need your permission")
            : permission === "denied"
              ? t(
                  "Your browser blocks banners. Allow them beside the address bar.",
                )
              : t("This browser has no banners")}
        </Notice>
      )}

      <div className="px-(--gutter) pt-3 pb-6">
        <div
          aria-hidden
          className={cn(
            COLUMNS,
            "text-subtle-foreground border-b pb-2 text-center text-xs font-medium",
          )}
        >
          <span />
          <span>{t("Banner")}</span>
          <span>{t("Sound")}</span>
        </div>
        <ul>
          <Row
            icon="solar:phone-calling-linear"
            name={t("A customer calls")}
            sound="ring"
            told={prefs.calls}
            canShow={canShow}
            onChange={(calls) => update({ calls })}
          />
          <Row
            icon="solar:sparkles-linear"
            name={t("The AI hands a chat over")}
            sound="handover"
            told={prefs.handovers}
            canShow={canShow}
            onChange={(handovers) => update({ handovers })}
          />
          <Row
            icon="solar:chat-round-dots-linear"
            name={t("A new message")}
            sound="message"
            told={prefs.messages}
            canShow={canShow}
            onChange={(told) =>
              update({ messages: { ...prefs.messages, ...told } })
            }
          >
            <Segmented
              label={t("In whose chats")}
              options={WHOSE()}
              value={prefs.messages.of}
              disabled={!prefs.messages.banner && !prefs.messages.sound}
              onChange={(of) => update({ messages: { ...prefs.messages, of } })}
            />
          </Row>
          <Row
            icon="solar:check-circle-linear"
            name={t("A task of yours is due")}
            sound="message"
            told={prefs.tasks}
            canShow={canShow}
            onChange={(tasks) => update({ tasks })}
          />
          <Row
            icon="solar:plain-linear"
            name={t("Your own go out, arrive or fail")}
            sound="sent"
            told={prefs.own}
            canShow={canShow}
            onChange={({ sound }) => update({ own: { sound } })}
          />
        </ul>

        <div className="mt-6 flex items-center gap-4">
          <span className="flex-1 text-sm font-medium">{t("Volume")}</span>
          <Icon
            icon="solar:volume-small-linear"
            className="text-subtle-foreground size-4.5"
            aria-hidden
          />
          <Slider
            className="w-44"
            aria-label={t("Volume")}
            min={0}
            max={1}
            step={0.05}
            value={[prefs.volume]}
            onValueChange={([volume = 0]) => update({ volume })}
            onValueCommit={() => trySound("message")}
          />
          <Icon
            icon="solar:volume-loud-linear"
            className="text-subtle-foreground size-4.5"
            aria-hidden
          />
        </div>
      </div>
    </Page>
  );
}

function Row({
  icon,
  name,
  sound,
  told,
  canShow,
  onChange,
  children,
}: {
  icon: string;
  name: string;
  sound: TSound;
  /** Without a banner there is no way to have one. */
  told: { sound: boolean; banner?: boolean };
  canShow: boolean;
  onChange: (told: TTold) => void;
  children?: React.ReactNode;
}) {
  const { banner } = told;
  return (
    <li className="flex flex-col gap-2 border-b py-3">
      <div className={cn(COLUMNS, "min-h-8")}>
        <span className="flex min-w-0 items-center gap-3 text-sm">
          <Icon
            icon={icon}
            className="text-muted-foreground size-[1.125rem] shrink-0"
            aria-hidden
          />
          <span className="min-w-0">{name}</span>
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-subtle-foreground shrink-0"
            aria-label={t("Hear it: {name}", { name })}
            title={t("Hear it")}
            onClick={() => trySound(sound)}
          >
            <Icon icon="solar:play-linear" className="size-3.5" aria-hidden />
          </Button>
        </span>
        {banner === undefined ? (
          <span />
        ) : (
          <Switch
            className="justify-self-center"
            aria-label={t("{name}: banner", { name })}
            checked={canShow && banner}
            disabled={!canShow}
            onCheckedChange={(next) =>
              onChange({ sound: told.sound, banner: next })
            }
          />
        )}
        <Switch
          className="justify-self-center"
          aria-label={t("{name}: sound", { name })}
          checked={told.sound}
          onCheckedChange={(next) => {
            onChange({ banner: banner ?? false, sound: next });
            if (next) trySound(sound);
          }}
        />
      </div>
      {children ? <div className="pl-[1.875rem]">{children}</div> : null}
    </li>
  );
}
