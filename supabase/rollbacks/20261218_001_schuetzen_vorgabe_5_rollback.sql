-- supabase/rollbacks/20261218_001_schuetzen_vorgabe_5_rollback.sql
-- RUECKWEG zu 20261218_001_schuetzen_vorgabe_5.sql: match_engine.server_rules wieder woertlich in der Fassung 20261118_002 (Vorgabe 3 Schuetzen).
-- Vorher die App (Vorgabe 5 in Einstellungen, PDF und lokaler Regelrechnung) zuruecknehmen, sonst rechnen Geraet und Server mit verschiedenen Vorgaben.
-- Wirkung: nur Spiele, die danach angepfiffen werden und keine gespeicherte Schuetzenzahl haben. Zweiter Lauf bricht ab (Fassung nicht mehr 20261218_001).
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $rw$
BEGIN
  IF md5(coalesce((SELECT prosrc FROM pg_proc
                    WHERE oid = to_regprocedure('match_engine.server_rules(integer,text,integer,integer,jsonb,jsonb,text)')), '')) <> '5b8558323c3595c23e4cc5216805b67c' THEN
    RAISE EXCEPTION 'Rueckweg 20261218_001: server_rules nicht in der Fassung 20261218_001 (md5) -- nichts geaendert';
  END IF;
END
$rw$;
-- server_rules woertlich aus 20261118_002_spielregeln_zeitstrafe_schuetzen.sql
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
    -- M1 (@W2A-012): 1 bis 5 Schuetzen, Vorgabe 3. Zwilling: client/serverRules.ts (SHOOTERS_*).
    'shootersPerTeam', least(5, greatest(1, floor(coalesce(match_engine.cfg_num(v_settings -> 'penaltyShootersPerTeam'), 3))))::bigint,
    'suddenDeathAfter', least(2147483647, greatest(0, floor(coalesce(match_engine.cfg_num(v_settings -> 'penaltySuddenDeathAfter'), 6))))::bigint,
    -- M1 (@W2A-016, @W2A-029): Zeitstrafe aus der Einstellung, 60 bis 600 s, Vorgabe 120. Zwilling: client/serverRules.ts (PENALTY_*).
    'penaltySeconds', least(600, greatest(60, floor(coalesce(match_engine.cfg_num(v_settings -> 'timePenaltyDurationSeconds'), 120))))::bigint);
END;
$$;

-- server_rules braucht nur der Definer (append_match_events).
REVOKE ALL ON FUNCTION match_engine.server_rules(integer, text, integer, integer, jsonb, jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
