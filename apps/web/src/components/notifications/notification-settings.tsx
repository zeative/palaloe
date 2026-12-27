"use client";

import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { playSound } from "./audio";
import {
  requestNotificationPermission,
  useNotificationPermission,
  useNotificationPrefs,
  type ChatAlerts,
} from "./notification-prefs";

const CHAT_OPTIONS: { value: ChatAlerts; label: string }[] = [
  { value: "escalated", label: "Handed over by the AI" },
  { value: "all", label: "Every message" },
  { value: "off", label: "None" },
];

function PermissionStatus() {
  const permission = useNotificationPermission();

  if (permission === "granted") return null;
  if (permission === "denied" || permission === "unsupported")
    return (
      <p className="text-muted-foreground text-xs">
        {permission === "denied"
          ? "Your browser blocks them. Allow them beside the address bar."
          : "This browser can't show them."}
      </p>
    );
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-muted-foreground text-sm">Off in this browser</p>
      <Button size="xs" onClick={() => void requestNotificationPermission()}>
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
      <PopoverContent
        side="right"
        align="end"
        className="flex w-64 flex-col gap-3 p-3.5"
      >
        <h3 className="text-sm font-semibold">Notifications</h3>
        <PermissionStatus />
        <RadioGroup
          value={prefs.chats}
          onValueChange={(value) => update({ chats: value as ChatAlerts })}
          className="gap-0.5"
        >
          {CHAT_OPTIONS.map((option) => (
            <Label
              key={option.value}
              className="hover:bg-accent/60 -mx-1.5 flex h-8 cursor-pointer items-center gap-2.5 rounded-md px-1.5 font-normal transition-colors"
            >
              <RadioGroupItem value={option.value} />
              {option.label}
            </Label>
          ))}
        </RadioGroup>
        <div className="flex items-center justify-between border-t pt-3 text-sm">
          <Label htmlFor="sounds" className="font-normal">
            Sounds
          </Label>
          <span className="flex items-center gap-1.5">
            {prefs.sounds ? (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Hear it"
                title="Hear it"
                className="text-muted-foreground"
                onClick={() => playSound("handover")}
              >
                <Icon icon="solar:volume-loud-linear" className="size-4" />
              </Button>
            ) : null}
            <Switch
              id="sounds"
              checked={prefs.sounds}
              onCheckedChange={(sounds) => {
                update({ sounds });
                if (sounds) playSound("handover");
              }}
            />
          </span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
