/**
 * A made-up shop's knowledge base, and what its customers ask: in Indonesian as
 * it is typed, in English, with typing errors, and about things it does not say
 * anything about (`null`). `search.ts` beside it measures how often the right
 * entry is found.
 */

export type TEvalDocument = {
  id: string;
  type: "DOCUMENT" | "FAQ";
  title: string;
  question: string | null;
  content: string;
};

const faq = (id: string, question: string, content: string): TEvalDocument => ({
  id,
  type: "FAQ",
  title: question,
  question,
  content,
});
const doc = (id: string, title: string, content: string): TEvalDocument => ({
  id,
  type: "DOCUMENT",
  title,
  question: null,
  content,
});

export const DOCUMENTS: TEvalDocument[] = [
  faq(
    "ongkir",
    "Apakah ada gratis ongkir?",
    "Gratis ongkos kirim untuk belanja di atas Rp 500.000 ke seluruh Jawa. Di bawah itu ongkir dihitung sesuai berat dan kota tujuan."
  ),
  faq(
    "lama-kirim",
    "Berapa lama pengiriman?",
    "Jabodetabek 1 sampai 2 hari, Jawa 2 sampai 4 hari, luar Jawa 4 sampai 7 hari kerja. Pesanan sebelum jam 2 siang dikirim hari yang sama."
  ),
  faq(
    "resi",
    "Bagaimana cara melacak paket saya?",
    "Nomor resi kami kirim lewat WhatsApp begitu paket diserahkan ke kurir. Lacak di situs J&T atau JNE dengan nomor itu."
  ),
  faq(
    "bayar",
    "Bisa bayar pakai apa saja?",
    "Transfer BCA, Mandiri dan BRI, QRIS, GoPay, OVO, dan kartu kredit. Pembayaran dicek otomatis."
  ),
  faq(
    "cod",
    "Bisa COD?",
    "Bayar di tempat hanya untuk Jabodetabek dan Bandung, maksimal Rp 1.000.000 per pesanan."
  ),
  faq(
    "cicilan",
    "Apakah bisa dicicil?",
    "Bisa, lewat kartu kredit BCA dan Mandiri 3 atau 6 bulan tanpa bunga, minimal belanja Rp 1.000.000."
  ),
  faq(
    "retur",
    "Bagaimana kalau ukurannya tidak pas?",
    "Barang bisa ditukar ukuran dalam 7 hari sejak diterima, belum dicuci dan label masih terpasang. Ongkir kirim balik ditanggung pembeli."
  ),
  faq(
    "cacat",
    "Barang yang datang rusak atau salah kirim",
    "Kirim foto dan video saat membuka paket dalam 2 hari. Kami ganti barangnya dan menanggung semua ongkos kirim."
  ),
  faq(
    "refund",
    "Kapan uang saya kembali?",
    "Pengembalian dana diproses 3 sampai 5 hari kerja ke rekening yang dipakai membayar, setelah barang kami terima kembali."
  ),
  faq(
    "batal",
    "Bisa batalkan pesanan?",
    "Selama belum dikirim, pesanan bisa dibatalkan. Setelah ada nomor resi, pakai cara tukar atau pengembalian."
  ),
  faq(
    "toko",
    "Apakah ada toko fisik?",
    "Ada, di Jalan Riau 45, Bandung. Buka setiap hari jam 10 pagi sampai 8 malam. Semua ukuran bisa dicoba di sana."
  ),
  faq(
    "jam-cs",
    "Kapan admin membalas chat?",
    "Admin membalas Senin sampai Sabtu, jam 9 pagi sampai 6 sore. Di luar jam itu asisten kami yang menjawab."
  ),
  faq(
    "grosir",
    "Apakah melayani grosir?",
    "Harga grosir mulai 20 potong per model, diskon 25 persen. Boleh campur ukuran dan warna. Hubungi admin untuk daftar harganya."
  ),
  faq(
    "dropship",
    "Bisa jadi reseller atau dropshipper?",
    "Reseller dapat potongan 15 persen tanpa minimal belanja, dan paket dikirim atas nama toko Anda. Daftar lewat formulir di profil."
  ),
  faq(
    "custom",
    "Bisa bordir nama atau logo?",
    "Bordir nama Rp 35.000 per potong, logo mulai 12 potong. Pengerjaan 5 hari kerja di luar pengiriman."
  ),
  faq(
    "kado",
    "Apakah bisa dibungkus kado?",
    "Bungkus kado Rp 15.000 dengan pita dan kartu ucapan. Tulis pesannya di catatan pesanan."
  ),
  faq(
    "luar-negeri",
    "Do you ship abroad?",
    "Yes, to Singapore, Malaysia and Australia with DHL, 5 to 8 working days. Duties are paid by whoever receives it."
  ),
  faq(
    "restock",
    "Kapan barang yang habis ada lagi?",
    "Stok baru masuk setiap Jumat. Tekan Ingatkan saya di halaman barang dan kami kabari begitu tersedia."
  ),
  faq(
    "poin",
    "Bagaimana cara pakai poin member?",
    "Setiap Rp 10.000 dapat 1 poin. 100 poin bernilai Rp 25.000 dan bisa dipakai di pesanan berikutnya, berlaku 12 bulan."
  ),
  faq(
    "faktur",
    "Bisa minta faktur pajak?",
    "Bisa untuk perusahaan. Kirim NPWP dan nama perusahaan sebelum akhir bulan pembelian."
  ),
  doc(
    "ukuran",
    "Panduan ukuran",
    `Semua ukuran dalam sentimeter, diukur mendatar.

## Kemeja linen

S: lingkar dada 104, panjang 68
M: lingkar dada 110, panjang 70
L: lingkar dada 116, panjang 72
XL: lingkar dada 122, panjang 74

Tinggi 170 dan berat 65 biasanya pas di M.

## Celana

28: pinggang 72, panjang 98
30: pinggang 77, panjang 100
32: pinggang 82, panjang 102
34: pinggang 87, panjang 104

## Gaun

Satu ukuran, muat sampai lingkar dada 100. Tali di pinggang bisa diatur.`
  ),
  doc(
    "perawatan",
    "Cara merawat linen",
    `## Mencuci

Cuci dengan air dingin, pisahkan warna gelap dan terang. Jangan pakai pemutih.

## Mengeringkan dan menyetrika

Jemur di tempat teduh, jangan masuk mesin pengering karena bisa menyusut sampai 5 persen. Setrika panas sedang selagi masih agak lembap.

## Noda

Noda kopi atau minyak: beri sabun cuci piring, diamkan 10 menit, lalu bilas. Noda anggur merah: taburi garam dulu.`
  ),
  doc(
    "bahan",
    "Bahan yang kami pakai",
    `Kemeja dan gaun dari linen murni 100 persen asal Belgia, 160 gram. Adem dipakai siang hari dan makin lembut setelah dicuci.

Celana dari campuran linen 55 persen dan katun 45 persen supaya tidak cepat kusut.

Tas dari kanvas katun daur ulang, dengan tali kulit asli dari Garut.`
  ),
  doc(
    "harga",
    "Daftar harga",
    `Kode: KL-01; Barang: Kemeja linen lengan panjang; Harga: Rp 289.000; Warna: olive, navy, putih
Kode: KL-02; Barang: Kemeja linen lengan pendek; Harga: Rp 249.000; Warna: olive, sand
Kode: CL-05; Barang: Celana linen; Harga: Rp 329.000; Warna: hitam, sand
Kode: GN-03; Barang: Gaun sabrina; Harga: Rp 389.000; Warna: putih, terracotta
Kode: TS-09; Barang: Tas kanvas; Harga: Rp 175.000; Warna: natural
Kode: SY-11; Barang: Syal linen; Harga: Rp 129.000; Warna: sand, navy, terracotta`
  ),
  doc(
    "promo",
    "Promo akhir tahun",
    "Diskon 30 persen untuk semua gaun sampai 31 Desember dengan kode AKHIRTAHUN. Tidak berlaku bersama promo lain atau harga grosir."
  ),
  doc(
    "tentang",
    "Tentang Senja",
    "Senja dimulai tahun 2018 oleh dua bersaudara di Bandung. Semua pakaian dijahit oleh 14 penjahit di bengkel kami sendiri di Cimahi."
  ),
  doc(
    "privasi",
    "Data pelanggan",
    "Nomor dan alamat hanya dipakai untuk mengirim pesanan. Kami tidak menjual atau membagikannya. Minta dihapus kapan saja lewat admin."
  ),
  doc(
    "karier",
    "Lowongan kerja",
    "Kami mencari penjahit berpengalaman dan staf gudang di Cimahi. Kirim lamaran ke bagian personalia dengan contoh hasil jahitan."
  ),
];

/**
 * Eighty products that read alike and differ by a code, a kind and a colour:
 * what a search by meaning alone confuses.
 */
const KINDS = [
  "Kemeja",
  "Celana",
  "Gaun",
  "Tas",
  "Syal",
  "Topi",
  "Rok",
  "Jaket",
];
const COLOURS = [
  "olive",
  "navy",
  "putih",
  "hitam",
  "sand",
  "terracotta",
  "abu",
  "marun",
  "mustard",
  "sage",
];
export const PRODUCTS: TEvalDocument[] = KINDS.flatMap((kind, k) =>
  COLOURS.map((colour, c) => {
    const code = `${kind.slice(0, 2).toUpperCase()}-${k * 10 + c + 10}`;
    return doc(
      code,
      `${kind} ${colour}`,
      `${kind} warna ${colour}, kode ${code}. Harga Rp ${149 + ((k * 37 + c * 13) % 24) * 10}.000. Stok ${((k * 7 + c * 3) % 9) + 1} potong, bahan linen, dikirim dari Bandung.`
    );
  })
);
DOCUMENTS.push(...PRODUCTS);

/** What is asked, and the entry that answers it; null when none does. */
export const QUESTIONS: [string, string | null][] = [
  ["kak free ongkir ga?", "ongkir"],
  ["ongkos kirim ke malang kena berapa", "ongkir"],
  ["minimal beli berapa biar bebas biaya kirim", "ongkir"],
  ["nyampe berapa hari ke surabaya", "lama-kirim"],
  ["kalo order sekarang kapan sampainya", "lama-kirim"],
  ["how long does delivery take to Bali?", "lama-kirim"],
  ["paket saya udah sampai mana ya", "resi"],
  ["mau cek posisi barang", "resi"],
  ["nomer resinya mana kak", "resi"],
  ["bisa bayar pake gopay?", "bayar"],
  ["can I pay with a credit card", "bayar"],
  ["transfer ke rekening apa", "bayar"],
  ["bisa bayar di rumah pas barang dateng?", "cod"],
  ["cash on delivery available?", "cod"],
  ["bisa nyicil ga", "cicilan"],
  ["ada cicilan 0%?", "cicilan"],
  ["bajunya kekecilan, bisa tuker?", "retur"],
  ["saya mau ganti ke size L", "retur"],
  ["the shirt is too big, can I swap it", "retur"],
  ["barangnya bolong pas dibuka", "cacat"],
  ["yang dateng warna navy padahal pesen olive", "cacat"],
  ["it arrived with a stain", "cacat"],
  ["duit saya kapan dibalikin", "refund"],
  ["refund masuk berapa lama", "refund"],
  ["ga jadi beli kak, bisa cancel?", "batal"],
  ["salah pesan, mau dibatalin", "batal"],
  ["bisa coba langsung di tempat?", "toko"],
  ["alamat tokonya dimana", "toko"],
  ["do you have a store I can visit", "toko"],
  ["kok lama banget balesnya, buka jam berapa adminnya", "jam-cs"],
  ["mau ambil 50 pcs dapet harga berapa", "grosir"],
  ["beli banyak ada diskon?", "grosir"],
  ["aku mau jualin barang kakak", "dropship"],
  ["cara daftar reseller", "dropship"],
  ["bisa ditulisin nama anak saya di bajunya?", "custom"],
  ["mau pesan seragam kantor ada logo perusahaan", "custom"],
  ["ini buat hadiah ultah, bisa dibungkus yg bagus?", "kado"],
  ["kirim ke singapura bisa?", "luar-negeri"],
  ["yang ukuran M kosong ya, kapan ready", "restock"],
  ["poin aku bisa dituker apa", "poin"],
  ["perusahaan kami butuh faktur", "faktur"],
  ["tinggi 170 berat 65 cocok size apa", "ukuran"],
  ["pinggang 82 pake nomor berapa", "ukuran"],
  ["lingkar dada ukuran XL", "ukuran"],
  ["what size for a 116 cm chest", "ukuran"],
  ["boleh masuk mesin cuci dan dryer?", "perawatan"],
  ["kena kopi gimana ngilanginnya", "perawatan"],
  ["nyetrikanya panas apa engga", "perawatan"],
  ["bahannya adem ga dipake siang", "bahan"],
  ["is it 100% linen", "bahan"],
  ["celananya gampang lecek ga", "bahan"],
  ["GN-03 berapa", "harga"],
  ["harga syal", "harga"],
  ["kode KL-02 ada warna apa aja", "harga"],
  ["tas kanvasnya brp kak", "harga"],
  ["ada promo ga bulan ini", "promo"],
  ["kode voucher buat gaun", "promo"],
  ["ini brand lokal? yang bikin siapa", "tentang"],
  ["nomor saya disebar ga", "privasi"],
  ["lagi buka lowongan ga kak", "karier"],
  ["stok KE-13 masih ada?", "KE-13"],
  ["mau order ta-45 dong", "TA-45"],
  ["JA-88 harganya berapa kak", "JA-88"],
  ["is RO-72 still available", "RO-72"],
  ["topi mustard ready?", "TO-68"],
  ["ada rok warna sage ga", "RO-79"],
  ["jaket marun harga brp", "JA-87"],
  ["black pants do you have it", "CE-23"],
  ["syal yang abu abu", "SY-56"],
  ["tas warna putih", "TA-42"],
  // Nothing here answers these.
  ["cara main saham gimana", null],
  ["besok hujan ga di jakarta", null],
  ["resep rendang padang", null],
  ["who won the world cup in 2022", null],
  ["tolong buatkan puisi tentang laut", null],
  ["jual iphone 15 ga", null],
  ["bisa bantu kerjain pr matematika", null],
  ["harga emas hari ini", null],
  ["servis motor honda dimana", null],
  ["what is the capital of france", null],
];
