-- Personal travel is private even though the star coordinates themselves are public.
CREATE TABLE public.pilot_visited_systems (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 system_key text NOT NULL CHECK(length(system_key) BETWEEN 1 AND 120),
 system_name text NOT NULL CHECK(length(system_name) BETWEEN 1 AND 120),
 x double precision NOT NULL CHECK(x BETWEEN -100000 AND 100000),
 y double precision NOT NULL CHECK(y BETWEEN -100000 AND 100000),
 z double precision NOT NULL CHECK(z BETWEEN -100000 AND 100000),
 last_visited_at timestamptz NOT NULL,
 PRIMARY KEY(user_id,system_key)
);
ALTER TABLE public.pilot_visited_systems ENABLE ROW LEVEL SECURITY;
CREATE POLICY pilot_visits_own ON public.pilot_visited_systems
 FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
REVOKE ALL ON public.pilot_visited_systems FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.pilot_visited_systems TO authenticated;
GRANT ALL ON public.pilot_visited_systems TO service_role;

-- Last observation wins, including concurrent imports; replay never moves it backwards.
CREATE FUNCTION public.pilot_visits_record(p_user uuid,p_rows jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE n integer;
BEGIN
 IF p_user IS NULL OR jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows)>500 THEN
  RAISE EXCEPTION 'Invalid visits batch';
 END IF;
 INSERT INTO public.pilot_visited_systems(user_id,system_key,system_name,x,y,z,last_visited_at)
 SELECT p_user,r.key,r.name,r.x,r.y,r.z,r."lastVisitedAt"
 FROM jsonb_to_recordset(p_rows) AS r(key text,name text,x double precision,y double precision,z double precision,"lastVisitedAt" timestamptz)
 ON CONFLICT(user_id,system_key) DO UPDATE SET
 system_name=EXCLUDED.system_name,x=EXCLUDED.x,y=EXCLUDED.y,z=EXCLUDED.z,last_visited_at=EXCLUDED.last_visited_at
 WHERE EXCLUDED.last_visited_at > pilot_visited_systems.last_visited_at;
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.pilot_visits_record(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pilot_visits_record(uuid,jsonb) TO service_role;
COMMENT ON TABLE public.pilot_visited_systems IS 'Owner-only unique systems from authenticated Journal observations; not public EDDN, not a public travel feed.';
