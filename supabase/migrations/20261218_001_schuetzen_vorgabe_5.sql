-- supabase/migrations/20261218_001_schuetzen_vorgabe_5.sql
-- @W2A-012 (Record docs/anforderungen/2026-09-27_wizard-regelinhalte.md, am 18.12. praezisiert): Schuetzen je Team
--   einstellbar 1 bis 5, vorbelegt 5 (bisher 3); danach Sudden Death.
--
-- Inhalt: nur CREATE OR REPLACE FUNCTION match_engine.server_rules(integer, text, integer, integer, jsonb, jsonb, text),
--   Koerper woertlich aus 20261118_002_spielregeln_zeitstrafe_schuetzen.sql (juengste Fassung; keine spaetere Migration
--   fasst die Funktion neu), mit genau einer Abweichung: fehlt matchCockpitSettings.penaltyShootersPerTeam oder ist der
--   Wert ungueltig, gilt 5 (vorher 3). Grenzen 1 bis 5 unveraendert. Signatur, search_path, IMMUTABLE PARALLEL SAFE,
--   SECURITY INVOKER und Rechte (REVOKE) bleiben.
-- TS-Zwilling: src/core/match/client/serverRules.ts (SHOOTERS_DEFAULT = 5n), DEFAULT_MATCH_COCKPIT_SETTINGS.
--
-- Wirkung: nur Spiele, die NACH dem Einspielen angepfiffen werden und deren Turnier keine Schuetzenzahl gespeichert
--   hat. Gespeicherte Werte (auch eine ausdrueckliche 3) bleiben. Schon angepfiffene Spiele behalten ihre Regeln
--   (MATCH_START speichert die Regeln im Ereignis). Keine Tabellen-, Typ-, Policy- oder Zeilenaenderung, kein Backfill.
--
-- Voraussetzungen (Fail-fast unten): match_engine.server_rules mit der 7er-Signatur, match_engine.cfg_num(jsonb).
-- Idempotent: CREATE OR REPLACE FUNCTION, REVOKE.
--
-- RUECKWEG: den Koerper aus 20261118_002 woertlich zurueck (Vorgabe 3), Rechte wie dort.
--
-- Produktion: nur nach Daniels Freigabe, Daniel spielt selbst ein. Dieser Branch spielt nichts ein.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  v_missing text[] := ARRAY[]::text[];
BEGIN
  IF to_regprocedure('match_engine.server_rules(integer,text,integer,integer,jsonb,jsonb,text)') IS NULL THEN
    v_missing := array_append(v_missing, 'match_engine.server_rules(integer,text,integer,integer,jsonb,jsonb,text) (20261028_001)');
  END IF;
  IF to_regprocedure('match_engine.cfg_num(jsonb)') IS NULL THEN
    v_missing := array_append(v_missing, 'match_engine.cfg_num(jsonb) (20261001_001)');
  END IF;
  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'Schuetzen-Vorgabe 5: Voraussetzungen fehlen: %', array_to_string(v_missing, ', ');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION match_engine.server_rules(p_duration_minutes integer, p_phase text,
                                                     p_group_duration integer, p_final_duration integer,
                                                     p_config jsonb, p_finals jsonb,
                                                     p_final_type text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_group boolean := coalesce(p_phase, 'groupStage') = 'groupStage';
  v_sections integer;
  v_total numeric;
  v_settings jsonb := CASE WHEN jsonb_typeof(p_config) = 'object' THEN p_config -> 'matchCockpitSettings' END;
  v_finals jsonb := CASE WHEN jsonb_typeof(p_finals) = 'object' THEN p_finals END;
  v_by_round jsonb;
  v_keys text[];
  v_tiebreak text;
BEGIN
  v_sections := least(4, greatest(1, floor(coalesce(match_engine.cfg_num(
                  CASE WHEN jsonb_typeof(p_config) = 'object' THEN p_config -> 'gamePeriods' END), 1))))::integer;
  v_total := greatest(0, coalesce(p_duration_minutes,
                                  CASE WHEN v_group THEN p_group_duration
                                       ELSE coalesce(p_final_duration, p_group_duration) END, 0));
  -- ZA-3 D1 (E1, Befund C-KO-RUNDENREGEL-SERVER): Entscheidungsart je Spiel. Platzierungsspiel
  -- (final_type) -> tiebreakerByRound.placement -> .final; sonst tiebreakerByRound[<Runde aus phase>];
  -- danach die alte globale Regel tiebreaker (Altdaten); erste GUELTIGE Stufe gilt, sonst der
  -- Rueckfall 'overtime-then-shootout' (@SL-145). Zwilling: client/serverRules.ts#tiebreakFor.
  v_by_round := CASE WHEN jsonb_typeof(v_finals -> 'tiebreakerByRound') = 'object' THEN v_finals -> 'tiebreakerByRound' END;
  v_keys := CASE WHEN p_final_type IN ('thirdPlace', 'fifthSixth', 'seventhEighth') THEN ARRAY['placement', 'final']
                 WHEN p_phase IN ('roundOf16', 'quarterfinal', 'semifinal', 'final') THEN ARRAY[p_phase]
                 ELSE ARRAY[]::text[] END;
  SELECT s.v #>> '{}' INTO v_tiebreak
    FROM (SELECT k.ord, v_by_round -> k.key AS v FROM unnest(v_keys) WITH ORDINALITY AS k(key, ord)
          UNION ALL
          SELECT 1000, v_finals -> 'tiebreaker') AS s
   WHERE jsonb_typeof(s.v) = 'string' AND (s.v #>> '{}') IN ('shootout', 'overtime-then-shootout', 'goldenGoal')
   ORDER BY s.ord LIMIT 1;
  v_tiebreak := coalesce(v_tiebreak, 'overtime-then-shootout');

  RETURN jsonb_build_object(
    'sections', v_sections,
    'sectionSeconds', least(2147483647, floor(v_total * 60 / v_sections))::bigint,
    'breakSeconds', least(2147483647, greatest(0, floor(coalesce(match_engine.cfg_num(
                      CASE WHEN jsonb_typeof(p_config) = 'object' THEN p_config -> 'halftimeBreak' END), 1) * 60)))::bigint,
    'knockout', NOT v_group,
    'tiebreak', v_tiebreak,
    'overtimeSeconds', least(2147483647, greatest(0, floor(coalesce(match_engine.cfg_num(v_finals -> 'tiebreakerDuration'), 5) * 60)))::bigint,
    -- (@W2A-012): 1 bis 5 Schuetzen, Vorgabe 5. Zwilling: client/serverRules.ts (SHOOTERS_*).
    'shootersPerTeam', least(5, greatest(1, floor(coalesce(match_engine.cfg_num(v_settings -> 'penaltyShootersPerTeam'), 5))))::bigint,
    'suddenDeathAfter', least(2147483647, greatest(0, floor(coalesce(match_engine.cfg_num(v_settings -> 'penaltySuddenDeathAfter'), 6))))::bigint,
    -- M1 (@W2A-016, @W2A-029): Zeitstrafe aus der Einstellung, 60 bis 600 s, Vorgabe 120. Zwilling: client/serverRules.ts (PENALTY_*).
    'penaltySeconds', least(600, greatest(60, floor(coalesce(match_engine.cfg_num(v_settings -> 'timePenaltyDurationSeconds'), 120))))::bigint);
END;
$$;

-- server_rules braucht nur der Definer (append_match_events).
REVOKE ALL ON FUNCTION match_engine.server_rules(integer, text, integer, integer, jsonb, jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
