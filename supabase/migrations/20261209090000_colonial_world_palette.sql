-- Stable, distinct public player colors within each independent 15-pilot world.
BEGIN;
LOCK TABLE public.colonial_worlds,public.colonial_world_profiles IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.colonial_world_profiles ADD COLUMN palette_slot smallint;
WITH numbered AS(SELECT world_id,user_id,(row_number() OVER(PARTITION BY world_id ORDER BY updated_at,user_id)-1)::smallint slot FROM public.colonial_world_profiles)
UPDATE public.colonial_world_profiles p SET palette_slot=n.slot FROM numbered n WHERE n.world_id=p.world_id AND n.user_id=p.user_id;
ALTER TABLE public.colonial_world_profiles ADD CONSTRAINT colonial_world_palette_check CHECK(palette_slot BETWEEN 0 AND 14);
ALTER TABLE public.colonial_world_profiles ADD CONSTRAINT colonial_world_palette_unique UNIQUE(world_id,palette_slot);
CREATE FUNCTION public.colonial_assign_palette() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 -- Same world lock as territory/clock operations; direct service inserts are safe too.
 PERFORM 1 FROM colonial_worlds WHERE id=NEW.world_id FOR UPDATE;
 SELECT n INTO NEW.palette_slot FROM generate_series(0,14) n
 WHERE NOT EXISTS(SELECT 1 FROM colonial_world_profiles p WHERE p.world_id=NEW.world_id AND p.palette_slot=n) ORDER BY n LIMIT 1;
 IF NEW.palette_slot IS NULL THEN RAISE EXCEPTION 'world full'; END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER colonial_world_palette BEFORE INSERT ON public.colonial_world_profiles FOR EACH ROW EXECUTE FUNCTION public.colonial_assign_palette();
ALTER TABLE public.colonial_world_profiles ALTER COLUMN palette_slot SET NOT NULL;
CREATE OR REPLACE FUNCTION public.colonial_world_ranking(p_world_id integer,p_user uuid DEFAULT NULL) RETURNS TABLE(rank bigint,name text,score bigint,territories bigint,level integer,"isYou" boolean,color integer) LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 WITH scores AS(SELECT p.user_id,p.xp,p.best_score,p.palette_slot,count(s.id) territories,p.best_score+count(s.id)*100+COALESCE(sum(s.garrison),0)*20+COALESCE(sum(s.development-1),0)*50 influence
 FROM colonial_world_profiles p LEFT JOIN colonial_world_sectors s ON s.world_id=p.world_id AND s.owner=p.user_id WHERE p.world_id=p_world_id AND p.visible GROUP BY p.user_id,p.xp,p.best_score,p.palette_slot)
 SELECT row_number() OVER(ORDER BY x.influence DESC,x.user_id),COALESCE(NULLIF(pp.cmdr_name,''),'CMDR'),x.influence,x.territories,(1+x.xp/200)::integer,COALESCE(x.user_id=p_user,false),x.palette_slot::integer FROM scores x LEFT JOIN public_profiles pp ON pp.id=x.user_id ORDER BY x.influence DESC,x.user_id LIMIT 50;
$$;

REVOKE ALL ON FUNCTION public.colonial_assign_palette() FROM PUBLIC,anon,authenticated;
UPDATE public.colonial_worlds SET revision=revision+1;
COMMIT;
