import { type TShownNative, viaPhoneId } from "@palaloe/contracts";
import * as MetaCalls from "$pkg/meta/calls";
import { phoneOf } from "$pkg/whatsapp-web";
import * as WebCalls from "$pkg/whatsapp-web/calls";
import * as Calls from "./calls.service";
import * as ChannelRepository from "./channel.repository";
import * as ConversationRepository from "./conversation.repository";
import { asArray, asString, isObject } from "./read";
import * as Realtime from "./realtime";
import {
  fromUnixSeconds,
  upsertWhatsappContact,
  whatsappDigits,
} from "./webhook.service";

/** What the platforms tell about calls, on its way to calls.service. */

type TJson = Record<string, unknown>;
type TChannel = NonNullable<
  Awaited<ReturnType<typeof ChannelRepository.findById>>
>;

/** An event of Meta's "calls" field. */
export async function fromMeta(
  channel: TChannel,
  value: TJson,
  names: Map<string, string>
): Promise<void> {
  for (const call of asArray(value.calls).filter(isObject)) {
    const id = asString(call.id);
    if (!id) continue;
    if (call.event === "terminate") {
      await Calls.isOver(id);
      continue;
    }
    if (call.event !== "connect" || !isObject(call.session)) continue;
    const sdp = asString(call.session.sdp);
    if (!sdp) continue;
    if (call.direction === "BUSINESS_INITIATED") {
      await Calls.isPickedUp(id, sdp);
      continue;
    }
    const phone = whatsappDigits(asString(call.from));
    const userId = asString(call.from_user_id);
    if (!phone && !userId) continue;
    const name = names.get(userId ?? "") ?? names.get(phone ?? "") ?? null;
    const from = channel.externalChannelId;
    await Calls.rings({
      channel,
      contactId: await upsertWhatsappContact(phone, userId, name),
      externalId: userId ?? (phone as string),
      external: id,
      answer: (on) => MetaCalls.answer(from, id, sdp, on),
      decline: () => MetaCalls.decline(from, id),
    });
  }
  for (const status of asArray(value.statuses).filter(isObject)) {
    const id = asString(status.id);
    if (!id) continue;
    if (status.status === "ACCEPTED") Calls.isAnswered(id);
    else if (status.status === "REJECTED") await Calls.isOver(id, "declined");
  }
}

/** They answered the question whether we may call. */
export async function onPermission(message: TJson): Promise<boolean> {
  const { interactive, context } = message;
  if (
    !isObject(interactive) ||
    interactive.type !== "call_permission_reply" ||
    !isObject(interactive.call_permission_reply)
  ) {
    return false;
  }
  const { response, expiration_timestamp: until } =
    interactive.call_permission_reply;
  const asked = isObject(context) ? asString(context.id) : null;
  const question =
    asked && (await ConversationRepository.findMessageByExternalId(asked));
  // Without one they allowed it by calling us, which nobody has to be told.
  if (!question) return true;
  const native: TShownNative = {
    type: "may-call",
    answer: response === "accept" ? "yes" : "no",
    until: until ? fromUnixSeconds(until).toISOString() : null,
  };
  await ConversationRepository.updateMessage(question.id, { native });
  Realtime.publish("WHATSAPP", "message_updated", {
    conversationId: question.conversationId,
    messageId: question.id,
    updates: { native },
  });
  return true;
}

/** An event of the engine behind a QR-linked number. */
export async function fromEngine(
  phone: string,
  kind: string,
  payload: TJson
): Promise<void> {
  const id = asString(payload.call_id);
  if (!id || payload.group_jid) return;
  // Two of our own numbers can be on one call.
  const external = `${phone}:${id}`;
  if (kind === "call.offer") {
    const caller = asString(payload.from);
    const channel = await ChannelRepository.findByExternalId(viaPhoneId(phone));
    if (!caller || !channel) return;
    const number = phoneOf(caller);
    const from = channel.externalChannelId;
    // By video, the phone itself is the place to pick up.
    const calls = payload.video === true ? ("OFF" as const) : channel.calls;
    await Calls.rings({
      channel: { ...channel, calls },
      contactId: await upsertWhatsappContact(
        number,
        number ? null : caller,
        asString(payload.sender_display_name)
      ),
      externalId: caller,
      external,
      answer: (on) => WebCalls.answer(from, id, on),
      decline: () => WebCalls.decline(from, id, caller),
    });
    return;
  }
  const isUs = phoneOf(asString(payload.by)) === phone;
  if (kind === "call.accept") {
    if (isUs) await Calls.isOver(external, "elsewhere");
    else Calls.isAnswered(external);
  } else if (kind === "call.reject") {
    await Calls.isOver(external, "declined");
  } else if (kind === "call.terminate") await Calls.isOver(external);
}
