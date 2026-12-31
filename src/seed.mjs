// Berita contoh (fiktif) supaya tampilan awal tidak kosong. Hapus dari Meja redaksi dengan satu klik.
import { get, run, tx, setSetting, PG } from './db.mjs';
import { plain } from './content.mjs';

const people = [['contoh_sari', 'Sari Wulandari', 'Penulis contoh, liputan daerah.'], ['contoh_bagas', 'Bagas Pratama', 'Penulis contoh, olahraga dan teknologi.'], ['contoh_made', 'Made Lestari', 'Penulis contoh, budaya dan ekonomi.']];
const A = [
  [0, 0.6, 'daerah', 'kereta', 'Kereta pagi Arunika kini singgah di tiga desa tepi sungai', 'Perjalanan dari Desa Tirta ke pusat kota yang dulu dua jam dengan perahu dan angkot kini cukup 35 menit.', 'Jembatan rel di atas Sungai Tirta.', 412,
    ['Kereta pertama berangkat pukul 05.20 dengan gerbong hampir penuh. Sebagian besar penumpangnya pedagang sayur dan pelajar yang biasanya menyeberang sungai sebelum subuh.', '#Tiga pemberhentian baru', 'Kereta kini berhenti di Tirta, Kalimaya, dan Lembah Asri. Tiap stasiun punya ruang tunggu beratap dan tempat parkir sepeda.', '>Biasanya saya bangun jam tiga. Sekarang masih sempat sarapan dengan anak.', 'Warga masih meminta satu jadwal tambahan pada sore hari, saat jam pulang sekolah.']],
  [2, 2, 'ekonomi', 'pasar', 'Pasar Kembang buka lagi, pedagang lama dapat kios yang sama', 'Setelah sembilan bulan di tempat sementara, para pedagang kembali menempati bangunan yang sudah diperbaiki.', 'Suasana pagi di lorong buah.', 268,
    ['Lorong buah kembali ramai sejak pukul lima pagi. Atapnya kini lebih tinggi dan saluran airnya diperlebar.', '-Kios lama dikembalikan ke pemilik semula', '-Lantai dibuat landai untuk gerobak', '-Tempat cuci tangan ada di setiap lorong', 'Pengelola pasar membuka meja aduan selama bulan pertama.']],
  [1, 4, 'olahraga', 'bola', 'Gol menit akhir bawa tim kampung ke final Piala Arunika', 'Putra Kalimaya menang 2-1 setelah tertinggal sejak babak pertama.', 'Pemain Putra Kalimaya menggiring bola.', 531,
    ['Stadion kecil itu bergemuruh pada menit ke-89. Umpan pendek dari sisi kiri diselesaikan dengan tendangan mendatar.', 'Final dimainkan akhir pekan ini di lapangan yang sama. Penonton diminta datang lebih awal karena tribun terbatas.']],
  [0, 7, 'gaya-hidup', 'perahu', 'Perpustakaan perahu datang tiap Rabu, anak-anak menunggu di dermaga', 'Satu perahu kayu membawa ratusan buku ke kampung yang belum punya perpustakaan.', 'Perahu buku mendekati dermaga.', 189,
    ['Begitu suara mesin terdengar, anak-anak berlari ke dermaga. Mereka boleh meminjam dua buku sampai kunjungan berikutnya.', 'Buku cerita bergambar paling cepat habis. Pengelola perahu menerima sumbangan buku yang masih layak baca.']],
  [1, 11, 'daerah', 'hujan', 'Hujan turun seharian, warga pusat kota beralih jalan kaki', 'Beberapa ruas jalan tergenang setinggi mata kaki, tetapi trotoar baru tetap bisa dilewati.', 'Pejalan kaki di pusat kota.', 146,
    ['Genangan mulai surut menjelang malam. Petugas membersihkan saluran di empat titik yang tersumbat daun.', 'Warga bisa mengirim foto saluran tersumbat lewat kantor kelurahan terdekat.']],
  [2, 20, 'ekonomi', 'kopi', 'Petani kopi Lembah Asri panen lebih awal tahun ini', 'Buah merah matang tiga minggu sebelum jadwal. Petani berbagi tenaga agar panen tidak terlambat.', 'Petani memetik buah kopi matang.', 97,
    ['Keluarga petani di lereng utara mulai memetik sejak awal pekan. Mereka bergiliran membantu kebun tetangga.', 'Buah dipilih satu per satu, lalu dijemur di halaman rumah selama dua pekan.']],
  [1, 28, 'teknologi', 'ponsel', 'Dari satu ponsel, karang taruna membuat kabar kampung sendiri', 'Mereka memotret, menulis, dan memeriksa fakta bersama sebelum berita dibagikan.', 'Menulis kabar langsung dari ponsel.', 204,
    ['Setiap tulisan dibaca minimal dua orang sebelum terbit. Mereka memeriksa nama, tempat, dan waktu kejadian.', '#Tiga pertanyaan sebelum terbit', '-Siapa yang melihat langsung?', '-Apakah fotonya milik sendiri?', '-Apakah pihak yang disebut sudah dihubungi?']],
  [2, 40, 'budaya', 'batik', 'Motif batik sungai digambar ulang oleh perajin muda', 'Belasan motif lama disalin dari kain keluarga agar bisa dipelajari lagi.', 'Canting dan motif bunga sungai.', 122,
    ['Kain tertua dipinjam dari lemari nenek salah satu perajin. Garisnya disalin perlahan di atas kertas sebelum dipindahkan ke kain.', 'Hasilnya akan dipamerkan di balai kota dan bisa dilihat tanpa tiket.']],
];
const block = s => s[0] === '#' ? { t: 'h', r: [{ s: s.slice(1) }] } : s[0] === '>' ? { t: 'q', r: [{ s: s.slice(1) }] } : s[0] === '-' ? { t: 'li', r: [{ s: s.slice(1) }] } : { t: 'p', r: [{ s }] };

export async function seed() {
  // Database online tidak diisi contoh, kecuali diminta dengan CONTOH=1.
  if (process.env.TANPA_CONTOH === '1' || (PG && process.env.CONTOH !== '1') || await get(`SELECT 1 x FROM settings WHERE k='seeded'`)) return;
  await tx(async () => {
    const now = Date.now(), ids = [];
    for (const p of people) ids.push((await get('INSERT INTO users(username,name,bio,sample,created) VALUES(?,?,?,1,?) RETURNING id', ...p, now)).id);
    for (const [who, hours, cat, img, title, lead, cap, views, body] of A) {
      const blocks = body.map(block), t = now - Math.round(hours * 36e5);
      await run(`INSERT INTO articles(slug,title,lead,category,cover,caption,body,search,author_id,status,views,sample,pinned,created,updated,published) VALUES(?,?,?,?,?,?,?,?,?,'published',?,1,?,?,?,?)`,
        `contoh-${img}`, title, lead, cat, `/contoh/${img}.svg`, cap, JSON.stringify(blocks), [title, lead, plain(blocks), cat].join(' ').toLowerCase(), ids[who], views, 0, t, t, t);
    }
    await setSetting('seeded', '1');
  });
}
