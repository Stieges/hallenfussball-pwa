-- supabase/migrations/20261130_001_ko_weiterrueck_server.sql
-- ENTWURF 2 (Review 30.11.) zur Freigabe durch den Product Owner. Nichts eingespielt.
-- B2 (hf-xos.2): Sieger und Verlierer eines beendeten Finalrunden-Spiels besetzen die Folgespiele am Server
-- (@TM-017, @TM-052, @TM-061, @TM-070; Gegenbeispiele @TM-051, @EK-015, @EK-017, @EK-051; @TM-027).
-- Entscheidung Product Owner 30.11. (1B): ergibt ein beendetes Spiel KEINEN Sieger (mehr),
-- wird ein automatisch aus diesem Spiel besetzter Platz wieder geleert (zeigt wieder die Herkunft).
-- Befunde: C-KO-SIEGER-RUECKT-NICHT-AM-SERVER, C-FIN, C-FINALRUNDE-BESETZUNG-AUSLOESER.
--
-- Inhalt (alles NEU, keine bestehende Funktion, Tabelle, Spalte, Policy oder Zeile wird geaendert):
--   1. match_engine.knockout_winner_side(public.matches)  Siegerseite 'A'|'B'|NULL, nur bei finished mit zwei Teams
--   2. match_engine.advance_knockout(uuid, uuid, boolean) besetzt bzw. leert die Folgespiele ueber match_engine.apply_follow_up
--   3. public.matches_advance_knockout()                  Trigger-Funktion (SECURITY DEFINER, fester search_path)
--   4. Trigger matches_advance_knockout auf public.matches (AFTER UPDATE, nur Finalrunden-Spiele: finished oder
--      zurueckgenommene Nichtantritts-Wertung)
--
-- Verhalten je Folgespiel-Seite (match_engine.apply_follow_up aus 20261110_006, dieselbe Regel wie complete_group):
--   gleiches Team (auch: Seite schon offen und kein Sieger) -> nichts;
--   von Hand besetzt -> Hinweis manual_kept, nichts ueberschrieben;
--   angepfiffen/beendet -> Hinweis started_follow_up, nichts ueberschrieben (auch beim Leeren);
--   Sieger vorhanden -> schreiben (auto_advance bzw. auto_reassign mit matches.reassigned_at);
--   kein Sieger (beendet 1:1 ohne Entscheidung, beide nicht angetreten) -> automatisch besetzte Seite leeren
--   (bracket_log release, Hinweis released; 1B). "Nicht ausgetragen" erreicht ein Spiel nur aus "angesetzt"
--   (match_transitions scheduled/SKIP), hatte also nie einen Sieger: nichts zu tun.
-- Entscheidung Product Owner 30.11. (b, @TM-104): wird eine Nichtantritts-Wertung zurueckgenommen (REOPEN auf die Wertung;
--   der Server setzt das Spiel dann auf 'scheduled' und forfeit_absent auf NULL, 20261110_005 apply_effect REOPEN), wird
--   ein automatisch aus diesem Spiel besetzter Platz ebenfalls geleert (gleiche Schutzregeln). Erkennung: vorher
--   finished mit forfeit_absent, nachher scheduled ohne forfeit_absent. Ein normales "Spiel wieder oeffnen" fuehrt auf
--   'running' (gleiche Stelle) und loest nichts aus.
-- "Spiel wieder oeffnen" (Status laeuft/unterbrochen): der Trigger feuert nicht, die Besetzung bleibt bis zum
--   erneuten Ende stehen (Regel Korrekturen, 2026-10-01_turniermodi.md).
-- Fehlersicherheit (2A): ein Fehler in der Weiterbesetzung kippt das Spielende nie (Warnung im Serverprotokoll).
--   Sperr-Wartezeit der Weiterbesetzung begrenzt (lock_timeout 3s an advance_knockout), damit eine lange Sperre
--   als abfangbarer Fehler endet und nicht als statement_timeout das Spielende abbricht.
-- Bestand: Gruppenspiele und Turniere ohne Finalrunde loesen den Trigger nie aus (WHEN: is_final).
--   Es wird keine Bestandszeile geaendert; kein Nachfuellen alter Ergebnisse.
-- Idempotent: CREATE OR REPLACE, DROP TRIGGER IF EXISTS + CREATE. Zweimal einspielbar.
-- Voraussetzungen (Fail-fast): 20261110_006 (apply_follow_up, bracket_log, bracket_notices, reassigned_at),
--   20261113_003 (match_winner, tournament_is_closed), 20261026_001 (origin_a/b), 20261110_005 (forfeit_absent).
-- RUECKWEG: supabase/rollbacks/20261130_001_ko_weiterrueck_server_rollback.sql.
--   Schon besetzte/geleerte Seiten, Verlaufs- und Hinweiszeilen bleiben stehen; sie sind gueltige Daten.
-- Produktion: nur nach Freigabe des woertlichen SQL durch den Product Owner. Dieser Branch spielt nichts ein.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------------------------------------------
-- 0. Voraussetzungen (Fail-fast, ohne Aenderung)
-- ---------------------------------------------------------------------------------------------------------------
DO $pre$
BEGIN
  IF to_regclass('public.matches') IS NULL
     OR to_regclass('public.bracket_log') IS NULL
     OR to_regclass('public.bracket_notices') IS NULL
     OR to_regprocedure('match_engine.apply_follow_up(uuid,uuid,text,uuid,uuid,jsonb,jsonb,text,uuid,jsonb)') IS NULL
     OR to_regprocedure('match_engine.match_winner(public.matches)') IS NULL
     OR to_regprocedure('public.tournament_is_closed(uuid)') IS NULL
     OR (SELECT count(*) FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'matches'
            AND column_name IN ('origin_a', 'origin_b', 'reassigned_at', 'forfeit_absent', 'is_final', 'last_modified_by')) <> 6
     OR NOT EXISTS (SELECT 1 FROM pg_constraint c
                     WHERE c.conrelid = to_regclass('public.bracket_log') AND c.conname = 'bracket_log_kind_check'
                       AND pg_get_constraintdef(c.oid) LIKE '%auto_advance%'
                       AND pg_get_constraintdef(c.oid) LIKE '%auto_reassign%'
                       AND pg_get_constraintdef(c.oid) LIKE '%''release''%')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint c
                     WHERE c.conrelid = to_regclass('public.bracket_notices') AND c.contype = 'c'
                       AND pg_get_constraintdef(c.oid) LIKE '%released%'
                       AND pg_get_constraintdef(c.oid) LIKE '%manual_kept%'
                       AND pg_get_constraintdef(c.oid) LIKE '%started_follow_up%') THEN
    RAISE EXCEPTION '20261130_001_ko_weiterrueck_server: Voraussetzungen fehlen -- zuerst 20261110_006 und 20261113_003 einspielen';
  END IF;
END
$pre$;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Siegerseite eines beendeten Spiels (nur Lesen; Nichtantritt zuerst, dann Tore inkl. Verlaengerung, dann Strafstoss)
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION match_engine.knockout_winner_side(p_match public.matches) RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
           WHEN p_match.match_status IS DISTINCT FROM 'finished' THEN NULL
           WHEN p_match.team_a_id IS NULL OR p_match.team_b_id IS NULL THEN NULL
           ELSE match_engine.match_winner(p_match)
         END;
$$;

COMMENT ON FUNCTION match_engine.knockout_winner_side(public.matches) IS
  'B2: Siegerseite A/B eines BEENDETEN Spiels mit zwei Teams, sonst NULL (laufend, nicht ausgetragen, Remis ohne Entscheidung,
   beide nicht angetreten). Regel = match_engine.match_winner; Gleichlauf mit getMatchWinner ueber knockout-winner.json.';

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Folgespiele besetzen bzw. leeren (Server). Ruft nur die vorhandene Regel je Seite auf (apply_follow_up).
--    Rueckgabe: Zahl der geschriebenen oder geleerten Seiten.
-- ---------------------------------------------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Trigger-Funktion. SECURITY DEFINER (Muster matches_mark_group_stale): bracket_log/bracket_notices haben kein
--    Client-Schreibrecht. Fester search_path. Ein Fehler kippt das Spielende nie (2A).
--    Person im Verlauf: zuerst der angemeldete Aufrufer, sonst last_modified_by.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.matches_advance_knockout() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.tournament_is_closed(NEW.tournament_id) THEN
    RETURN NULL;   -- nach dem Abschluss besetzt niemand mehr (A-21a)
  END IF;
  BEGIN
    PERFORM match_engine.advance_knockout(NEW.id, coalesce(auth.uid(), NEW.last_modified_by),
                                          NEW.match_status IS DISTINCT FROM 'finished');
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'matches_advance_knockout: Weiterbesetzung nach Spiel % nicht ausgefuehrt (% %)', NEW.id, SQLSTATE, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.matches_advance_knockout() IS
  'B2: AFTER-UPDATE-Trigger auf matches. Beendetes Finalrunden-Spiel mit geaendertem Ergebnis oder
   Status -> Folgespiele besetzen bzw. leeren. Kein Client-Recht (nur als Trigger). Fehler: Warnung, nie Fehler des Spielendes.';

REVOKE ALL ON FUNCTION public.matches_advance_knockout() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION match_engine.knockout_winner_side(public.matches), match_engine.advance_knockout(uuid, uuid, boolean)
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Trigger. WHEN: nur Finalrunden-Spiele; (a) beendet und Status oder ein Ergebniswert aendert sich, oder
--    (b) eine Nichtantritts-Wertung wird zurueckgenommen (finished mit forfeit_absent -> scheduled ohne).
--    Gruppenspiele, laufende Tore, Uhr, "Spiel wieder oeffnen" (-> running), Paarung und Folgespiel-Besetzung
--    loesen nichts aus.
-- ---------------------------------------------------------------------------------------------------------------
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
