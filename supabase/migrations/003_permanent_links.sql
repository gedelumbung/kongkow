-- Link room berlaku hingga 1 tahun tidak dipakai (lalu dihapus, bukan dinonaktifkan), dan "End for everyone"
-- hanya mengakhiri sesi (bukan menutup room). Buka kembali room yang sudah terlanjur ditutup.
UPDATE public.rooms SET is_active = true WHERE is_active IS DISTINCT FROM true;
