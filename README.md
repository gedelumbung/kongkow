# KongKow

**Browser-based video meetings with no sign-up, no login and no install.**
Enter your name, create a room, share the link. Up to 25 participants with cameras on, plus screen sharing.

- **No accounts.** Each browser gets an anonymous guest identity. Host rights belong to the browser that created the room.
- **Long-lived links.** A room link keeps working for as long as it is used at least once a year.
- **Session-scoped chat.** Messages are kept while a call is running and are deleted once everyone has left.

![KongKow meeting grid](landing/assets/screenshots/meeting.png)

---

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Deploying to Netlify](#deploying-to-netlify)
- [How identity and host rights work](#how-identity-and-host-rights-work)
- [Room and chat lifecycle](#room-and-chat-lifecycle)
- [Security model](#security-model)
- [API reference](#api-reference)
- [Project structure](#project-structure)
- [Troubleshooting](#troubleshooting)

---

## Screenshots

| Home | Pre-join |
|---|---|
| ![Home page with the create-room form](landing/assets/screenshots/home.png) | ![Pre-join screen with camera preview and device pickers](landing/assets/screenshots/prejoin.png) |
| **Screen sharing (stage view)** | **Participants panel and host controls** |
| ![A participant presenting slides in stage view](landing/assets/screenshots/screen-share.png) | ![People panel with mute all and per-participant controls](landing/assets/screenshots/participants.png) |

<p align="center">
  <img src="landing/assets/screenshots/mobile.png" alt="KongKow on a phone during a screen share" width="280">
</p>

<sub>The people in these screenshots are illustrated stand-ins fed into Chrome's fake camera; the app UI is captured as-is.</sub>

---

## Features

**Rooms**
- Instant rooms with human-friendly codes (`xxx-yyyy-zzz`), shared as `/room/{code}`. A bare `/{code}` link redirects there too.
- Scheduled rooms with a title, description and start time, with **Add to Google Calendar** and an `.ics` download (Apple Calendar, Outlook, …). Calendar events default to one hour.
- A "Your rooms" list on the home page, stored in the browser.

**Before joining**
- Camera preview and a live microphone level meter.
- Pickers for microphone, camera and speaker.
- Mic and camera switches for how you join. Your name and device choices are remembered.
- Background effects, previewed before joining: slight or strong blur, built-in backgrounds (office, living room, library, beach, aurora, dusk), or your own image. Uploaded images are stored only in your browser (IndexedDB), up to 6, and never sent to the server.
- See who is already in the call ("Raka and Nadia are in this call"), with the host marked. The list refreshes every few seconds.

**In the call**
- Adaptive grid of 1–25 tiles per page: up to 6 on mobile and 12 on tablet. The active speaker is highlighted and moved to page 1.
- Simulcast at 720p/360p/180p (VP8), with Dynacast and adaptive streaming.
- Per-participant network quality indicator (Good / Fair / Poor).
- Keyboard shortcuts: `Ctrl/⌘+D` toggles the mic and `Ctrl/⌘+E` toggles the camera.
- Screen sharing:
  - 1080p at 15 fps, with tab or system audio.
  - Stage view with the shared screen at 80% and the participant strip at 20%, plus full screen and pinning.
  - One presenter at a time, with a confirmation step before taking over from the current presenter.
- Layouts: **Auto**, **Tiled** (presentations shown as tiles), **Spotlight** and **Sidebar**, under **More options → Change layout**. The choice is remembered per browser.
- Picture-in-picture window (Chrome/Edge) at any time from **More options**, and automatically while you present.
- Background blur or image in **More options → Settings & background**. It runs on your device with [`@livekit/track-processors`](https://github.com/livekit/track-processors-js); the model is loaded only when an effect is first turned on. The last choice is remembered for the next call.
- Chat with clickable links and an unread badge. The host can pin a message for everyone.
- **Activities** panel:
  - **Polls**: the host starts a poll; everyone votes and sees live results. The host can end or delete it.
  - **Q&A**: anyone asks and upvotes questions; the host marks them answered.
  - **Whiteboard**: draw together with colors and pen sizes, undo your own strokes (`Ctrl/⌘+Z`), download as PNG. The host can clear it for everyone.
- Raise hand, kept in the order hands were raised.
- Floating emoji reactions.
- Notification sounds when someone joins, a message arrives, or someone leaves. They are synthesized with the Web Audio API (no audio files) and can be turned off in **More options → Notification sounds**.
- Refreshing the page (F5) brings you back to the pre-join screen. Your identity, name, device choices and host status are kept.

**Breakout rooms**
- The host splits the call into 1–8 breakout rooms, at random or by hand, with custom names and an optional timer. People move automatically, with their mic and camera kept as they were.
- While the rooms are open, the host can visit any room, move people, change the timer, send an announcement to every room, and close them all.
- Participants can return to the main room and rejoin their own breakout room. Refreshing brings them back to the room they were in.

**Host controls**
- Mute one participant or everyone (in the room you are in).
- Stop someone's screen share.
- Remove a participant.
- End the call for everyone, including breakout rooms. The room link stays valid afterwards.

---

## Architecture

| Layer | Technology |
|---|---|
| Frontend | Vue 3, Vite, Tailwind CSS v4. A single-page app hosted on Netlify. |
| Tokens & moderation | Netlify Functions (`netlify/functions/*`) |
| Room data & chat history | Supabase PostgreSQL. The browser uses the anon key and Supabase Auth is not used. |
| Live chat, reactions, raise hand | Supabase Realtime (Broadcast + Presence) |
| Audio, video, screen share | LiveKit SFU (LiveKit Cloud or self-hosted) |

```
 Browser (Vue SPA)
   │  create room / read room / chat history  ──►  Supabase (anon key, RPCs only)
   │  chat, reactions, hands (realtime)       ──►  Supabase Realtime
   │  /api/get-token, /api/moderate, ...      ──►  Netlify Functions ──► Supabase (service role)
   │                                                                 └─► LiveKit RoomService
   └─ media (WebRTC)                          ──►  LiveKit SFU
```

The frontend never receives LiveKit credentials. It gets a short-lived JWT and the server URL from `/api/get-token`. To switch between LiveKit Cloud and a self-hosted server, change the `LIVEKIT_*` variables; no code changes are needed.

---

## Getting started

### Prerequisites

- Node.js **22** (Vite 8 needs Node ≥ 20.19)
- A [Supabase](https://supabase.com) project (the free tier is fine)
- A LiveKit server: either [LiveKit Cloud](https://cloud.livekit.io) or a self-hosted instance via Docker
- [Netlify CLI](https://docs.netlify.com/cli/get-started/), which runs the functions locally

### 1. Set up Supabase

1. Create a project.
2. Open **SQL Editor** and run the migrations in [`supabase/migrations/`](supabase/migrations/) **in order**:

   | File | Purpose |
   |---|---|
   | `001_init.sql` | Tables, row-level security, column grants and RPCs |
   | `002_grant_service_role.sql` | Explicit grants for `service_role`, which newer projects need |
   | `003_permanent_links.sql` | Reopens rooms that were closed by the old 24-hour expiry rule |
   | `004_livekit_configs.sql` | Settings table for the active LiveKit config, and per-config usage tracking |
   | `005_breakout_rooms.sql` | Breakout rooms |

3. In **Project Settings → API Keys**, copy:
   - the **Project URL**
   - the **publishable / anon** key
   - the **secret / service_role** key

### 2. Set up LiveKit

- **LiveKit Cloud:** create a project, then copy the `wss://…` URL, the API key and the API secret.
- **Self-hosted (local development):**
  ```bash
  docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp livekit/livekit-server --dev
  ```
  This uses URL `ws://localhost:7880`, key `devkey` and secret `secret`. For production, follow the [LiveKit deployment guide](https://docs.livekit.io/home/self-hosting/deployment/).

### 3. Configure environment variables

```bash
cp .env.example .env
```

Fill in the values. See [Configuration](#configuration) for what each one does.

### 4. Run locally

```bash
npm install
npx netlify dev        # http://localhost:8888 (Vite + Functions under /api/*)
```

`npm run dev` starts only the Vite frontend on port 5173. The `/api/*` endpoints need `netlify dev`.

### Scripts

| Command | Description |
|---|---|
| `npm run dev` | Vite dev server only (no functions) |
| `npm run dev:netlify` | Vite and Netlify Functions together |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Preview the production build |

---

## Configuration

| Variable | Where it is used | Description |
|---|---|---|
| `VITE_SUPABASE_URL` | Browser | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Browser | Supabase publishable / anon key |
| `VITE_ENABLE_GOOGLE_LOGIN` | Browser | Optional. `true` shows **Sign in with Google**. See [Optional Google sign-in](#optional-google-sign-in). |
| `SUPABASE_URL` | Functions | Supabase project URL, usually the same value as above |
| `SUPABASE_SERVICE_ROLE_KEY` | Functions | **Required.** Supabase secret / service-role key |
| `LIVEKIT_URL` | Functions | `wss://<project>.livekit.cloud`, or your self-hosted `wss://` URL |
| `LIVEKIT_API_KEY` | Functions | LiveKit API key |
| `LIVEKIT_API_SECRET` | Functions | LiveKit API secret |
| `LIVEKIT_MONTHLY_MINUTES` | Functions | Optional. Your LiveKit plan's monthly participant-minute limit. When set, the home page shows minutes left. |
| `LIVEKIT_BILLING_DAY` | Functions | Optional. Day of the month (1–28, UTC) your billing period resets. Default `1`. |
| `LIVEKIT_PROJECT_ID` | Functions | Optional. LiveKit Cloud project ID (`p_…`, from the dashboard URL). Enables the Analytics API, which LiveKit offers only on the Scale plan and above. |
| `LIVEKIT_*_1` … `LIVEKIT_*_9` | Functions | Optional. Extra LiveKit projects to switch between at `/admin`. See [Multiple LiveKit projects](#multiple-livekit-projects). |
| `ADMIN_PASSWORD` | Functions | Optional. Password for the `/admin` page. The page is disabled when it is empty. |

### Multiple LiveKit projects

When one LiveKit project runs out of free minutes, you can move new calls to another project without redeploying.

1. Run `004_livekit_configs.sql`.
2. In Netlify, add each extra project with a numeric suffix, then redeploy once:

   | Slot | Variables |
   |---|---|
   | Default | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` |
   | 1 to 9 | `LIVEKIT_URL_1`, `LIVEKIT_API_KEY_1`, `LIVEKIT_API_SECRET_1`, and so on |

   Each slot can also have its own `LIVEKIT_PROJECT_ID_N`, `LIVEKIT_MONTHLY_MINUTES_N` and `LIVEKIT_BILLING_DAY_N`. When the last two are empty, the unsuffixed values apply.
3. Set `ADMIN_PASSWORD`, open `https://<your-site>/admin` and click **Activate** on a config.

Only one config is active at a time. The choice is stored in Supabase (`app_settings`) and reaches every function within about 10 seconds. API secrets are never sent to the browser.

- **New calls** use the active config.
- **Calls already running** stay on the project where their participants are, so a switch never splits a meeting. People who join such a call later are sent to the same project.
- **Usage** on the home page and on `/admin` is counted per project.
- **Webhooks:** register the same `https://<your-site>/api/livekit-webhook` URL in every LiveKit project. The signature is checked against all configured keys.

### LiveKit quota status

LiveKit has no API that returns the quota you have left. KongKow checks it in two ways:

- **Test join.** The server calls LiveKit's `/rtc/validate` endpoint with a short-lived join token. It opens no session and uses no minutes. When a project is out of minutes, LiveKit rejects the token ("connection minutes limit exceeded").
- **Estimate (on `/admin` only).** Participant-minutes in the current billing period, from the [LiveKit Cloud Analytics API](https://docs.livekit.io/home/cloud/analytics-api/) when `LIVEKIT_PROJECT_ID` is set on a Scale plan or above, otherwise from KongKow's join log. When it reaches `LIVEKIT_MONTHLY_MINUTES`, the config is marked as used up. Register `https://<your-site>/api/livekit-webhook` in LiveKit Cloud → Settings → Webhooks so the join log gets `left_at`.

The home page shows the active config, its masked API key, its host and whether it still has quota, from `GET /api/livekit-status` (the quota check is cached for 1 minute per config; the active config is read on every request).

> [!WARNING]
> Never add the `VITE_` prefix to `SUPABASE_SERVICE_ROLE_KEY`, `LIVEKIT_API_KEY` or `LIVEKIT_API_SECRET`. Vite bundles every `VITE_*` variable into the public JavaScript. `.env` is git-ignored and must never be committed.

---

## Deploying to Netlify

1. Connect the repository to Netlify. The build settings are already in [`netlify.toml`](netlify.toml): `npm run build`, publishing `dist`, on Node 22.
2. In **Site configuration → Environment variables**, add all seven variables from the table above.
   - The `VITE_*` variables are needed at **build** time.
   - The others are needed at **function runtime**.
3. Deploy. The `cleanup-rooms` scheduled function is registered automatically and runs hourly.
4. *(Recommended)* Register `https://<your-site>/api/livekit-webhook` as a webhook in LiveKit (Cloud: **Settings → Webhooks**). With it, chat is deleted about 20 seconds after the last person leaves, and participant `left_at` times are recorded. Without it, chat is still deleted, just later (see [Room and chat lifecycle](#room-and-chat-lifecycle)).

### Landing page (optional)

[`landing/`](landing/) is a static marketing site with no build step. Deploy it as a **separate** Netlify site from the same repository:

1. **Add new site → Import an existing project**, and pick this repository again.
2. Set **Base directory** to `landing`. [`landing/netlify.toml`](landing/netlify.toml) sets the rest (publish `.`, no build command).
3. Make sure the "Start a meeting" links in [`landing/index.html`](landing/index.html) point at your app's URL.

The screenshots in `landing/assets/screenshots/` are used by both the landing page and this README.

---

## How identity and host rights work

KongKow does not require an account. Identity lives in the browser's `localStorage`:

| Key | Value |
|---|---|
| `kongkow_guest_id` | A random UUID v4. Used as the participant's LiveKit identity. |
| `kongkow_display_name` | The last name used, at most 50 characters. Pre-filled on the home and pre-join screens. |
| `kongkow_host_{room_code}` | The room's **host secret**: 32 random bytes as hex. Only present in the creator's browser. |

**Creating a room:** the browser generates the host secret and stores it locally. It sends only `SHA-256(host_secret)` to the database.

**Joining a room:** the browser sends its host secret, if it has one, to `/api/get-token`. The function hashes it and compares it with the stored hash in constant time. It issues a LiveKit token with `roomAdmin: true` and returns `is_host: true` only when the hashes match.

**Host-only actions** (moderation, ending the call) are re-verified on the server with the same host secret on every request.

> [!NOTE]
> Host rights belong to the browser that created the room. Clearing site data, or opening the link in another browser or profile, joins you as a regular participant.

### Optional Google sign-in

People can still join as guests by typing a name. Signing in with Google only fills in the display name from the Google account, on any device, so there is nothing to type. Signing in does not change the LiveKit identity (still `kongkow_guest_id`) or host rights.

To enable it:

1. In Google Cloud Console, create an **OAuth client ID** (type *Web application*). Add `https://<project>.supabase.co/auth/v1/callback` as an authorized redirect URI.
2. In Supabase, go to **Authentication → Sign In / Providers → Google**, enable it and paste the client ID and secret.
3. In Supabase, go to **Authentication → URL Configuration**. Set the **Site URL** to your site and add `https://your-site/**` (and `http://localhost:8888/**` for local development) to **Redirect URLs**.
4. Set `VITE_ENABLE_GOOGLE_LOGIN=true` and rebuild.

---

## Room and chat lifecycle

### Room links

- A link stays valid as long as the room is used **at least once a year**.
- "Last used" is the most recent of `created_at`, `scheduled_at` and `last_active_at`. `last_active_at` is updated every time someone joins; opening the link without joining does not count. Scheduled rooms are therefore safe until a year after their scheduled time.
- A room that has gone unused for **more than one year**, and is empty, is **deleted permanently**, together with its participant log and chat. This happens in the hourly cleanup, or when someone tries to join it. The link then shows "Room not found".
- **End call for everyone** disconnects everyone and clears the chat, but does **not** close the room. The same link can be used again immediately.
- The one-year limit is the `ROOM_TTL_MS` constant in [`netlify/lib/common.js`](netlify/lib/common.js).

### Polls, Q&A, pinned message and whiteboard

These live only for the duration of a call and are never written to the database. They travel over the room's Supabase Realtime channel. Someone who joins later asks the others for the current state, and one participant answers. When everyone has left, they are gone.

Host-only actions (starting or ending polls, marking questions answered, pinning, clearing the whiteboard) are checked by every receiver against the sender's LiveKit role, not trusted from the message.

### Breakout rooms

Each breakout room is its own LiveKit room, named `{room_code}--b1` to `{room_code}--b8`, so audio, video and screen shares stay separate. The assignment is stored in Supabase (`room_breakouts`, `room_breakout_members`), and `/api/get-token` issues a token for the room the server has on record, not one the browser asks for.

- **Moving.** When something changes, the server sends a small data packet through LiveKit. Each browser then asks `/api/breakout` where it should be and reconnects. Browsers also check every 30 seconds while rooms are open, in case a packet is missed.
- **Closing.** Rooms close when the host closes them, when the timer runs out, or when the whole call ends.
- **Chat and activities.** Each breakout room has its own chat, polls, Q&A and whiteboard. They are not saved, and someone who leaves a breakout room loses its chat on their screen. Main room chat is kept until the whole call is over.
- **Capacity.** `max_participants` covers the main room and all breakout rooms together.
- **LiveKit minutes.** Each person is in one room at a time, so breakout rooms do not multiply participant-minutes.
- **New arrivals.** Someone who joins while rooms are open starts in the main room until the host moves them.

### Chat

Chat history exists only for the current session. It is deleted when everyone has left, through whichever of these happens first:

1. **The LiveKit webhook `room_finished`.** LiveKit closes an empty room about 20 seconds after the last participant leaves. While a breakout room is still in use, the chat is kept. This is immediate, but only if the webhook is configured.
2. **The next join.** `/api/get-token` sees that the LiveKit room no longer exists and clears the old chat before admitting anyone.
3. **The host ending the call for everyone.**
4. **The hourly cleanup**, which removes chat for any room with no running LiveKit session.

Refreshing the page doesn't clear the chat as long as someone else is still in the call. If you were alone, rejoin from the pre-join screen within about 20 seconds: LiveKit keeps an empty room open that long, so a quick reload does not count as everyone leaving.

> [!NOTE]
> These lifecycle rules intentionally replace the 24-hour auto-expiry described in the original product addendum (§5).

---

## Security model

- **No direct table access from the browser.** The anon and authenticated roles have no `SELECT`, `UPDATE` or `DELETE` on any table. The browser reads data only through `SECURITY DEFINER` RPCs:
  - `get_room(code)` never returns `host_secret_hash` and cannot be used to list rooms.
  - `get_room_messages(code)` and `post_room_message(...)` handle chat history.
- **Restricted inserts.** Anyone can create a room, but only specific columns are insertable. `is_active` and the timestamps always use their defaults.
- **Hash-only secrets.** The database stores only `SHA-256(host_secret)`, which cannot be read with the anon key.
- **Server-only privileged keys.** The service-role key and the LiveKit credentials exist only in Netlify Functions.
- **Breakout assignments are decided on the server.** Only the host can assign people, and participants can only enter the main room or the breakout room they were assigned. Breakout chat uses a random Realtime channel name that only people in that room (and the host, when visiting) receive. As elsewhere in KongKow, a participant is identified only by their guest ID, which others in the call can see, so don't rely on breakout rooms for confidential discussions.
- **Column grants.** In Postgres, `REVOKE SELECT (column)` has no effect while a table-level grant exists, and Supabase grants table-level access by default. The migration therefore revokes the table-level grants first, then re-grants specific columns.

---

## API reference

All endpoints accept and return JSON. Errors are returned as `{ "error": "message" }` with a matching HTTP status.

| Endpoint | Request body | Description |
|---|---|---|
| `POST /api/get-token` | `room_code`, `guest_id`, `display_name`, `host_secret?` | Validates the room and capacity, then issues a LiveKit JWT. Returns `{ token, url, identity, is_host, breakout }`, where `breakout` is `{ n, name, channel }` or `null` for the main room. |
| `POST /api/room-presence` | `room_code`, `guest_id?` | Who is already in the call, for the pre-join screen. Returns `{ count, max, full, participants: [{ name, color, is_host }] }` (up to 8 names, excluding the caller). Other participants' identities are never returned. |
| `POST /api/moderate` | `room_code`, `host_secret`, `action`, `identity?`, `breakout?` | Host only. `action` is one of `mute`, `mute_all`, `stop_share`, `kick`. `breakout` is the number of the breakout room to act in (default `0`, the main room). |
| `POST /api/breakout` | `room_code`, `guest_id`, `host_secret?`, `action`, … | Anyone: `state`, `move` (`n`). Host only: `start` (`rooms`, `assignments`, `minutes?`), `assign` (`identity`, `n`), `timer` (`minutes`), `announce` (`text`, `from?`), `end`. |
| `POST /api/end-room` | `room_code`, `host_secret` | Host only. Disconnects everyone and clears the chat. The room link stays valid. |
| `POST /api/livekit-webhook` | *(sent by LiveKit)* | Records `left_at`. On `room_finished` it clears the chat. |
| `POST /api/admin` | `password`, `action`, `id?` | Admin only (`ADMIN_PASSWORD`). `action` is `status` (configs, connection check, test join and quota) or `activate` (make config `id` the active one). |
| `GET /api/livekit-status` | *(none)* | The active LiveKit config for the home page. Returns `{ label, host, api_key, quota }`, where `api_key` is masked and `quota` is `available`, `exhausted` or `unknown`. See [LiveKit quota status](#livekit-quota-status). |
| `cleanup-rooms` | *(scheduled, hourly)* | Clears chat and breakout rooms of finished sessions and deletes rooms unused for more than one year. |

---

## Project structure

```
netlify/
  functions/        get-token, room-presence, moderate, breakout, end-room, livekit-webhook, cleanup-rooms
  lib/common.js     Shared helpers: Supabase admin client, host verification, LiveKit RoomService, lifecycle rules
supabase/
  migrations/       Schema, row-level security, grants and RPCs
src/
  composables/      useGuest (identity), useMeeting (LiveKit), useRoomRealtime (Supabase Realtime), useBreakout, useMicLevel
  components/       PreJoin, MeetingRoom, VideoGrid, StageView, ParticipantTile, ControlBar, ChatPanel, ParticipantsPanel, BreakoutPanel, …
  lib/              rooms API client, notification sounds, speaker paging, link detection, toasts
  views/            HomeView, RoomView
landing/            Static marketing site (deployed as a separate Netlify site) and README screenshots
netlify.toml        Build, dev and SPA redirect configuration
```

---

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| `Could not read room data` | The `service_role` role lacks table privileges. Run `002_grant_service_role.sql`. |
| `Breakout rooms are not set up` | Run `005_breakout_rooms.sql`. |
| `LiveKit is misconfigured` / `invalid API key` | `LIVEKIT_URL`, `LIVEKIT_API_KEY` or `LIVEKIT_API_SECRET` is wrong or still a placeholder. |
| `/api/*` returns 404 locally | You ran `npm run dev`. Use `npx netlify dev` instead. |
| Netlify build fails on Node version | Make sure `NODE_VERSION = "22"` is set (it already is in `netlify.toml`). |
| An old room link shows "This call has ended" | It was closed under the old 24-hour expiry rule. Run `003_permanent_links.sql`. |
| No notification sounds | Browsers block audio until you interact with the page. Sounds start working after you click **Join now**. Also check **More options → Notification sounds**. |
