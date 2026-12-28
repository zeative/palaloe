import {
  openAddTaskSchema,
  openChangeChatSchema,
  openChangeContactSchema,
  openChangeDealSchema,
  openChangeTaskSchema,
  openChatSchema,
  openChatsQuerySchema,
  openContactSchema,
  openContactsQuerySchema,
  openDealSchema,
  openDealsQuerySchema,
  openListOf,
  openMeSchema,
  openMessageSchema,
  openMessagesQuerySchema,
  openNoteSchema,
  openOptionsSchema,
  openSaveContactSchema,
  openSaveContactsSchema,
  openSaveDealSchema,
  openSavedContactsSchema,
  openSendSchema,
  openTaskSchema,
  openTasksQuerySchema,
  type TApiFeature,
  type TLevel,
} from "@palaloe/contracts";
import { z } from "zod";
import { ok, type Result } from "$lib/result";
import * as Contacts from "$modules/crm/contact.service";
import * as Deals from "$modules/crm/deals.service";
import * as Notes from "$modules/crm/notes.service";
import * as Tasks from "$modules/crm/tasks.service";
import type { TKeyCaller } from "$modules/developers/keys.service";
import { VERSION } from "$modules/updates/service";
import * as Chats from "./chats";
import * as OpenContacts from "./contacts";
import * as OpenDeals from "./deals";
import { options } from "./options";

/**
 * Everything the open API can do, declared once: the router answers by it and the
 * OpenAPI file is made from it, so neither says anything the other does not.
 */

type TInput<Q, B> = { id: string; query: Q; body: B; key: TKeyCaller };
export type TEndpoint = {
  method: "get" | "post" | "patch" | "delete";
  path: string;
  group: string;
  about: string;
  /** What the key has to have; null: any key. */
  needs: readonly [TApiFeature, Exclude<TLevel, "none">] | null;
  query?: z.ZodType;
  body?: z.ZodType;
  /** What a good answer is; null: nothing in it. */
  answers: z.ZodType | null;
  /** It may make something new, which is answered with 201. */
  makes?: "always" | "sometimes";
  run: (input: TInput<never, never>) => Promise<Result<unknown>>;
  /** Out of what `run` found: the answer, and whether it is new. */
  tell?: (data: never) => { data: unknown; isNew: boolean };
};

/** So that each `run` knows what its own query and body are. */
const one = <
  Q extends z.ZodType = z.ZodUndefined,
  B extends z.ZodType = z.ZodUndefined,
  T = unknown,
>(
  endpoint: Omit<TEndpoint, "query" | "body" | "run" | "tell"> & {
    query?: Q;
    body?: B;
    run: (input: TInput<z.output<Q>, z.output<B>>) => Promise<Result<T>>;
    tell?: (data: T) => { data: unknown; isNew: boolean };
  }
) => endpoint as unknown as TEndpoint;

export const ENDPOINTS: readonly TEndpoint[] = [
  one({
    method: "get",
    path: "/me",
    group: "Start here",
    about: "Which key this is and what it may do",
    needs: null,
    answers: openMeSchema,
    run: async ({ key }) =>
      ok({ name: key.name, access: key.access, version: VERSION }),
  }),
  one({
    method: "get",
    path: "/options",
    group: "Start here",
    about:
      "The names to use elsewhere: stages, tags, fields, the team, the accounts",
    needs: null,
    answers: openOptionsSchema,
    run: options,
  }),

  one({
    method: "get",
    path: "/contacts",
    group: "Contacts",
    about: "Contacts, in the order they came. Find one by phone, email or ID",
    needs: ["contacts", "view"],
    query: openContactsQuerySchema,
    answers: openListOf(openContactSchema),
    run: ({ query }) => OpenContacts.list(query),
  }),
  one({
    method: "post",
    path: "/contacts",
    group: "Contacts",
    about:
      "Saves a contact: whoever has this externalId, phone, Instagram or email is changed, and someone new is added",
    needs: ["contacts", "edit"],
    body: openSaveContactSchema,
    answers: openContactSchema,
    makes: "sometimes",
    run: ({ body }) => OpenContacts.save(body),
    tell: ({ contact, isNew }) => ({ data: contact, isNew }),
  }),
  one({
    method: "post",
    path: "/contacts/batch",
    group: "Contacts",
    about:
      "Saves up to 200 contacts, each as above. For keeping a list in step",
    needs: ["contacts", "edit"],
    body: openSaveContactsSchema,
    answers: openSavedContactsSchema,
    run: ({ body }) => OpenContacts.saveAll(body),
  }),
  one({
    method: "get",
    path: "/contacts/{id}",
    group: "Contacts",
    about: "One contact",
    needs: ["contacts", "view"],
    answers: openContactSchema,
    run: ({ id }) => OpenContacts.get(id),
  }),
  one({
    method: "patch",
    path: "/contacts/{id}",
    group: "Contacts",
    about: "Changes a contact. What is left out stays, null empties it",
    needs: ["contacts", "edit"],
    body: openChangeContactSchema,
    answers: openContactSchema,
    run: ({ id, body }) => OpenContacts.change(id, body),
  }),
  one({
    method: "delete",
    path: "/contacts/{id}",
    group: "Contacts",
    about: "Deletes a contact, with their chats, notes and tasks",
    needs: ["contacts", "edit"],
    answers: null,
    run: async ({ id }) => {
      const found = await OpenContacts.get(id);
      return found.ok ? Contacts.remove(id) : found;
    },
  }),
  one({
    method: "post",
    path: "/contacts/{id}/notes",
    group: "Contacts",
    about: "Writes a note on their page",
    needs: ["contacts", "edit"],
    body: openNoteSchema,
    answers: z.object({ id: z.string() }),
    makes: "always",
    run: async ({ id, body, key }) => {
      const text = `${body.text}\n\n${key.name}`;
      const note = await Notes.add("contact", id, { text, files: [] }, null);
      return note.ok ? ok({ id: note.data.id }) : note;
    },
  }),

  one({
    method: "get",
    path: "/deals",
    group: "Deals",
    about: "Deals, in the order they were made",
    needs: ["deals", "view"],
    query: openDealsQuerySchema,
    answers: openListOf(openDealSchema),
    run: ({ query }) => OpenDeals.list(query),
  }),
  one({
    method: "post",
    path: "/deals",
    group: "Deals",
    about: "Adds a deal. With an externalId that is known, that one is changed",
    needs: ["deals", "edit"],
    body: openSaveDealSchema,
    answers: openDealSchema,
    makes: "sometimes",
    run: ({ body }) => OpenDeals.save(body),
    tell: ({ deal, isNew }) => ({ data: deal, isNew }),
  }),
  one({
    method: "get",
    path: "/deals/{id}",
    group: "Deals",
    about: "One deal",
    needs: ["deals", "view"],
    answers: openDealSchema,
    run: ({ id }) => OpenDeals.get(id),
  }),
  one({
    method: "patch",
    path: "/deals/{id}",
    group: "Deals",
    about: "Changes a deal: moves it on, or says that it is won or lost",
    needs: ["deals", "edit"],
    body: openChangeDealSchema,
    answers: openDealSchema,
    run: ({ id, body }) => OpenDeals.change(id, body),
  }),
  one({
    method: "delete",
    path: "/deals/{id}",
    group: "Deals",
    about: "Deletes a deal",
    needs: ["deals", "edit"],
    answers: null,
    run: ({ id }) => Deals.remove(id),
  }),

  one({
    method: "get",
    path: "/tasks",
    group: "Tasks",
    about: "Tasks, in the order they were made",
    needs: ["tasks", "view"],
    query: openTasksQuerySchema,
    answers: openListOf(openTaskSchema),
    run: ({ query }) => OpenDeals.listTasks(query),
  }),
  one({
    method: "post",
    path: "/tasks",
    group: "Tasks",
    about: "Adds a task. Whoever has it is reminded when it is due",
    needs: ["tasks", "edit"],
    body: openAddTaskSchema,
    answers: openTaskSchema,
    makes: "always",
    run: ({ body }) => OpenDeals.addTask(body),
  }),
  one({
    method: "patch",
    path: "/tasks/{id}",
    group: "Tasks",
    about: "Changes a task, or ticks it off with isDone",
    needs: ["tasks", "edit"],
    body: openChangeTaskSchema,
    answers: openTaskSchema,
    run: ({ id, body }) => OpenDeals.changeTask(id, body),
  }),
  one({
    method: "delete",
    path: "/tasks/{id}",
    group: "Tasks",
    about: "Deletes a task",
    needs: ["tasks", "edit"],
    answers: null,
    run: ({ id }) => Tasks.remove(id),
  }),

  one({
    method: "get",
    path: "/chats",
    group: "Chats",
    about: "Chats, in the order they began",
    needs: ["inbox", "view"],
    query: openChatsQuerySchema,
    answers: openListOf(openChatSchema),
    run: ({ query }) => Chats.list(query),
  }),
  one({
    method: "get",
    path: "/chats/{id}",
    group: "Chats",
    about: "One chat",
    needs: ["inbox", "view"],
    answers: openChatSchema,
    run: ({ id }) => Chats.get(id),
  }),
  one({
    method: "patch",
    path: "/chats/{id}",
    group: "Chats",
    about: "Gives a chat to the AI, the team or someone on it, or ends it",
    needs: ["inbox", "edit"],
    body: openChangeChatSchema,
    answers: openChatSchema,
    run: ({ id, body }) => Chats.change(id, body),
  }),
  one({
    method: "get",
    path: "/chats/{id}/messages",
    group: "Chats",
    about: "What was written there, the newest first",
    needs: ["inbox", "view"],
    query: openMessagesQuerySchema,
    answers: openListOf(openMessageSchema),
    run: ({ id, query }) => Chats.messages(id, query),
  }),
  one({
    method: "post",
    path: "/messages",
    group: "Chats",
    about: "Writes to a customer: a text, or an approved WhatsApp template",
    needs: ["inbox", "edit"],
    body: openSendSchema,
    answers: openMessageSchema,
    makes: "always",
    run: ({ body }) => Chats.send(body),
  }),
];
