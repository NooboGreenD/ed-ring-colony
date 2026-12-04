-- Additive naval treasury and private pirate-duel clock support. No profile resets.
BEGIN;
CREATE OR REPLACE FUNCTION public.colonial_admiralty_due_ms(doc jsonb)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN doc->'admiralty' IS NULL THEN NULL ELSE LEAST(
  (doc->'admiralty'->'combat'->>'nextAt')::numeric,
  (SELECT (f->'voyage'->>'arrivesAt')::numeric FROM jsonb_array_elements(COALESCE(doc->'operations'->'flotillas','[]')) f
   WHERE f->>'id'=doc->'admiralty'->>'flotilla' LIMIT 1)) END;
$$;
ALTER TABLE public.colonial_world_profiles ADD COLUMN IF NOT EXISTS admiralty_due_at numeric
 GENERATED ALWAYS AS (public.colonial_admiralty_due_ms(document)) STORED;
CREATE INDEX IF NOT EXISTS colonial_world_admiralty_due_idx ON public.colonial_world_profiles(admiralty_due_at) WHERE admiralty_due_at IS NOT NULL;
CREATE OR REPLACE FUNCTION public.colonial_world_due_profiles(p_now timestamptz)
RETURNS TABLE(user_id uuid,world_id integer) LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 SELECT p.user_id,p.world_id FROM colonial_world_profiles p
 WHERE p.rules_version=3 AND (p.next_shift_at<=p_now OR p.expedition_due_at<=extract(epoch FROM p_now)*1000 OR p.admiralty_due_at<=extract(epoch FROM p_now)*1000)
 ORDER BY LEAST(extract(epoch FROM p.next_shift_at)*1000,p.expedition_due_at,p.admiralty_due_at),p.world_id,p.user_id
 LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.colonial_admiralty_due_ms(jsonb), public.colonial_world_due_profiles(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.colonial_admiralty_due_ms(jsonb), public.colonial_world_due_profiles(timestamptz) TO service_role;
CREATE OR REPLACE FUNCTION public.colonial_world_clock_commit(
 p_world_id integer,p_user uuid,p_expected integer,p_world bigint,p_document jsonb,
 p_expected_tick timestamptz,p_next_tick timestamptz,p_sectors jsonb DEFAULT '[]'
) RETURNS integer LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE actual bigint; tick timestamptz; steps numeric; next_version integer;
 old_document jsonb; s jsonb; sid integer; before_sector colonial_world_sectors%ROWTYPE;
 dev integer; ver integer; delta integer; developed integer:=0; claimed integer:=0;
 admin_speed integer; admin_building integer; admin_interval integer; building_work integer:=0;
 module record; old_rank integer; new_rank integer; slot integer;
 boom integer; wave integer;
 seen integer[]:='{}'; drive integer; fabrication integer; claim_interval integer; initial_dev integer;
BEGIN
 SELECT revision INTO actual FROM colonial_worlds WHERE id=p_world_id FOR UPDATE;
 IF actual IS DISTINCT FROM p_world THEN RETURN NULL; END IF;
 SELECT next_shift_at,document INTO tick,old_document FROM colonial_world_profiles
 WHERE world_id=p_world_id AND user_id=p_user AND version=p_expected FOR UPDATE;
 IF NOT FOUND OR tick IS DISTINCT FROM p_expected_tick THEN RETURN NULL; END IF;
 drive:=COALESCE((old_document->'tech'->>'expansionDrive')::integer,0);
 fabrication:=COALESCE((old_document->'tech'->>'colonyFabrication')::integer,0);
 IF drive NOT BETWEEN 0 AND 5 OR fabrication NOT BETWEEN 0 AND 2
 OR COALESCE((p_document->'tech'->>'expansionDrive')::integer,0) IS DISTINCT FROM drive
 OR COALESCE((p_document->'tech'->>'colonyFabrication')::integer,0) IS DISTINCT FROM fabrication
 THEN RAISE EXCEPTION 'invalid automatic research transition'; END IF;
 admin_speed:=COALESCE((old_document->'tech'->>'administrationSpeed')::integer,0);
 admin_building:=COALESCE((old_document->'tech'->>'administrationBuilding')::integer,0);
 IF admin_speed NOT BETWEEN 0 AND 5 OR admin_building NOT BETWEEN 0 AND 3
 OR COALESCE((p_document->'tech'->>'administrationSpeed')::integer,0) IS DISTINCT FROM admin_speed
 OR COALESCE((p_document->'tech'->>'administrationBuilding')::integer,0) IS DISTINCT FROM admin_building
 THEN RAISE EXCEPTION 'invalid administration research transition'; END IF;
 admin_interval:=6-admin_speed;
 boom:=COALESCE((old_document->'skills'->>'expansionBoom')::integer,0);
 IF boom NOT BETWEEN 0 AND 5 OR COALESCE((p_document->'skills'->>'expansionBoom')::integer,0) IS DISTINCT FROM boom THEN RAISE EXCEPTION 'invalid expansion boom rank'; END IF;
 wave:=(ARRAY[0,2,4,8,10,15])[boom+1];
 claim_interval:=6-drive;
 initial_dev:=1+fabrication;
 steps:=extract(epoch FROM(p_next_tick-p_expected_tick))/600;
 IF steps IS NULL OR steps<0 OR steps>144 OR steps<>trunc(steps)
 OR p_next_tick>clock_timestamp()+interval '10 minutes'
 OR p_document->>'rules' IS DISTINCT FROM '3' OR p_document->>'schema' IS DISTINCT FROM '3'
 OR (steps>0 AND (p_document->>'lastAdvanceAt')::numeric IS DISTINCT FROM extract(epoch FROM(p_next_tick-interval '10 minutes'))*1000)
 OR (steps=0 AND (public.colonial_admiralty_due_ms(old_document) IS NULL
  OR public.colonial_admiralty_due_ms(old_document)>extract(epoch FROM clock_timestamp())*1000
  OR p_document->>'lastAdvanceAt' IS DISTINCT FROM old_document->>'lastAdvanceAt'
  OR p_document->'colony'->>'cycle' IS DISTINCT FROM old_document->'colony'->>'cycle'
  OR p_document->'admiralty'->>'lastBudgetCycle' IS DISTINCT FROM old_document->'admiralty'->>'lastBudgetCycle'
  OR p_document->'admiralty'->>'lastOrderCycle' IS DISTINCT FROM old_document->'admiralty'->>'lastOrderCycle'))
 OR p_sectors IS NULL OR jsonb_typeof(p_sectors)<>'array' OR jsonb_array_length(p_sectors)>658
 THEN RAISE EXCEPTION 'invalid clock transition'; END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(p_sectors) LOOP
  sid:=(s->>'id')::integer; dev:=(s->>'development')::integer; ver:=(s->>'version')::integer;
  -- Automatic combat may clear a NEUTRAL, never-developed pirate camp only.
  -- The service calculates live rounds; both profile and world CAS protect every write.
  IF s->>'owner' IS NULL AND sid NOT BETWEEN 12000 AND 12009 THEN
   IF sid IS NULL OR sid=ANY(seen) THEN RAISE EXCEPTION 'duplicate naval clear'; END IF;
   SELECT * INTO before_sector FROM colonial_world_sectors WHERE world_id=p_world_id AND id=sid FOR UPDATE;
   IF NOT FOUND OR before_sector.owner IS NOT NULL OR before_sector.version<>1
    OR ver IS DISTINCT FROM 2 OR dev IS DISTINCT FROM before_sector.development
    OR s->>'garrison' IS DISTINCT FROM '0' OR s->>'shieldUntil' IS DISTINCT FROM '0'
    OR old_document->'admiralty' IS NULL OR old_document->'politics' IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(p_document->'operations'->'history','[]')) h
      WHERE h->>'id' LIKE 'adm-%' AND (h->>'target')::integer=sid
       AND h->>'result'='victory' AND h->>'side'='attacker' AND h->'record'->>'won'='true'
       AND (h->>'at')::numeric<=extract(epoch FROM clock_timestamp())*1000
       AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(old_document->'operations'->'history','[]')) prev WHERE prev->>'id'=h->>'id')
    ) THEN RAISE EXCEPTION 'invalid admiralty pirate clear'; END IF;
   seen:=array_append(seen,sid);
   UPDATE colonial_world_sectors SET garrison=0,version=2,shield_until='epoch' WHERE world_id=p_world_id AND id=sid;
   INSERT INTO colonial_world_events(world_id,sector,kind) VALUES(p_world_id,sid,'attack');
   CONTINUE;
  END IF;
  -- Relic expiry is the only legal clock ownership release. Old clock/profile and
  -- world CAS protect it from duplicate release, stale catch-up and rival changes.
  IF sid BETWEEN 12000 AND 12009 AND s->>'owner' IS NULL THEN
   IF sid=ANY(seen) THEN RAISE EXCEPTION 'duplicate relic release'; END IF;
   seen:=array_append(seen,sid);
   SELECT * INTO before_sector FROM colonial_world_sectors WHERE world_id=p_world_id AND id=sid FOR UPDATE;
   IF NOT FOUND OR before_sector.owner IS DISTINCT FROM p_user
   OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(old_document->'exploration'->'relicLeases','[]')) lease WHERE (lease->>'id')::integer=sid AND (lease->>'expiresAt')::numeric=extract(epoch FROM before_sector.shield_until)*1000)
   OR before_sector.shield_until>p_next_tick-interval '10 minutes'
   OR ver IS DISTINCT FROM before_sector.version+1 OR dev IS DISTINCT FROM 1
   OR s->>'garrison' IS DISTINCT FROM '0'
   OR (s->>'shieldUntil')::numeric IS DISTINCT FROM extract(epoch FROM(before_sector.shield_until+interval '1440 minutes'))*1000
   THEN RAISE EXCEPTION 'invalid relic expiry'; END IF;
   UPDATE colonial_world_sectors SET owner=NULL,garrison=0,development=1,
    shield_until=before_sector.shield_until+interval '1440 minutes',version=ver
    WHERE world_id=p_world_id AND id=sid;
   INSERT INTO colonial_world_events(world_id,sector,kind) VALUES(p_world_id,sid,'abandon');
   CONTINUE;
  END IF;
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
 -- District/home ranks live in the private JSON profile, but consume the SAME work
 -- budget as infrastructure. SQL is service-only; costs/production are calculated
 -- by the authoritative rules before this CAS, not by a browser payload.
 FOR s IN SELECT jsonb_build_object('id',key,'modules',value) FROM jsonb_each(COALESCE(p_document->'outposts','{}'::jsonb)) LOOP
  sid:=(s->>'id')::integer;
  FOR module IN SELECT key,value FROM jsonb_each(s->'modules') LOOP
   old_rank:=COALESCE((old_document->'outposts'->(sid::text)->>module.key)::integer,0);
   new_rank:=(module.value #>> '{}')::integer;
   IF new_rank>old_rank THEN
    SELECT * INTO before_sector FROM colonial_world_sectors WHERE world_id=p_world_id AND id=sid;
    IF NOT FOUND OR before_sector.owner IS DISTINCT FROM p_user
    OR module.key NOT IN ('extraction','logistics','science','bastion')
    OR new_rank>admin_building OR new_rank>before_sector.development
    THEN RAISE EXCEPTION 'invalid automatic district'; END IF;
    building_work:=building_work+new_rank-old_rank;
   END IF;
  END LOOP;
 END LOOP;
 FOR slot IN 0..jsonb_array_length(p_document->'colony'->'levels')-1 LOOP
  old_rank:=(old_document->'colony'->'levels'->>slot)::integer;
  new_rank:=(p_document->'colony'->'levels'->>slot)::integer;
  IF new_rank>old_rank THEN
   IF admin_building=0 OR new_rank>2+admin_building
   OR (old_document->'colony'->'sites'->>slot) IS NULL
   OR (old_document->'colony'->'sites'->>slot)='dataCenter'
   OR (old_document->'colony'->'sites'->slot) IS DISTINCT FROM (p_document->'colony'->'sites'->slot)
   OR (old_document->'colony'->'enabled'->>slot) IS DISTINCT FROM 'true'
   THEN RAISE EXCEPTION 'invalid automatic building'; END IF;
   building_work:=building_work+new_rank-old_rank;
  END IF;
 END LOOP;
 -- Conservative union of ordinary cadence and six-shift wave budgets.
 -- A ready wave may fire while the ordinary cadence is still below its threshold.
 IF claimed>floor((steps+LEAST(COALESCE((old_document->>'expansionProgress')::integer,0),claim_interval-1))/claim_interval)
 + (CASE WHEN boom>0 THEN floor((steps+LEAST(COALESCE((old_document->>'expansionBoomProgress')::integer,0),6))/6)*wave ELSE 0 END)
 OR developed+building_work>floor((steps+LEAST(COALESCE((old_document->>'administrationProgress')::integer,0),admin_interval-1))/admin_interval)
 THEN RAISE EXCEPTION 'automatic work exceeds shift budget'; END IF;
 IF developed+building_work>0 AND (COALESCE((old_document->'tech'->>'administration')::integer,0)<>1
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
