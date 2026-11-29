-- Append-only galaxy expansion: 61 -> 631 systems (~10.34x).
-- No account, territory, score, shield or home-colony reset.
BEGIN;
-- Fence concurrent orders while IDs and world revision are extended.
SELECT revision FROM public.colonial_galaxy_meta WHERE id=1 FOR UPDATE;
ALTER TABLE public.colonial_galaxy_sectors DROP CONSTRAINT colonial_galaxy_sectors_id_check;
ALTER TABLE public.colonial_galaxy_sectors ADD CONSTRAINT colonial_galaxy_sectors_id_check CHECK(id BETWEEN 0 AND 630);
INSERT INTO public.colonial_galaxy_sectors(id) SELECT generate_series(61,630) ON CONFLICT(id) DO NOTHING;
UPDATE public.colonial_galaxy_meta SET revision=revision+1 WHERE id=1;
COMMIT;
