# SSD PAHANG SMART PATROL COMMAND CENTER — V6
V5 di root kekal tanpa perubahan. V6 tidak menghantar rekod sehingga projek Supabase disediakan.

## Persediaan admin (satu kali)
1. Cipta projek Supabase di https://supabase.com/dashboard pada pelan Free, menggunakan akaun organisasi yang diluluskan.
2. Dalam SQL Editor projek baharu, jalankan kandungan lengkap `setup.sql` sekali.
3. Authentication > Providers / Sign In: matikan penyertaan umum (Allow new users to sign up). Dalam Authentication > Users, cipta atau jemput akaun admin sendiri. Kata laluan tidak boleh dikongsi.
4. Salin UUID akaun daripada Authentication > Users. Dalam SQL Editor, tambah profil menggunakan contoh komen di akhir setup.sql. Tetapkan role hanya kepada 'admin' untuk pentadbir yang diluluskan; role 'member' untuk anggota.
5. Project Settings > API keys: salin **Project URL** (https://...supabase.co) dan **publishable key** (sb_publishable_...). Masukkan ke `config.js`. Jangan masukkan secret key, service_role, kata laluan database atau kata laluan akaun dalam GitHub.
6. Uji menggunakan dua akaun dummy yang berasingan: admin boleh membaca rekod; anggota hanya rekod sendiri; pengguna tanpa token tidak boleh membaca jadual. Pastikan pengguna tidak boleh menjadi admin sendiri atau mengubah rekod anggota lain. Jangan gunakan maklumat operasi sebenar sehingga ujian dan kelulusan organisasi selesai.
7. Anggota membuka /smartpatrol/v6/, log masuk, import checkpoint, setuju kepada notis rekod, mula rondaan dan tamatkan. V5 masih tersedia tetapi tidak direkodkan oleh V6.

## Batasan penting
- Tiada penjejakan GPS telefon ke server, tiada log lawatan anonim dari V5, tiada pemantauan latar. Aktiviti terakhir bersumber daripada heartbeat aplikasi ketika kelihatan; bukan bukti keberadaan atau tugas semasa.
- Checkpoint disimpan mengikut perubahan terakhir sesi; lawatan adalah laporan pengguna, bukan bukti bebas atau log audit tidak boleh dipinda. GPS ialah cadangan check-in lokal, masa lawatan ialah masa peranti. Masa mula/tamat/kemas kini server.
- Admin dashboard menunjukkan sesi terkini yang dimuat (50 setiap halaman; sehingga 1000). CSV eksport sesi dimuat. Data perlu dikawal, termasuk polisi retensi dan eksport. Buat sandaran berkala mengikut polisi organisasi.
- Pelan Free boleh dijeda jika kurang aktif dan tertakluk kepada kuota. Tiada SLA. Jangan gunakan untuk kecemasan atau sebagai satu-satunya sistem operasi kritikal.
- Jangan letakkan data anggota atau koordinat operasi dalam repository awam. Supabase memerlukan kelulusan pengurusan/IT untuk kegunaan organisasi dan data peribadi.
