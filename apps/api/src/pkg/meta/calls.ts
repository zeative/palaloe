import type { TLine, TLineHandlers } from "$pkg/voice/line";
import { openPeer, type TPeer } from "$pkg/voice/peer";
import {
  graphRequest,
  graphUrl,
  MetaApiError,
  type TWhatsappRecipient,
  whatsappAddress,
  whatsappCredentials,
} from "./index";

/**
 * WhatsApp's calls for a number at Meta. Ringing goes over the Graph API and
 * the webhook, sound over WebRTC between Meta and us.
 * https://developers.facebook.com/docs/whatsapp/cloud-api/calling
 */

/** They have not said that this business may call them. */
const NOT_ALLOWED = 138006;
export const needsAsking = (error: unknown) =>
  error instanceof MetaApiError && error.code === NOT_ALLOWED;

function send(from: string, body: Record<string, unknown>) {
  const { phoneNumberId, token } = whatsappCredentials(from);
  return graphRequest(graphUrl(`${phoneNumberId}/calls`), token, {
    method: "POST",
    body: { messaging_product: "whatsapp", ...body },
  });
}
const session = (type: "offer" | "answer", sdp: string) => ({
  session: { sdp_type: type, sdp },
});

const lineOver = (from: string, id: string, peer: TPeer): TLine => ({
  say: peer.say,
  hangUp: async () => {
    peer.close();
    // Said even when they hung up first: it is what is billed by.
    await send(from, { call_id: id, action: "terminate" }).catch(
      () => undefined
    );
  },
});

/** Picks up. `offer` came with the webhook that said it rings. */
export async function answer(
  from: string,
  id: string,
  offer: string,
  on: TLineHandlers
): Promise<TLine> {
  // Sound has to wait for both, or the first words are lost.
  const done = { connected: false, accepted: false };
  const mark = (what: keyof typeof done) => {
    done[what] = true;
    if (done.connected && done.accepted) on.answered();
  };
  const peer = await openPeer({
    heard: on.heard,
    connected: () => mark("connected"),
    lost: on.ended,
  });
  try {
    const sdp = await peer.answer(offer);
    // First the connection, then the call: that way no word is lost.
    await send(from, {
      call_id: id,
      action: "pre_accept",
      ...session("answer", sdp),
    });
    await send(from, {
      call_id: id,
      action: "accept",
      ...session("answer", sdp),
    });
    mark("accepted");
  } catch (error) {
    peer.close();
    throw error;
  }
  return lineOver(from, id, peer);
}

export const decline = (from: string, id: string) =>
  send(from, { call_id: id, action: "reject" });

/**
 * Rings them. `pickedUp` gets what they answer with, off the webhook; sound
 * flows from then on.
 */
export async function place(
  from: string,
  recipient: TWhatsappRecipient,
  on: TLineHandlers
): Promise<{
  id: string;
  line: TLine;
  pickedUp: (answer: string) => Promise<void>;
}> {
  const peer = await openPeer({
    heard: on.heard,
    connected: () => undefined,
    lost: on.ended,
  });
  try {
    const json = await send(from, {
      ...whatsappAddress(recipient),
      action: "connect",
      ...session("offer", await peer.offer()),
    });
    const [call] = (json.calls ?? []) as { id?: string }[];
    if (!call?.id) throw new MetaApiError("Meta did not place the call", 502);
    return {
      id: call.id,
      line: lineOver(from, call.id, peer),
      pickedUp: peer.accept,
    };
  } catch (error) {
    peer.close();
    throw error;
  }
}

// --- Whether we may ---------------------------------------------------------

export type TMayCall = {
  /** They said yes, for now or for good. */
  isAllowed: boolean;
  /** They can be asked today. */
  canAsk: boolean;
};

export async function mayCall(
  from: string,
  recipient: TWhatsappRecipient
): Promise<TMayCall> {
  const { phoneNumberId, token } = whatsappCredentials(from);
  const query = new URLSearchParams(
    recipient.phone
      ? { user_wa_id: recipient.phone }
      : { recipient: recipient.userId ?? "" }
  );
  const json = await graphRequest(
    graphUrl(`${phoneNumberId}/call_permissions?${query}`),
    token,
    { method: "GET" }
  );
  const status = (json.permission as { status?: string } | undefined)?.status;
  const actions = (json.actions ?? []) as {
    action_name?: string;
    can_perform_action?: boolean;
  }[];
  const can = (name: string) =>
    actions.find(({ action_name }) => action_name === name)
      ?.can_perform_action === true;
  return {
    isAllowed: status !== "no_permission" && can("start_call"),
    canAsk: can("send_call_permission_request"),
  };
}

/** Sends WhatsApp's own question; resolves to its `wamid`. */
export async function askToCall(
  from: string,
  recipient: TWhatsappRecipient,
  text: string
): Promise<string | null> {
  const { phoneNumberId, token } = whatsappCredentials(from);
  const json = await graphRequest(
    graphUrl(`${phoneNumberId}/messages`),
    token,
    {
      method: "POST",
      body: {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        ...whatsappAddress(recipient),
        type: "interactive",
        interactive: {
          type: "call_permission_request",
          action: { name: "call_permission_request" },
          body: { text },
        },
      },
    }
  );
  return (json.messages as { id?: string }[] | undefined)?.[0]?.id ?? null;
}

/** Shows customers the call button on this number, or takes it away. */
export async function setCalling(from: string, isOn: boolean): Promise<void> {
  const { phoneNumberId, token } = whatsappCredentials(from);
  await graphRequest(graphUrl(`${phoneNumberId}/settings`), token, {
    method: "POST",
    body: {
      calling: {
        status: isOn ? "ENABLED" : "DISABLED",
        ...(isOn
          ? {
              call_icon_visibility: "DEFAULT",
              // Calling us is saying that we may call back.
              callback_permission_status: "ENABLED",
            }
          : {}),
      },
    },
  });
}
