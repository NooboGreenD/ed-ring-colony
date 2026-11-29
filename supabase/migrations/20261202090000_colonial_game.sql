-- Private, server-authoritative mini-game progress. No changes to real cargo,
-- project currency, account roles or the existing achievement system.
CREATE TABLE IF NOT EXISTS public.colonial_game_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object' AND octet_length(document::text) <= 65536),
  xp integer GENERATED ALWAYS AS ((document->>'xp')::integer) STORED NOT NULL CHECK (xp >= 0),
  wins integer GENERATED ALWAYS AS ((document->>'wins')::integer) STORED NOT NULL CHECK (wins >= 0),
  best_score integer GENERATED ALWAYS AS ((document->>'bestScore')::integer) STORED NOT NULL CHECK (best_score >= 0),
  rules_version integer GENERATED ALWAYS AS ((document->>'rules')::integer) STORED NOT NULL,
  visible boolean GENERATED ALWAYS AS ((document->>'visible')::boolean) STORED NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS colonial_game_ranking ON public.colonial_game_profiles (rules_version, best_score DESC, user_id) WHERE visible AND best_score > 0;
ALTER TABLE public.colonial_game_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.colonial_game_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.colonial_game_profiles TO service_role;

-- A single CAS persists mission + XP + achievements + upgrades + ranking
-- together. Concurrent tabs/retries can never award a terminal move twice.
-- Deliberately SECURITY INVOKER: this is NOT a browser-callable reward RPC.
CREATE OR REPLACE FUNCTION public.colonial_game_commit(p_user uuid, p_expected integer, p_document jsonb)
RETURNS integer LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE next_version integer;
BEGIN
  IF p_expected < 0 THEN RAISE EXCEPTION 'invalid version'; END IF;
  IF p_expected = 0 THEN
    INSERT INTO public.colonial_game_profiles(user_id, version, document)
      VALUES(p_user, 1, p_document) ON CONFLICT (user_id) DO NOTHING
      RETURNING version INTO next_version;
  ELSE
    UPDATE public.colonial_game_profiles SET document = p_document,
      version = version + 1, updated_at = now()
      WHERE user_id = p_user AND version = p_expected
      RETURNING version INTO next_version;
  END IF;
  RETURN next_version;
END;
$$;
REVOKE ALL ON FUNCTION public.colonial_game_commit(uuid, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.colonial_game_commit(uuid, integer, jsonb) TO service_role;
