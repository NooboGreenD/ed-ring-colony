-- Additive expansion waves, fleet operations and live battle CAS; no data rewrite.
BEGIN;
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
 IF steps IS NULL OR steps<1 OR steps>144 OR steps<>trunc(steps)
 OR p_next_tick>clock_timestamp()+interval '10 minutes'
 OR p_document->>'rules' IS DISTINCT FROM '3' OR p_document->>'schema' IS DISTINCT FROM '3'
 OR (p_document->>'lastAdvanceAt')::numeric IS DISTINCT FROM extract(epoch FROM(p_next_tick-interval '10 minutes'))*1000
 OR p_sectors IS NULL OR jsonb_typeof(p_sectors)<>'array' OR jsonb_array_length(p_sectors)>658
 THEN RAISE EXCEPTION 'invalid clock transition'; END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(p_sectors) LOOP
  sid:=(s->>'id')::integer; dev:=(s->>'development')::integer; ver:=(s->>'version')::integer;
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

CREATE TABLE public.colonial_world_combats(
 world_id integer NOT NULL REFERENCES colonial_worlds(id),id uuid NOT NULL,
 attacker uuid NOT NULL,defender uuid,target integer NOT NULL,version integer NOT NULL DEFAULT 1,
 state jsonb NOT NULL,next_at timestamptz NOT NULL,finished boolean NOT NULL DEFAULT false,
 PRIMARY KEY(world_id,id),CHECK(attacker IS DISTINCT FROM defender)
);
CREATE UNIQUE INDEX colonial_combat_target_lock ON colonial_world_combats(world_id,target) WHERE NOT finished;
CREATE INDEX colonial_combat_due_index ON colonial_world_combats(next_at) WHERE NOT finished;
ALTER TABLE public.colonial_world_combats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.colonial_world_combats FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.colonial_world_combats TO service_role;
CREATE FUNCTION public.colonial_combat_due(p_world integer,p_user uuid,p_now timestamptz)
 RETURNS TABLE(id uuid) LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT c.id FROM colonial_world_combats c WHERE c.world_id=p_world AND NOT c.finished AND c.next_at<=p_now
 AND (p_user IS NULL OR c.attacker=p_user OR c.defender=p_user) ORDER BY c.next_at LIMIT 30
$$;
CREATE FUNCTION public.colonial_combat_commit(
 p_world integer,p_id uuid,p_version integer,p_user uuid,p_expected integer,p_defender uuid,p_defender_expected integer,
 p_world_version bigint,p_document jsonb,p_defender_document jsonb,p_state jsonb,p_sector jsonb,p_start boolean
) RETURNS integer LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE actual bigint; b colonial_world_combats%ROWTYPE; old_a jsonb; old_d jsonb; sid integer;
 old_sector colonial_world_sectors%ROWTYPE; round_count integer; is_finished boolean; next_version integer;
BEGIN
 SELECT revision INTO actual FROM colonial_worlds WHERE id=p_world FOR UPDATE;
 IF actual IS DISTINCT FROM p_world_version THEN RETURN NULL; END IF;
 SELECT document INTO old_a FROM colonial_world_profiles WHERE world_id=p_world AND user_id=p_user AND version=p_expected FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF p_defender IS NOT NULL THEN
  SELECT document INTO old_d FROM colonial_world_profiles WHERE world_id=p_world AND user_id=p_defender AND version=p_defender_expected FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 IF p_document->>'rules' IS DISTINCT FROM '3' OR p_document->>'schema' IS DISTINCT FROM '3'
 OR (p_defender IS NOT NULL AND (p_defender=p_user OR p_defender_document->>'rules' IS DISTINCT FROM '3'))
 OR p_state->>'id' IS DISTINCT FROM p_id::text THEN RAISE EXCEPTION 'invalid live combat document'; END IF;
 sid:=(p_state->>'target')::integer;
 SELECT * INTO old_sector FROM colonial_world_sectors WHERE world_id=p_world AND id=sid FOR UPDATE;
 IF NOT FOUND OR old_sector.owner IS DISTINCT FROM p_defender THEN RETURN NULL; END IF;
 round_count:=jsonb_array_length(p_state->'duel'->'record'->'frames');
 is_finished:=p_state->'duel'->>'result' IS NOT NULL;
 IF p_start THEN
  IF round_count IS DISTINCT FROM 0 OR is_finished OR p_sector IS NOT NULL
  OR (p_state->>'nextAt')::numeric IS DISTINCT FROM (p_state->>'startedAt')::numeric+2800
  THEN RAISE EXCEPTION 'invalid combat start'; END IF;
  IF EXISTS(SELECT 1 FROM colonial_world_combats WHERE world_id=p_world AND target=sid AND NOT colonial_world_combats.finished) THEN RETURN NULL; END IF;
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(old_a->'operations'->'flotillas') f
    WHERE f->>'id'=p_state->>'flotilla' AND (f->>'location')::integer=sid AND f->'voyage' IS NULL AND f->'battle' IS NULL)
  THEN RAISE EXCEPTION 'fleet must arrive before combat'; END IF;
  INSERT INTO colonial_world_combats(world_id,id,attacker,defender,target,state,next_at)
   VALUES(p_world,p_id,p_user,p_defender,sid,p_state,to_timestamp((p_state->>'nextAt')::double precision/1000));
 ELSE
  SELECT * INTO b FROM colonial_world_combats WHERE world_id=p_world AND id=p_id AND version=p_version AND NOT colonial_world_combats.finished FOR UPDATE;
  IF NOT FOUND OR b.attacker IS DISTINCT FROM p_user OR b.defender IS DISTINCT FROM p_defender OR b.target IS DISTINCT FROM sid THEN RETURN NULL; END IF;
  IF b.next_at>clock_timestamp() OR round_count IS DISTINCT FROM jsonb_array_length(b.state->'duel'->'record'->'frames')+1
  OR round_count NOT BETWEEN 1 AND 6 OR (p_state->>'nextAt')::numeric IS DISTINCT FROM (b.state->>'nextAt')::numeric+2800
  OR p_state->>'startedAt' IS DISTINCT FROM b.state->>'startedAt'
  THEN RAISE EXCEPTION 'invalid live round transition'; END IF;
  UPDATE colonial_world_combats SET state=p_state,version=version+1,next_at=to_timestamp((p_state->>'nextAt')::double precision/1000),finished=is_finished
   WHERE world_id=p_world AND id=p_id;
 END IF;
 IF p_sector IS NOT NULL THEN
  IF NOT is_finished OR p_state->'duel'->>'result' IS DISTINCT FROM 'victory' OR (p_sector->>'id')::integer IS DISTINCT FROM sid
   OR (p_sector->>'version')::integer IS DISTINCT FROM old_sector.version+1
   OR NULLIF(p_sector->>'owner','')::uuid IS DISTINCT FROM (CASE WHEN p_defender IS NULL THEN NULL::uuid ELSE p_user END)
  THEN RAISE EXCEPTION 'invalid live combat capture'; END IF;
  UPDATE colonial_world_sectors SET owner=NULLIF(p_sector->>'owner','')::uuid,garrison=(p_sector->>'garrison')::integer,
   development=(p_sector->>'development')::integer,shield_until=to_timestamp((p_sector->>'shieldUntil')::double precision/1000),version=version+1 WHERE world_id=p_world AND id=sid;
  INSERT INTO colonial_world_events(world_id,sector,kind) VALUES(p_world,sid,'attack');
 END IF;
 UPDATE colonial_world_profiles SET document=p_document,version=version+1,updated_at=now() WHERE world_id=p_world AND user_id=p_user RETURNING version INTO next_version;
 IF p_defender IS NOT NULL THEN UPDATE colonial_world_profiles SET document=p_defender_document,version=version+1,updated_at=now() WHERE world_id=p_world AND user_id=p_defender; END IF;
 UPDATE colonial_worlds SET revision=revision+1 WHERE id=p_world;
 -- Full replays live in the bounded private profile; retain only the latest 30
 -- finished controller rows per attacker in this world.
 IF is_finished THEN
  DELETE FROM colonial_world_combats WHERE world_id=p_world AND id IN(
   SELECT c.id FROM colonial_world_combats c WHERE c.world_id=p_world AND c.attacker=p_user AND c.finished ORDER BY c.next_at DESC OFFSET 30
  );
 END IF;
 RETURN next_version;
END;$$;
REVOKE ALL ON FUNCTION public.colonial_combat_due(integer,uuid,timestamptz) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.colonial_combat_commit(integer,uuid,integer,uuid,integer,uuid,integer,bigint,jsonb,jsonb,jsonb,jsonb,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.colonial_combat_due(integer,uuid,timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.colonial_combat_commit(integer,uuid,integer,uuid,integer,uuid,integer,bigint,jsonb,jsonb,jsonb,jsonb,boolean) TO service_role;
COMMIT;
