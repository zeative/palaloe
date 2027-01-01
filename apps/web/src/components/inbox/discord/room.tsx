import type { TDiscordRoomKind } from "@palaloe/contracts";
import { Icon } from "@/components/icon";

/** How each kind of place is drawn, the way Discord's own app tells them apart. */
const GLYPH: Record<TDiscordRoomKind, string> = {
  text: "solar:hashtag-linear",
  announcement: "solar:megaphone-linear",
  voice: "solar:volume-loud-linear",
  stage: "solar:microphone-large-linear",
  forum: "solar:chat-square-linear",
  media: "solar:gallery-wide-linear",
  thread: "solar:hashtag-chat-linear",
};

export const RoomGlyph = ({
  kind,
  className,
}: {
  kind: TDiscordRoomKind;
  className?: string;
}) => <Icon icon={GLYPH[kind]} className={className} aria-hidden />;
