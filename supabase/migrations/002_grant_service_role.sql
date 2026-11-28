-- Perbaikan untuk database yang sudah menjalankan 001_init.sql versi awal:
-- project Supabase baru tidak otomatis memberi hak tabel ke service_role,
-- sehingga Netlify Functions mendapat "permission denied for table rooms".
GRANT ALL ON public.rooms, public.room_participants, public.room_messages TO service_role;
