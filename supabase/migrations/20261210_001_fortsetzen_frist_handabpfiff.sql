-- supabase/migrations/20261210_001_fortsetzen_frist_handabpfiff.sql
-- „Spiel fortsetzen“ (REOPEN) fuer das steuernde Helfer-Geraet: 30 Sekunden Tippzeit statt 120 Sekunden, und auch nach einem
-- Abpfiff von Hand sowie mehrfach (Fortsetzen PR-5; Plan docs/superpowers/plans/2026-12-06-spiel-fortsetzen-und-rueckgaengig.md
-- Abschnitt 3.5; Szenarien @SL-147, @SL-146 Z. 1/3/4, @SL-074 (Zusatz), @AP-015 Z. 3/4, @SL-263 Z. 1/2 mit Hand-Abpfiff).
-- Entschieden (Product Owner 06.12./09.12.): Frage 3 Weg a -- die 30 Sekunden gelten fuer den Moment des Tippens am Geraet
--   (`at` des Ereignisses, am Server die geklemmte Serverzeit); spaeter ankommende Meldungen gehen wie heute (bis 2 Minuten durch,
--   bis 12 Minuten in die Klaerungsliste, danach abgelehnt) -- diese Spielraeume stehen in append_match_events, das UNVERAENDERT bleibt.
-- Inhalt: NUR CREATE OR REPLACE match_engine.apply_effect (Zweig REOPEN fuer Akteure ausser der Leitung). Text woertlich aus
--   20261110_009_spiel_beenden.sql (juengste Fassung; nach ihr hat keine Datei apply_effect neu definiert), geaendert nur:
--   1. c_continue_window_ms 120000 -> 30000 (nur dort),
--   2. "Ende durch Ablauf" (Uhr >= Ende des Abschnitts) ist keine Bedingung mehr: ein Abpfiff von Hand genuegt;
--      NOT_ENDED_BY_CLOCK bleibt als Grund fuer "kein Abpfiff-Ende" (Direkteintrag, Wertung, keine Regeln),
--   3. ALREADY_CONTINUED entfaellt (kein "einmal je Anpfiff" mehr).
--   FACHLICHE LOCKERUNG der Spielregel (@AP-015, 04.12.): das steuernde Helfer-Geraet darf nach einem Abpfiff von Hand mehrfach
--   fortsetzen. Rechte unveraendert: NOT_CONTROLLER (kein Steuerrecht) sitzt in append_match_events VOR der Rechenfunktion;
--   Strafstossschiessen bleibt gesperrt (SHOOTOUT_FINISHED, fuer alle); die Leitung oeffnet weiter ohne Frist.
-- Keine Tabelle, Spalte, Policy, kein Trigger, keine Rechteaenderung (CREATE OR REPLACE behaelt die Rechte; Zeilen unten stellen sie
--   ausdruecklich wieder her). Bestand: unveraendert -- bestaetigte Eintraege werden mit dem Akteur "Leitung" nachgerechnet
--   (catchUp.ts), fuer den die Frist nie galt.
-- Fail-fast: apply_effect nur in der Fassung 20261110_009 (md5 des Funktionstexts 25372f7e05d33ba0cf0a8bef4e05e330) oder schon in
--   dieser Fassung (md5 113039b045921971854a449998d354ad); jede andere Fassung bricht ohne Aenderung ab.
-- Gleichlauf: src/core/match/handlers/reopen.ts (CONTINUE_WINDOW_MS = 30000), scripts/match-engine-parity.sh (Fixtures 62*, 64*, 65*, 69n),
--   Wächter src/__tests__/architecture/fortsetzenFristHandabpfiffTwins.test.ts.
-- RUECKWEG: supabase/rollbacks/20261210_001_fortsetzen_frist_handabpfiff_rollback.sql (Funktion wieder woertlich aus 20261110_009).
-- Produktion: nur nach Freigabe des woertlichen SQL durch den Product Owner (Einspielung B); der PR spielt nichts ein.
-- Stichtag der Einspielung: PR-5 ist ausgeliefert und auf den Geraeten aktiv (eine alte App mit 120 s lokal wuerde zwischen
--   Sekunde 30 und 120 vom neuen Server abgelehnt, Plan H2).
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  v_apply text;
BEGIN
  IF to_regprocedure('match_engine.apply_effect(jsonb,jsonb,jsonb)') IS NULL THEN
    RAISE EXCEPTION '20261210_001_fortsetzen_frist_handabpfiff: Voraussetzungen fehlen – zuerst 20261110_009 einspielen';
  END IF;
  SELECT prosrc INTO v_apply FROM pg_proc WHERE oid = to_regprocedure('match_engine.apply_effect(jsonb,jsonb,jsonb)');
  IF md5(v_apply) NOT IN ('25372f7e05d33ba0cf0a8bef4e05e330', '113039b045921971854a449998d354ad') THEN
    RAISE EXCEPTION '20261210_001_fortsetzen_frist_handabpfiff: apply_effect hat eine unbekannte Fassung (erwartet 20261110_009 oder diese) – erst klaeren';
  END IF;
END;
$$;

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
  -- 20261210_001 NEU: 30 Sekunden Tippzeit am Geraet (Fortsetzen PR-5, @SL-147, @AP-015); der Ankunfts-Spielraum bleibt in append_match_events.
  c_continue_window_ms constant bigint := 30000;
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
      -- ZA-3 (@SL-074/@SL-075, @HE-042), seit 20261210_001 (Fortsetzen PR-5, @AP-015, @SL-146, @SL-147): "Spiel fortsetzen" fuer
      -- Helfer -- nach jedem Ende durch einen Abpfiff (auch von Hand), so oft wie noetig, hoechstens 30 s nach dem Abpfiff
      -- (handlers/reopen.ts). Die Turnierleitung oeffnet ohne Frist wieder. `at` ist am Server die geklemmte Serverzeit (S11).
      IF p_event -> 'actor' IS DISTINCT FROM '"leitung"'::jsonb THEN
        -- 20261210_001 NEU: kein "Ende durch Ablauf" mehr noetig und kein "einmal" (ALREADY_CONTINUED entfaellt); bleibt:
        -- angepfiffen und durch einen Abpfiff beendet (kein Direkteintrag), Regeln da.
        IF jsonb_typeof(p_state -> 'baseDecidedBy') IS DISTINCT FROM 'string'
           OR jsonb_typeof(p_state -> 'finishedAt') IS DISTINCT FROM 'number'
           OR jsonb_typeof(p_state -> 'rules') IS DISTINCT FROM 'object' THEN
          RETURN match_engine.reject('FORBIDDEN_ACTOR', '{"reason": "NOT_ENDED_BY_CLOCK"}'::jsonb);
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
