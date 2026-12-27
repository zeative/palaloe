import type { TSource } from "../message";
import type { TChannel } from "../person";

export type TItem =
  | {
      by: "them" | "ai" | "team";
      text: string;
      time: string;
      source?: TSource;
      quote?: { who: string; text: string };
      /** Shown in place of the text: a voice message or a place. */
      as?: "voice" | "place";
    }
  | { by: "subject"; text: string }
  /** The AI stopped, and says why. */
  | { by: "handover"; text: string }
  /** Someone on the team picked it up. */
  | { by: "taken"; text: string };

export type TOrder = {
  number: string;
  status: string;
  item: string;
  total: string;
};

export type TChat = {
  id: string;
  name: string;
  handle: string;
  channel: TChannel;
  time: string;
  /** Who has it when it is opened. */
  handler: "ai" | "nobody" | "mine" | "ended";
  unread?: number;
  stage: string;
  tags: string[];
  orders?: TOrder[];
  /** Why nobody can answer from here. */
  closed?: string;
  items: TItem[];
  /** How many of them are there before anything plays. */
  start: number;
};

/** A made-up shop that sells linen shirts. */
export const CHATS: TChat[] = [
  {
    id: "raka",
    name: "Raka Pradana",
    handle: "@raka.prdn",
    channel: "instagram",
    time: "now",
    handler: "ai",
    stage: "New lead",
    tags: [],
    start: 1,
    items: [
      {
        by: "them",
        time: "10:21",
        text: "How long is shipping to Makassar?",
      },
      {
        by: "ai",
        time: "10:21",
        text: "Hi Raka. To Makassar it takes 4 to 6 days. Orders paid before 2 pm ship the same day.",
        source: { kind: "faq", title: "How long does delivery take?" },
      },
      { by: "them", time: "10:22", text: "Nice. And if the size is wrong?" },
      {
        by: "ai",
        time: "10:22",
        text: "You can swap it within 7 days, unworn and with its tags.",
        source: { kind: "document", title: "Exchanges and returns" },
      },
      { by: "them", time: "10:23", text: "Perfect, ordering now" },
    ],
  },
  {
    id: "sari",
    name: "Sari Wulandari",
    handle: "+1 202 555 0101",
    channel: "whatsapp",
    time: "2m",
    handler: "ai",
    unread: 2,
    stage: "Customer",
    tags: ["repeat buyer"],
    orders: [
      {
        number: "INV-2412",
        status: "Delivered",
        item: "Linen shirt, navy, M",
        total: "Rp 289.000",
      },
      {
        number: "INV-2288",
        status: "Completed",
        item: "Linen dress, sand, S",
        total: "Rp 453.000",
      },
    ],
    start: 2,
    items: [
      { by: "them", time: "10:24", text: "Hi, my order arrived today" },
      {
        by: "them",
        time: "10:24",
        text: "but I got the navy one, I ordered olive 😕",
      },
      {
        by: "ai",
        time: "10:24",
        text: "I'm sorry about that, Sari. Wrong items are swapped at our cost. I'm passing you to our team so they can arrange it.",
        source: { kind: "document", title: "Exchanges and returns" },
      },
      {
        by: "handover",
        text: "The customer received the wrong colour and wants an exchange",
      },
      { by: "them", time: "10:25", text: "I need it before Saturday" },
      { by: "taken", text: "You took over" },
      {
        by: "team",
        time: "10:26",
        text: "Hi Sari, Maya here. The olive one leaves with a courier today, so you have it tomorrow.",
      },
      { by: "them", time: "10:27", text: "Thank you so much 🙏" },
    ],
  },
  {
    id: "nadia",
    name: "Nadia Kusuma",
    handle: "@nadia.k",
    channel: "tiktok",
    time: "6m",
    handler: "ai",
    stage: "New lead",
    tags: ["linen"],
    start: 1,
    items: [
      {
        by: "team",
        time: "10:16",
        text: "Hi Nadia. The olive linen shirt is Rp 289.000, in S to XL. Which size are you?",
        quote: { who: "Nadia commented on your video", text: "price?" },
      },
      { by: "them", time: "10:18", text: "165 cm and 58 kg, is that an M?" },
      {
        by: "ai",
        time: "10:18",
        text: "It is. Take an L if you like it loose.",
        source: { kind: "document", title: "Size guide" },
      },
      { by: "them", time: "10:19", text: "M it is, sending the order now" },
    ],
  },
  {
    id: "dewi",
    name: "dewi_lestari88",
    handle: "dewi_lestari88",
    channel: "shopee",
    time: "22m",
    handler: "nobody",
    unread: 1,
    stage: "New lead",
    tags: [],
    closed: "Shopee chats are answered in Seller Centre.",
    start: 1,
    items: [
      {
        by: "them",
        time: "10:02",
        text: "Is the linen shirt true to size? I'm usually an M",
      },
    ],
  },
  {
    id: "hendra",
    name: "Hendra Wijaya",
    handle: "hendra@tokowijaya.example",
    channel: "email",
    time: "09:48",
    handler: "ai",
    stage: "Wholesale",
    tags: ["wholesale"],
    start: 2,
    items: [
      { by: "subject", text: "Price list for our two stores" },
      {
        by: "them",
        time: "09:41",
        text: "Good morning, we would like 60 shirts for our stores in Medan. What are your terms, and how long does production take?",
      },
      {
        by: "ai",
        time: "09:42",
        text: "Good morning Hendra, we make wholesale orders from 20 pieces, in mixed sizes and colours. Half is due when you order, half before it ships. Production takes 14 days.",
        source: { kind: "document", title: "Wholesale terms" },
      },
      { by: "them", time: "09:48", text: "That works for us." },
    ],
  },
  {
    id: "andi",
    name: "Andi Saputra",
    handle: "+1 202 555 0102",
    channel: "whatsapp-qr",
    time: "09:25",
    handler: "mine",
    stage: "Paid",
    tags: ["pick-up"],
    orders: [
      {
        number: "INV-2419",
        status: "Ready",
        item: "Linen shirt, olive, L",
        total: "Rp 289.000",
      },
    ],
    start: 1,
    items: [
      { by: "them", time: "09:21", text: "0:07", as: "voice" },
      {
        by: "team",
        time: "09:23",
        text: "Of course, your brother can pick it up. He only needs the order number.",
      },
      {
        by: "team",
        time: "09:23",
        text: "Senja store|Jl. Riau 41, Bandung",
        as: "place",
      },
      { by: "them", time: "09:25", text: "👍" },
    ],
  },
  {
    id: "fajar",
    name: "Fajar Nugroho",
    handle: "fajar.n",
    channel: "tiktok-shop",
    time: "08:55",
    handler: "ai",
    stage: "New lead",
    tags: [],
    start: 1,
    items: [
      { by: "them", time: "08:53", text: "Do you restock the white one?" },
      {
        by: "ai",
        time: "08:53",
        text: "It is back next Tuesday, in every size.",
        source: { kind: "faq", title: "When is the white shirt back?" },
      },
      { by: "them", time: "08:55", text: "I'll wait then, thanks" },
    ],
  },
];

/** What plays by itself: an answer with its source, then a person taking over. */
export const TOUR = ["raka", "sari"];
