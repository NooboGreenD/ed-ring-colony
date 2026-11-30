-- Timed civilian expeditions: index their next return without changing profiles,
-- ownership or the independent ten-minute economic cursor. Service-role only.
BEGIN;
CREATE FUNCTION public.colonial_expedition_due_ms(doc jsonb)
RETURNS bigint LANGUAGE sql IMMUTABLE SET search_path=public,pg_temp AS $$
 SELECT min(CASE WHEN f->>'returnsAt' ~ '^[0-9]{1,16}$' THEN (f->>'returnsAt')::bigint END)
 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(doc#>'{expeditions,active}')='array'
 THEN doc#>'{expeditions,active}' ELSE '[]'::jsonb END) f;
$$;
ALTER TABLE public.colonial_world_profiles ADD COLUMN expedition_due_at bigint
 GENERATED ALWAYS AS (public.colonial_expedition_due_ms(document)) STORED;
CREATE INDEX colonial_world_expedition_due ON public.colonial_world_profiles(expedition_due_at,world_id,user_id)
 WHERE rules_version=3 AND expedition_due_at IS NOT NULL;
CREATE FUNCTION public.colonial_world_due_profiles(p_now timestamptz)
RETURNS TABLE(user_id uuid,world_id integer) LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 SELECT p.user_id,p.world_id FROM colonial_world_profiles p
 WHERE p.rules_version=3 AND (p.next_shift_at<=p_now OR p.expedition_due_at<=extract(epoch FROM p_now)*1000)
 ORDER BY LEAST(extract(epoch FROM p.next_shift_at)*1000,p.expedition_due_at),p.world_id,p.user_id
 LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.colonial_expedition_due_ms(jsonb),public.colonial_world_due_profiles(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.colonial_expedition_due_ms(jsonb),public.colonial_world_due_profiles(timestamptz) TO service_role;
COMMIT;
