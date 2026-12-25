-- supabase/migrations/20261225_001_ko_fortsetzen_zurueckdrehen.sql
-- ENTWURF zur Freigabe durch den Product Owner. Nichts eingespielt.
-- A7-1 (hf-dpb): Beim Fortsetzen eines K.-o.-Spiels wird das Weiterruecken zurueckgedreht
-- (@AP-015 Z. 1, @SL-266 Z. 3 und 5, @TM-102, @TM-103, @TM-157, @TM-160, @TM-222 bis @TM-225).
-- Befunde: C-WEITERRUECKEN-BEIM-FORTSETZEN, C-NEUBESETZT-NACH-LEEREN-OHNE-MARKE.
--
-- Inhalt: ersetzt genau zwei Dinge aus 20261130_001, sonst nichts (keine Tabelle, Spalte, Policy, Rechte, Datenzeile):
--   1. match_engine.advance_knockout(uuid, uuid, boolean)  Vorgaengertext plus die mit "20261225_001" markierten Zeilen
--   2. Trigger matches_advance_knockout                    zusaetzlich: finished -> running/paused
--   public.matches_advance_knockout() bleibt woertlich.
-- md5(prosrc) von advance_knockout: alt a973096de8c591474190356fe41d2810, neu d869e4dd03f4dc90f4ec5538b5ce01db.
-- Bestand: Beim Einspielen aendert sich keine Zeile; schon wieder geoeffnete Spiele werden nicht nachgezogen.
-- Idempotent. RUECKWEG: supabase/rollbacks/20261225_001_ko_fortsetzen_zurueckdrehen_rollback.sql.
-- Produktion: nur nach Freigabe des woertlichen SQL durch den Product Owner.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- 0. Voraussetzungen (Fail-fast, ohne Aenderung): 20261130_001 ist eingespielt, die Funktion hat die erwartete Fassung.
DO $pre$
BEGIN
  IF to_regprocedure('public.matches_advance_knockout()') IS NULL
     OR to_regprocedure('match_engine.write_side(uuid,text,uuid,jsonb,boolean)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_proc p
                     WHERE p.oid = to_regprocedure('match_engine.advance_knockout(uuid,uuid,boolean)')
                       AND md5(p.prosrc) IN ('a973096de8c591474190356fe41d2810', 'd869e4dd03f4dc90f4ec5538b5ce01db')) THEN
    RAISE EXCEPTION '20261225_001_ko_fortsetzen_zurueckdrehen: Voraussetzungen fehlen -- erwartet wird der Stand von 20261130_001';
  END IF;
END
$pre$;

-- 1. Folgespiele besetzen bzw. leeren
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
  v_reopened boolean := false;   -- 20261225_001: das Spiel laeuft wieder (fortgesetzt bzw. wieder geoeffnet)
  v_before   text;               -- 20261225_001: Team, das vor dem Leeren auf dieser Seite stand
BEGIN
  SELECT * INTO v_m FROM public.matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  IF v_m.match_status = 'finished' THEN
    v_side := match_engine.knockout_winner_side(v_m);   -- NULL: kein Sieger -> automatisch besetzte Seiten leeren (1B)
  ELSIF coalesce(p_forfeit_withdrawn, false) AND v_m.match_status = 'scheduled' AND v_m.forfeit_absent IS NULL THEN
    v_side := NULL;                                       -- Wertung zurueckgenommen (@TM-104): leeren
  -- 20261225_001 (@AP-015, @SL-266, @TM-160, @TM-222): p_forfeit_withdrawn heisst beim Ausloeser "nicht (mehr) beendet".
  ELSIF coalesce(p_forfeit_withdrawn, false) AND v_m.match_status IN ('running', 'paused') THEN
    v_reopened := true;
  ELSE
    RETURN 0;   -- angesetzt, uebersprungen bzw. direkter Aufruf ohne Kennzeichen: nichts zu tun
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
    -- 20261225_001: Spiel laeuft wieder -> nur eine automatisch besetzte Seite eines nicht angepfiffenen Folgespiels
    -- zeigt wieder ihre Herkunft. Von Hand gesetzte Seiten und angepfiffene oder beendete Folgespiele bleiben (@TM-223).
    -- Bewusst nicht ueber apply_follow_up: kein Folgen-Hinweis (er hielte den Turnierabschluss auf).
    IF v_reopened THEN
      IF r.team_id IS NOT NULL AND r.slot_src IS NOT NULL
         AND coalesce(r.match_status, 'scheduled') IN ('scheduled', 'waiting') THEN
        PERFORM match_engine.write_side(r.id, r.side, NULL, r.place_src, false);
        INSERT INTO public.bracket_log (tournament_id, match_id, kind, detail, actor)
        VALUES (v_m.tournament_id, r.id, 'release',
                jsonb_build_object('matchId', v_m.id, 'via', 'reopen', 'side', r.side, 'from', r.team_id), p_actor);
        v_count := v_count + 1;
      END IF;
      CONTINUE;
    END IF;
    v_new := CASE
               WHEN v_side IS NULL THEN NULL
               WHEN r.place_src ->> 'role' = 'winner' THEN CASE v_side WHEN 'A' THEN v_m.team_a_id ELSE v_m.team_b_id END
               ELSE CASE v_side WHEN 'A' THEN v_m.team_b_id ELSE v_m.team_a_id END
             END;
    -- 20261225_001 (@TM-103, @TM-157): Stand die Seite leer, weil sie aus DIESEM Spiel geleert wurde, merkt sich der
    -- juengste release-Eintrag das Team davor. Er zaehlt nur, wenn seither keine Besetzung dieser Seite kam.
    v_before := NULL;
    IF r.team_id IS NULL AND v_new IS NOT NULL THEN
      SELECT l.detail ->> 'from' INTO v_before
        FROM public.bracket_log l
       WHERE l.tournament_id = v_m.tournament_id AND l.match_id = r.id AND l.kind = 'release'
         AND l.detail ->> 'side' = r.side AND l.detail ->> 'matchId' = v_m.id::text
         AND NOT EXISTS (SELECT 1 FROM public.bracket_log n
                          WHERE n.tournament_id = l.tournament_id AND n.match_id = l.match_id AND n.id > l.id
                            AND n.kind IN ('auto_advance', 'auto_reassign', 'set_slot') AND n.detail ->> 'side' = r.side)
       ORDER BY l.id DESC
       LIMIT 1;
    END IF;
    v_result := match_engine.apply_follow_up(
      v_m.tournament_id, r.id, r.side, v_new, r.team_id, r.place_src, r.slot_src, r.match_status, p_actor,
      jsonb_build_object('matchId', v_m.id, 'via', 'knockout'));
    IF v_result IN ('written', 'released') THEN
      v_count := v_count + 1;
    END IF;
    -- 20261225_001: anderes Team als vor dem Leeren -> Marke "neu besetzt" (beim selben Team nicht, @TM-224).
    IF v_result = 'written' AND v_before <> v_new::text THEN
      PERFORM match_engine.write_side(r.id, r.side, v_new, r.place_src, true);
    END IF;
  END LOOP;
  RETURN v_count;
END;
$$;

COMMENT ON FUNCTION match_engine.advance_knockout(uuid, uuid, boolean) IS
  'B2: besetzt (Sieger) bzw. leert (kein Sieger, 1B) die Folgespiel-Seiten mit Herkunft matchResult eines beendeten
   Spiels bzw. nach zurueckgenommener Nichtantritts-Wertung (@TM-104) ueber match_engine.apply_follow_up. Seit 20261225_001:
   laeuft das Spiel wieder (p_forfeit_withdrawn = nicht mehr beendet, Status running/paused), werden die automatisch aus ihm
   besetzten Seiten nicht angepfiffener Folgespiele geleert, ohne Folgen-Hinweis (@TM-160); kommt danach ein anderes Team,
   gilt das Folgespiel als neu besetzt (@TM-103, @TM-157). Idempotent. Von Hand besetzt oder angepfiffen: nichts ueberschrieben.';

-- 2. Ausloeser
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
                 AND NEW.match_status = 'scheduled' AND NEW.forfeit_absent IS NULL)
             -- 20261225_001: ein beendetes Spiel laeuft wieder ("Spiel fortsetzen", "Wieder oeffnen")
             OR (OLD.match_status = 'finished' AND NEW.match_status IN ('running', 'paused'))))
  EXECUTE FUNCTION public.matches_advance_knockout();

COMMIT;
