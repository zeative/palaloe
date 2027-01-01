/**
 * What the server and the schemas say, which is English whoever asks: `said` finds it here.
 * With a {gap} where a name or a number stands. The names of the gaps are those in the
 * code, and tests/i18n.test.tsx tells which sentence is missing.
 */
export const server: Record<string, string> = {
  // A Discord bot's servers.
  "This is no Discord bot": "Ini bukan bot Discord",
  "The bot doesn't see this channel": "Bot tidak melihat channel ini",
  "Posts here need a tag": "Post di sini butuh tag",
  "Give it a title": "Beri judul",
  // Services outside, and what went wrong on the way.
  "Sign in to continue": "Masuk dulu untuk melanjutkan",
  "Confirm it's you first": "Pastikan dulu ini Anda",
  "Your role does not allow this": "Peran Anda tidak mengizinkan ini",
  "This field is not accepted": "Isian ini tidak diterima",
  "This is missing": "Ini belum diisi",
  "Check the request": "Ada isian yang belum benar",
  "The request body is not valid JSON": "Data yang dikirim rusak",
  "It could not be reached": "Tidak bisa dihubungi",
  "This address is not on the internet": "Alamat ini tidak ada di internet",
  "It redirects without end": "Pengalihannya tidak ada habisnya",
  "There is nothing at this address ({status})":
    "Tidak ada apa-apa di alamat ini ({status})",
  "It does not let us in ({status})": "Akses ditolak ({status})",
  "It answered with an error ({status})": "Jawabannya error ({status})",
  "It is too large": "Terlalu besar",
  "It did not answer in time": "Tidak dijawab tepat waktu",
  "Too many attempts. Wait a moment and try again.":
    "Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.",
  "It declined to answer this": "AI menolak menjawab ini",
  "It has no embeddings": "Tidak punya embedding",
  "It did not answer with JSON": "Jawabannya bukan JSON",
  "It answered HTTP {status}": "Jawabannya HTTP {status}",
  "It returned {length} embeddings for {length2} texts":
    "Hanya {length} embedding untuk {length2} teks",
  "It returned an empty embedding": "Embedding yang dikembalikan kosong",
  "Its answer broke off": "Jawabannya terputus",
  "This bot is not connected": "Bot ini tidak tersambung",
  "Discord takes files up to 10 MB": "Discord menerima file sampai 10 MB",
  "It refused the key": "Key-nya ditolak",
  "It has had enough questions for now":
    "Sudah terlalu banyak pertanyaan untuk saat ini",
  "It is not running. Put COMPOSE_PROFILES=antivirus in .env, start again, and give it ten minutes.":
    "Belum berjalan. Isi COMPOSE_PROFILES=antivirus di .env, mulai ulang, dan tunggu sepuluh menit.",
  "It answered with something else": "Jawabannya tidak dikenali",
  Refused: "Ditolak",
  "{host} did not answer": "{host} tidak menjawab",
  "{name} refused the key": "{name} menolak key-nya",
  "The mail server refused the password": "Server email menolak kata sandinya",
  "The mail server did not answer": "Server email tidak menjawab",
  "{name} no longer takes this key. Paste a new one.":
    "{name} tidak menerima key ini lagi. Tempel yang baru.",
  "{name} does not answer. It is tried again.":
    "{name} tidak menjawab. Akan dicoba lagi.",
  "The mailbox no longer takes this password. Paste a new one.":
    "Kotak email ini tidak menerima kata sandinya lagi. Tempel yang baru.",
  "The mail server does not answer. It is tried again.":
    "Server email tidak menjawab. Akan dicoba lagi.",
  "{service} did not answer": "{service} tidak menjawab",
  "This key can only send. Make one with full access.":
    "Key ini hanya bisa mengirim. Buat yang punya akses penuh.",
  "{service} refused this key": "{service} menolak key ini",
  "{service} says: {status}": "Kata {service}: {status}",
  "{service} did not hand over a mail":
    "{service} tidak menyerahkan sebuah email",
  "{address} isn't at {service} yet. Add it there first.":
    "{address} belum ada di {service}. Tambahkan dulu di sana.",
  "{service} hasn't verified {address} yet":
    "{service} belum memverifikasi {address}",
  "Email is not connected": "Email belum tersambung",
  "Meta did not place the call": "Meta gagal membuat panggilannya",
  "This WhatsApp number is not connected":
    "Nomor WhatsApp ini tidak tersambung",
  "Meta answered HTTP {status}": "Meta menjawab HTTP {status}",
  "A WhatsApp recipient needs a phone number or a user ID":
    "Penerima WhatsApp perlu nomor telepon atau ID pengguna",
  "Meta did not take the file": "Meta menolak filenya",
  "Meta returned no media URL": "Meta tidak memberi URL media",
  "Media download answered HTTP {status}":
    "Unduhan media menjawab HTTP {status}",
  "Not a file of Instagram's": "Bukan file dari Instagram",
  "The file answered HTTP {status}": "Filenya menjawab HTTP {status}",
  "WhatsApp templates need the WhatsApp account's ID":
    "Template WhatsApp perlu ID akun WhatsApp",
  "Meta uploads need the Meta app's ID": "Unggahan ke Meta perlu App ID Meta",
  "Meta did not open an upload session": "Meta tidak membuka sesi unggahan",
  "Instagram did not say whose token this is":
    "Instagram tidak menyebut pemilik token ini",
  "Instagram returned no new token": "Instagram tidak memberi token baru",
  "The scanner is not in this build": "Pemindainya tidak ada di versi ini",
  "It answered with too much": "Jawabannya terlalu besar",
  "It did not answer in {x} seconds": "Tidak dijawab dalam {x} detik",
  "Shopee is not connected": "Shopee tidak tersambung",
  "Shopee answered HTTP {status}": "Shopee menjawab HTTP {status}",
  "Shopee returned no tokens": "Shopee tidak memberi token",
  "File storage is not connected": "Penyimpanan file belum tersambung",
  "Larger than it said": "Lebih besar dari yang disebutkan",
  "There is nowhere to keep files": "Tidak ada tempat untuk menyimpan file",
  "The file is no longer on this server":
    "File itu sudah tidak ada di server ini",
  "Not a file of ours": "Bukan file milik kita",
  "The stored file is too large": "File yang tersimpan terlalu besar",
  "This server has no public address yet":
    "Server ini belum punya alamat publik",
  "The store did not answer in time": "Toko tidak menjawab tepat waktu",
  "The store answered HTTP {status}": "Toko menjawab HTTP {status}",
  "TikTok Shop is not connected": "TikTok Shop tidak tersambung",
  "TikTok Shop answered HTTP {status}": "TikTok Shop menjawab HTTP {status}",
  "TikTok Shop returned no tokens": "TikTok Shop tidak memberi token",
  "TikTok Shop returned no message id": "TikTok Shop tidak memberi ID pesan",
  "TikTok Shop returned no image url": "TikTok Shop tidak memberi URL gambar",
  "Refusing a non-https image link": "Link gambar yang bukan https ditolak",
  "TikTok Shop image answered HTTP {status}":
    "Gambar TikTok Shop menjawab HTTP {status}",
  "TikTok is not connected": "TikTok tidak tersambung",
  "TikTok answered HTTP {status}": "TikTok menjawab HTTP {status}",
  "TikTok returned no tokens": "TikTok tidak memberi token",
  "It has no voice yet": "Belum punya suara",
  "There is no model to answer": "Tidak ada model untuk menjawab",
  "It said nothing": "Tidak ada yang diucapkan",
  "It heard nothing": "Tidak ada yang terdengar",
  "This is only a trial": "Ini hanya percobaan",
  "It cannot hear": "Tidak bisa mendengar",
  "It hung up ({code})": "Sambungannya diputus ({code})",
  "It refused": "Ditolak",
  "This is a file. Save it and add it as a document.":
    "Ini sebuah file. Simpan, lalu tambahkan sebagai dokumen.",
  "There is no text on this page. It may only show up in a browser.":
    "Tidak ada teks di halaman ini. Mungkin hanya muncul di browser.",
  "There is nothing on this page": "Halaman ini kosong",
  "The call did not start": "Panggilannya gagal dimulai",
  "The WhatsApp engine is not installed": "Mesin WhatsApp belum terpasang",
  "It ended before it was ready: {silence}": "Berhenti sebelum siap: {silence}",
  "WhatsApp is starting. Try again.": "WhatsApp sedang dimulai. Coba lagi.",
  "WhatsApp did not answer in time": "WhatsApp tidak menjawab tepat waktu",
  "This number is not linked": "Nomor ini tidak tersambung",
  "Sending a video takes ffmpeg on the server":
    "Mengirim video butuh ffmpeg di server",
  "The file could not be read": "File tidak bisa dibaca",
  "Buttons only go out through Meta": "Tombol hanya bisa dikirim lewat Meta",
  "The file is not where it should be": "File tidak ada di tempat seharusnya",
  "This file is too big: open it on the phone":
    "File ini terlalu besar: buka di HP",
  "There is no QR code yet": "Belum ada kode QR",

  // The API.
  "There is no such picture": "Gambarnya tidak ada",
  "The picture has to be a PNG or a JPEG": "Gambarnya harus PNG atau JPEG",
  "The picture is too large": "Gambarnya terlalu besar",
  "That took too long. Try again.": "Terlalu lama. Coba lagi.",
  "This passkey is not known here": "Passkey ini tidak dikenal di sini",
  "Passkeys need a domain, over HTTPS": "Passkey perlu domain dengan HTTPS",
  "Passkeys work at {host}. Open it there.":
    "Passkey hanya jalan di {host}. Buka di sana.",
  "Remove one you no longer use first": "Hapus dulu yang sudah tidak dipakai",
  "That passkey could not be added. Try again.":
    "Passkey itu gagal ditambahkan. Coba lagi.",
  "It is there already": "Sudah ada",
  "This passkey is not there any more": "Passkey ini sudah tidak ada",
  "Sign in again": "Masuk lagi",
  "Wrong password": "Kata sandi salah",
  "Email or password is incorrect": "Email atau kata sandi salah",
  Password: "Kata sandi",
  "That took too long. Enter your password again.":
    "Terlalu lama. Masukkan kata sandi lagi.",
  "Too many codes. Try again in a while.":
    "Terlalu banyak percobaan. Coba lagi nanti.",
  "Right password, wrong code": "Kata sandi benar, kode salah",
  "That code is not right": "Kodenya salah",
  "Password and code": "Kata sandi dan kode",
  "Recovery code": "Kode cadangan",
  Passkey: "Passkey",
  "Wrong password, when asked again": "Kata sandi salah, saat ditanya lagi",
  "That isn't your password": "Bukan itu kata sandinya",
  "That passkey is someone else's": "Passkey itu milik orang lain",
  "Sign out from the menu": "Keluar lewat menu",
  "Someone on the team already uses this email":
    "Email ini sudah dipakai orang lain di tim",
  "Current password is incorrect": "Kata sandi sekarang salah",
  "This link has expired or was already used. Ask for a new one.":
    "Link ini sudah kedaluwarsa atau sudah dipakai. Minta yang baru.",
  "This install already has an owner. Sign in instead.":
    "Pemiliknya sudah ada. Silakan masuk.",
  "That is not the setup code": "Kode penyiapannya salah",
  "Somebody is creating it right now.": "Sedang dibuat orang lain.",
  "It is on already": "Sudah aktif",
  "This server cannot keep a secret safely yet. Set SECRETS_KEY on it.":
    "Server ini belum bisa menyimpan rahasia dengan aman. Isi SECRETS_KEY di server.",
  "Start again: scan the new code": "Ulangi: scan kode yang baru",
  "Not the one. Try the next code the app shows.":
    "Salah. Coba kode berikutnya yang muncul di aplikasi.",
  "Turn it on first": "Aktifkan dulu",
  "It is off already": "Sudah nonaktif",
  "{what} Meta says: {message}": "{what} Kata Meta: {message}",
  "Meta did not answer in time. Try again.":
    "Meta tidak menjawab tepat waktu. Coba lagi.",
  "Meta could not be reached from this server":
    "Meta tidak bisa dihubungi dari server ini",
  "This number has another PIN already. Change it in WhatsApp Manager if nobody knows it.":
    "Nomor ini sudah punya PIN lain. Ganti di WhatsApp Manager kalau tidak ada yang tahu.",
  "Verify this number in WhatsApp Manager first, then come back":
    "Verifikasi dulu nomor ini di WhatsApp Manager, lalu kembali ke sini",
  "The number was not switched on.": "Nomornya gagal diaktifkan.",
  "This isn't the secret of that app ID.": "Ini bukan secret dari App ID itu.",
  "This token doesn't work{reason}": "Token ini tidak berlaku{reason}",
  "This token was made for another app. Pick this one when you generate it.":
    "Token ini dibuat untuk aplikasi lain. Pilih yang ini saat membuatnya.",
  "Generate the token again with {and} ticked":
    "Buat lagi tokennya dengan {and} dicentang",
  "This token can't open that WhatsApp account.":
    "Token ini tidak bisa membuka akun WhatsApp itu.",
  "This is the ID of a number. Paste the Messaging account ID: Meta shows both.":
    "Ini ID sebuah nomor. Tempel Messaging account ID: Meta menampilkan keduanya.",
  "This WhatsApp account has no number yet. Add one first.":
    "Akun WhatsApp ini belum punya nomor. Tambahkan dulu.",
  "This number is not in that WhatsApp account":
    "Nomor ini tidak ada di akun WhatsApp itu",
  "Every number of this WhatsApp account is connected already":
    "Semua nomor di akun WhatsApp ini sudah tersambung",
  "Messages from this account can't be read.":
    "Pesan dari akun ini tidak bisa dibaca.",
  "This token can't say which accounts it opens.":
    "Token ini tidak bisa menunjukkan akun yang dibukanya.",
  "This token opens no Instagram account. Generate it again, and choose yours on the way.":
    "Token ini tidak membuka akun Instagram mana pun. Buat lagi, dan pilih akun Anda di prosesnya.",
  "This token is for {names}. Add that one as another account.":
    "Token ini untuk {names}. Tambahkan sebagai akun lain.",
  "Connected already: {names}": "Sudah tersambung: {names}",
  "This token doesn't work.": "Token ini tidak berlaku.",
  "This token is @{username}'s. Add that one as another account.":
    "Token ini milik @{username}. Tambahkan sebagai akun lain.",
  "Shopee could not be reached from this server":
    "Shopee tidak bisa dihubungi dari server ini",
  "Shopee refused this ID and key. It says: {message}":
    "Shopee menolak ID dan key ini. Katanya: {message}",
  "TikTok refused this ID and secret. It says: {message}":
    "TikTok menolak ID dan secret ini. Katanya: {message}",
  "TikTok could not be reached from this server":
    "TikTok tidak bisa dihubungi dari server ini",
  "The store could not be reached": "Toko tidak bisa dihubungi",
  "No storage answers at this address":
    "Tidak ada penyimpanan yang menjawab di alamat ini",
  "A test file couldn't be saved in the bucket ({reason})":
    "File tes gagal disimpan di bucket ({reason})",
  "The test file was saved, but can't be opened at this address: {reason}":
    "File tes tersimpan, tapi tidak bisa dibuka di alamat ini: {reason}",
  "The server refused this user and password":
    "Server menolak user dan kata sandi ini",
  "No mail server answers at this address":
    "Tidak ada server email yang menjawab di alamat ini",
  "Fill this in": "Isi ini",
  "{name} could not be reached from this server":
    "{name} tidak bisa dihubungi dari server ini",
  "This address is connected already": "Alamat ini sudah tersambung",
  "Microsoft lets no app in with a password any more. Forward this address to another mailbox, and connect that one.":
    "Microsoft tidak lagi mengizinkan aplikasi masuk dengan kata sandi. Teruskan alamat ini ke kotak email lain, lalu sambungkan yang itu.",
  "Its mail server was not found. It is often called {server}.":
    "Server emailnya tidak ditemukan. Biasanya namanya {server}.",
  "{name} wants an app password here, not your own. Make one at {appPassword}.":
    "{name} meminta sandi aplikasi di sini, bukan kata sandi Anda. Buat di {appPassword}.",
  "The mail server refused this address and password":
    "Server email menolak alamat dan kata sandi ini",
  "It did not answer": "Tidak dijawab",
  "Discord doesn't take this token. Press Reset Token on the Bot page, and copy the new one.":
    "Discord tidak menerima token ini. Tekan Reset Token di halaman Bot, lalu salin yang baru.",
  "Discord could not be reached": "Discord tidak bisa dihubungi",
  "This bot is connected already": "Bot ini sudah tersambung",
  "This token is of another bot": "Token ini milik bot lain",
  "Switch on Message Content Intent on the Bot page first, or it can't read what people write":
    "Aktifkan dulu Message Content Intent di halaman Bot. Tanpa itu, pesan orang tidak bisa dibaca",
  "This one is linked by its QR code": "Yang ini tersambung lewat kode QR",
  "This link has run out. Start again.":
    "Link ini sudah habis waktunya. Ulangi dari awal.",
  "WhatsApp could not be reached from this server":
    "WhatsApp tidak bisa dihubungi dari server ini",
  "This server cannot link a number by QR code":
    "Server ini tidak bisa menyambungkan nomor lewat kode QR",
  "Finish linking the other numbers first":
    "Selesaikan dulu nomor lain yang sedang disambungkan",
  "There is no such connection": "Koneksi itu tidak ada",
  "The stored keys can no longer be read. Paste them again.":
    "Key yang tersimpan tidak bisa dibaca lagi. Tempel ulang.",
  "Paste it again for the new address": "Tempel lagi untuk alamat yang baru",
  "Check this": "Cek ini",
  "This server cannot keep a key safely yet. Set SECRETS_KEY on it.":
    "Server ini belum bisa menyimpan key dengan aman. Isi SECRETS_KEY di server.",
  "This is not connected": "Ini belum tersambung",
  "These keys are set on the server. Remove them there.":
    "Key ini diatur di server. Hapus dari sana.",
  "Conversation not found": "Percakapan tidak ditemukan",
  "Replies on this channel are not supported":
    "Balasan di channel ini belum didukung",
  "There is nothing to answer in this chat yet":
    "Belum ada yang perlu dijawab di chat ini",
  "The AI could not write a draft. Try again.":
    "AI gagal menulis draf. Coba lagi.",
  "The AI could not write a draft: {reason}": "AI gagal menulis draf: {reason}",
  "Message not found": "Pesan tidak ditemukan",
  "Only the AI's replies can be corrected":
    "Hanya balasan AI yang bisa dikoreksi",
  "The AI has no voice yet: connect one in AI settings, under Voice":
    "AI belum punya suara: sambungkan di pengaturan AI, bagian Suara",
  "None of the AI providers can hear: connect a voice in AI settings":
    "Tidak ada penyedia AI yang bisa mendengar: sambungkan suara di pengaturan AI",
  "The AI is not set up yet: connect a provider in AI settings":
    "AI belum disiapkan: sambungkan penyedia di pengaturan AI",
  "No such provider": "Penyedia itu tidak ada",
  "Enter the server's address": "Isi alamat servernya",
  "Paste your {name} key": "Tempel key {name} Anda",
  "This provider is not connected": "Penyedia ini belum tersambung",
  "This key is set on the server. Remove OPENAI_API_KEY there.":
    "Key ini diatur di server. Hapus OPENAI_API_KEY di sana.",
  "Connect this provider first": "Sambungkan penyedia ini dulu",
  "{name} has no embeddings": "{name} tidak punya embedding",
  "This voice is not there any more": "Suara ini sudah tidak ada",
  "It answered with nothing": "Jawabannya kosong",
  "Channel not found": "Channel tidak ditemukan",
  "This account has no groups": "Akun ini tidak punya grup",
  "The AI could not write an answer": "AI gagal menulis jawaban",
  "The AI could not answer: {reason}": "AI gagal menjawab: {reason}",
  "The AI reply was not delivered: {trouble}":
    "Balasan AI tidak terkirim: {trouble}",
  "AI agent not found": "Agen AI tidak ditemukan",
  "Meta doesn't know yet where to deliver":
    "Meta belum tahu harus mengirim ke mana",
  "No such agent": "Agen itu tidak ada",
  "Shopee does not allow chatbot replies through its chat API, so AI replies stay off for Shopee shops":
    "Shopee tidak mengizinkan balasan chatbot lewat API chat-nya, jadi balasan AI tetap mati untuk toko Shopee",
  "Saved. It is being indexed in the background.":
    "Tersimpan. Sedang diindeks di belakang.",
  "Nobody to do that for": "Tidak ada orang untuk mengerjakannya",
  "AI replies are off for this account": "Balasan AI mati untuk akun ini",
  "The chat is gone": "Chat-nya sudah tidak ada",
  "This is gone already": "Ini sudah tidak ada",
  "This account is not connected": "Akun ini belum tersambung",
  "Connect Instagram, Facebook or TikTok first":
    "Sambungkan Instagram, Facebook, atau TikTok dulu",
  "Conversation not created": "Percakapan gagal dibuat",
  "Meta refused the account": "Meta menolak akunnya",
  "The contact has no WhatsApp number": "Kontak ini tidak punya nomor WhatsApp",
  "No value for {{{missing}}}": "Tidak ada nilai untuk {{{missing}}}",
  "Outside Instagram's 24-hour messaging window":
    "Di luar batas 24 jam pesan Instagram",
  "The template was deleted": "Template-nya sudah dihapus",
  "Campaigns only go out on WhatsApp or Instagram":
    "Kampanye hanya bisa lewat WhatsApp atau Instagram",
  "The template is {toLowerCase} on Meta":
    "Status template di Meta: {toLowerCase}",
  "The channel is not connected": "Channel-nya tidak tersambung",
  "The WhatsApp number's quality rating is RED":
    "Peringkat kualitas nomor WhatsApp ini MERAH",
  "Campaign not found": "Kampanye tidak ditemukan",
  "Pick a WhatsApp or Instagram channel":
    "Pilih channel WhatsApp atau Instagram",
  "Pick a template": "Pilih template",
  "That template belongs to another channel": "Template itu milik channel lain",
  "Meta has not approved this template yet":
    "Meta belum menyetujui template ini",
  "Instagram campaigns go to contacts who messaged in the last 24 hours, not to an imported list":
    "Kampanye Instagram dikirim ke kontak yang menulis dalam 24 jam terakhir, bukan ke daftar impor",
  "Choose a value for {join}": "Pilih nilai untuk {join}",
  "Pick a time in the future": "Pilih waktu yang akan datang",
  "No contacts match this campaign's recipients":
    "Tidak ada kontak yang cocok dengan penerima kampanye ini",
  "More than {en} contacts match: narrow the filter":
    "Lebih dari {en} kontak yang cocok: persempit filternya",
  "Only a draft or paused campaign can be started":
    "Hanya kampanye draf atau yang dijeda yang bisa dimulai",
  "The campaign's template was deleted": "Template kampanye ini sudah dihapus",
  "The template is {toLowerCase} on Meta, not approved":
    "Status template di Meta: {toLowerCase}, belum disetujui",
  "{name} is not connected": "{name} tidak tersambung",
  "The campaign changed meanwhile; reload it":
    "Kampanyenya baru saja berubah; muat ulang",
  "Only a queued or sending campaign can be paused":
    "Hanya kampanye yang antre atau sedang dikirim yang bisa dijeda",
  "This campaign has already ended": "Kampanye ini sudah berakhir",
  "This call is not ours to answer": "Panggilan ini bukan untuk kita",
  "It did not work": "Tidak berhasil",
  "Unknown error": "Error tidak dikenal",
  "The lookup failed": "Pencariannya gagal",
  "This call is over": "Panggilan ini sudah selesai",
  "Someone else picked up": "Sudah diangkat orang lain",
  "It could not be answered: {error}": "Gagal diangkat: {error}",
  "Only someone on WhatsApp can be called":
    "Hanya orang di WhatsApp yang bisa ditelepon",
  "This is a made-up chat": "Ini chat contoh",
  "Calls are off for this number. The owner turns them on.":
    "Telepon mati untuk nomor ini. Pemilik yang bisa mengaktifkannya.",
  "WhatsApp hides their number": "WhatsApp menyembunyikan nomor mereka",
  "WhatsApp wants them to agree first":
    "WhatsApp meminta persetujuan mereka dulu",
  "They were asked already. WhatsApp lets you ask once a day.":
    "Sudah ditanyakan. WhatsApp hanya mengizinkan bertanya sekali sehari.",
  "This number is on a call already": "Nomor ini sedang dalam panggilan",
  "This is not possible": "Ini tidak bisa dilakukan",
  "They were not called: {error}": "Mereka tidak jadi ditelepon: {error}",
  "They were not asked: {error}": "Gagal bertanya ke mereka: {error}",
  "Only a mailbox gets newsletters":
    "Hanya kotak email yang menerima newsletter",
  "This Instagram account is not connected":
    "Akun Instagram ini tidak tersambung",
  "Company not found": "Perusahaan tidak ditemukan",
  "{name} is here already": "{name} sudah ada di sini",
  "There is one with this name": "Nama ini sudah dipakai",
  "Contact not found": "Kontak tidak ditemukan",
  "There is no chat to read yet": "Belum ada chat untuk dibaca",
  "The AI could not make sense of it. Try again.":
    "AI tidak bisa memahaminya. Coba lagi.",
  "The AI could not read it: {reason}": "AI gagal membacanya: {reason}",
  "Number not found": "Nomor tidak ditemukan",
  "The phone did not answer. Try again in a moment.":
    "HP-nya tidak menjawab. Coba lagi sebentar lagi.",
  "{name} already has this externalId": "externalId ini sudah dipakai {name}",
  "Already used by another contact": "Sudah dipakai kontak lain",
  "{name} already has this address": "Alamat ini sudah dipakai {name}",
  "{name} already uses this WhatsApp number":
    "Nomor WhatsApp ini sudah dipakai {name}",
  "{name} already uses this Instagram username":
    "Username Instagram ini sudah dipakai {name}",
  "That company is gone": "Perusahaan itu sudah tidak ada",
  "That stage is gone": "Tahap itu sudah tidak ada",
  "They have not written yet. Reach them with a template campaign.":
    "Mereka belum pernah menulis. Hubungi lewat kampanye template.",
  "They have not written yet. Connect your email to write first.":
    "Mereka belum pernah menulis. Sambungkan email Anda untuk menulis duluan.",
  "They have not written yet. Instagram lets customers go first.":
    "Mereka belum pernah menulis. Di Instagram, pelanggan yang harus mulai.",
  "A message takes {most} characters": "Satu pesan memuat {most} karakter",
  "Attach the file again: this one is not in your bucket":
    "Lampirkan lagi filenya: yang ini tidak ada di bucket Anda",
  "{name} can't send that": "{name} tidak bisa mengirim itu",
  "{platform} did not accept the message: {reason}":
    "{platform} menolak pesannya: {reason}",
  "Only on Discord or a number linked by QR code, and only what you sent":
    "Hanya di Discord atau nomor yang tersambung lewat kode QR, dan hanya pesan Anda sendiri",
  "It is too long ago for WhatsApp to change this":
    "Sudah terlalu lama untuk diubah di WhatsApp",
  "Only a text can be changed": "Hanya teks yang bisa diubah",
  "It was not changed: {error}": "Gagal diubah: {error}",
  "It was not deleted: {error}": "Gagal dihapus: {error}",
  "The AI does not answer in groups": "AI tidak menjawab di grup",
  "Shopee does not allow AI replies": "Shopee tidak mengizinkan balasan AI",
  "This message was never delivered, so it cannot take a reaction":
    "Pesan ini tidak pernah terkirim, jadi tidak bisa diberi reaksi",
  "Marketplace chats do not support reactions":
    "Chat marketplace tidak mendukung reaksi",
  "An email takes no reactions": "Email tidak bisa diberi reaksi",
  "The reaction was not accepted: {error}": "Reaksinya ditolak: {error}",
  "Media not found": "Media tidak ditemukan",
  "This file is no longer on the server": "File ini sudah tidak ada di server",
  "This attachment is no longer available from WhatsApp":
    "Lampiran ini sudah tidak tersedia di WhatsApp",
  "This attachment is no longer on Discord":
    "Lampiran ini sudah tidak ada di Discord",
  "This attachment is no longer available from {platform}":
    "Lampiran ini sudah tidak tersedia di {platform}",
  "The store lookup failed": "Pencarian di toko gagal",
  "{STAGES_MAX} stages is the most there can be":
    "Paling banyak {STAGES_MAX} tahap",
  "Deals need one stage at least": "Deal perlu minimal satu tahap",
  "An automation uses it. Change that one first.":
    "Dipakai oleh otomatisasi. Ubah yang itu dulu.",
  "Deal not found": "Deal tidak ditemukan",
  "Something in it was deleted. Load it again.":
    "Ada yang sudah dihapus di dalamnya. Muat ulang.",
  "Add a stage for deals first": "Tambahkan tahap untuk deal dulu",
  "No such detector": "Detektor itu tidak ada",
  "It failed": "Gagal",
  "Discord can't be reached. Palaloe keeps trying.":
    "Discord tidak bisa dihubungi. Palaloe terus mencoba.",
  "It was returned: the address does not take mail":
    "Emailnya dikembalikan: alamat itu tidak menerima email",
  "{FIELDS_MAX} fields is the most there can be":
    "Paling banyak {FIELDS_MAX} kolom",
  "Add something to choose from": "Tambahkan pilihan dulu",
  "This file couldn't be checked. Try again.":
    "File ini gagal diperiksa. Coba lagi.",
  "This file is blocked{why}": "File ini diblokir{why}",
  "This message has no file": "Pesan ini tidak punya file",
  "There is no file": "Filenya tidak ada",
  "The file took too long": "Filenya terlalu lama diproses",
  "No picture": "Tidak ada gambar",
  "The file could not be saved. Attach it again.":
    "File gagal disimpan. Lampirkan lagi.",
  "File not found": "File tidak ditemukan",
  "This page is too long. Add its parts one by one.":
    "Halaman ini terlalu panjang. Tambahkan per bagian.",
  "There is almost nothing on this page any more":
    "Halaman ini hampir tidak ada isinya lagi",
  "Knowledge entry not found": "Isi pengetahuan tidak ditemukan",
  "Attach the file again: this one is not in your storage":
    "Lampirkan lagi filenya: yang ini tidak ada di penyimpanan Anda",
  "An FAQ needs its question": "FAQ harus punya pertanyaan",
  Required: "Wajib diisi",
  "An FAQ has no page of its own": "FAQ tidak punya halaman sendiri",
  "This is read from its page. Change it there.":
    "Isinya dibaca dari halamannya. Ubah di sana.",
  "Switch the entry on before indexing it":
    "Aktifkan dulu sebelum mengindeksnya",
  "No active entries to index": "Tidak ada yang aktif untuk diindeks",
  "Re-indexing {queued} {entries} in the background":
    "Mengindeks ulang {queued} {entries} di belakang",
  "There is nothing to read on it": "Tidak ada yang bisa dibaca di sini",
  "This model cannot look at pictures: choose another one in AI settings":
    "Model ini tidak bisa melihat gambar: pilih yang lain di pengaturan AI",
  "There is one already": "Sudah ada",
  "{platform}'s app is not connected yet":
    "Aplikasi {platform} belum tersambung",
  "This connect link has expired or was started by someone else. Start again from Connections.":
    "Link ini sudah kedaluwarsa atau dibuat orang lain. Ulangi dari Koneksi.",
  "{platform} did not accept the connection: {error}":
    "{platform} menolak sambungannya: {error}",
  "Shopee sent no shop_id. Connect with the shop's seller account, not a main account.":
    "Shopee tidak mengirim shop_id. Sambungkan dengan akun penjual toko, bukan akun utama.",
  "TikTok Shop authorized no shop for this app. Check the app's shop authorization in Partner Center.":
    "TikTok Shop tidak memberi izin toko untuk aplikasi ini. Cek izin toko aplikasinya di Partner Center.",
  "Marketplace shop not found": "Toko marketplace tidak ditemukan",
  "{platform} needs reconnecting: {reason}":
    "{platform} perlu disambungkan lagi: {reason}",
  "This shop is not connected": "Toko ini tidak tersambung",
  "This shop's authorization ended. Reconnect it from Connections.":
    "Izin toko ini sudah berakhir. Sambungkan lagi dari Koneksi.",
  "The seller's authorization expired": "Izin dari penjual sudah habis",
  "The seller removed this app's access": "Penjual mencabut akses aplikasi ini",
  "Sync failed: {reason}": "Sinkronisasi gagal: {reason}",
  "Only images uploaded here can be sent":
    "Hanya gambar yang diunggah di sini yang bisa dikirim",
  "The image could not be read, or is over {x} MB":
    "Gambarnya tidak bisa dibaca, atau lebih dari {x} MB",
  "Nothing to send": "Tidak ada yang dikirim",
  "Only who wrote it can change it": "Hanya penulisnya yang bisa mengubah",
  "Only who wrote it can delete it": "Hanya penulisnya yang bisa menghapus",
  "Meta has no polls": "Meta tidak punya polling",
  "Set SECRETS_KEY first: keys are kept encrypted with it":
    "Isi SECRETS_KEY dulu: key disimpan terenkripsi dengannya",
  "{OWN_TOOLS_MAX} tools is the most there can be":
    "Paling banyak {OWN_TOOLS_MAX} alat",
  "{name} is one of: {join}": "{name} harus salah satu dari: {join}",
  "{name} has to be a {kind}": "{name} harus berupa {kind}",
  "Ask the customer for this first: {name}":
    "Tanyakan dulu ke pelanggan: {name}",
  "The lookup failed; try again later": "Pencariannya gagal; coba lagi nanti",
  "Not a safe address": "Alamatnya tidak aman",
  "Too big": "Terlalu besar",
  "Google Maps did not answer. Try again.":
    "Google Maps tidak menjawab. Coba lagi.",
  "There is no place in that link. Copy it from Google Maps.":
    "Tidak ada lokasi di link itu. Salin dari Google Maps.",
  "Held back by the reply check: {reason}":
    "Ditahan oleh cek balasan: {reason}",
  "Held back by the reply check": "Ditahan oleh cek balasan",
  "The reply check gave no answer. {problem}":
    "Cek balasan tidak menjawab. {problem}",
  "Snippet not found": "Balasan cepat tidak ditemukan",
  "Already used": "Sudah dipakai",
  "Write the reply or attach a file": "Tulis balasannya atau lampirkan file",
  "Required without attachments": "Wajib diisi kalau tidak ada lampiran",
  "Template not found": "Template tidak ditemukan",
  "Templates need the WhatsApp account's ID. Add it under Settings, Connections.":
    "Template perlu ID akun WhatsApp. Tambahkan di Pengaturan, Koneksi.",
  "Upload the header file again": "Unggah lagi file header-nya",
  "That file does not fit a {toLowerCase} header":
    "File itu tidak cocok untuk header {toLowerCase}",
  "A header with a file needs the Meta app's ID. Add it under Settings, Connections.":
    "Header dengan file perlu App ID Meta. Tambahkan di Pengaturan, Koneksi.",
  "Could not read the header file from storage: upload it again":
    "File header tidak bisa dibaca dari penyimpanan: unggah lagi",
  "Meta did not take the header file: {error}":
    "Meta menolak file header-nya: {error}",
  'A template named {name} in "{language}" already exists on this channel':
    'Template bernama {name} dalam bahasa "{language}" sudah ada di channel ini',
  "Pick a connected channel": "Pilih channel yang tersambung",
  "Use letters or digits in the name": "Pakai huruf atau angka di namanya",
  "Meta is reviewing or has approved this template, so it can no longer be edited. Make a new one instead.":
    "Meta sedang memeriksa atau sudah menyetujui template ini, jadi tidak bisa diubah lagi. Buat yang baru saja.",
  "Meta already knows this template: its name, language and channel stay as they are":
    "Meta sudah mengenal template ini: nama, bahasa, dan channel-nya tetap",
  "A campaign is still sending with this template. Finish or cancel it first.":
    "Masih ada kampanye yang memakai template ini. Selesaikan atau batalkan dulu.",
  "This template has already been submitted": "Template ini sudah diajukan",
  "Meta did not accept the template: {error}":
    "Meta menolak template-nya: {error}",
  "This template has not been submitted to Meta":
    "Template ini belum diajukan ke Meta",
  "Could not read the status from Meta: {error}":
    "Gagal membaca status dari Meta: {error}",
  "This server has no folder for files. Connect a bucket under Settings, Connections.":
    "Server ini tidak punya folder untuk file. Sambungkan bucket di Pengaturan, Koneksi.",
  "It is a {kind}": "Ini {kind}",
  "It is too large to look into": "Terlalu besar untuk diperiksa",
  "It may be dangerous": "Bisa jadi berbahaya",
  "This is not a voice message": "Ini bukan pesan suara",
  "This recording is too long to write out":
    "Rekaman ini terlalu panjang untuk ditulis",
  "Webhook verification failed": "Verifikasi webhook gagal",
  "Not found": "Tidak ditemukan",
  "Invalid signature": "Tanda tangan tidak cocok",
  "WhatsApp group": "Grup WhatsApp",
  "A key can't do more than you can":
    "Key tidak bisa melakukan lebih dari Anda",
  "{API_KEYS_MAX} keys is the most there can be":
    "Paling banyak {API_KEYS_MAX} key",
  "{WEBHOOKS_MAX} webhooks is the most there can be":
    "Paling banyak {WEBHOOKS_MAX} webhook",
  "It was turned off": "Sudah dimatikan",
  "The domain is set where this server runs":
    "Domainnya diatur di tempat server ini berjalan",
  "Only this network can open that": "Hanya bisa dibuka dari jaringan ini",
  "That role is not there any more": "Peran itu sudah tidak ada",
  "There is a role with this name": "Nama peran ini sudah dipakai",
  "The owner's role stays as it is": "Peran pemilik tidak bisa diubah",
  "Give the people who have it another role first":
    "Beri peran lain dulu ke orang yang memakainya",
  "That person is not on the team": "Orang itu tidak ada di tim",
  "This role may do more than yours": "Peran ini lebih tinggi dari peran Anda",
  "Choose a role": "Pilih peran",
  "You cannot change your own role": "Peran sendiri tidak bisa diubah",
  "Change your own password from your profile":
    "Ganti kata sandi Anda lewat profil",
  "You cannot remove yourself": "Tidak bisa menghapus diri sendiri",
  "An automation gives chats to them. Change that one first.":
    "Otomatisasi memberi chat ke orang ini. Ubah yang itu dulu.",
  "Only the updater": "Khusus pembaru",
  "Couldn't look for updates. Try later.":
    "Gagal mencari pembaruan. Coba lagi nanti.",
  "This is the newest version": "Ini sudah versi terbaru",
  "The updater is not running": "Pembaru tidak berjalan",
  "It was cut off": "Terputus di tengah jalan",
  "The request is too large": "Data yang dikirim terlalu besar",
  "The database cannot be reached": "Database tidak bisa dihubungi",
  "Something went wrong on our side. Try again.":
    "Ada yang salah di server. Coba lagi.",

  // The contract: what a form refuses with, and what a check found.
  "Enter at least 2 characters": "Isi minimal 2 karakter",
  "Enter a valid email, like name@company.com":
    "Isi email yang benar, contoh nama@toko.com",
  "Use at least {PASSWORD_MIN_LENGTH} characters":
    "Pakai minimal {PASSWORD_MIN_LENGTH} karakter",
  "Enter your password": "Masukkan kata sandi",
  "Enter the setup code": "Masukkan kode penyiapan",
  "Enter the code": "Masukkan kodenya",
  "Enter your current password": "Masukkan kata sandi sekarang",
  "Enter the 6 digits": "Masukkan 6 angkanya",
  "Choose a model": "Pilih model",
  "Start with http:// or https://": "Awali dengan http:// atau https://",
  "Choose a voice": "Pilih suara",
  "Enter a number, an email address, or a username like instagram:yourshop":
    "Isi nomor, alamat email, atau username seperti instagram:tokoanda",
  "{TEAM_MAX} is the most there can be": "Paling banyak {TEAM_MAX}",
  "Two letters at least": "Minimal dua huruf",
  "{CALL_WORDS_MAX} is the most there can be": "Paling banyak {CALL_WORDS_MAX}",
  "Give it a name": "Beri nama",
  "Let it see something": "Izinkan melihat sesuatu",
  "A colour such as #f5be2e": "Warna seperti #f5be2e",
  "Enter a valid email": "Isi email yang benar",
  "Like 09:00": "Contoh 09:00",
  "Not a time zone": "Bukan zona waktu",
  "Write a message": "Tulis pesan",
  "Write a reply": "Tulis balasan",
  "Say what to do": "Isi yang harus dikerjakan",
  "This does not go with it": "Ini tidak cocok dengan itu",
  "{COMMENT_MESSAGE_MAX} letters at most":
    "Maksimal {COMMENT_MESSAGE_MAX} huruf",
  "Once is enough": "Cukup sekali",
  "Choose who hears": "Pilih yang mendengar",
  "Digits only, like {example}": "Hanya angka, contoh {example}",
  "Like mail.example.com": "Contoh mail.example.com",
  "Start with https://": "Awali dengan https://",
  "Six digits": "Enam angka",
  "An address like hello@example.com": "Alamat seperti halo@example.com",
  "A port, like 587": "Port, contoh 587",
  "With its country code": "Dengan kode negaranya",
  "Must be an https:// URL": "Harus URL https://",
  "Upload the file again": "Unggah lagi filenya",
  "Write a message or attach a file": "Tulis pesan atau lampirkan file",
  "Send the file on its own": "Kirim filenya tersendiri",
  "Required with mediaUrl": "Wajib diisi bersama mediaUrl",
  "Enter a WhatsApp number with its country code, e.g. +62 812 3456 7890":
    "Isi nomor WhatsApp dengan kode negara, contoh +62 812 3456 7890",
  "Enter an Instagram username without @": "Isi username Instagram tanpa @",
  "Enter an email address": "Isi alamat email",
  "Enter a WhatsApp number": "Isi nomor WhatsApp",
  "Enter an Instagram username": "Isi username Instagram",
  "Use 1–40 letters, digits, - or _, e.g. ongkir":
    "Pakai 1–40 huruf, angka, - atau _, contoh ongkir",
  "A link button needs a URL starting with https://":
    "Tombol link perlu URL yang diawali https://",
  "A call button needs a number with its country code":
    "Tombol telepon perlu nomor dengan kode negara",
  "Use a Meta language code, e.g. id or en_US":
    "Pakai kode bahasa Meta, contoh id atau en_US",
  "Use at most {variables} variables":
    "Pakai paling banyak {variables} variabel",
  "Name each variable, in at most {variableName} characters":
    "Beri nama tiap variabel, maksimal {variableName} karakter",
  "Write the header, or pick no header":
    "Tulis header-nya, atau pilih tanpa header",
  "Variables go in the message, not the header":
    "Variabel ditaruh di pesan, bukan di header",
  "Upload the header file first": "Unggah file header-nya dulu",
  "Upload a JPG or PNG image, an MP4 video or a PDF":
    "Unggah gambar JPG atau PNG, video MP4, atau PDF",
  "Keep the file under {x} MB": "Ukuran file di bawah {x} MB",
  "Attach a JPG or PNG image, an MP4 video, an audio file, a PDF, Word or Excel file, or plain text":
    "Lampirkan gambar JPG atau PNG, video MP4, audio, PDF, Word, Excel, atau teks biasa",
  "Enter an address": "Isi alamat",
  "This is not an address": "Ini bukan alamat",
  "Say what it is": "Tulis keterangannya",
  "At most {CRM_KNOWLEDGE_FILES_MAX} files":
    "Paling banyak {CRM_KNOWLEDGE_FILES_MAX} file",
  "Write what the AI should know": "Tulis yang perlu diketahui AI",
  "Send what is to change": "Kirim yang mau diubah",
  "Expected a numeric shop id": "ID toko harus angka",
  "Four letters at most": "Maksimal empat huruf",
  "Not below zero": "Tidak boleh di bawah nol",
  "Not a currency": "Bukan mata uang",
  "Follow short links": "Ikuti link pendek",
  "Asks the shortener": "Bertanya ke layanan link pendek",
  Cloudflare: "Cloudflare",
  "Sees the domain": "Melihat domainnya",
  "Sees the link": "Melihat link-nya",
  "Google Web Risk": "Google Web Risk",
  "Stays here": "Tetap di sini",
  "Sees a fingerprint": "Melihat sidik filenya",
  "A name like inbox.example.com": "Nama seperti inbox.example.com",
  "This name only works at home": "Nama ini hanya jalan di jaringan sendiri",
  "Without a comma": "Tanpa koma",
  "Pretends to be {brand}": "Berpura-pura jadi {brand}",
  "Almost the name of {brand}": "Hampir sama dengan nama {brand}",
  "Letters that only look like others": "Huruf yang hanya mirip",
  "Written to look like another address": "Ditulis supaya mirip alamat lain",
  "Downloads a program": "Mengunduh program",
  "An address without a name": "Alamat tanpa nama",
  "Looks like bait": "Seperti umpan",
  "Hides where it goes": "Menyembunyikan tujuannya",
  "Goes somewhere else than it says": "Tujuannya berbeda dari yang tertulis",
  "Suspected phishing": "Diduga phishing",
  "Suspected malware": "Diduga malware",
  "Suspected unwanted software": "Diduga software yang tidak diinginkan",
  "On a list of harmful sites": "Ada di daftar situs berbahaya",
  "{MCP_TOOLS_MAX} is the most that can be on":
    "Paling banyak {MCP_TOOLS_MAX} yang bisa aktif",
  "Ask something": "Tulis pertanyaannya",
  "Give at least two answers": "Isi minimal dua jawaban",
  "Two answers are the same": "Ada dua jawaban yang sama",
  "Two buttons are the same": "Ada dua tombol yang sama",
  "Use at most 40 characters": "Maksimal 40 karakter",
  Program: "Program",
  "Program in disguise": "Program yang disamarkan",
  "Program inside": "Ada program di dalamnya",
  "Disk image": "Image disk",
  "Zip bomb": "Bom zip",
  "Writes outside its folder": "Menulis di luar foldernya",
  "Attacks the app that opens it": "Menyerang aplikasi yang membukanya",
  "Known malware": "Malware yang sudah dikenal",
  "Virus test file": "File uji virus",
  "Has macros": "Berisi makro",
  "Loads from the internet": "Memuat dari internet",
  "Runs when opened": "Berjalan saat dibuka",
  "Page with a script": "Halaman dengan skrip",
  "Asks for a password": "Meminta kata sandi",
  "Sends you elsewhere": "Mengarahkan ke tempat lain",
  "Has a scam link": "Berisi link penipuan",
  "Has a password": "Dikunci kata sandi",
  "Locked, with the password beside it":
    "Terkunci, kata sandinya ditulis di sampingnya",
  "Two archives in one": "Dua arsip dalam satu file",
  "Rarely sent": "Jarang dikirim orang",
  "Can't be looked into": "Isinya tidak bisa diperiksa",
  "Not what its name says": "Isinya tidak sesuai namanya",
  "Too large to check": "Terlalu besar untuk diperiksa",
  "It has to begin with https://": "Harus diawali https://",
  "This address is not allowed": "Alamat ini tidak diizinkan",
  "Use https:// here: customers' details go there":
    "Pakai https:// di sini: data pelanggan dikirim ke sana",
  "Put the key in its own field, not in the address":
    "Taruh key di kolomnya sendiri, bukan di alamat",
  "A key has no spaces in it": "Key tidak boleh ada spasi",
  "Write something": "Tulis sesuatu",
  "Use a letter or a number": "Pakai huruf atau angka",
  "Say when to use it": "Tulis kapan memakainya",
  "Pick at least one": "Pilih minimal satu",

  // The web app's own forms.
  "Give the agent a name": "Beri nama agennya",
  "Write the instructions this agent follows": "Tulis instruksi untuk agen ini",
  "Choose a language": "Pilih bahasa",
  "Use a whole number": "Pakai angka bulat",
  "Use a number above 0": "Pakai angka di atas 0",
  "Enter a whole number": "Isi angka bulat",
  "A limit must be a whole number": "Batas harus angka bulat",
  "A limit can't be below 0": "Batas tidak boleh di bawah 0",
  "Enter the contact's name": "Isi nama kontaknya",
  "Enter a valid email, e.g. name@example.com":
    "Isi email yang benar, contoh nama@example.com",
  "Write the question a customer would ask.":
    "Tulis pertanyaan yang biasa diajukan pelanggan.",
  "Write the answer the AI agent should give.":
    "Tulis jawaban yang harus diberikan AI.",
  "Give the document a title.": "Beri judul dokumennya.",
  "Add the text the AI should learn from.":
    "Tambahkan teks yang perlu dipelajari AI.",
  "Use at least {MIN_LENGTH} characters": "Pakai minimal {MIN_LENGTH} karakter",
  "Type the new password again": "Ketik lagi kata sandi barunya",
  "Pick a password different from your current one":
    "Pilih kata sandi yang berbeda dari sekarang",
  "Passwords don't match": "Kata sandinya tidak sama",
  "Give the snippet a name.": "Beri nama balasan cepatnya.",
  "Keep the name under 100 characters.": "Nama maksimal 100 karakter.",
  "Pick the word you'll type after /.": "Pilih kata yang diketik setelah /.",
  "Keep the shortcut under 32 characters.": "Singkatan maksimal 32 karakter.",
  "Use only letters, numbers, - and _ (no spaces).":
    "Hanya huruf, angka, - dan _ (tanpa spasi).",
  "Messages can be up to 4,096 characters.": "Pesan maksimal 4.096 karakter.",
  "Write a message or attach at least one file.":
    "Tulis pesan atau lampirkan minimal satu file.",
  "Add a title": "Beri judul",
  "Enter a full link that starts with https://":
    "Isi link lengkap yang diawali https://",
  "Pick a start date": "Pilih tanggal mulai",
  "Enter a start time": "Isi jam mulai",
  "Pick an end date": "Pilih tanggal selesai",
  "Enter an end time": "Isi jam selesai",
  "End must be after the start": "Selesai harus setelah mulai",

  // Words inside other sentences, and what the activity log and the changelog name.
  Owner: "Pemilik",
  "Your store": "Toko Anda",
  "File storage": "Penyimpanan file",
  "Mail server": "Server email",
  "New password": "Kata sandi baru",
  "Was {name}": "Sebelumnya {name}",
  ". Meta says: {message}": ". Kata Meta: {message}",
  rejected: "ditolak",
  paused: "dijeda",
  pending: "sedang diperiksa",
  draft: "draf",
  disabled: "dimatikan",
  approved: "disetujui",
  entry: "isi",
  entries: "isi",
  "Instagram isn't sending messages here yet. Set the webhook, then check again.":
    "Instagram belum mengirim pesan ke sini. Pasang webhook-nya, lalu cek lagi.",
  "The mail server says: {no}": "Kata server email: {no}",
  "Off-topic question held back by the reply guard":
    "Pertanyaan di luar topik, ditahan penjaga balasan",
  "The knowledge base has no answer to this question":
    "Tidak ada jawabannya di pengetahuan",
  "The AI answered {here} {most} times in {time}, which is its limit":
    "AI sudah menjawab {here} {most} kali dalam {time}, itu batasnya",
  "The AI answered in this group {maxRepliesPerGroup} times in a day, which is its limit":
    "AI sudah menjawab di grup ini {maxRepliesPerGroup} kali dalam sehari, itu batasnya",
  "The AI gave {maxRepliesPerDay} answers in a day, which is its limit":
    "AI sudah memberi {maxRepliesPerDay} jawaban dalam sehari, itu batasnya",
  them: "orang ini",
  here: "di sini",
  "an hour": "satu jam",
  "a day": "sehari",
  Unknown: "Tidak diketahui",
  "Pick another stage: one is gone": "Pilih tahap lain: ada yang sudah dihapus",
  "Pick another deal stage: one is gone":
    "Pilih tahap deal lain: ada yang sudah dihapus",
  "Pick someone else: they left the team":
    "Pilih orang lain: orang ini sudah keluar dari tim",
  "Only WhatsApp has calls": "Hanya WhatsApp yang bisa telepon",
  "The WhatsApp engine on this server was built without calls":
    "Mesin WhatsApp di server ini tidak mendukung telepon",
  "Meta says: {error}": "Kata Meta: {error}",
  "{type} says: {reason}": "Kata {type}: {reason}",
  "This contact has no WhatsApp number":
    "Kontak ini tidak punya nomor WhatsApp",
  "This contact has not messaged the Instagram account yet":
    "Kontak ini belum pernah mengirim pesan ke akun Instagram ini",
  "The 24-hour reply window has closed. The customer has to message first; WhatsApp templates come with broadcasts.":
    "Batas balas 24 jam sudah lewat. Tunggu pelanggan menulis lagi, atau hubungi lewat kampanye template.",
  "Discord no longer takes this token. Paste a new one.":
    "Discord tidak menerima token ini lagi. Tempel yang baru.",
  "Discord doesn't let this bot read messages. Switch on Message Content Intent on its Bot page, then connect it again.":
    "Discord tidak mengizinkan bot ini membaca pesan. Aktifkan Message Content Intent di halaman Bot, lalu sambungkan lagi.",
  "This bot is in more servers than one connection takes":
    "Bot ini ada di terlalu banyak server untuk satu koneksi",
  "Discord closed the connection and doesn't take it back":
    "Discord memutus koneksinya dan tidak mau menyambung lagi",
  "Enter a text": "Isi teks",
  "Enter a number": "Isi angka",
  "Enter a date": "Isi tanggal",
  "Pick one of the choices": "Pilih salah satu pilihannya",
  "Yes or no": "Ya atau tidak",
  "New messages come in late: {error}": "Pesan baru masuk terlambat: {error}",
  "Token refresh failed: {reason}": "Token gagal diperbarui: {reason}",
  "Replying to Shopee chats from here is not available yet. Reply in Shopee Seller Centre for now.":
    "Chat Shopee belum bisa dibalas dari sini. Balas di Shopee Seller Centre dulu.",
  "{platform}'s app is not connected": "Aplikasi {platform} belum tersambung",
  "This {what} is not connected": "Akun ini tidak tersambung ({what})",
  "This {what}'s authorization ended. Reconnect it from Connections.":
    "Izin akun ini sudah berakhir ({what}). Sambungkan lagi dari Koneksi.",
  shop: "toko",
  account: "akun",
  "TikTok opens replies once they write back.":
    "TikTok membuka balasan setelah mereka menulis lagi.",
  "It has no tools": "Tidak ada alatnya",
  "{MCP_SERVERS_MAX} servers is the most there can be":
    "Paling banyak {MCP_SERVERS_MAX} server",
  "This took too long already; answer with what you have":
    "Ini sudah terlalu lama; jawab dengan yang ada",
  "It failed; try again later": "Gagal; coba lagi nanti",
  "Turned off: {reason}": "Dimatikan: {reason}",
  "Could not reach it": "Tidak bisa dihubungi",
  "Test customer": "Pelanggan uji coba",
  "Replies are not possible here": "Tidak bisa membalas di sini",
  Photo: "Foto",
  Video: "Video",
  "Voice message": "Pesan suara",
  File: "File",
  Sticker: "Stiker",
  Message: "Pesan",
  "{name} refused the API key": "{name} menolak API key-nya",
  "The {name} account is out of credit": "Saldo akun {name} habis",
  "{name} is busy; try again shortly":
    "{name} sedang sibuk; coba lagi sebentar lagi",
  "{name} does not know this model": "{name} tidak mengenal model ini",
  "The AI did not answer in time": "AI tidak menjawab tepat waktu",
  "The AI's server cannot be reached": "Server AI tidak bisa dihubungi",
  "This channel is gone": "Channel ini sudah tidak ada",
  "The message is gone": "Pesannya sudah tidak ada",
  "The file is too large for Discord": "File ini terlalu besar untuk Discord",
  "The bot has no access to this channel":
    "Bot tidak punya akses ke channel ini",
  "This person takes no messages from the bot":
    "Orang ini tidak menerima pesan dari bot",
  "The bot may not do that here. Give it the permission in Discord.":
    "Bot tidak boleh melakukan itu di sini. Beri izinnya di Discord.",
  "This thread is archived": "Thread ini sudah diarsipkan",
  "It said no": "Ditolak",
  "It only speaks a version of MCP that Palaloe does not know yet":
    "Server ini memakai versi MCP yang belum dikenal Palaloe",
  "It wants to ask someone first, which is not possible":
    "Server ini mau bertanya ke orang dulu, dan itu tidak bisa",
  "It redirects elsewhere ({status}). Enter the address it leads to.":
    "Dialihkan ke tempat lain ({status}). Isi alamat tujuannya.",
  "It does not let us in ({status}). Check the key.":
    "Akses ditolak ({status}). Cek key-nya.",
  "There is nothing at this address (404)":
    "Tidak ada apa-apa di alamat ini (404)",
  "The store's answer to {path} does not match the contract: {body} {message}":
    "Jawaban toko untuk {path} tidak sesuai kontrak: {body} {message}",
  "This number is signed out. Link it again in Connections.":
    "Nomor ini sudah dikeluarkan. Sambungkan lagi di Koneksi.",
  "Signed out on the phone. Link it again.":
    "Dikeluarkan dari HP. Sambungkan lagi.",
  "The stored key can no longer be read. Paste it again.":
    "Key yang tersimpan tidak bisa dibaca lagi. Tempel ulang.",
  "This app's messages go to {host}. Change its webhook to get them here.":
    "Pesan aplikasi ini dikirim ke {host}. Ubah webhook-nya supaya masuk ke sini.",
  "WhatsApp blocks this number{expires_at}{why}":
    "WhatsApp memblokir nomor ini{expires_at}{why}",
  "WhatsApp keeps this number from starting new chats{ends_at}":
    "WhatsApp melarang nomor ini memulai chat baru{ends_at}",
  "WhatsApp closed the connection. Link the number again.":
    "WhatsApp memutus koneksinya. Sambungkan lagi nomornya.",
  " until {when}": " sampai {when}",
  "Several messages in a row did not go out. See why below.":
    "Beberapa pesan berturut-turut tidak terkirim. Lihat alasannya di bawah.",
  "Nobody has to review this template: use it in a campaign as it is":
    "Template ini tidak perlu diperiksa: langsung pakai di kampanye",
  "WhatsApp keeps this number from starting new chats for now. They have to write first.":
    "WhatsApp sedang menahan nomor ini memulai chat baru. Mereka harus menulis dulu.",
  "This number is not on WhatsApp": "Nomor ini tidak ada di WhatsApp",
  "Choose at least one channel": "Pilih minimal satu channel",
  "They work in channels that you do not":
    "Mereka memegang channel yang tidak Anda pegang",
  "You cannot change your own channels":
    "Anda tidak bisa mengubah channel Anda sendiri",
  "They do not work in this channel": "Dia tidak memegang channel ini",
  "This is not here, or not yours to see":
    "Ini tidak ada, atau bukan untuk Anda lihat",
  "Every channel": "Semua channel",
  "Works in: {channels}": "Memegang: {channels}",
  "Works in: {names}": "Memegang: {names}",
  "Works in: {names}, {length} closed": "Memegang: {names}, {length} ditutup",
  "At most {CRM_BULK_MAX} at once. Narrow it down first.":
    "Paling banyak {CRM_BULK_MAX} sekaligus. Saring dulu daftarnya.",
  "There are more of them now. Look at the list again.":
    "Sekarang jumlahnya bertambah. Lihat lagi daftarnya.",
  "Pick someone else to tell: they are gone":
    "Pilih orang lain untuk dikabari: kontaknya sudah tidak ada",
  "Pick someone": "Pilih orangnya",
  "Without { } and |": "Tanpa { } dan |",
  "Say what it stands for": "Isi nilainya",
  "This token can't say which Pages it opens.":
    "Token ini tidak bisa menyebutkan Halaman mana yang dibukanya.",
  "This token opens no Page. Generate it again, and choose yours on the way.":
    "Token ini tidak membuka Halaman mana pun. Buat lagi, dan pilih Halaman Anda di prosesnya.",
  "Messages to this Page can't be read.":
    "Pesan ke Halaman ini tidak bisa dibaca.",
  "Generate the token again with {and} added":
    "Buat token-nya lagi dengan tambahan {and}",
  "{service} no longer takes this token. Paste a new one.":
    "{service} tidak menerima token ini lagi. Tempel yang baru.",
  "Everyone would read that on Threads. Pick another way.":
    "Di Threads itu akan dibaca semua orang. Pilih jalan lain.",
  "This Facebook Page is not connected":
    "Halaman Facebook ini tidak tersambung",
  "Threads lets no app react":
    "Threads tidak membolehkan aplikasi memberi reaksi",
  "Facebook user": "Pengguna Facebook",
  "This Threads profile is not connected":
    "Profil Threads ini tidak tersambung",
  "Threads did not say whose token this is":
    "Threads tidak menyebutkan token ini milik siapa",
  "Threads returned no new token": "Threads tidak memberi token baru",
  "Threads did not take the file": "Threads tidak menerima file ini",
  "Threads is still working on the file": "Threads masih memproses file ini",
  "There is nothing to reply to": "Tidak ada yang bisa dibalas",
  "It takes pictures and videos only": "Hanya menerima gambar dan video",
};
