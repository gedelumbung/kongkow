# KongKow

Aplikasi video meeting berbasis web (mirip Google Meet) — **tanpa daftar, tanpa login, tanpa instal**.
Isi nama → buat room → bagikan tautan. Hingga 25 peserta dengan kamera aktif + screen share.

Mengikuti **PRD KongKow v1.0** + **Addendum "Instant Guest Mode & Host Secret Authentication"**.

| Lapisan | Teknologi |
|---|---|
| Frontend | Vue 3 + Vite + Tailwind CSS v4 (SPA di Netlify) |
| Token & moderasi | Netlify Functions (`netlify/functions/*`) |
| Data room & chat | Supabase PostgreSQL (anon key, tanpa Supabase Auth) |
| Chat, reaksi, raise hand | Supabase Realtime (Broadcast + Presence) |
| Audio/video/screen | LiveKit SFU (Cloud atau self-hosted Docker) |

## Setup

### 1. Supabase
1. Buat project di [supabase.com](https://supabase.com).
2. Buka **SQL Editor** → jalankan isi [`supabase/migrations/001_init.sql`](supabase/migrations/001_init.sql).
3. Catat **Project URL**, **anon key**, dan **service_role key** (Settings → API).

### 2. LiveKit
- **Cloud**: buat project di [cloud.livekit.io](https://cloud.livekit.io) → catat URL `wss://…`, API key & secret.
- **Self-hosted**: `docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp livekit/livekit-server --dev`
  (dev: key `devkey`, secret `secret`, URL `ws://localhost:7880`). Untuk produksi ikuti panduan deploy LiveKit.

Pindah dari Cloud ke self-hosted cukup dengan mengganti `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` — frontend menerima URL server dari `/api/get-token`.

### 3. Environment
```bash
cp .env.example .env   # lalu isi nilainya
```
Di Netlify, set variabel yang sama di **Site configuration → Environment variables**.
`SUPABASE_SERVICE_ROLE_KEY` **wajib** dan hanya untuk server — jangan beri prefix `VITE_`.

### 4. Jalankan lokal
```bash
npm install
npx netlify dev        # http://localhost:8888 — Vite + Functions (/api/*)
```
`npm run dev` saja hanya menjalankan frontend; `/api/*` membutuhkan `netlify dev`.

### 5. Deploy
Hubungkan repo ke Netlify (build `npm run build`, publish `dist` — sudah di `netlify.toml`).
Opsional: daftarkan `https://<situs>/api/livekit-webhook` sebagai webhook LiveKit agar `room_participants.left_at` terisi.

## Cara kerja identitas & host

- **guest_id** — UUID v4 di `localStorage.kongkow_guest_id`; dipakai sebagai identity LiveKit.
- **display_name** — `localStorage.kongkow_display_name`, auto-fill di beranda & Pre-Join (maks. 50 karakter).
- **host_secret** — 32-byte hex dibuat di browser saat membuat room, disimpan di `localStorage.kongkow_host_{room_code}`.
  Database hanya menyimpan `SHA-256(host_secret)`. Server membandingkan hash (constant-time) dan menerbitkan token
  LiveKit dengan `roomAdmin: true` + flag `is_host` hanya jika cocok.
- Refresh (F5) di dalam room langsung menyambung kembali dengan guest_id, nama, dan status host yang sama.
- Hak host terikat pada browser pembuat room. Hapus data browser = kehilangan hak host room tersebut.

### Keamanan database
- Klien tidak punya akses SELECT/UPDATE/DELETE langsung ke tabel. Validasi room memakai RPC `get_room(code)` yang tidak
  mengembalikan `host_secret_hash` dan tidak bisa dipakai untuk me-list semua room aktif.
- INSERT `rooms` publik hanya untuk kolom tertentu (`is_active` selalu default `true`).
- Catatan: `REVOKE SELECT (kolom)` saja tidak efektif bila grant level-tabel masih ada (default Supabase), jadi migrasi
  mencabut grant level-tabel terlebih dahulu.

## API (Netlify Functions)

| Endpoint | Body | Fungsi |
|---|---|---|
| `POST /api/get-token` | `room_code, guest_id, display_name, host_secret?` | Validasi room → JWT LiveKit → `{ token, url, identity, is_host }` |
| `POST /api/moderate` | `room_code, host_secret, action, identity?` | `mute`, `mute_all`, `stop_share`, `kick` (khusus host) |
| `POST /api/end-room` | `room_code, host_secret` | `is_active = false` + `deleteRoom` di LiveKit |
| `POST /api/livekit-webhook` | (dari LiveKit) | Mengisi `left_at` |
| `cleanup-rooms` (terjadwal, tiap jam) | — | Auto-expire room |

**Auto-expire:** room ditutup jika aktivitas terakhirnya (yang terbaru dari `created_at`, `scheduled_at`, `last_active_at`)
lebih dari 24 jam lalu **dan** tidak ada peserta di LiveKit. Dicek oleh scheduled function dan juga saat ada yang mencoba join.
`scheduled_at` dan `last_active_at` ikut dihitung agar room terjadwal dan tautan yang rutin dipakai tidak ikut kedaluwarsa.

## Fitur

- Buat room instan (`xxx-yyyy-zzz`, tautan `/room/{code}`; `/{code}` juga diarahkan) & room terjadwal.
- Pre-Join: preview kamera, meter level mic, pilihan mic/kamera/speaker, join dengan mic/kamera mati.
- Grid adaptif 1–25 tile per halaman (6 di mobile, 12 di tablet). Pembicara aktif diberi bingkai dan dipromosikan ke halaman 1.
- Simulcast 720p/360p/180p, VP8, Dynacast, adaptive stream. Indikator jaringan Baik/Sedang/Buruk.
- `Ctrl/⌘+D` mic, `Ctrl/⌘+E` kamera.
- Screen share 1080p@15fps (content hint `detail`) + audio tab/sistem. Stage view 80/20, full screen, pin.
  Konfirmasi take-over (single presenter).
- Chat (link clickable, unread badge, riwayat tersimpan), raise hand berurutan, floating emoji reactions.
- Host: mute peserta / mute all, hentikan screen share, kick, akhiri meeting untuk semua.
- Suara notifikasi (disintesis Web Audio API, tanpa file audio): peserta join, pesan chat masuk, peserta/diri sendiri keluar.
  Bisa dimatikan lewat **More options → Notification sounds**.

## Struktur
```
netlify/functions/   get-token, moderate, end-room, livekit-webhook, cleanup-rooms
netlify/lib/         helper bersama (Supabase admin, verifikasi host, LiveKit RoomService)
supabase/migrations/ skema + RLS + RPC
src/composables/     useGuest (identitas), useMeeting (LiveKit), useRoomRealtime (Supabase Realtime), useMicLevel
src/components/      PreJoin, MeetingRoom, VideoGrid, StageView, ParticipantTile, ControlBar, Chat/Participants panel, …
src/views/           HomeView, RoomView
```
