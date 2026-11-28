-- =====================================================================
-- KongKow — skema database
--   PRD v1.0 §5.1 + Addendum "Instant Guest Mode & Host Secret Authentication"
--   Tanpa Supabase Auth: host dibuktikan lewat host_secret (hanya hash SHA-256 yang disimpan).
-- Jalankan di Supabase Dashboard > SQL Editor, atau `supabase db push`.
-- =====================================================================

-- 1. Rooms
CREATE TABLE IF NOT EXISTS public.rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_code VARCHAR(20) UNIQUE NOT NULL,              -- contoh: 'abc-defg-hij'
    title VARCHAR(150) NOT NULL DEFAULT 'KongKow Room',
    description TEXT,
    host_secret_hash VARCHAR(64) NOT NULL,              -- SHA-256 hex dari host_secret
    is_active BOOLEAN DEFAULT true,
    max_participants INT DEFAULT 25,
    scheduled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now(),
    last_active_at TIMESTAMPTZ DEFAULT now(),
    CONSTRAINT room_code_format CHECK (room_code ~ '^[a-z]{3}-[a-z]{4}-[a-z]{3}$'),
    CONSTRAINT host_secret_hash_format CHECK (host_secret_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT max_participants_range CHECK (max_participants BETWEEN 2 AND 100),
    CONSTRAINT title_length CHECK (char_length(title) BETWEEN 1 AND 150)
);
CREATE INDEX IF NOT EXISTS rooms_active_created_idx ON public.rooms (is_active, created_at);

-- 2. Riwayat Peserta (guest_id non-auth)
CREATE TABLE IF NOT EXISTS public.room_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID REFERENCES public.rooms(id) ON DELETE CASCADE,
    guest_id VARCHAR(64) NOT NULL,                      -- = identity LiveKit
    display_name VARCHAR(100) NOT NULL,
    role VARCHAR(20) DEFAULT 'participant',             -- 'host' | 'participant'
    joined_at TIMESTAMPTZ DEFAULT now(),
    left_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS room_participants_room_guest_idx ON public.room_participants (room_id, guest_id);

-- 3. Pesan Chat
CREATE TABLE IF NOT EXISTS public.room_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID REFERENCES public.rooms(id) ON DELETE CASCADE,
    sender_name VARCHAR(100) NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS room_messages_room_idx ON public.room_messages (room_id, created_at);

-- =====================================================================
-- Hak akses (Addendum §3.2)
-- Semua klien memakai anon key. Netlify Functions memakai service_role (bypass RLS & grant).
-- =====================================================================
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_messages ENABLE ROW LEVEL SECURITY;

-- Column security: Supabase memberi GRANT level-tabel ke anon/authenticated secara default,
-- dan REVOKE per-kolom TIDAK berefek selama grant level-tabel masih ada. Maka cabut semua
-- di level tabel, lalu beri grant per kolom yang aman saja.
REVOKE ALL ON public.rooms FROM anon, authenticated;
REVOKE ALL ON public.room_participants FROM anon, authenticated;
REVOKE ALL ON public.room_messages FROM anon, authenticated;
REVOKE SELECT (host_secret_hash) ON public.rooms FROM anon, authenticated;  -- sesuai Addendum

-- service_role (dipakai Netlify Functions) butuh akses penuh. Project Supabase baru tidak lagi
-- memberi grant ini otomatis untuk tabel yang dibuat via SQL.
GRANT ALL ON public.rooms, public.room_participants, public.room_messages TO service_role;

-- INSERT rooms: publik, hanya kolom tertentu (is_active, created_at, last_active_at pakai default).
GRANT INSERT (room_code, title, description, host_secret_hash, max_participants, scheduled_at)
    ON public.rooms TO anon, authenticated;
DROP POLICY IF EXISTS "rooms_insert_public" ON public.rooms;
CREATE POLICY "rooms_insert_public" ON public.rooms
    FOR INSERT TO anon, authenticated WITH CHECK (is_active = true);

-- SELECT rooms: tidak ada akses tabel langsung (mencegah enumerasi semua room_code aktif).
-- Validasi room dilakukan per room_code lewat RPC get_room() — tanpa host_secret_hash.
-- UPDATE/DELETE rooms: diblokir untuk klien; End Meeting via Netlify Function (service role).

-- =====================================================================
-- RPC (SECURITY DEFINER) — akses berdasarkan room_code
-- =====================================================================
CREATE OR REPLACE FUNCTION public.get_room(p_code TEXT)
RETURNS TABLE (
    id UUID, room_code VARCHAR, title VARCHAR, description TEXT, is_active BOOLEAN,
    max_participants INT, scheduled_at TIMESTAMPTZ, created_at TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT r.id, r.room_code, r.title, r.description, r.is_active,
           r.max_participants, r.scheduled_at, r.created_at
    FROM public.rooms r
    WHERE r.room_code = lower(p_code)
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_room_messages(p_code TEXT)
RETURNS SETOF public.room_messages
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT * FROM (
        SELECT m.* FROM public.room_messages m
        JOIN public.rooms r ON r.id = m.room_id
        WHERE r.room_code = lower(p_code) AND r.is_active
        ORDER BY m.created_at DESC
        LIMIT 200
    ) t ORDER BY t.created_at ASC;
$$;

CREATE OR REPLACE FUNCTION public.post_room_message(p_code TEXT, p_sender TEXT, p_content TEXT)
RETURNS public.room_messages
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_room_id UUID;
    v_row public.room_messages;
BEGIN
    IF coalesce(length(trim(p_content)), 0) = 0 OR length(p_content) > 2000 THEN
        RAISE EXCEPTION 'invalid content';
    END IF;
    IF coalesce(length(trim(p_sender)), 0) = 0 OR length(p_sender) > 100 THEN
        RAISE EXCEPTION 'invalid sender';
    END IF;
    SELECT r.id INTO v_room_id FROM public.rooms r
    WHERE r.room_code = lower(p_code) AND r.is_active;
    IF v_room_id IS NULL THEN
        RAISE EXCEPTION 'room not found or inactive';
    END IF;
    INSERT INTO public.room_messages (room_id, sender_name, content)
    VALUES (v_room_id, trim(p_sender), p_content)
    RETURNING * INTO v_row;
    RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.get_room(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_room_messages(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.post_room_message(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_room(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_room_messages(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.post_room_message(TEXT, TEXT, TEXT) TO anon, authenticated;
