import {
  apiPaths,
  can,
  changeChecksSchema,
  changeDetectorSchema,
  crmBulkContactsSchema,
  crmChannelTagSchema,
  crmChannelTakesSchema,
  crmContactChatSchema,
  crmCorrectionSchema,
  crmCreateContactSchema,
  crmDraftSchema,
  crmEditMessageSchema,
  crmImportContactsSchema,
  crmPhoneContactsSchema,
  crmReactionSchema,
  crmSaveSnippetSchema,
  crmSendMessageSchema,
  crmUpdateContactSchema,
  crmUpdateConversationStatusSchema,
  crmUploadSchema,
  discordThreadSchema,
  lookAtLinksSchema,
  ownVariablesSchema,
  placeLinkSchema,
} from "@palaloe/contracts";
import { type Context, Hono } from "hono";
import { callerOf } from "$lib/access";
import { bodyOf, idOf, refuse, send, withBody, withQuery } from "$lib/http";
import { ok } from "$lib/result";
import * as Activity from "$modules/activity/service";
import * as Storage from "$pkg/storage";
import * as AiDraft from "./ai-draft.service";
import * as Analytics from "./analytics.service";
import * as Channels from "./channel.service";
import * as Contacts from "./contact.service";
import * as ContactBulk from "./contact-bulk.service";
import * as ContactImport from "./contact-import.service";
import * as Conversations from "./conversation.service";
import {
  analyticsQuerySchema,
  contactListQuerySchema,
  conversationCountsQuerySchema,
  conversationListQuerySchema,
  snippetListQuerySchema,
} from "./crm.validation";
import * as CustomerLink from "./customer-link.service";
import * as Detectors from "./detectors.service";
import * as DiscordRooms from "./discord-rooms.service";
import * as Files from "./files.service";
import * as Pictures from "./pictures.service";
import * as Places from "./places.service";
import { fileKey, serveFile } from "./serve-file";
import * as Snippets from "./snippet.service";
import * as Uploads from "./upload.service";
import * as Variables from "./variables.service";
import * as VoiceNotes from "./voice-notes.service";

/** Chats, the people in them, and what agents reply with. */

const paths = apiPaths.crm;
const router = new Hono();

router.get(paths.channels, async (c) => send(c, await Channels.list()));
router.put(paths.channelTag, withBody(crmChannelTagSchema), async (c) =>
  send(
    c,
    await Channels.setTag(idOf(c), bodyOf(c, crmChannelTagSchema)),
    "Saved"
  )
);
router.put(paths.channelTakes, withBody(crmChannelTakesSchema), async (c) =>
  send(
    c,
    await Channels.setTakes(idOf(c), bodyOf(c, crmChannelTakesSchema)),
    "Saved"
  )
);
router.get(
  paths.analyticsOverview,
  withQuery(analyticsQuerySchema, async (c, { range }) =>
    send(
      c,
      await Analytics.overview(range, {
        deals: can(callerOf(c).access, "deals"),
        chats: can(callerOf(c).access, "inbox"),
      })
    )
  )
);

// --- What is in a Discord bot's servers -----------------------------------

const roomIn = (c: Context) => c.req.param("room") ?? "";
router.get(paths.discordTree, async (c) =>
  send(c, await DiscordRooms.tree(idOf(c)))
);
router.post(paths.discordRoom, async (c) =>
  send(c, await DiscordRooms.open(idOf(c), roomIn(c)))
);
router.get(paths.discordThreads, async (c) =>
  send(
    c,
    await DiscordRooms.posts(idOf(c), roomIn(c), c.req.query("before") ?? null)
  )
);
router.post(paths.discordThreads, withBody(discordThreadSchema), async (c) =>
  send(
    c,
    await DiscordRooms.start(
      idOf(c),
      roomIn(c),
      bodyOf(c, discordThreadSchema),
      callerOf(c).id
    ),
    undefined,
    201
  )
);
router.get(paths.discordPeople, async (c) =>
  send(
    c,
    await DiscordRooms.people(
      idOf(c),
      roomIn(c),
      (c.req.query("query") ?? "").trim().slice(0, 32)
    )
  )
);
router.get(
  paths.discordEmoji,
  async (c) =>
    (await DiscordRooms.emoji(idOf(c))) ?? refuse(c, 404, "Not found")
);

// --- Contacts -------------------------------------------------------------

router.get(
  paths.contacts,
  withQuery(contactListQuerySchema, async (c, query) =>
    send(c, await Contacts.list(query))
  )
);
router.post(paths.contacts, withBody(crmCreateContactSchema), async (c) =>
  send(
    c,
    await Contacts.create(bodyOf(c, crmCreateContactSchema)),
    "Contact added",
    201
  )
);
// Before the ones about a single contact, whose paths these would match.
router.get(
  paths.contactsExport,
  withQuery(contactListQuerySchema, async (_c, query) => {
    const name = `contacts-${new Date().toISOString().slice(0, 10)}.csv`;
    return new Response(await ContactImport.exportFile(query), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  })
);
const imported = async (run: ReturnType<typeof ContactImport.importRows>) =>
  Activity.noted(await run, "contacts_imported", ({ added, updated }) => ({
    note: String(added + updated),
  }));
router.post(
  paths.contactsImport,
  withBody(crmImportContactsSchema),
  async (c) =>
    send(
      c,
      await imported(
        ContactImport.importRows(bodyOf(c, crmImportContactsSchema))
      ),
      "Contacts imported"
    )
);
router.post(
  paths.contactsBulk,
  withBody(crmBulkContactsSchema),
  withQuery(contactListQuerySchema, async (c, query) =>
    send(c, await ContactBulk.change(query, bodyOf(c, crmBulkContactsSchema)))
  )
);
// The phone is the owner's, and so are the people in it.
router.get(paths.contactsOnPhone, async (c) =>
  send(c, await ContactImport.phoneBooks())
);
router.post(
  paths.contactsOnPhone,
  withBody(crmPhoneContactsSchema),
  async (c) => {
    const { channelId } = bodyOf(c, crmPhoneContactsSchema);
    return send(
      c,
      await imported(ContactImport.importPhone(channelId)),
      "Contacts imported"
    );
  }
);
router.post(paths.contactChat, withBody(crmContactChatSchema), async (c) => {
  const { channelId } = bodyOf(c, crmContactChatSchema);
  return send(c, await Contacts.openChat(idOf(c), channelId));
});
router.get(paths.contactById, async (c) =>
  send(c, await Contacts.getById(idOf(c)))
);
/** A new picture gets a new address, so this one never changes. */
const picture = (c: Context, bytes: Uint8Array<ArrayBuffer> | null) =>
  bytes
    ? new Response(bytes, {
        headers: {
          "Content-Type": "image/webp",
          "Cache-Control": "private, max-age=31536000, immutable",
        },
      })
    : refuse(c, 404, "No picture");
router.get(paths.contactPicture, async (c) =>
  picture(c, await Pictures.ofContact(idOf(c)))
);
router.get(paths.memberPicture, async (c) =>
  picture(c, await Pictures.ofMember(idOf(c)))
);
router.put(paths.contactById, withBody(crmUpdateContactSchema), async (c) =>
  send(
    c,
    await Contacts.update(idOf(c), bodyOf(c, crmUpdateContactSchema)),
    "Contact saved"
  )
);
router.delete(paths.contactById, async (c) =>
  send(c, await Contacts.remove(idOf(c)), "Contact deleted")
);
router.get(paths.contactCustomer, async (c) =>
  send(c, await CustomerLink.forContact(idOf(c)))
);

// --- Conversations ----------------------------------------------------------

router.get(
  paths.conversations,
  withQuery(conversationListQuerySchema, async (c, query) =>
    send(c, await Conversations.list(query, callerOf(c).id))
  )
);
// Before /:id, or "counts" would be read as an id.
router.get(
  paths.conversationCounts,
  withQuery(conversationCountsQuerySchema, async (c, only) =>
    send(c, await Conversations.counts(callerOf(c).id, only))
  )
);
router.get(paths.conversationById, async (c) =>
  send(c, await Conversations.getById(idOf(c)))
);
router.post(
  paths.conversationMessages,
  withBody(crmSendMessageSchema),
  async (c) =>
    send(
      c,
      await Conversations.sendMessage(
        idOf(c),
        bodyOf(c, crmSendMessageSchema),
        callerOf(c).id
      ),
      "Message sent",
      201
    )
);
router.patch(
  paths.conversationStatus,
  withBody(crmUpdateConversationStatusSchema),
  async (c) =>
    send(
      c,
      await Conversations.updateStatus(
        idOf(c),
        bodyOf(c, crmUpdateConversationStatusSchema)
      ),
      "Conversation updated"
    )
);
router.post(paths.conversationRead, async (c) =>
  send(c, await Conversations.markRead(idOf(c)), "Marked as read")
);
router.post(paths.conversationReset, async (c) =>
  send(c, await Conversations.reset(idOf(c)), "Conversation cleared")
);
router.post(paths.conversationDraft, withBody(crmDraftSchema), async (c) =>
  send(c, await AiDraft.draft(idOf(c), bodyOf(c, crmDraftSchema)))
);
router.patch(
  paths.conversationMessage,
  withBody(crmEditMessageSchema),
  async (c) => {
    const { content } = bodyOf(c, crmEditMessageSchema);
    const messageId = c.req.param("messageId");
    return send(
      c,
      await Conversations.editMessage(idOf(c), messageId, content)
    );
  }
);
router.delete(paths.conversationMessage, async (c) =>
  send(c, await Conversations.deleteMessage(idOf(c), c.req.param("messageId")))
);
router.post(paths.conversationTyping, async (c) =>
  send(c, await Conversations.typing(idOf(c)))
);
router.post(paths.places, withBody(placeLinkSchema), async (c) =>
  send(c, await Places.find(bodyOf(c, placeLinkSchema).link))
);
router.post(paths.messageReactions, withBody(crmReactionSchema), async (c) =>
  send(
    c,
    await Conversations.react(
      idOf(c),
      c.req.param("messageId"),
      bodyOf(c, crmReactionSchema).emoji
    ),
    "Reaction sent"
  )
);
router.post(paths.messageCorrection, withBody(crmCorrectionSchema), async (c) =>
  send(
    c,
    await AiDraft.correct(
      idOf(c),
      c.req.param("messageId"),
      bodyOf(c, crmCorrectionSchema),
      callerOf(c).id
    ),
    "Saved to the knowledge base",
    201
  )
);

/**
 * What a browser may open by itself. Anything else a customer sent, a page or a
 * drawing with a script in it, is only ever saved: here it would run as us.
 */
const OPENS =
  /^(image\/(jpeg|png|webp|gif)|audio\/[\w.+-]+|video\/[\w.+-]+|application\/pdf)$/;

/** Writes a voice message out, or says what was written before. */
router.post(paths.messageTranscript, async (c) =>
  send(c, await VoiceNotes.read(idOf(c)))
);

/** Looks at a file nobody looked at yet, before someone opens it. */
router.post(paths.messageScan, async (c) => send(c, await Files.look(idOf(c))));

router.get(paths.checks, async (c) => send(c, await Files.settings()));
router.put(paths.checks, withBody(changeChecksSchema), async (c) =>
  send(c, await Files.change(bodyOf(c, changeChecksSchema)), "Saved")
);

router.get(paths.detectors, async (c) => send(c, await Detectors.list()));
router.put(paths.detectorById, withBody(changeDetectorSchema), async (c) =>
  send(
    c,
    await Detectors.change(idOf(c), bodyOf(c, changeDetectorSchema)),
    "Saved"
  )
);
router.post(paths.links, withBody(lookAtLinksSchema), async (c) =>
  send(c, await Detectors.lookAt(bodyOf(c, lookAtLinksSchema).links))
);

/** Streams a received attachment; the browser loads it like any image. */
router.get(paths.messageMedia, async (c) => {
  const result = await Files.open(idOf(c));
  if (!result.ok) return send(c, result);
  const { body, mimeType, size, filename } = result.data;
  const type = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  const opens = OPENS.test(type);
  const name = filename
    ? `; filename*=UTF-8''${encodeURIComponent(filename)}`
    : "";
  return new Response(body, {
    headers: {
      "Content-Type": opens ? type : "application/octet-stream",
      "Content-Disposition": `${opens ? "inline" : "attachment"}${name}`,
      // The bytes never change, but they are a customer's: no shared caches.
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      ...(size === null ? {} : { "Content-Length": String(size) }),
    },
  });
});

/** For a frame that runs nothing: what is in it came from anywhere. */
router.get(paths.messageOriginal, async (c) =>
  send(c, await Conversations.original(idOf(c)))
);

// --- What agents reply with -------------------------------------------------

router.post(paths.uploads, withBody(crmUploadSchema), (c) =>
  send(c, Uploads.create(bodyOf(c, crmUploadSchema)))
);

/**
 * The bytes of a file kept on this server. Past the limit on bodies (server.ts),
 * so it is held to the size it was announced with.
 */
router.put(paths.file, async (c) => {
  const body = c.req.raw.body;
  const isKept = body && (await Storage.take(fileKey(c), body));
  return isKept
    ? send(c, ok(null), "Saved", 201)
    : refuse(c, 422, "The file could not be saved. Attach it again.");
});
router.get(paths.file, (c) => {
  const file = Storage.onDisk(fileKey(c));
  return file ? serveFile(c, file) : refuse(c, 404, "File not found");
});

router.get(
  paths.snippets,
  withQuery(snippetListQuerySchema, async (c, query) =>
    send(c, await Snippets.list(query))
  )
);
router.post(paths.snippets, withBody(crmSaveSnippetSchema), async (c) =>
  send(
    c,
    await Snippets.create(bodyOf(c, crmSaveSnippetSchema), callerOf(c).id),
    "Snippet added",
    201
  )
);
router.put(paths.snippetById, withBody(crmSaveSnippetSchema), async (c) =>
  send(
    c,
    await Snippets.update(idOf(c), bodyOf(c, crmSaveSnippetSchema)),
    "Snippet saved"
  )
);
router.delete(paths.snippetById, async (c) =>
  send(c, await Snippets.remove(idOf(c)), "Snippet deleted")
);

router.get(paths.variables, async (c) => send(c, await Variables.list()));
router.put(paths.variables, withBody(ownVariablesSchema), async (c) =>
  send(c, await Variables.save(bodyOf(c, ownVariablesSchema)), "Saved")
);

export default router;
