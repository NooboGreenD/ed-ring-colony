BEGIN;
-- Apply after colonial_galaxy_worlds. Home progress remains JSON, no reset.
-- Both fleets, commander XP, profile costs, sector and world revision commit together.
CREATE FUNCTION public.colonial_world_battle_commit(
 p_world_id integer,p_user uuid,p_expected integer,p_world bigint,p_document jsonb,
 p_sector jsonb,p_kind text,p_defender uuid,p_defender_expected integer,p_defender_document jsonb
) RETURNS integer LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE actual bigint; next_version integer;
BEGIN
 SELECT revision INTO actual FROM colonial_worlds WHERE id=p_world_id FOR UPDATE;
 IF actual IS DISTINCT FROM p_world THEN RETURN NULL; END IF;
 IF p_user=p_defender OR p_defender IS NULL OR p_kind IS DISTINCT FROM 'attack'
 OR p_defender_document->>'rules' IS DISTINCT FROM '3' OR p_defender_document->>'schema' IS DISTINCT FROM '3'
 THEN RAISE EXCEPTION 'invalid battle'; END IF;
 IF NOT EXISTS(SELECT 1 FROM colonial_world_sectors WHERE world_id=p_world_id AND id=(p_sector->>'id')::integer AND owner=p_defender) THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM colonial_world_profiles WHERE world_id=p_world_id AND user_id=p_defender AND version=p_defender_expected AND next_shift_at>clock_timestamp()) THEN RETURN NULL; END IF;
 next_version:=colonial_world_commit(p_world_id,p_user,p_expected,p_world,p_document,p_sector,p_kind);
 IF next_version IS NULL THEN RETURN NULL; END IF;
 UPDATE colonial_world_profiles SET document=p_defender_document,version=version+1,updated_at=now()
 WHERE world_id=p_world_id AND user_id=p_defender AND version=p_defender_expected;
 IF NOT FOUND THEN RAISE EXCEPTION 'defender conflict'; END IF;
 RETURN next_version;
END;
$$;
REVOKE ALL ON FUNCTION public.colonial_world_battle_commit(integer,uuid,integer,bigint,jsonb,jsonb,text,uuid,integer,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.colonial_world_battle_commit(integer,uuid,integer,bigint,jsonb,jsonb,text,uuid,integer,jsonb) TO service_role;

COMMIT;
