-- Beberapa project LiveKit yang bisa dipilih dari halaman /admin.
--   app_settings.livekit_active_config = slot config yang dipakai untuk sesi baru.
--   room_participants.livekit_config   = slot yang dipakai saat join, agar pemakaian dihitung per project.

CREATE TABLE IF NOT EXISTS public.app_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
-- Hanya Netlify Functions (service_role) yang boleh membaca/mengubah.
REVOKE ALL ON public.app_settings FROM anon, authenticated;
GRANT ALL ON public.app_settings TO service_role;

ALTER TABLE public.room_participants ADD COLUMN IF NOT EXISTS livekit_config SMALLINT;
-- Join lama memakai LIVEKIT_URL / LIVEKIT_API_KEY tanpa akhiran (slot 0).
UPDATE public.room_participants SET livekit_config = 0 WHERE livekit_config IS NULL;
