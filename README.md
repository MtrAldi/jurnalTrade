# JurnalTrade — Aplikasi Web Jurnal Trading (MVP v1.0)

Aplikasi web jurnal trading offline-first yang dibangun sesuai **PRD Aplikasi Web Jurnal Trading**. Dirancang untuk pencatatan transaksi cepat (< 1 menit), akurasi kalkulasi otomatis, visualisasi performa interaktif, dan evaluasi psikologi trading.

## Fitur Utama

- **Dashboard Performa**: KPI otomatis (Net P/L, Win Rate & Profit Factor, Expectancy R, Avg Win vs Avg Loss, Max Drawdown, Current Streak), grafik **Equity Curve**, **Calendar Heatmap** bulanan interaktif, performa per sesi (**Asia, London, New York**), dan peringatan aturan risiko harian dari Playbook.
- **Catat Transaksi Cepat (< 60 detik)**: Form 3 tahap (Data Eksekusi, Konteks Teknikal & Setup, Psikologi & Disiplin) dengan deteksi sesi otomatis, pratinjau live Net P/L & R-Multiple, dukungan multi-akun (**Standard USD, Cent/USC, Demo**), override Gross P/L manual, serta upload/drag-drop/paste (`Ctrl+V`) screenshot chart Before & After yang dikompres otomatis.
- **Riwayat Trade (Trade Log)**: Tabel responsif (otomatis berubah menjadi kartu di mobile), pencarian & filter multi-kolom, sorting, pagination untuk 1.000+ transaksi, **Detail Drawer** dengan lightbox zoom screenshot, aksi Edit/Duplikat/Hapus, serta **Impor/Ekspor CSV** (mendukung MT4/MT5, TradingView, Binance Futures, dan JurnalTrade CSV).
- **Analitik Mendalam (Reports)**: Breakdown performa per Setup/Strategi, Pair, Hari, Konfluensi, dampak Emosi & Kepatuhan Trading Plan (dengan deteksi otomatis *"bocor halus"*), serta histogram **Distribusi R-Multiple** (dengan indikator *cut profit terlalu dini*).
- **Playbook & Trading Plan**: Checklist entry wajib interaktif, aturan manajemen risiko terintegrasi ke Dashboard & Form, serta katalog setup ideal dengan statistik live dari Trade Log.
- **Jurnal Review (Mingguan/Bulanan)**: Form evaluasi terstruktur dengan ringkasan statistik otomatis periode terkait, rating disiplin, riwayat review, dan tombol Salin Markdown.
- **Pengaturan & Backup**: Manajemen akun & modal awal (USD/USC), pengaturan zona waktu (default **WIB / UTC+7**), **Dark Mode default** / Light Mode toggle, kustomisasi tag setup & konfluensi, Backup/Restore JSON, dan data demo siap pakai.

## Cara Menjalankan

Tidak memerlukan instalasi `npm` atau paket Python tambahan.

```bash
cd trading-journal
python3 server.py --port 8080
```

Buka browser ke `http://127.0.0.1:8080`.

> Tips: Untuk mengakses dari perangkat lain di jaringan lokal yang sama, gunakan `python3 server.py --host 0.0.0.0 --port 8080`.

## Menjalankan Uji Otomatis

```bash
cd trading-journal
node --test tests/metrics.test.mjs
```

## Pintasan Keyboard

- `N` — Buka form Catat Transaksi baru
- `Esc` — Tutup modal / detail drawer / lightbox
- `Ctrl + V` (di dalam form trade) — Tempel screenshot chart langsung ke slot aktif

## Penyimpanan Data & Privasi

Seluruh data disimpan secara lokal di browser menggunakan **IndexedDB** (dengan fallback `localStorage`). Gunakan menu **Pengaturan → Backup Lengkap (JSON)** secara berkala untuk menyimpan salinan cadangan data Anda.
