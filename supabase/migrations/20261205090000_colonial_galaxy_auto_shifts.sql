-- Server economic clock. No retroactive charges for time before this release.
BEGIN;
SELECT revision FROM public.colonial_galaxy_meta WHERE id=1 FOR UPDATE;
ALTER TABLE public.colonial_game_profiles ADD COLUMN next_shift_at timestamptz NOT NULL
 DEFAULT (date_trunc('milliseconds', clock_timestamp()) + interval '10 minutes');
CREATE INDEX colonial_game_next_shift ON public.colonial_game_profiles(next_shift_at,user_id) WHERE rules_version=3;
UPDATE public.colonial_galaxy_meta SET revision=revision+1 WHERE id=1;
CREATE OR REPLACE FUNCTION public.colonial_galaxy_commit(p_user uuid,p_expected integer,p_world bigint,p_document jsonb,p_sector jsonb DEFAULT NULL,p_kind text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE actual_world bigint; next_version integer; sector_id integer;
BEGIN
 SELECT revision INTO actual_world FROM public.colonial_galaxy_meta WHERE id=1 FOR UPDATE;
 IF actual_world<>p_world OR actual_world IS NULL THEN RETURN NULL; END IF;
 -- Past income must be settled with the PRE-ORDER owner/development/technology.
 IF EXISTS(SELECT 1 FROM public.colonial_game_profiles WHERE user_id=p_user AND next_shift_at<=clock_timestamp())
 THEN RETURN NULL; END IF;
 IF p_sector IS NOT NULL AND EXISTS(
   SELECT 1 FROM public.colonial_galaxy_sectors s JOIN public.colonial_game_profiles p ON p.user_id=s.owner
   WHERE s.id=(p_sector->>'id')::integer AND p.next_shift_at<=clock_timestamp()
 ) THEN RETURN NULL; END IF;
 IF p_document->>'rules'<>'3' OR p_document->>'schema'<>'3' THEN RAISE EXCEPTION 'invalid rules'; END IF;
 SELECT public.colonial_game_commit(p_user,p_expected,p_document) INTO next_version;
 IF next_version IS NULL THEN RETURN NULL; END IF;
 IF p_sector IS NOT NULL THEN
   sector_id:=(p_sector->>'id')::integer;
   UPDATE public.colonial_galaxy_sectors SET owner=NULLIF(p_sector->>'owner','')::uuid,
    development=(p_sector->>'development')::integer,garrison=(p_sector->>'garrison')::integer,shield_until=to_timestamp((p_sector->>'shieldUntil')::double precision/1000),version=version+1
    WHERE id=sector_id AND version=(p_sector->>'version')::integer-1;
   IF NOT FOUND THEN RAISE EXCEPTION 'sector conflict'; END IF;
   UPDATE public.colonial_galaxy_meta SET revision=revision+1 WHERE id=1;
   INSERT INTO public.colonial_galaxy_events(sector,kind) VALUES(sector_id,p_kind);
   DELETE FROM public.colonial_galaxy_events WHERE created_at<now()-interval '30 days';
 END IF;
 RETURN next_version;
END;$$;
REVOKE ALL ON FUNCTION public.colonial_galaxy_commit(uuid,integer,bigint,jsonb,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.colonial_galaxy_commit(uuid,integer,bigint,jsonb,jsonb,text) TO service_role;

-- Trusted worker only. Profile CAS, world revision and clock cursor advance atomically.
CREATE FUNCTION public.colonial_galaxy_clock_commit(
 p_user uuid,p_expected integer,p_world bigint,p_document jsonb,
 p_expected_tick timestamptz,p_next_tick timestamptz
) RETURNS integer LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE actual_world bigint; actual_tick timestamptz; next_version integer; steps numeric;
BEGIN
 SELECT revision INTO actual_world FROM public.colonial_galaxy_meta WHERE id=1 FOR UPDATE;
 IF actual_world IS DISTINCT FROM p_world THEN RETURN NULL; END IF;
 SELECT next_shift_at INTO actual_tick FROM public.colonial_game_profiles WHERE user_id=p_user;
 IF actual_tick IS DISTINCT FROM p_expected_tick THEN RETURN NULL; END IF;
 steps:=extract(epoch FROM (p_next_tick-p_expected_tick))/600;
 IF steps IS NULL OR steps<1 OR steps>144 OR steps<>trunc(steps)
 OR p_next_tick>clock_timestamp()+interval '10 minutes'
 OR p_document->>'rules' IS DISTINCT FROM '3' OR p_document->>'schema' IS DISTINCT FROM '3'
 OR (p_document->>'lastAdvanceAt')::numeric IS DISTINCT FROM extract(epoch FROM (p_next_tick-interval '10 minutes'))*1000
 THEN RAISE EXCEPTION 'invalid clock transition'; END IF;
 SELECT public.colonial_game_commit(p_user,p_expected,p_document) INTO next_version;
 IF next_version IS NULL THEN RETURN NULL; END IF;
 UPDATE public.colonial_game_profiles SET next_shift_at=p_next_tick WHERE user_id=p_user;
 RETURN next_version;
END;$$;
REVOKE ALL ON FUNCTION public.colonial_galaxy_clock_commit(uuid,integer,bigint,jsonb,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.colonial_galaxy_clock_commit(uuid,integer,bigint,jsonb,timestamptz,timestamptz) TO service_role;
COMMIT;
