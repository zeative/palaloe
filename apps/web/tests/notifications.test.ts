import { expect, test } from "bun:test";
import { concerns } from "@/components/notifications/message-notifications";
import {
  DEFAULT_PREFS,
  fromBefore,
  isSilent,
} from "@/components/notifications/notification-prefs";

test("what someone had chosen before is kept", () => {
  const before = (chats: string, sounds: boolean) =>
    fromBefore(JSON.stringify({ chats, sounds }));
  const all = before("all", true);
  expect(all.messages).toEqual({ banner: true, sound: true, of: "all" });
  const some = before("escalated", false);
  expect(some.handovers).toEqual({ banner: true, sound: false });
  expect(some.messages).toMatchObject({ banner: false, sound: false });
  // "None" was about chats: a phone that rings is no chat.
  expect(before("off", true).calls).toEqual({ banner: true, sound: true });
  expect(isSilent(DEFAULT_PREFS)).toBe(false);
});

test("a message is heard by whom it concerns", () => {
  const mine = { status: "AGENT_HANDLED", assignedTo: "me" } as const;
  const open = { status: "ESCALATED", assignedTo: null } as const;
  const theirs = { status: "AGENT_HANDLED", assignedTo: "her" } as const;
  const ai = { status: "AI_HANDLED", assignedTo: null } as const;
  const heard = (of: "mine" | "open" | "all") =>
    [mine, open, theirs, ai].map((chat) => concerns(chat, of, "me"));
  expect(heard("mine")).toEqual([true, false, false, false]);
  expect(heard("open")).toEqual([true, true, false, false]);
  expect(heard("all")).toEqual([true, true, true, true]);
});
