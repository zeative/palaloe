import type { TLanguage } from "@palaloe/contracts";

/**
 * What is said in the sample shop (sample.ts), in the language of whoever opens it. The
 * English there is the key; a language that is not here has the shop in English.
 */
const WORDS: Partial<Record<TLanguage, Record<string, string>>> = {
  id: {
    // Sari
    "The customer received the wrong colour and wants an exchange":
      "Pelanggan menerima warna yang salah dan ingin tukar",
    "repeat buyer": "pelanggan tetap",
    "Hi, my order arrived today": "Halo kak, pesananku sampai hari ini",
    "but I got the navy one, I ordered olive 😕":
      "tapi yang datang navy, padahal aku pesan olive 😕",
    "I'm sorry about that, Sari! Wrong items can be exchanged within 7 days. I'm passing you to our team so they can arrange it with you.":
      "Maaf ya Kak Sari! Barang yang salah bisa ditukar dalam 7 hari. Aku sambungkan ke tim kami ya, supaya langsung dibantu.",
    "Ok thank you. Do I send it back first?":
      "Oke makasih. Aku kirim balik dulu ya?",
    "I need it before Saturday": "Butuhnya sebelum Sabtu",
    // Raka
    "how long is shipping to Makassar?": "kirim ke Makassar berapa lama?",
    "Hi Raka! To Makassar it takes 4 to 6 days. Orders paid before 2 pm ship the same day.":
      "Hai Kak Raka! Ke Makassar 4 sampai 6 hari. Kalau dibayar sebelum jam 2 siang, dikirim hari itu juga.",
    "nice, thanks!": "sip, makasih!",
    "You're welcome! 😊": "Sama-sama kak! 😊",
    // Dewi
    "Is the linen shirt true to size? I'm usually an M":
      "Kemeja linennya sesuai ukuran nggak? Aku biasanya M",
    // Andi
    "Can I pick up at the store?": "Bisa ambil di toko?",
    "Hi Andi, yes! It's ready from 10 am tomorrow.":
      "Hai Kak Andi, bisa! Siap diambil mulai besok jam 10 pagi.",
    "Great, can my brother pick it up for me?":
      "Oke, boleh diambilkan adik saya?",
    "Of course. Ask him to bring the order number.":
      "Boleh dong. Minta dia bawa nomor pesanannya ya.",
    // Nadia
    "Do you restock the white one?": "Yang putih restock nggak kak?",
    "Hi Nadia! Next week, we'll post it here first.":
      "Hai Kak Nadia! Minggu depan ya, nanti kami kabari di sini dulu.",
    "The message was refused: the buyer has not written for 48 hours":
      "Pesannya ditolak: pembeli belum menulis selama 48 jam",
    // Bagus
    "Is my payment confirmed?": "Pembayaranku sudah masuk?",
    "It is, thank you Bagus!": "Sudah masuk, makasih Kak Bagus!",
    // Deals, tasks and a note
    "Hotel Senja (sample)": "Hotel Senja (contoh)",
    "40 linen shirts for the staff": "40 kemeja linen untuk staf",
    "6 batik shirts": "6 kemeja batik",
    "Linen shirt, M": "Kemeja linen, M",
    "2 white dresses": "2 gaun putih",
    "Send the olive one": "Kirim yang olive",
    "Ask Andi about the offer": "Tanya Andi soal penawarannya",
    "Tell Nadia the white one is back": "Kabari Nadia yang putih sudah ada",
    "Buys for the hotel twice a year, before the high season. Easiest to reach after 4 pm.":
      "Belanja untuk hotel dua kali setahun, sebelum musim ramai. Paling mudah dihubungi setelah jam 4 sore.",
    // The agent, its FAQs, and quick replies
    "Shop assistant (sample)": "Asisten toko (contoh)",
    "You answer customers of a small clothing shop. Be brief, warm and exact.":
      "Kamu menjawab pelanggan toko baju kecil. Jawab dengan singkat, ramah, dan tepat.",
    "WhatsApp (sample)": "WhatsApp (contoh)",
    "Instagram (sample)": "Instagram (contoh)",
    "Shopee (sample)": "Shopee (contoh)",
    "TikTok Shop (sample)": "TikTok Shop (contoh)",
    "How long does delivery take?": "Berapa lama pengirimannya?",
    "Orders paid before 2 pm ship the same day. Delivery takes 2 to 3 days in Java and 4 to 6 days elsewhere.":
      "Pesanan yang dibayar sebelum jam 2 siang dikirim hari itu juga. Pengiriman 2 sampai 3 hari di Jawa, dan 4 sampai 6 hari di luar Jawa.",
    "Can I exchange a size?": "Bisa tukar ukuran?",
    "Yes, within 7 days of delivery, unworn and with its tags. The customer pays the return shipping.":
      "Bisa, dalam 7 hari setelah barang sampai, belum dipakai dan labelnya masih ada. Ongkir baliknya ditanggung pelanggan.",
    "Opening hours": "Jam buka",
    "We're open Monday to Saturday, 9 am to 6 pm.":
      "Kami buka Senin sampai Sabtu, jam 9 pagi sampai 6 sore.",
    "Exchange steps": "Cara tukar barang",
    "To exchange an item, send it back unworn with its tags within 7 days. We ship the new one the day it arrives.":
      "Untuk menukar barang, kirim balik dalam 7 hari, belum dipakai dan labelnya masih ada. Penggantinya kami kirim di hari barang itu sampai.",
  },
};

/** The same rows, with every sentence of the shop in `language`. */
export function sampleIn<T>(rows: T, language: TLanguage): T {
  const words = WORDS[language];
  if (!words) return rows;
  const say = (value: unknown): unknown => {
    if (typeof value === "string") return words[value] ?? value;
    if (Array.isArray(value)) return value.map(say);
    if (value === null || typeof value !== "object" || value instanceof Date) {
      return value;
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, inside]) => [key, say(inside)])
    );
  };
  return say(rows) as T;
}
