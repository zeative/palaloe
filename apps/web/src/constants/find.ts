import type { TFeature, TLevel } from "@palaloe/contracts";
import {
  CHANNEL_AREAS,
  INBOX_AREA,
  SETTINGS_AREA,
  type TNavItem,
  WORKSPACE_AREAS,
  isOpen,
} from "@/app/(protected)/_constants/nav";
import { englishFor, inWords, t } from "@/i18n";

/**
 * Everything there is a page or a setting for, by every name someone may guess it
 * by, in every language of the app at once: people type what comes to mind. A part of a
 * page is the `id` of its `Section`. A new setting gets a line here, with the words people
 * would look for.
 */

export type TFound = {
  title: string;
  /** What it is part of: "AI · Calls". */
  where: string;
  url: string;
  icon: string;
  feature?: TFeature;
  level?: TLevel;
  /** Everything it is looked for by, in small letters. */
  words: string;
};

type TPart = readonly [id: string, title: string, words: string];

const PAGES = inWords(
  (): Record<string, { words: string; parts?: readonly TPart[] }> => ({
    "/inbox": { words: "chat chats message messages pesan masuk obrolan" },
    "/contacts": {
      words: "customer customers people pelanggan kontak import export csv",
    },
    "/companies": {
      words:
        "company organisation organization business account perusahaan toko",
    },
    "/deals": {
      words:
        "deal sale sales pipeline board opportunity lead penjualan prospek kanban",
    },
    "/tasks": {
      words:
        "task todo to-do reminder follow up due tugas pengingat ingatkan jadwal",
    },
    "/deal-stages": {
      words: "deal pipeline board penjualan",
      parts: [
        [
          "deal-stages",
          t("Deal stages"),
          "pipeline column kanban step tahap kolom penjualan",
        ],
        ["currency", t("Currency"), "money rupiah dollar idr usd mata uang"],
      ],
    },
    "/fields": {
      words: "custom field column property data isian kolom sendiri",
      parts: [
        ["contact-fields", t("Contact fields"), "custom column kolom kontak"],
        [
          "company-fields",
          t("Company fields"),
          "custom column kolom perusahaan",
        ],
        ["deal-fields", t("Deal fields"), "custom column kolom deal"],
      ],
    },
    "/automations": {
      words:
        "automation flow rule keyword trigger bot otomatis alur kata kunci",
    },
    "/dashboard": { words: "report statistics numbers laporan statistik" },
    "/ai-agents": {
      words:
        "agent persona prompt instruction personality bot tone language split messages topic asisten gaya bahasa pecah pisah pesan",
    },
    "/knowledgebase/documents": {
      words:
        "document knowledge upload file pdf website web page address url link docs dokumen pengetahuan halaman situs dokumentasi",
    },
    "/knowledgebase/faqs": {
      words: "faq question answer knowledge pertanyaan jawaban tanya",
    },
    "/ai-chats": {
      words: "ai chat answer reply jawab balas",
      parts: [
        [
          "answers-on",
          t("Where the AI answers"),
          "turn on off channel account whatsapp instagram discord agent group groups grup nyalain matikan aktif silent private who tag call word prefix siapa pribadi panggil",
        ],
        [
          "knowledge",
          t("Knowledge search"),
          "embedding embeddings vector rag passages cari pencarian dokumen model",
        ],
        [
          "replies",
          t("Length, memory, starting over"),
          "tokens long short memory remember temperature creativity reset rst command panjang pendek kreatif ingat ingatan ulang perintah",
        ],
        [
          "limits",
          t("Most replies"),
          "limit cost bill spend hour day abuse spam batas maksimal biaya tagihan boros jam hari",
        ],
        [
          "team",
          t("Your team's numbers"),
          "admin owner founder number vip unlimited tim nomor bebas",
        ],
        [
          "reply-check",
          t("Reply check"),
          "compliance approve moderation filter forbidden before sending guard periksa saring larangan patuh",
        ],
      ],
    },
    "/ai-tools": {
      words: "tool function action skill kemampuan alat fitur",
      parts: [
        [
          "own-tools",
          t("Your own tools"),
          "custom logic function n8n http service lookup membership integration integrasi logika sendiri",
        ],
        [
          "mcp-servers",
          t("MCP servers"),
          "mcp model context protocol server tools connector plugin sambungkan hubungkan",
        ],
        [
          "tools",
          t("What the AI can do"),
          "order product stock hand over deal reminder pesanan produk stok",
        ],
      ],
    },
    "/ai-calls": {
      words: "phone call telepon telpon nelpon angkat",
      parts: [
        [
          "picks-up",
          t("Who picks up calls"),
          "answer phone team ai nobody angkat telepon siapa",
        ],
        [
          "voice",
          t("Voice"),
          "sound speech tts speed tone stability elevenlabs cartesia deepgram inworld suara bicara cepat",
        ],
        [
          "conversation",
          t("How the AI talks"),
          "delay slow wait latency language first words greeting hears transcribe stt lama lambat bahasa sapaan jeda lemot interrupt stop cut off noise berhenti potong putus",
        ],
      ],
    },
    "/ai-models": {
      words:
        "model provider gpt claude gemini openai anthropic qwen deepseek mistral groq grok openrouter ollama ganti",
      parts: [
        [
          "keys",
          t("API keys"),
          "api key token secret provider connect openai claude gemini kunci sambung",
        ],
        [
          "voices",
          t("Voice providers"),
          "api key elevenlabs cartesia deepgram inworld kunci suara",
        ],
      ],
    },
    "/snippets": {
      words: "snippet quick reply shortcut template balasan cepat singkatan",
    },
    "/accounts": {
      words:
        "connection connect account channel number whatsapp instagram tiktok discord bot server shopee tokopedia email gmail store meta qr sambungkan hubungkan akun nomor toko",
    },
    "/labels": {
      words: "label",
      parts: [
        ["stages", t("Stages"), "stage pipeline status funnel tahap"],
        ["tags", t("Tags"), "tag label warna"],
      ],
    },
    "/get-started": { words: "setup guide start panduan mulai" },
    "/team": {
      words: "team member invite user agent people tim anggota undang orang",
    },
    "/roles": { words: "role permission access admin peran izin akses hak" },
    "/activity": { words: "log audit history who riwayat catatan siapa" },
    "/appearance": {
      words: "look theme brand tampilan tema",
      parts: [
        [
          "logo",
          t("Logo and tab icon"),
          "picture favicon icon gambar ikon tab",
        ],
        ["name", t("Name of the app"), "brand title nama merek"],
        ["accent", t("Colour"), "color accent warna"],
        ["mood", t("Mood"), "background ground warm cool latar suasana"],
        ["corners", t("Corners"), "round radius sudut"],
        ["starts-in", t("Dark or light"), "dark light mode gelap terang"],
        [
          "language",
          t("Language of the app"),
          "language default english indonesian bahasa indonesia inggris bawaan",
        ],
        [
          "link",
          t("Shared link"),
          "og image preview title description whatsapp share gambar tautan judul deskripsi bagikan",
        ],
        [
          "sign-in",
          t("Sign-in page picture"),
          "login background gambar latar masuk",
        ],
        ["github", t("GitHub links"), "star source hide tombol sembunyikan"],
      ],
    },
    "/domain": { words: "address url https ssl domain alamat" },
    "/security": {
      words:
        "malware virus scam phishing link file safe keamanan penipuan aman bahaya",
      parts: [
        [
          "files",
          t("Malware detection"),
          "antivirus clamav circl virustotal hash scanner malware file berkas dokumen",
        ],
        [
          "links",
          t("Scam links"),
          "google web risk safe browsing cloudflare phishtank phishdestroy blocklist short bit.ly detector tautan",
        ],
      ],
    },
    "/updates": { words: "version upgrade new changelog versi perbarui baru" },
    "/api-keys": {
      words:
        "keys token rest openapi developer integration sync import erp zapier make integrasi sinkron pengembang",
    },
    "/webhooks": {
      words:
        "webhook event callback notify developer integration n8n zapier make integrasi kejadian kabar",
      parts: [
        [
          "signing",
          t("Signing key"),
          "signature secret verify hmac whsec tanda tangan rahasia",
        ],
      ],
    },
    "/connected-apps": {
      words:
        "mcp claude chatgpt cursor copilot gemini ai app connector plugin assistant sambungkan hubungkan asisten luar",
      parts: [
        ["address", t("MCP address"), "url link server alamat tautan"],
        ["apps", t("Connected AI apps"), "disconnect revoke putus cabut akses"],
      ],
    },
    "/profile": {
      words: "name email me account nama akun saya",
      parts: [
        [
          "your-language",
          t("Your language"),
          "language english indonesian bahasa indonesia inggris ganti ubah translate terjemahan",
        ],
      ],
    },
    "/profile/sign-in": {
      words: "login log in security masuk",
      parts: [
        ["password", t("Password"), "change sandi ganti"],
        [
          "passkeys",
          t("Passkeys"),
          "passkey fingerprint face sidik jari wajah",
        ],
        ["two-step", t("Two-step"), "2fa otp code authenticator kode"],
        [
          "devices",
          t("Signed in on"),
          "device session sign out perangkat keluar",
        ],
      ],
    },
    "/profile/notifications": {
      words:
        "notification sound banner ring volume alert mute notifikasi suara bunyi getar",
    },
  }),
);

const entry = (
  { url, title, icon, feature, level }: TNavItem,
  where: string,
): TFound[] => {
  const { words = "", parts = [] } = PAGES()[url] ?? {};
  const page = { url, icon, feature, level };
  return [
    { ...page, title, where, words: `${words} ${englishFor(title).join(" ")}` },
    ...parts.map(([id, name, more]) => ({
      ...page,
      url: `${url}#${id}`,
      title: name,
      where: where && where !== title ? `${where} · ${title}` : title,
      words: `${more} ${englishFor(name).join(" ")}`,
    })),
  ];
};

const ALL = inWords((): TFound[] => [
  ...entry(INBOX_AREA().items[0], ""),
  ...[...WORKSPACE_AREAS(), SETTINGS_AREA()].flatMap((area) =>
    area.items.flatMap((item) =>
      entry(item, area.items.length > 1 ? area.title : ""),
    ),
  ),
  // A channel's own pages, by its name; the inbox of one is not a setting.
  ...CHANNEL_AREAS().flatMap((area) =>
    area.items.slice(1).flatMap((item) => entry(item, area.title)),
  ),
]);

/** Shown before anything is typed. */
const COMMON = [
  "/accounts",
  "/ai-models",
  "/ai-calls",
  "/team",
  "/profile/notifications",
  "/appearance",
];

type TMay = (feature: TFeature, level?: TLevel) => boolean;

const wordsOf = (text: string): string[] =>
  text.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];

/** How well it answers to one word: 0 is not at all. */
function fit({ title, where, words }: TFound, word: string): number {
  const name = title.toLowerCase();
  if (name === word) return 8;
  if (wordsOf(title).some((one) => one.startsWith(word))) return 6;
  const others = wordsOf(words);
  if (others.includes(word)) return 5;
  if (others.some((one) => one.startsWith(word))) return 4;
  if (wordsOf(where).some((one) => one.startsWith(word))) return 2;
  // In the middle of a word: only once it is more than a syllable.
  return word.length > 2 && `${name} ${words}`.includes(word) ? 1 : 0;
}

/** The best first, of what this role opens. */
export function find(query: string, may: TMay, most = 8): TFound[] {
  const open = ALL().filter((one) => isOpen(one, may));
  const asked = wordsOf(query);
  if (asked.length === 0) {
    return COMMON.flatMap((url) => open.find((one) => one.url === url) ?? []);
  }
  return open
    .map((one, at) => {
      const fits = asked.map((word) => fit(one, word));
      return {
        one,
        at,
        score: fits.includes(0) ? 0 : fits.reduce((sum, part) => sum + part, 0),
      };
    })
    .filter(({ score }) => score > 0)
    .toSorted((a, b) => b.score - a.score || a.at - b.at)
    .slice(0, most)
    .map(({ one }) => one);
}
