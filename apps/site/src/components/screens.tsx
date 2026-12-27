import { existsSync } from "node:fs";
import path from "node:path";
import { Inside, type TView } from "./inside";
import { Shot } from "./shot";

/** Each is a shot in scripts/shots.mjs. One that was not taken is left out. */
const VIEWS = (
  [
    {
      id: "dashboard",
      name: "Dashboard",
      line: "What came in, who answered, and who is still waiting.",
      alt: "The dashboard: a week of messages as a wave, with customers above the line and the AI and the team below it",
    },
    {
      id: "deals",
      name: "Deals",
      line: "Every sale on its way, stage by stage.",
      alt: "A board of deals in four stages, each with whom it is with, its amount and what comes next",
    },
    {
      id: "contact",
      name: "A customer",
      line: "Chats, notes, tasks and deals in one line of time.",
      alt: "The page of one contact: notes, chats and deals by day, and what is known of them beside it",
    },
    {
      id: "tasks",
      name: "Tasks",
      line: "What to do, for whom, and by when.",
      alt: "Tasks under the day they are due",
    },
    {
      id: "orders",
      name: "Orders",
      line: "Your own store's orders, beside the chat.",
      alt: "A WhatsApp chat with the customer's two orders in the panel beside it",
    },
    {
      id: "phone",
      name: "On a phone",
      line: "Under your thumb, with nothing to install.",
      alt: "Palaloe on a phone: the inbox, a chat, and a contact opened from the bottom of the screen",
    },
    {
      id: "contacts",
      name: "Contacts",
      line: "Stages and tags of your own. In from a file, and out again.",
      alt: "The list of contacts, with their stage, channel and tags",
    },
    {
      id: "automations",
      name: "Automations",
      line: "Every one reads as a sentence: when, if, then.",
      alt: "The automations, each with what starts it, its conditions and what it does",
    },
    {
      id: "campaigns",
      name: "Campaigns",
      line: "One dot for every person: read, delivered or failed.",
      alt: "Three campaigns, each drawn as one dot for every person it went to",
    },
    {
      id: "templates",
      name: "Templates",
      line: "Written here, approved by Meta.",
      alt: "Four WhatsApp templates, drawn as the messages customers get",
    },
    {
      id: "knowledge",
      name: "Knowledge",
      line: "Questions and answers, the way a customer would ask them.",
      alt: "The knowledge base: questions on the left and their answers on the right, like a chat",
    },
    {
      id: "snippets",
      name: "Snippets",
      line: "Type a slash and a word, send a paragraph.",
      alt: "Snippets: a short word on the left, and the text that comes out of it on the right",
    },
  ] satisfies (TView & { alt: string })[]
).filter(({ id }) =>
  existsSync(path.join(process.cwd(), `public/shots/${id}-light.avif`)),
);

export function Screens() {
  return (
    <section id="inside" className="wrap pt-28 md:pt-44">
      <h2 className="type-section">Take a look inside</h2>
      <Inside views={VIEWS.map(({ id, name, line }) => ({ id, name, line }))}>
        {VIEWS.map(({ id, alt }) => (
          <Shot key={id} name={id} alt={alt} />
        ))}
      </Inside>
      <p className="text-muted-foreground mt-4 text-sm">
        The app itself, with sample data.
      </p>
    </section>
  );
}
