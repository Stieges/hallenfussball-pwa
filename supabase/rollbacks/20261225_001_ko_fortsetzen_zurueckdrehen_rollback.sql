-- supabase/rollbacks/20261225_001_ko_fortsetzen_zurueckdrehen_rollback.sql
-- Rueckweg zu 20261225_001_ko_fortsetzen_zurueckdrehen.sql: Funktion und Ausloeser woertlich wie in 20261130_001.
-- Schon geleerte Seiten bleiben offen und werden beim erneuten Ende besetzt; Verlaufszeilen (bracket_log) bleiben.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $pre$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = to_regprocedure('match_engine.advance_knockout(uuid,uuid,boolean)')
                    AND md5(p.prosrc) IN ('a973096de8c591474190356fe41d2810', 'd869e4dd03f4dc90f4ec5538b5ce01db')) THEN
    RAISE EXCEPTION '20261225_001_ko_fortsetzen_zurueckdrehen Rueckweg: advance_knockout hat eine andere (juengere) Fassung -- abgebrochen';
  END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION match_engine.advance_knockout(p_match_id uuid, p_actor uuid, p_forfeit_withdrawn boolean)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public, pg_temp
SET lock_timeout = '3s'
AS $$
DECLARE
  v_m      public.matches%ROWTYPE;
  v_side   text;
  v_new    uuid;
  v_result text;
  v_count  integer := 0;
  r        record;
BEGIN
  SELECT * INTO v_m FROM public.matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  IF v_m.match_status = 'finished' THEN
    v_side := match_engine.knockout_winner_side(v_m);   -- NULL: kein Sieger -> automatisch besetzte Seiten leeren (1B)
  ELSIF coalesce(p_forfeit_withdrawn, false) AND v_m.match_status = 'scheduled' AND v_m.forfeit_absent IS NULL THEN
    v_side := NULL;                                       -- Wertung zurueckgenommen (@TM-104): leeren
  ELSE
    RETURN 0;   -- laufend, unterbrochen, wieder geoeffnet: Besetzung bleibt bis zum erneuten Ende
  END IF;

  -- Jede Seite eines anderen Spiels, deren Herkunft das Ergebnis DIESES Spiels ist. Sperre nach id (R-GA4v2-8).
  FOR r IN
    SELECT f.id, f.match_status, s.side, s.place_src, s.slot_src, s.team_id
      FROM public.matches f
      CROSS JOIN LATERAL (VALUES ('A', coalesce(f.slot_a_source, f.origin_a), f.slot_a_source, f.team_a_id),
                                 ('B', coalesce(f.slot_b_source, f.origin_b), f.slot_b_source, f.team_b_id))
                         AS s(side, place_src, slot_src, team_id)
     WHERE f.tournament_id = v_m.tournament_id
       AND f.id <> v_m.id
       AND s.place_src ->> 'kind' = 'matchResult'
       AND s.place_src ->> 'matchId' = v_m.id::text
       AND s.place_src ->> 'role' IN ('winner', 'loser')
     ORDER BY f.id, s.side
     FOR UPDATE OF f
  LOOP
    v_new := CASE
               WHEN v_side IS NULL THEN NULL
               WHEN r.place_src ->> 'role' = 'winner' THEN CASE v_side WHEN 'A' THEN v_m.team_a_id ELSE v_m.team_b_id END
               ELSE CASE v_side WHEN 'A' THEN v_m.team_b_id ELSE v_m.team_a_id END
             END;
    v_result := match_engine.apply_follow_up(
      v_m.tournament_id, r.id, r.side, v_new, r.team_id, r.place_src, r.slot_src, r.match_status, p_actor,
      jsonb_build_object('matchId', v_m.id, 'via', 'knockout'));
    IF v_result IN ('written', 'released') THEN
      v_count := v_count + 1;
    END IF;
  END LOOP;
  RETURN v_count;
END;
$$;

COMMENT ON FUNCTION match_engine.advance_knockout(uuid, uuid, boolean) IS
  'B2: besetzt (Sieger) bzw. leert (kein Sieger, 1B) die Folgespiel-Seiten mit Herkunft matchResult eines beendeten
   Spiels bzw. nach zurueckgenommener Nichtantritts-Wertung (p_forfeit_withdrawn, @TM-104) ueber match_engine.apply_follow_up. Idempotent: gleiches Team bzw. schon offen -> unchanged.
   Von Hand besetzt oder angepfiffen -> Folgen-Hinweis, nichts ueberschrieben.';

DROP TRIGGER IF EXISTS matches_advance_knockout ON public.matches;
CREATE TRIGGER matches_advance_knockout
  AFTER UPDATE ON public.matches
  FOR EACH ROW
  WHEN (coalesce(NEW.is_final, false)
        AND (   (NEW.match_status = 'finished'
                 AND (NEW.match_status, NEW.score_a, NEW.score_b, NEW.overtime_score_a, NEW.overtime_score_b,
                      NEW.penalty_score_a, NEW.penalty_score_b, NEW.decided_by, NEW.forfeit_absent)
                     IS DISTINCT FROM
                     (OLD.match_status, OLD.score_a, OLD.score_b, OLD.overtime_score_a, OLD.overtime_score_b,
                      OLD.penalty_score_a, OLD.penalty_score_b, OLD.decided_by, OLD.forfeit_absent))
             OR (OLD.match_status = 'finished' AND OLD.forfeit_absent IS NOT NULL
                 AND NEW.match_status = 'scheduled' AND NEW.forfeit_absent IS NULL)))
  EXECUTE FUNCTION public.matches_advance_knockout();
COMMIT;
