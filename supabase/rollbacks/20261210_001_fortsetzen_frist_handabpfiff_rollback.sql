-- supabase/rollbacks/20261210_001_fortsetzen_frist_handabpfiff_rollback.sql
-- RUECKWEG zu 20261210_001_fortsetzen_frist_handabpfiff.sql: match_engine.apply_effect wieder woertlich in der Fassung 20261110_009
-- (120 s, Ende durch Ablauf, einmal je Anpfiff). Vorher die App zurueck (PR-5/PR-6), sonst setzt die App ein Fortsetzen an, das der
-- Server wieder ablehnt.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $rw$
BEGIN
  IF md5(coalesce((SELECT prosrc FROM pg_proc
                    WHERE oid = to_regprocedure('match_engine.apply_effect(jsonb,jsonb,jsonb)')), '')) <> '113039b045921971854a449998d354ad' THEN
    RAISE EXCEPTION 'Rueckweg 20261210_001: apply_effect nicht in der Fassung 20261210_001 (md5) -- nichts geaendert';
  END IF;
END
$rw$;
-- apply_effect woertlich aus 20261110_009_spiel_beenden.sql
CREATE OR REPLACE FUNCTION match_engine.apply_effect(p_state jsonb, p_event jsonb, p_ctx jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rules jsonb;
  v_mode text;
  v_clock jsonb;
  v_undo jsonb := coalesce(p_state -> 'undo', '{"acceptedBeforeStart": 0, "clockAdjusts": []}'::jsonb);
  v_before numeric;
  c_continue_window_ms constant bigint := 120000;
BEGIN
  CASE p_event ->> 'type'
    WHEN 'MATCH_START' THEN
      v_rules := p_event -> 'payload' -> 'rules';
      v_clock := match_engine.start_clock(p_event);
      RETURN match_engine.ok(p_state || jsonb_build_object(
        'rules', v_rules,
        'tiebreakMode', coalesce(v_rules -> 'tiebreak', 'null'::jsonb),
        'phase', 'regular',
        'section', 1,
        'clock', v_clock,
        -- C0a (V2): Abschnittsuhr beginnt beim Uhrstand des Anpfiffs.
        'sectionStartMs', v_clock -> 'elapsedMs',
        'breakStartedAt', NULL,
        -- ZA-3 (@SL-066): was vor dem Anpfiff schon im Log stand; Korrekturen gelten je Anpfiff.
        -- A-25n (Review M1, @SL-074/@SL-075): "Spiel fortsetzen" ebenso je Anpfiff -- REOPEN davor zaehlen nicht.
        'undo', jsonb_build_object(
          'acceptedBeforeStart', (SELECT count(*) FROM jsonb_object_keys(coalesce(p_state -> 'accepted', '{}'::jsonb))),
          'reopensBeforeStart', (SELECT count(*) FROM jsonb_each(coalesce(p_state -> 'accepted', '{}'::jsonb)) AS a(k, v)
                                  WHERE a.v ->> 'type' = 'REOPEN'),
          'clockAdjusts', '[]'::jsonb)));
    WHEN 'PAUSE', 'MATCH_END' THEN
      RETURN match_engine.ok(jsonb_set(p_state, '{clock}', match_engine.stop_clock(p_state -> 'clock', p_event)));
    WHEN 'RESUME' THEN
      RETURN match_engine.ok(jsonb_set(p_state, '{clock}', match_engine.resume_clock(p_state -> 'clock', p_event)));
    WHEN 'REOPEN' THEN
      -- B-U11: nach Strafstossschiessen nicht wiedereroeffnen (Leitung korrigiert per CORRECTION).
      IF p_state ->> 'phase' = 'shootout' THEN
        RETURN match_engine.reject('INVALID_TRANSITION', '{"reason": "SHOOTOUT_FINISHED"}'::jsonb);
      END IF;
      -- ZA-3 (@SL-074/@SL-075, @HE-042): "Spiel fortsetzen" fuer Helfer -- Ende durch die
      -- Spielende-Pruefung, einmal je Spiel, hoechstens 120 s nach dem Abpfiff (handlers/reopen.ts).
      -- Die Turnierleitung oeffnet ohne Frist wieder. `at` ist am Server die geklemmte Serverzeit (S11).
      IF p_event -> 'actor' IS DISTINCT FROM '"leitung"'::jsonb THEN
        -- Fixrunde 1 (W2, @SL-146): Ende durch Ablauf = Uhr beim Spielende >= Ende des Abschnitts
        -- (sectionStartMs + sectionSeconds*1000, in der Verlaengerung overtimeSeconds); Abpfiff von Hand nicht.
        IF jsonb_typeof(p_state -> 'baseDecidedBy') IS DISTINCT FROM 'string'
           OR jsonb_typeof(p_state -> 'finishedAt') IS DISTINCT FROM 'number'
           OR jsonb_typeof(p_state -> 'rules') IS DISTINCT FROM 'object'
           OR match_engine.num(p_state -> 'clock' -> 'elapsedMs')
              < match_engine.num(p_state -> 'sectionStartMs')
                + 1000 * match_engine.num(p_state -> 'rules' -> (CASE WHEN p_state ->> 'phase' = 'overtime'
                                                                      THEN 'overtimeSeconds' ELSE 'sectionSeconds' END)) THEN
          RETURN match_engine.reject('FORBIDDEN_ACTOR', '{"reason": "NOT_ENDED_BY_CLOCK"}'::jsonb);
        END IF;
        -- A-25n (Review M1): einmal je Anpfiff -- nur ein REOPEN nach dem letzten Anpfiff zaehlt (undo.reopensBeforeStart);
        -- die Ruecknahme einer Wertung davor verbraucht das Fortsetzen nicht (handlers/reopen.ts acceptedReopenCount).
        IF (SELECT count(*) FROM jsonb_each(coalesce(p_state -> 'accepted', '{}'::jsonb)) AS a(k, v)
             WHERE a.v ->> 'type' = 'REOPEN') > coalesce(match_engine.num(v_undo -> 'reopensBeforeStart'), 0) THEN
          RETURN match_engine.reject('FORBIDDEN_ACTOR', '{"reason": "ALREADY_CONTINUED"}'::jsonb);
        END IF;
        IF match_engine.num(p_event -> 'at') - match_engine.num(p_state -> 'finishedAt') > c_continue_window_ms THEN
          RETURN match_engine.reject('FORBIDDEN_ACTOR', '{"reason": "CONTINUE_WINDOW_EXPIRED"}'::jsonb);
        END IF;
      END IF;
      -- A-25n (@W2A-026, R-GA4-4): ist die letzte Ueberschreibung eine Nichtantritt-Wertung, nimmt REOPEN sie
      -- zurueck -- Spiel wieder 'scheduled', Wertung vom Stapel, Uhr unveraendert (eine Wertung entsteht nur aus
      -- 'scheduled'), lastScoreEventId = REOPEN (handlers/reopen.ts). Helfer scheitern vorher (kein baseDecidedBy).
      -- Den Zielzustand setzt die Wirkung selbst: Uebergangszeile finished -> '@reopen' (match_apply_event).
      IF coalesce(p_state -> 'overrides', '[]'::jsonb) -> -1 ->> 'kind' = 'forfeit' THEN
        RETURN match_engine.ok(p_state || jsonb_build_object(
          'status', 'scheduled',
          'overrides', (p_state -> 'overrides') - (-1),
          'finishedAt', NULL,
          'baseDecidedBy', NULL,
          'breakStartedAt', NULL,
          'lastScoreEventId', p_event -> 'id'));
      END IF;
      -- C0a (V2): sectionStartMs bleibt, eine Pause ist nach REOPEN nicht offen.
      RETURN match_engine.ok(p_state || jsonb_build_object(
        'status', 'running',
        'clock', match_engine.resume_clock(p_state -> 'clock', p_event),
        'finishedAt', NULL,
        'baseDecidedBy', NULL,
        'breakStartedAt', NULL));
    WHEN 'CLOCK_ADJUST' THEN
      -- ZA-3 (@SL-109): Wirkung merken (deltaMs = neu - Spielzeit bei `at`), damit RETRACT sie umkehrt.
      v_clock := match_engine.adjust_clock(p_state -> 'clock', p_event);
      v_before := match_engine.num(p_state -> 'clock' -> 'elapsedMs')
        + CASE WHEN (p_state -> 'clock' -> 'running')::boolean
               THEN match_engine.num(p_event -> 'at')
                    - coalesce(match_engine.num(p_state -> 'clock' -> 'anchorAt'), match_engine.num(p_event -> 'at'))
               ELSE 0 END;
      RETURN match_engine.ok(p_state || jsonb_build_object(
        'clock', v_clock,
        'undo', v_undo || jsonb_build_object('clockAdjusts', coalesce(v_undo -> 'clockAdjusts', '[]'::jsonb)
          || jsonb_build_array(jsonb_build_object(
               'id', p_event -> 'id',
               'deltaMs', match_engine.num(v_clock -> 'elapsedMs') - v_before,
               'section', p_state -> 'section',
               'phase', p_state -> 'phase')))));
    WHEN 'GOAL', 'OWN_GOAL' THEN
      RETURN match_engine.ok(match_engine.apply_goal(p_state, p_event, p_ctx));
    WHEN 'RETRACT' THEN
      RETURN match_engine.apply_retract(p_state, p_event, p_ctx);
    WHEN 'CORRECTION' THEN
      RETURN match_engine.apply_correction(p_state, p_event, p_ctx);
    WHEN 'SECTION_END' THEN
      RETURN match_engine.apply_section_end(p_state, p_event);
    WHEN 'SECTION_START' THEN
      RETURN match_engine.ok(match_engine.apply_section_start(p_state, p_event));
    WHEN 'TIEBREAK_CHOICE' THEN
      v_mode := CASE p_event -> 'payload' ->> 'choice'
        WHEN 'overtime' THEN 'overtime-then-shootout'
        WHEN 'goldenGoal' THEN 'goldenGoal'
        ELSE 'shootout'
      END;
      RETURN match_engine.ok(match_engine.enter_decision(p_state || jsonb_build_object('tiebreakMode', v_mode), v_mode,
                                                         match_engine.num(p_event -> 'at')));
    WHEN 'SHOOTOUT_KICK' THEN
      RETURN match_engine.apply_shootout_kick(p_state, p_event, p_ctx);
    WHEN 'SHOOTOUT_END' THEN
      RETURN match_engine.apply_shootout_end(p_state, p_event, p_ctx);
    WHEN 'RESULT_ENTRY' THEN
      -- Spiel beenden (20261110_009, @FU-112/@FU-114): aus einem angepfiffenen Zustand (Uebergaenge nur fuer die Leitung)
      -- gilt zusaetzlich (handlers/correction.ts applyResultEntry): Review M1 (@FU-119) eine Wertung nur aus 'scheduled';
      -- Review M4 (@FU-116) basedOn ist Pflicht und muss dem letzten Spielstand-Eintrag entsprechen (wie CORRECTION).
      IF p_state ->> 'status' <> 'scheduled' THEN
        IF (p_event -> 'payload') ? 'forfeit' THEN
          RETURN match_engine.reject('INVALID_TRANSITION', '{"reason": "FORFEIT_NOT_SCHEDULED"}'::jsonb);
        END IF;
        IF (p_event -> 'payload' -> 'basedOn') IS DISTINCT FROM coalesce(p_state -> 'lastScoreEventId', 'null'::jsonb) THEN
          RETURN match_engine.reject('STALE_BASE', match_engine.stale_base_detail(p_state, p_ctx));
        END IF;
      END IF;
      RETURN match_engine.ok(match_engine.apply_result_entry(p_state, p_event, p_ctx));
    WHEN 'AMEND' THEN
      RETURN match_engine.apply_amend(p_state, p_event);
    WHEN 'SKIP' THEN
      -- Fixrunde 1 (Review M2, PC6): Zeitpunkt und Grund fuer cache_columns (skipped_at/
      -- skipped_reason). Nur SQL-intern -- TS liest dasselbe aus dem angenommenen SKIP in
      -- state.accepted (client/cacheColumns.ts); SQL fuehrt in accepted kein `at`.
      RETURN match_engine.ok(p_state || jsonb_build_object(
        'skippedAt', match_engine.num(p_event -> 'at'),
        'skipReason', CASE WHEN jsonb_typeof(p_event -> 'payload' -> 'reason') = 'string'
                           THEN p_event -> 'payload' -> 'reason' ELSE 'null'::jsonb END));
    WHEN 'UNSKIP' THEN
      RETURN match_engine.ok(p_state || '{"skippedAt": null, "skipReason": null}'::jsonb);
    ELSE
      -- Karten/Zeitstrafe/Foul/Wechsel (nur TS-Listen, R18).
      RETURN match_engine.ok(p_state);
  END CASE;
END;
$$;

REVOKE ALL ON FUNCTION match_engine.apply_effect(jsonb, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION match_engine.apply_effect(jsonb, jsonb, jsonb) TO authenticated, anon, service_role;

COMMIT;
