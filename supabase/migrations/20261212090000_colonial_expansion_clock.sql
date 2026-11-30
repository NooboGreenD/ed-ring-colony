-- Match the service-only clock validator to researched auto-expansion.
-- Additive function replacement only: no profile rewrite, clock reset or ownership changes.
BEGIN;
CREATE OR REPLACE FUNCTION public.colonial_world_clock_commit(
 p_world_id integer,p_user uuid,p_expected integer,p_world bigint,p_document jsonb,
 p_expected_tick timestamptz,p_next_tick timestamptz,p_sectors jsonb DEFAULT '[]'
) RETURNS integer LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE actual bigint; tick timestamptz; steps numeric; next_version integer;
 old_document jsonb; s jsonb; sid integer; before_sector colonial_world_sectors%ROWTYPE;
 dev integer; ver integer; delta integer; developed integer:=0; claimed integer:=0;
 seen integer[]:='{}'; drive integer; fabrication integer; claim_interval integer; initial_dev integer;
BEGIN
 SELECT revision INTO actual FROM colonial_worlds WHERE id=p_world_id FOR UPDATE;
 IF actual IS DISTINCT FROM p_world THEN RETURN NULL; END IF;
 SELECT next_shift_at,document INTO tick,old_document FROM colonial_world_profiles
 WHERE world_id=p_world_id AND user_id=p_user AND version=p_expected FOR UPDATE;
 IF NOT FOUND OR tick IS DISTINCT FROM p_expected_tick THEN RETURN NULL; END IF;
 drive:=COALESCE((old_document->'tech'->>'expansionDrive')::integer,0);
 fabrication:=COALESCE((old_document->'tech'->>'colonyFabrication')::integer,0);
 IF drive NOT BETWEEN 0 AND 3 OR fabrication NOT BETWEEN 0 AND 2
 OR COALESCE((p_document->'tech'->>'expansionDrive')::integer,0) IS DISTINCT FROM drive
 OR COALESCE((p_document->'tech'->>'colonyFabrication')::integer,0) IS DISTINCT FROM fabrication
 THEN RAISE EXCEPTION 'invalid automatic research transition'; END IF;
 claim_interval:=6-drive;
 initial_dev:=1+fabrication;
 steps:=extract(epoch FROM(p_next_tick-p_expected_tick))/600;
 IF steps IS NULL OR steps<1 OR steps>144 OR steps<>trunc(steps)
 OR p_next_tick>clock_timestamp()+interval '10 minutes'
 OR p_document->>'rules' IS DISTINCT FROM '3' OR p_document->>'schema' IS DISTINCT FROM '3'
 OR (p_document->>'lastAdvanceAt')::numeric IS DISTINCT FROM extract(epoch FROM(p_next_tick-interval '10 minutes'))*1000
 OR p_sectors IS NULL OR jsonb_typeof(p_sectors)<>'array' OR jsonb_array_length(p_sectors)>72
 THEN RAISE EXCEPTION 'invalid clock transition'; END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(p_sectors) LOOP
  sid:=(s->>'id')::integer; dev:=(s->>'development')::integer; ver:=(s->>'version')::integer;
  IF sid IS NULL OR sid=ANY(seen) OR dev IS NULL OR dev NOT BETWEEN 1 AND 3 OR ver IS NULL
  OR s->>'owner' IS DISTINCT FROM p_user::text THEN RAISE EXCEPTION 'invalid automatic sector'; END IF;
  seen:=array_append(seen,sid);
  SELECT * INTO before_sector FROM colonial_world_sectors WHERE world_id=p_world_id AND id=sid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'automatic sector conflict'; END IF;
  IF before_sector.owner IS NULL THEN
   IF sid IN(0,1,2,3,2595,2596,2597,2598,2599,2600,2601,2602,2603,2604,2605,2606,2607,2608,2609,2610)
   OR COALESCE((old_document->'tech'->>'expansion')::integer,0)<>1
   OR COALESCE((old_document->>'expansionPaused')::boolean,false)
   OR s->>'garrison' IS DISTINCT FROM '1' OR s->>'shieldUntil' IS NULL
   THEN RAISE EXCEPTION 'invalid automatic claim'; END IF;
   -- Starting infrastructure is part of founding, not administrator work.
   IF dev<initial_dev THEN RAISE EXCEPTION 'invalid automatic founding infrastructure'; END IF;
   claimed:=claimed+1; delta:=dev-initial_dev;
   IF ver<>before_sector.version+1+delta THEN RAISE EXCEPTION 'automatic sector conflict'; END IF;
  ELSIF before_sector.owner=p_user THEN
   delta:=dev-before_sector.development;
   IF delta<1 OR ver<>before_sector.version+delta
   OR (s->>'garrison')::integer IS DISTINCT FROM before_sector.garrison
   OR (s->>'shieldUntil')::numeric IS DISTINCT FROM extract(epoch FROM before_sector.shield_until)*1000
   THEN RAISE EXCEPTION 'automatic development conflict'; END IF;
  ELSE RAISE EXCEPTION 'administrator cannot develop rival territory';
  END IF;
  developed:=developed+delta;
  UPDATE colonial_world_sectors SET owner=p_user,development=dev,
   garrison=(s->>'garrison')::integer,shield_until=to_timestamp((s->>'shieldUntil')::double precision/1000),version=ver
   WHERE world_id=p_world_id AND id=sid;
  INSERT INTO colonial_world_events(world_id,sector,kind) VALUES(p_world_id,sid,CASE WHEN before_sector.owner IS NULL THEN 'auto' ELSE 'develop' END);
 END LOOP;
 -- Stalled progress is capped to the researched cadence; at most one claim per shift.
 IF claimed>floor((steps+LEAST(COALESCE((old_document->>'expansionProgress')::integer,0),claim_interval-1))/claim_interval)
 OR developed>floor((steps+LEAST(COALESCE((old_document->>'administrationProgress')::integer,0),5))/6)
 THEN RAISE EXCEPTION 'automatic work exceeds shift budget'; END IF;
 IF developed>0 AND (COALESCE((old_document->'tech'->>'administration')::integer,0)<>1
 OR COALESCE((p_document->'tech'->>'administration')::integer,0)<>1)
 THEN RAISE EXCEPTION 'administrator research required'; END IF;
 UPDATE colonial_world_profiles SET document=p_document,version=version+1,next_shift_at=p_next_tick,updated_at=now()
 WHERE world_id=p_world_id AND user_id=p_user AND version=p_expected RETURNING version INTO next_version;
 IF jsonb_array_length(p_sectors)>0 THEN UPDATE colonial_worlds SET revision=revision+1 WHERE id=p_world_id; END IF;
 RETURN next_version;
END;$$;
REVOKE ALL ON FUNCTION public.colonial_world_clock_commit(integer,uuid,integer,bigint,jsonb,timestamptz,timestamptz,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.colonial_world_clock_commit(integer,uuid,integer,bigint,jsonb,timestamptz,timestamptz,jsonb) TO service_role;
COMMIT;
