"use client";

import type { TUser } from "@palaloe/contracts";
import { Icon } from "@iconify/react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { TEAM_KEY, listTeam } from "@/services/account";
import type { TChat } from "@/services/inbox";
import { useAuth } from "@/stores/auth";
import type { TAgentName } from "./message";

export type THandlerKind =
  "ai" | "escalated" | "mine" | "teammate" | "nobody" | "ended";

type THandler = { kind: THandlerKind; label: string };

const LOOK: Record<
  THandlerKind,
  { icon: string; variant: React.ComponentProps<typeof Badge>["variant"] }
> = {
  ai: { icon: "lucide:sparkles", variant: "brand" },
  escalated: { icon: "lucide:circle-alert", variant: "danger" },
  mine: { icon: "lucide:user-round", variant: "secondary" },
  teammate: { icon: "lucide:users-round", variant: "secondary" },
  nobody: { icon: "lucide:user-round-plus", variant: "warning" },
  ended: { icon: "lucide:check", variant: "secondary" },
};

/** Who has a chat now. `team` names the others; without it they are "a teammate". */
export function handlerOf(
  { status, assignedTo }: Pick<TChat, "status" | "assignedTo">,
  me: string,
  team: TUser[] = [],
): THandler {
  if (status === "RESOLVED") return { kind: "ended", label: "Ended" };
  if (status === "AI_HANDLED") return { kind: "ai", label: "AI replying" };
  if (status === "ESCALATED") return { kind: "escalated", label: "Escalated" };
  if (!assignedTo) return { kind: "nobody", label: "Unassigned" };
  if (assignedTo === me) return { kind: "mine", label: "You're replying" };
  const name = team.find((person) => person.id === assignedTo)?.fullName;
  return { kind: "teammate", label: name ?? "A teammate" };
}

export const useTeam = () =>
  useQuery({ queryKey: TEAM_KEY, queryFn: listTeam }).data ?? [];

export function useHandler(
  chat: Pick<TChat, "status" | "assignedTo">,
): THandler {
  const { user } = useAuth();
  return handlerOf(chat, user.id, useTeam());
}

/** "You", a colleague's name, or "The team" for replies sent outside Palaloe. */
export function useAgentName(): TAgentName {
  const { user } = useAuth();
  const team = useTeam();
  return (id) =>
    id === user.id
      ? "You"
      : (team.find((person) => person.id === id)?.fullName ?? "The team");
}

/** Icon and words, so it never reads by colour alone. */
export function HandlerBadge({
  handler,
  className,
}: {
  handler: THandler;
  className?: string;
}) {
  const { icon, variant } = LOOK[handler.kind];
  return (
    <Badge variant={variant} className={className}>
      <Icon icon={icon} aria-hidden />
      <span className="truncate">{handler.label}</span>
    </Badge>
  );
}
