# Pasar Hanakau

Marketplace multi-penjual untuk tahap awal Desa Hanakau Jaya, Kecamatan Sungkai Utara, Kabupaten Lampung Utara, Lampung.

## Status saat ini

Pasar Hanakau adalah marketplace web/PWA yang terhubung ke Supabase dan di-host melalui GitHub Pages, dengan empat varian aplikasi Android internal (Pembeli, Penjual, Driver, dan Admin).

Website: https://berniaja5036-blip.github.io/PASAR-HANAKAU/

**Status uji perangkat:** pemilik proyek telah menguji langsung keempat aplikasi Android (Buyer, Seller, Driver, dan Admin) di HP dan melaporkan semuanya berjalan aman. Build Android bertanda tangan untuk empat varian juga berhasil di GitHub Actions. Pengujian tersebut merupakan uji internal; peluncuran publik tetap menunggu penyelesaian pemeriksaan operasional dan keamanan yang tercantum di bawah.

## Fitur yang sudah dibangun

- Login dan pendaftaran Buyer, Seller, dan Driver; akses Admin terpisah serta persetujuan peran Seller/Driver.
- Pengajuan dan moderasi toko, katalog, persetujuan produk, serta pengelolaan produk oleh pemilik toko.
- Pencarian dan filter produk, wishlist, keranjang multi-toko, dan fitur beli kembali dari pesanan sebelumnya.
- Checkout melalui Edge Function; harga, stok, voucher, koordinat, dan ongkir diperiksa di server. Kunci idempotensi mencegah pesanan ganda saat permintaan diulang.
- Riwayat pesanan, permintaan pembatalan, status pengiriman, penugasan driver, peta rute, dan ketersediaan driver.
- Chat Buyer–Seller dengan lampiran privat, ulasan produk, dan penilaian driver.
- Panel Admin untuk moderasi akun/toko/produk, statistik, laporan, voucher, pesanan, driver, dan tagihan komisi.
- Notifikasi di dalam aplikasi dan backend Web Push/VAPID.

Fitur-fitur tersebut sudah memiliki implementasi kode/database. Uji simulasi database dalam transaksi yang di-rollback telah lulus untuk pembatasan peran Buyer/Seller/Driver/Admin, pengiriman ulasan dan rating setelah pesanan diterima, serta checkout voucher 10%. Pemilik proyek juga telah menyelesaikan uji langsung keempat aplikasi Android di HP. Backup database dan Storage terbaru telah berhasil divalidasi serta dipulihkan pada runner sementara pada 22 Desember 2026. Pemulihan ke proyek Supabase baru dan uji penerimaan transaksi operasional dengan pengguna nyata belum diklaim selesai.

## Batasan yang masih berlaku

- **Tarif ongkir masih nonaktif.** Checkout saat ini menghasilkan ongkir Rp0; jangan menganggapnya sebagai tarif final atau mengaktifkannya sebelum uji jarak jalan dan penyimpanan tarif selesai.
- Pembayaran pesanan pembeli saat ini **COD saja** (bayar langsung saat barang diterima); tidak ada payment gateway, top-up, atau dompet saldo. Pembayaran barang kepada penjual dan biaya pengantaran kepada driver masih diselesaikan di luar aplikasi.
- Notifikasi dalam aplikasi/Web Push telah diuji dan diterima pada pengujian sebelumnya. Build Android terakhir yang tercatat tidak menampilkan validasi konfigurasi Firebase khusus untuk varian Seller, Driver, dan Admin; karena itu jangan menjanjikan notifikasi FCM native pada ketiga varian tersebut sampai konfigurasi masing-masing diverifikasi. Setiap akun/perangkat tetap perlu mengaktifkan notifikasi sendiri.
- WhatsApp belum terintegrasi.
- Aplikasi Android internal memiliki empat varian: Pembeli (beranda dan keranjang native), Penjual, Driver, dan Admin. Keempatnya memakai backend marketplace yang sama; panel Penjual/Driver/Admin masih berbasis WebView. Pemilik proyek telah menguji keempat aplikasi pada HP dan melaporkan semuanya berjalan aman. Build APK/AAB bertanda tangan terakhir berhasil pada 10 Desember 2026; artefak GitHub Actions tersedia sampai 10 Maret 2027. Build tersebut menggunakan versionCode 6 dan versionName 1.4.0. Uji kompatibilitas di banyak model Android dan pemulihan penuh ke proyek Supabase baru belum dilakukan.
- Ulasan produk dan penilaian driver dapat dikirim pembeli setelah pesanan diterima. Katalog kini menampilkan rata-rata dan jumlah ulasan produk; rincian pesanan menampilkan ringkasan rating driver. Teks ulasan dan identitas pembeli tetap tidak dibuka ke publik.
- Validasi arsip backup database/Storage dan pemulihan pada runner terisolasi telah lulus pada 12 November 2026 (73 tabel database dan 8 file dari 4 bucket Storage). Pemulihan ke proyek Supabase baru belum diuji. Uji penerimaan langsung di perangkat dan pemeriksaan privasi operasional tetap perlu sebelum peluncuran publik.

**Status backup terbaru (22 Desember 2026):** workflow backup database berhasil, workflow backup Storage berhasil, dan workflow validasi backup gabungan berhasil. Validasi memeriksa checksum, mendekripsi arsip, memeriksa struktur PostgreSQL, memulihkan database ke PostgreSQL sementara, serta mengekstrak arsip Storage dan memeriksa keempat bucket. Artefak backup GitHub tetap disimpan 14 hari; unduh salinan ke penyimpanan milik sendiri secara berkala. Keberhasilan pemulihan sementara bukan pengganti uji pemulihan penuh pada proyek Supabase terpisah.

## Aplikasi Android (empat varian uji coba internal)

Keempat varian adalah aplikasi hybrid Android yang memakai backend Supabase Pasar Hanakau yang sama. Aplikasi saat ini **bukan Trusted Web Activity (TWA)**.

- **Pembeli** — Application ID `id.pasarhanakau.mobile`. Memiliki beranda, pencarian katalog, detail produk, dan keranjang native. Login, checkout COD, riwayat pesanan, chat, serta akun dibuka melalui jalur khusus `/buyer/?client=buyer`.
- **Penjual** — Application ID `id.pasarhanakau.seller`. Membuka situs marketplace dengan parameter client=seller, lalu memilih halaman masuk Penjual secara otomatis. Pengelolaan toko dan pesanan masih memakai WebView.
- **Driver** — Application ID `id.pasarhanakau.driver`. Membuka situs marketplace dengan parameter client=driver, lalu memilih halaman masuk Driver secara otomatis. Panel tugas dan peta masih memakai WebView, bukan layar native.
- **Admin** — Application ID `id.pasarhanakau.admin`. Membuka situs marketplace dengan parameter client=admin, lalu memilih halaman masuk Admin secara otomatis. Pendaftaran mandiri Admin tetap disembunyikan; hak Admin harus berasal dari backend yang berwenang.
- Keempat varian saat ini memakai konfigurasi versi yang dikelola bersama. Pertahankan seluruh Application ID dan signing key yang sudah digunakan agar pembaruan setiap aplikasi tetap dapat dipasang di atas versi sebelumnya.
- Parameter `client` hanya mengatur navigasi awal aplikasi, **bukan** pemberian hak akses. Otorisasi tetap harus ditegakkan oleh Supabase Auth, RLS, RPC, dan Edge Functions. Aplikasi Driver/Admin tidak otomatis menyetujui atau menaikkan peran akun.
- Workflow `.github/workflows/android-twa.yml` membangun APK dan AAB bertanda tangan untuk keempat varian melalui GitHub Actions. Artefak disimpan selama 90 hari. Nama file workflow tersebut bersifat historis; build saat ini tetap menghasilkan aplikasi WebView, bukan TWA.
- Integrasi notifikasi FCM native saat ini baru dikonfigurasi untuk varian Pembeli. Varian Driver dan Admin belum mempunyai konfigurasi Firebase aplikasi masing-masing; jangan menganggap notifikasi native Android sudah tersedia pada kedua varian tersebut.
- APK/AAB adalah paket untuk **uji internal**, bukan bukti siap rilis publik. Uji instalasi dan pembaruan ketiga paket, login dengan akun uji sesuai peran, pembatasan akses, tautan eksternal, lokasi, unggahan, notifikasi, dan perilaku saat offline pada perangkat fisik.
- Website/PWA tetap dipublikasikan terpisah melalui GitHub Pages. Aplikasi Pembeli memakai jalur `/buyer/`; aplikasi Penjual/Driver/Admin memakai root website dengan parameter peran. Jangan mengubah origin atau Application ID tanpa rencana migrasi dan pengujian pembaruan.
- Jangan mengunggah AAB ke Play Store atau menyebut APK sebagai rilis publik sebelum uji perangkat, audit privasi, dan persyaratan Play Console benar-benar selesai. Jangan pernah menyimpan keystore atau kata sandinya di repositori/chat.


## Peran

- **Admin:** moderasi akun, toko, produk, pesanan, driver, voucher, statistik, dan komisi.
- **Buyer:** melihat katalog, menyimpan wishlist, berbelanja, checkout, chat, dan melacak pesanan.
- **Seller:** mengelola toko/produk, menerima pesanan, chat, dan melihat tagihan komisi.
- **Driver:** melihat ketersediaan dan tugas yang ditugaskan, lalu memperbarui status penjemputan/pengantaran.

## Database dan deployment

- Backend: Supabase (Auth, PostgreSQL, Row Level Security, Storage, RPC, Edge Functions).
- Repositori: `berniaja5036-blip/PASAR-HANAKAU`, branch `main`.
- Website: GitHub Pages melalui GitHub Actions.
- Migrasi database berada di `supabase/migrations/`. Jangan menjalankan ulang migrasi yang sudah diterapkan atau menjalankan seluruh file SQL sebagai satu batch.

**Status rekonsiliasi migrasi (15 November 2026):** pemeriksaan langsung hari ini menemukan 87 catatan migrasi Supabase dan 87 file kanonis di `supabase/migrations/`, dengan 87 pasangan versi/nama cocok, tanpa versi hilang, file tambahan, atau prefix duplikat. Tujuh sumber migrasi yang sebelumnya hilang sudah dipulihkan dari riwayat SQL produksi; isi SQL dicocokkan dan tidak dieksekusi ulang. Migrasi COD-only `20261115082931_disable_legacy_buyer_order_transfer.sql` tercatat di kedua sisi. Sebelum perubahan database berikutnya, cocokkan kembali `supabase migration list --remote` dengan file kanonis dan pastikan backup serta lingkungan uji terisolasi tersedia. Jangan menjalankan arsip, mengulang migrasi, atau mengubah tabel riwayat migrasi secara manual. Lihat `DATABASE_MIGRATION_RECONCILIATION.md` untuk rincian dan prosedur aman.

### Backup otomatis database dan Storage

Dua workflow backup terpisah tersedia di GitHub Actions. Keduanya berjalan setiap Senin dini hari WIB dan dapat dijalankan manual dari tab Actions:

- **Database backup (weekly and manual):** dump PostgreSQL terenkripsi.
- **Storage backup (weekly and manual):** mengunduh seluruh objek dari bucket `product-images`, `profile-avatars`, `driver-private-documents`, dan `chat-attachments`, lalu mengarsipkan dan mengenkripsinya.

Pastikan Repository secrets berikut tersedia di GitHub (Settings → Secrets and variables → Actions):

1. `SUPABASE_DB_URL`: connection string database dari tombol **Connect** di Supabase Dashboard. Gunakan session pooler bila koneksi langsung tidak tersedia dari runner.
2. `SUPABASE_ACCESS_TOKEN`: Personal Access Token Supabase untuk mengakses Storage melalui CLI. Buat dari pengaturan akun Supabase; berikan hanya akses yang diperlukan dan jangan pernah menaruh token di chat atau commit.
3. `BACKUP_ENCRYPTION_PASSPHRASE`: frasa sandi kuat khusus untuk mengenkripsi backup. Simpan di tempat aman terpisah; tanpa frasa ini backup tidak dapat dibuka.

Setiap artefak disimpan GitHub selama 14 hari. Unduh salinan berkala ke tempat penyimpanan milik sendiri sebelum kedaluwarsa. Backup Storage berisi file objek; metadata bucket dan objek juga ada di database. Jangan kirim connection string, token, password, atau frasa sandi ke chat/repositori. Backup belum dianggap selesai sampai workflow berhasil, file diunduh, dan prosedur pemulihannya diuji pada lingkungan terpisah. Artefak backup GitHub bukan arsip permanen.

## Keamanan

- Jangan memasukkan kata sandi, service-role key, atau rahasia ke repositori maupun browser.
- Hak akses harus ditegakkan oleh RLS, hak SQL, dan fungsi database, bukan hanya tampilan.
- Jangan mengaktifkan pembayaran uang sungguhan sebelum integrasi penyedia pembayaran, verifikasi callback, rekonsiliasi, refund, dan pemeriksaan kepatuhan selesai.
- Pertahankan backup dan uji perubahan di lingkungan yang sesuai sebelum peluncuran.

## Tahap berikutnya

1. Aktifkan **Leaked Password Protection** di Supabase Authentication → Password Security; fitur ini masih terdeteksi nonaktif oleh pemeriksaan Supabase.
2. Tinjau 31 peringatan fungsi `SECURITY DEFINER` satu per satu. Pemeriksaan saat ini memastikan tidak ada fungsi pada schema `public` yang dapat dieksekusi oleh role `anon`; jangan mencabut akses `authenticated` secara massal karena sejumlah RPC memang dipakai aplikasi dan memiliki pemeriksaan admin/kepemilikan di dalam fungsi.
3. Tinjau peringatan beberapa kebijakan RLS permisif pada tabel iklan dan pembayaran. Ini merupakan peringatan optimasi; jangan mengubah kebijakan tanpa uji regresi karena beberapa kebijakan sengaja menggabungkan akses admin, seller, dan buyer.
4. Pastikan konfigurasi Firebase native tersedia dan diuji terpisah untuk setiap varian yang membutuhkan notifikasi FCM. Jangan menganggap build berhasil sebagai bukti notifikasi native aktif.
5. Sebelum menerima transaksi publik, lakukan uji operasional dengan akun uji dan transaksi tanpa uang sungguhan: pesanan COD, pembatalan, penugasan driver, komisi bulanan, iklan, voucher, dan penyelesaian ongkir sesuai kebijakan yang benar-benar diaktifkan.
6. Lakukan uji pemulihan backup pada proyek Supabase terpisah sebelum menjadikan prosedur pemulihan sebagai rencana darurat produksi.
