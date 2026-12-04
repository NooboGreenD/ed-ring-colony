-- World profiles inherited the 64 KiB mission-document limit via LIKE.
-- Districts, colonization history, research and realm state can legitimately exceed it.
-- Schema-only repair: no profile, territory, clock cursor or version is rewritten.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.colonial_world_profiles
  DROP CONSTRAINT IF EXISTS colonial_game_profiles_document_check,
  DROP CONSTRAINT IF EXISTS colonial_world_profiles_document_check,
  ADD CONSTRAINT colonial_world_profiles_document_check
    CHECK (jsonb_typeof(document) = 'object' AND octet_length(document::text) <= 8388608);
COMMENT ON CONSTRAINT colonial_world_profiles_document_check ON public.colonial_world_profiles IS
  'World profile JSON object, at most 8 MiB of PostgreSQL JSONB text; legacy mission limit remains 64 KiB.';
COMMIT;
