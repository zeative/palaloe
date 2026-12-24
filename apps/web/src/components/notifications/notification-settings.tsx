"use client";

import { Icon } from "@iconify/react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { unlockAudio } from "./audio";
import {
  requestNotificationPermission,
  useNotificationPermission,
  useNotificationPrefs,
  type ChatAlerts,
} from "./notification-prefs";

const CHAT_OPTIONS: { value: ChatAlerts; label: string; hint: string }[] = [
  {
    value: "escalated",
    label: "Escalated chats only",
    hint: "When the AI hands a chat to the team, and new messages in those chats",
  },
  { value: "all", label: "Every new chat message", hint: "On every channel" },
  {
    value: "off",
    label: "Off",
    hint: "No chat notifications or escalation sound",
  },
];

function PermissionStatus() {
  const permission = useNotificationPermission();

  if (permission === "granted") {
    return (
      <p className="text-success flex items-center gap-2 text-sm">
        <Icon icon="lucide:check-circle-2" className="h-4 w-4" aria-hidden />
        Browser notifications are on
      </p>
    );
  }
  if (permission === "denied") {
    return (
      <p className="text-muted-foreground text-sm">
        Blocked by the browser. Allow notifications for this site from the icon
        next to the address bar.
      </p>
    );
  }
  if (permission === "unsupported") {
    return (
      <p className="text-muted-foreground text-sm">
        This browser doesn&apos;t support notifications.
      </p>
    );
  }
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-muted-foreground text-sm">
        Browser notifications are off
      </p>
      <Button
        size="sm"
        onClick={() => {
          unlockAudio();
          void requestNotificationPermission();
        }}
      >
        Allow
      </Button>
    </div>
  );
}

/** Opens the notification settings from the button passed as `children`. */
export function NotificationSettings({
  children,
}: {
  children: React.ReactNode;
}) {
  const [prefs, update] = useNotificationPrefs();

  return (
    <Popover>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent side="right" align="end" className="w-80 space-y-4">
        <div>
          <h3 className="text-sm font-semibold">Notifications</h3>
          <p className="text-muted-foreground text-xs">
            Saved for you, in this browser only.
          </p>
        </div>

        <PermissionStatus />

        <div className="space-y-2">
          <p className="text-muted-foreground text-xs font-medium">Chats</p>
          <RadioGroup
            value={prefs.chats}
            onValueChange={(value) => update({ chats: value as ChatAlerts })}
          >
            {CHAT_OPTIONS.map((option) => (
              <div key={option.value} className="flex items-start gap-2.5">
                <RadioGroupItem
                  value={option.value}
                  id={`chat-alerts-${option.value}`}
                  className="mt-0.5"
                />
                <Label
                  htmlFor={`chat-alerts-${option.value}`}
                  className="flex flex-col items-start gap-0.5 font-normal"
                >
                  <span className="text-sm">{option.label}</span>
                  <span className="text-muted-foreground text-xs">
                    {option.hint}
                  </span>
                </Label>
              </div>
            ))}
          </RadioGroup>
        </div>

        <div className="flex items-center justify-between gap-3">
          <Label
            htmlFor="sound-effects"
            className="flex flex-col items-start gap-0.5 font-normal"
          >
            <span className="text-sm">Sound effects</span>
            <span className="text-muted-foreground text-xs">
              Escalations, sent and delivered messages
            </span>
          </Label>
          <Switch
            id="sound-effects"
            checked={prefs.sounds}
            onCheckedChange={(sounds) => {
              unlockAudio();
              update({ sounds });
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
