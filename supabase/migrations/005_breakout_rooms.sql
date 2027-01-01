-- Breakout room: satu sesi per room, dengan pembagian peserta yang ditentukan host.
-- Room LiveKit-nya bernama '<room_code>--b<n>'; n = 0 berarti room utama.

CREATE TABLE IF NOT EXISTS public.room_breakouts (
    room_id UUID PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
    rooms JSONB NOT NULL,                               -- [{ n, name, key }], key = nama channel Realtime rahasia
    ends_at TIMESTAMPTZ,                                -- NULL = tanpa batas waktu
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.room_breakout_members (
    room_id UUID NOT NULL REFERENCES public.room_breakouts(room_id) ON DELETE CASCADE,
    guest_id VARCHAR(64) NOT NULL,                      -- = identity LiveKit
    assigned_n SMALLINT NOT NULL DEFAULT 0,             -- room yang ditentukan host
    current_n SMALLINT NOT NULL DEFAULT 0,              -- room tempat peserta seharusnya berada sekarang
    PRIMARY KEY (room_id, guest_id)
);

-- Hanya Netlify Functions (service_role) yang boleh membaca/mengubah.
ALTER TABLE public.room_breakouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_breakout_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.room_breakouts, public.room_breakout_members FROM anon, authenticated;
GRANT ALL ON public.room_breakouts, public.room_breakout_members TO service_role;
