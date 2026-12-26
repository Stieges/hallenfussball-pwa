-- supabase/migrations/20261228_001_sieger_nach_schiessen.sql
-- ENTWURF zur Freigabe durch den Product Owner. Nichts eingespielt.
-- hf-q518 (@EK-071): Wird ein korrigiertes Spiel wieder geoeffnet und im Strafstossschiessen entschieden, gilt dessen Sieger.
-- Inhalt: ersetzt genau eine Funktion aus 20261223_001, match_engine.cache_columns (nur die decided_by-Bedingung), sonst nichts
-- (keine Tabelle, Spalte, Policy, Rechte, Datenzeile). Zwilling in TS: src/core/match/client/cacheColumns.ts.
--   md5(prosrc): alt 0e0634b0d50edeff83106735b91b60d7, neu 3142e2bafd1b4822a8bb8cce111a6854.
-- Bestand: Beim Einspielen aendert sich keine Zeile.
-- Idempotent. RUECKWEG: supabase/rollbacks/20261228_001_sieger_nach_schiessen_rollback.sql.
-- Produktion: nur nach Freigabe des woertlichen SQL durch den Product Owner.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- Fail-fast (ohne Aenderung): die Funktion in der Vorgaengerfassung (20261223_001) oder schon in dieser.
DO $pre$
BEGIN
  IF md5(coalesce((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('match_engine.cache_columns(jsonb,jsonb)')), ''))
     NOT IN ('0e0634b0d50edeff83106735b91b60d7', '3142e2bafd1b4822a8bb8cce111a6854') THEN
    RAISE EXCEPTION '20261228_001_sieger_nach_schiessen: match_engine.cache_columns fehlt oder hat eine unbekannte Fassung -- erst klaeren, nichts geaendert';
  END IF;
END;
$pre$;

CREATE OR REPLACE FUNCTION match_engine.cache_columns(p_state jsonb, p_ctx jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_a text := p_ctx ->> 'teamAId';
  v_b text := p_ctx ->> 'teamBId';
  v_status text := p_state ->> 'status';
  v_phase text := p_state ->> 'phase';
  v_override boolean := jsonb_array_length(coalesce(p_state -> 'overrides', '[]'::jsonb)) > 0;
  v_overtime boolean;
  v_running boolean := coalesce((p_state -> 'clock' -> 'running')::boolean, false);
  v_elapsed numeric := coalesce(match_engine.num(p_state -> 'clock' -> 'elapsedMs'), 0);
  v_rules jsonb := p_state -> 'rules';
  v_decided text := p_state ->> 'decidedBy';
  v_unplayed boolean := p_state ->> 'status' IN ('scheduled', 'skipped');
  -- A-25a (@FU-094, @ZM-147): Strafstossergebnis der LETZTEN Ueberschreibung (Direkteintrag), nur im
  -- beendeten Spiel (cacheColumns.ts enteredShootout).
  -- SW (@EK-062, C-STRAFSTOSS-NACH-WIEDEREROEFFNEN): und nur bei Gleichstand im effektiven Endstand --
  -- nach dem Wiedereroeffnen und einem Ende ohne Gleichstand zaehlt der alte Strafstoss nirgends mehr
  -- (shootoutStatus.ts enteredShootoutStatus, kind 'counts').
  v_last_override jsonb := coalesce(p_state -> 'overrides', '[]'::jsonb) -> -1;
  v_entered jsonb;
  -- 20261223_001 NEU (@EK-053): eine Korrektur nach dem geleiteten Schiessen hat es abgeloest (shootoutStatus.ts shootoutCounts).
  v_superseded boolean := coalesce(coalesce(p_state -> 'overrides', '[]'::jsonb) -> -1 -> 'afterShootout' = 'true'::jsonb, false);
BEGIN
  v_entered := CASE WHEN v_status = 'finished' AND coalesce(v_last_override ? 'shootout', false)
                         AND match_engine.effective_score(p_state, v_a) = match_engine.effective_score(p_state, v_b)
                    THEN v_last_override -> 'shootout' END;
  v_overtime := v_phase = 'overtime'
                OR coalesce((p_state -> 'scores' -> v_a -> 'overtime')::numeric, 0)
                   + coalesce((p_state -> 'scores' -> v_b -> 'overtime')::numeric, 0) > 0
                OR coalesce(p_state ->> 'baseDecidedBy' IN ('overtime', 'goldenGoal'), false);
  RETURN jsonb_build_object(
    -- I1 (Fixrunde 1): ein nicht gespieltes Spiel (scheduled/skipped) hat keinen Stand -- NULL wie
    -- beim alten Weg; sonst zaehlten alte Leser (calculateStandings) es als 0:0.
    'score_a', CASE WHEN v_unplayed THEN NULL WHEN v_override THEN match_engine.effective_score(p_state, v_a)
                    ELSE (p_state -> 'scores' -> v_a -> 'regular')::numeric END,
    'score_b', CASE WHEN v_unplayed THEN NULL WHEN v_override THEN match_engine.effective_score(p_state, v_b)
                    ELSE (p_state -> 'scores' -> v_b -> 'regular')::numeric END,
    'overtime_score_a', CASE WHEN v_unplayed OR NOT v_overtime THEN NULL WHEN v_override THEN 0
                             ELSE (p_state -> 'scores' -> v_a -> 'overtime')::numeric END,
    'overtime_score_b', CASE WHEN v_unplayed OR NOT v_overtime THEN NULL WHEN v_override THEN 0
                             ELSE (p_state -> 'scores' -> v_b -> 'overtime')::numeric END,
    'penalty_score_a', CASE WHEN v_phase = 'shootout' AND NOT v_unplayed AND NOT v_superseded THEN (p_state -> 'scores' -> v_a -> 'shootout')::numeric
                            WHEN v_entered IS NOT NULL THEN (v_entered -> v_a)::numeric END,
    'penalty_score_b', CASE WHEN v_phase = 'shootout' AND NOT v_unplayed AND NOT v_superseded THEN (p_state -> 'scores' -> v_b -> 'shootout')::numeric
                            WHEN v_entered IS NOT NULL THEN (v_entered -> v_b)::numeric END,
    'match_status', CASE WHEN v_status IN ('section_break', 'decision_pending', 'shootout') THEN 'paused' ELSE v_status END,
    'decided_by', CASE WHEN v_status <> 'finished' OR v_decided IS NULL THEN NULL
                       -- 20261228_001 (@EK-071): ein am Feld geleitetes Schiessen nach der letzten Korrektur entscheidet,
                       -- solange der Endstand ein Gleichstand ist (cacheColumns.ts cacheDecidedBy).
                       WHEN v_decided = 'shootout' OR v_entered IS NOT NULL
                            OR (v_phase = 'shootout' AND NOT v_superseded
                                AND match_engine.effective_score(p_state, v_a) = match_engine.effective_score(p_state, v_b)) THEN 'penalty'
                       WHEN v_decided IN ('correction', 'direct') THEN 'regular'
                       ELSE v_decided END,
    'running', v_running,
    'started', v_status NOT IN ('scheduled', 'skipped'),
    'anchor_at', CASE WHEN v_running THEN match_engine.num(p_state -> 'clock' -> 'anchorAt') END,
    'timer_elapsed_seconds', floor(v_elapsed / 1000),
    'finished_at', match_engine.num(p_state -> 'finishedAt'),
    'live_state', CASE WHEN v_status IN ('scheduled', 'skipped', 'finished') THEN NULL ELSE jsonb_build_object(
      'engine', true,
      'status', v_status,
      'phase', v_phase,
      'section', p_state -> 'section',
      'running', v_running,
      'elapsedMs', v_elapsed,
      'anchorAt', coalesce(p_state -> 'clock' -> 'anchorAt', 'null'::jsonb),
      'elapsedSeconds', floor(v_elapsed / 1000),
      'durationSeconds', coalesce(match_engine.num(v_rules -> 'sections'), 1)
                         * coalesce(match_engine.num(v_rules -> 'sectionSeconds'), 0),
      'playPhase', CASE WHEN v_phase = 'shootout' THEN 'penalty'
                        WHEN v_phase = 'overtime' AND p_state ->> 'tiebreakMode' = 'goldenGoal' THEN 'goldenGoal'
                        WHEN v_phase = 'overtime' THEN 'overtime'
                        ELSE 'regular' END,
      'tiebreakerMode', coalesce(p_state -> 'tiebreakMode', 'null'::jsonb),
      'overtimeDurationSeconds', coalesce(v_rules -> 'overtimeSeconds', 'null'::jsonb),
      'awaitingTiebreakerChoice', v_status = 'decision_pending',
      -- C0a (RC12, V2): Abschnittsuhr fuer Monitor und Cockpit.
      'sections', coalesce(v_rules -> 'sections', 'null'::jsonb),
      'sectionSeconds', coalesce(v_rules -> 'sectionSeconds', 'null'::jsonb),
      'breakSeconds', coalesce(v_rules -> 'breakSeconds', 'null'::jsonb),
      'overtimeSeconds', coalesce(v_rules -> 'overtimeSeconds', 'null'::jsonb),
      'sectionStartMs', p_state -> 'sectionStartMs',
      'breakStartedAt', coalesce(p_state -> 'breakStartedAt', 'null'::jsonb)) END,
    -- Fixrunde 1 (Review M2, PC6): nur im Status skipped -- Zeitpunkt (Epoch-ms = at des SKIP,
    -- beim Anhaengen der geklemmte at_server) und payload.reason; sonst NULL (UNSKIP).
    'skipped_at', CASE WHEN v_status = 'skipped' THEN match_engine.num(p_state -> 'skippedAt') END,
    'skipped_reason', CASE WHEN v_status = 'skipped' THEN p_state ->> 'skipReason' END,
    -- A-25n (@W2A-022, @W2A-024): wer nicht angetreten ist -- nur im beendeten Spiel, solange die Wertung die letzte
    -- Ueberschreibung ist (cacheColumns.ts forfeitAbsent). decided_by 'forfeit' faellt oben in den ELSE-Zweig.
    'forfeit_absent', CASE WHEN v_status = 'finished' AND v_last_override ->> 'kind' = 'forfeit'
                           THEN v_last_override -> 'absent' END);
END;
$$;

COMMIT;
