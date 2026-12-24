import {
  apiPaths,
  crmCorrectionSchema,
  crmCreateContactSchema,
  crmDraftSchema,
  crmReactionSchema,
  crmSaveSnippetSchema,
  crmSendMessageSchema,
  crmUpdateContactSchema,
  crmUpdateConversationStatusSchema,
  crmUploadSchema,
} from "@palaloe/contracts";
import { Hono } from "hono";
import { callerOf } from "$lib/access";
import { bodyOf, idOf, send, withBody, withQuery } from "$lib/http";
import * as AiDraft from "./ai-draft.service";
import * as Analytics from "./analytics.service";
import * as Channels from "./channel.service";
import * as Contacts from "./contact.service";
import * as Conversations from "./conversation.service";
import {
  analyticsQuerySchema,
  contactListQuerySchema,
  conversationCountsQuerySchema,
  conversationListQuerySchema,
  snippetListQuerySchema,
} from "./crm.validation";
import * as CustomerLink from "./customer-link.service";
import * as Snippets from "./snippet.service";
import * as Uploads from "./upload.service";

/** Chats, the people in them, and what agents reply with. */

const paths = apiPaths.crm;
const router = new Hono();

router.get(paths.channels, async (c) => send(c, await Channels.list()));
router.get(
  paths.analyticsOverview,
  withQuery(analyticsQuerySchema, async (c, { range }) =>
    send(c, await Analytics.overview(range))
  )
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
router.get(paths.contactById, async (c) =>
  send(c, await Contacts.getById(idOf(c)))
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
  withQuery(conversationCountsQuerySchema, async (c, { platform }) =>
    send(c, await Conversations.counts(callerOf(c).id, platform))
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

/** Streams a received attachment; the browser loads it like any image. */
router.get(paths.messageMedia, async (c) => {
  const result = await Conversations.media(idOf(c));
  if (!result.ok) return send(c, result);
  const { body, mimeType, size, filename } = result.data;
  return new Response(body, {
    headers: {
      "Content-Type": mimeType,
      // The bytes never change, but they are a customer's: no shared caches.
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      ...(size === null ? {} : { "Content-Length": String(size) }),
      ...(filename
        ? {
            "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(filename)}`,
          }
        : {}),
    },
  });
});

// --- What agents reply with -------------------------------------------------

router.post(paths.uploads, withBody(crmUploadSchema), (c) =>
  send(c, Uploads.create(bodyOf(c, crmUploadSchema)))
);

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

export default router;
