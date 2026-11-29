-- v3: persistent multiplayer frontier. Old missions/scores may be cleared by design.
-- Keep account XP, publication preference and a record of legacy badges.
UPDATE public.colonial_game_profiles SET version=version+1, document=jsonb_build_object(
 'schema',3,'rules',3,'xp',xp,'wins',0,'bestScore',0,'visible',visible,
 'badges',COALESCE(document->'badges','[]'::jsonb)
),updated_at=now() WHERE rules_version IN (1,2);
CREATE TABLE public.colonial_galaxy_meta(id integer PRIMARY KEY CHECK(id=1),revision bigint NOT NULL DEFAULT 1);
INSERT INTO public.colonial_galaxy_meta(id) VALUES(1);
CREATE TABLE public.colonial_galaxy_sectors(
 id integer PRIMARY KEY CHECK(id BETWEEN 0 AND 60),
 owner uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 development integer NOT NULL DEFAULT 1 CHECK(development BETWEEN 1 AND 3),
 garrison integer NOT NULL DEFAULT 0 CHECK(garrison BETWEEN 0 AND 5),
 shield_until timestamptz NOT NULL DEFAULT 'epoch',
 version integer NOT NULL DEFAULT 1 CHECK(version>0)
);
INSERT INTO public.colonial_galaxy_sectors(id) SELECT generate_series(0,60);
CREATE INDEX colonial_galaxy_owner ON public.colonial_galaxy_sectors(owner);
CREATE TABLE public.colonial_galaxy_events(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,sector integer NOT NULL REFERENCES public.colonial_galaxy_sectors(id),
 kind text NOT NULL CHECK(kind IN ('claim','attack','fortify','develop')),created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX colonial_galaxy_events_created ON public.colonial_galaxy_events(created_at);
ALTER TABLE public.colonial_galaxy_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.colonial_galaxy_sectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.colonial_galaxy_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.colonial_galaxy_meta,public.colonial_galaxy_sectors,public.colonial_galaxy_events FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.colonial_galaxy_meta,public.colonial_galaxy_sectors,public.colonial_galaxy_events TO service_role;
REVOKE ALL ON SEQUENCE public.colonial_galaxy_events_id_seq FROM PUBLIC,anon,authenticated;
GRANT USAGE,SELECT ON SEQUENCE public.colonial_galaxy_events_id_seq TO service_role;
-- Global row lock serializes world writes. The profile CAS and world revision
-- protect reads made before acquiring the lock, including a defender's own turn.
-- This is intentionally SECURITY INVOKER and service-role ONLY.
CREATE FUNCTION public.colonial_galaxy_commit(p_user uuid,p_expected integer,p_world bigint,p_document jsonb,p_sector jsonb DEFAULT NULL,p_kind text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE actual_world bigint; next_version integer; sector_id integer;
BEGIN
 SELECT revision INTO actual_world FROM public.colonial_galaxy_meta WHERE id=1 FOR UPDATE;
 IF actual_world<>p_world OR actual_world IS NULL THEN RETURN NULL; END IF;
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
-- Ranking is CURRENT influence, not an all-time score: losing a sector lowers it.
-- No private IDs are returned. Public names require explicit publication consent.
CREATE FUNCTION public.colonial_galaxy_ranking(p_user uuid)
RETURNS TABLE(rank bigint,name text,score bigint,territories bigint,level integer,"isYou" boolean,color integer)
LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 WITH scores AS (
 SELECT p.user_id,p.xp,p.best_score,
 count(s.id) AS territories, p.best_score+count(s.id)*100+COALESCE(sum(s.garrison),0)*20+COALESCE(sum(s.development-1),0)*50 AS influence
 FROM public.colonial_game_profiles p LEFT JOIN public.colonial_galaxy_sectors s ON s.owner=p.user_id
 WHERE p.rules_version=3 AND p.visible GROUP BY p.user_id,p.xp,p.best_score
 )
 SELECT row_number() OVER(ORDER BY x.influence DESC,x.user_id),COALESCE(NULLIF(pp.cmdr_name,''),'CMDR'),x.influence,x.territories,
 (1+x.xp/200)::integer,x.user_id=p_user,(abs(hashtext(x.user_id::text)::bigint)%6)::integer
 FROM scores x LEFT JOIN public.public_profiles pp ON pp.id=x.user_id
 ORDER BY x.influence DESC,x.user_id LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.colonial_galaxy_ranking(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.colonial_galaxy_ranking(uuid) TO service_role;
CREATE FUNCTION public.colonial_galaxy_snapshot() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('revision',(SELECT revision FROM public.colonial_galaxy_meta WHERE id=1),
 'sectors',(SELECT jsonb_agg(jsonb_build_object('id',id,'owner',owner,'garrison',garrison,'development',development,'shieldUntil',extract(epoch FROM shield_until)*1000,'version',version) ORDER BY id) FROM public.colonial_galaxy_sectors));
$$;
REVOKE ALL ON FUNCTION public.colonial_galaxy_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.colonial_galaxy_snapshot() TO service_role;
