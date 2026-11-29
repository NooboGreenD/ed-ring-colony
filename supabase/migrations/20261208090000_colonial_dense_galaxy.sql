-- Ten dense arms; preserve all existing profiles, clocks and owned sector IDs.
-- Run during a maintenance window with the old game API/worker stopped.
BEGIN;
LOCK TABLE public.colonial_worlds,public.colonial_world_profiles,public.colonial_world_sectors,public.colonial_world_events IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.colonial_world_sectors DROP CONSTRAINT colonial_world_sectors_id_check;
ALTER TABLE public.colonial_world_sectors ADD CONSTRAINT colonial_world_sectors_id_check CHECK(id BETWEEN 0 AND 26109);
INSERT INTO public.colonial_world_sectors(world_id,id)
 SELECT w.id,n FROM public.colonial_worlds w CROSS JOIN generate_series(2611,26109) n;
ALTER TABLE public.colonial_world_events DROP CONSTRAINT colonial_world_events_kind_check;
ALTER TABLE public.colonial_world_events ADD CONSTRAINT colonial_world_events_kind_check CHECK(kind IN('claim','attack','fortify','develop','auto','abandon'));
UPDATE public.colonial_worlds SET revision=revision+1;
CREATE OR REPLACE FUNCTION public.colonial_world_join(p_user uuid,p_requested integer,p_document jsonb) RETURNS integer LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE target integer; members integer;
BEGIN
 PERFORM pg_advisory_xact_lock(72394106);
 IF p_document->>'rules' IS DISTINCT FROM '3' OR p_document->>'schema' IS DISTINCT FROM '3' THEN RAISE EXCEPTION 'invalid profile'; END IF;
 IF p_requested>0 THEN
  SELECT id INTO target FROM colonial_worlds WHERE id=p_requested FOR UPDATE;
  IF target IS NULL THEN RAISE EXCEPTION 'unknown world'; END IF;
  IF EXISTS(SELECT 1 FROM colonial_world_profiles WHERE world_id=target AND user_id=p_user) THEN RETURN target; END IF;
  SELECT count(*) INTO members FROM colonial_world_profiles WHERE world_id=target;
  IF members>=15 THEN target:=NULL; END IF;
 ELSE
  SELECT w.id INTO target FROM colonial_worlds w WHERE (SELECT count(*) FROM colonial_world_profiles p WHERE p.world_id=w.id)<15
   AND NOT EXISTS(SELECT 1 FROM colonial_world_profiles p WHERE p.world_id=w.id AND p.user_id=p_user) ORDER BY w.id LIMIT 1 FOR UPDATE;
 END IF;
 IF target IS NULL THEN
  SELECT w.id INTO target FROM colonial_worlds w WHERE (SELECT count(*) FROM colonial_world_profiles p WHERE p.world_id=w.id)<15
   AND NOT EXISTS(SELECT 1 FROM colonial_world_profiles p WHERE p.world_id=w.id AND p.user_id=p_user) ORDER BY w.id LIMIT 1 FOR UPDATE;
 END IF;
 IF target IS NULL THEN
  -- A pilot cannot manufacture empty mirrors: overflow creates the next world.
  SELECT w.id INTO target FROM colonial_worlds w WHERE (SELECT count(*) FROM colonial_world_profiles p WHERE p.world_id=w.id)<15 ORDER BY w.id LIMIT 1;
  IF target IS NOT NULL THEN RETURN target; END IF;
 END IF;
 IF target IS NULL THEN
  INSERT INTO colonial_worlds DEFAULT VALUES RETURNING id INTO target;
  INSERT INTO colonial_world_sectors(world_id,id) SELECT target,generate_series(0,26109);
 END IF;
 INSERT INTO colonial_world_profiles(world_id,user_id,version,document) VALUES(target,p_user,1,p_document);
 RETURN target;
END;$$;


-- The 20 previous protected starting IDs remain protected by clock_commit.
-- Persist catalogue names independently of catalogue reloads and world mirrors.
-- First 61 historical names remain in the client for continuity.
CREATE TABLE public.colonial_system_names(
 id integer PRIMARY KEY CHECK(id BETWEEN 61 AND 26109),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120)
);
ALTER TABLE public.colonial_system_names ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.colonial_system_names FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.colonial_system_names TO service_role;
CREATE FUNCTION public.colonial_refresh_system_names() RETURNS integer
LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE added integer:=0;
BEGIN
 IF to_regclass('public.galaxy_systems') IS NOT NULL THEN
  -- PK order + LIMIT avoids sorting the full Spansh star catalogue by name.
  EXECUTE 'INSERT INTO public.colonial_system_names(id,name)
   SELECT (60+row_number() OVER(ORDER BY id))::integer, btrim(name)
   FROM (SELECT id,name FROM public.galaxy_systems
     WHERE length(btrim(name)) BETWEEN 1 AND 120 ORDER BY id LIMIT 26049) catalog
   ON CONFLICT(id) DO NOTHING';
  GET DIAGNOSTICS added=ROW_COUNT;
 END IF;
 RETURN added;
END;$$;
SELECT public.colonial_refresh_system_names();
CREATE FUNCTION public.colonial_system_name_snapshot() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 SELECT COALESCE(jsonb_object_agg(id::text,name),'{}'::jsonb) FROM colonial_system_names;
$$;
REVOKE ALL ON FUNCTION public.colonial_world_join(uuid,integer,jsonb),public.colonial_refresh_system_names(),public.colonial_system_name_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.colonial_world_join(uuid,integer,jsonb),public.colonial_refresh_system_names(),public.colonial_system_name_snapshot() TO service_role;
COMMIT;
