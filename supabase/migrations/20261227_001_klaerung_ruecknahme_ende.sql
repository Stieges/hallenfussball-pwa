-- supabase/migrations/20261227_001_klaerung_ruecknahme_ende.sql
-- ENTWURF zur Freigabe durch den Product Owner. Nichts eingespielt.
-- hf-gi8h: Nach einer Uebernahme zaehlt Zurueckgenommenes nicht, das alte Spielende blockiert nicht
-- (@FU-147, @FU-148, @FU-149, @FU-150, @FU-151; bleiben: @FU-030, @FU-036 bis @FU-038, @FU-056, @FU-070, @FU-130).
--
-- Inhalt: ersetzt genau zwei Funktionen aus 20261117_005, sonst nichts (keine Tabelle, Spalte, Policy, Rechte, Datenzeile):
--   1. match_engine.review_store  Ende/Abschnittsende zur Klaerung unter abgeleiteter Kennung
--   2. match_engine.review_route  Ruecknahme, Aenderung, Eigentor und Nachtrag nach einer Uebernahme
--   md5(prosrc) review_store: alt 28fd23f2054179ad7b021353fb386cc5, neu 4add017b6cbbc85df4793835e732bde4.
--   md5(prosrc) review_route: alt 78203fa2fe3e5cfe4bcfd7a2809a40bf, neu 138781c59c4548f569f9e0edeaa843a1.
-- append_match_events, review_repeat, closed_intake und die Rechenfunktion bleiben unveraendert.
-- Bestand: Beim Einspielen aendert sich keine Zeile; schon festliegende Eintraege bleiben, wie sie sind.
-- Idempotent. RUECKWEG: supabase/rollbacks/20261227_001_klaerung_ruecknahme_ende_rollback.sql.
-- Produktion: nur nach Freigabe des woertlichen SQL durch den Product Owner.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- 0. Voraussetzungen (Fail-fast, ohne Aenderung): beide Funktionen in der Fassung 20261117_005 (oder schon in dieser).
DO $pre$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = to_regprocedure('match_engine.review_store(public.matches,jsonb,uuid,uuid,text,jsonb,bigint)')
                    AND md5(p.prosrc) IN ('28fd23f2054179ad7b021353fb386cc5', '4add017b6cbbc85df4793835e732bde4'))
     OR NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = to_regprocedure('match_engine.review_route(public.matches,integer,jsonb,bigint,uuid,uuid,text,text)')
                    AND md5(p.prosrc) IN ('78203fa2fe3e5cfe4bcfd7a2809a40bf', '138781c59c4548f569f9e0edeaa843a1')) THEN
    RAISE EXCEPTION '20261227_001_klaerung_ruecknahme_ende: Voraussetzungen fehlen -- erwartet wird der Stand von 20261117_005';
  END IF;
END
$pre$;

-- 1. Eintrag zur Klaerung ablegen
CREATE OR REPLACE FUNCTION match_engine.review_store(p_match public.matches, p_event jsonb, p_uid uuid, p_device_id uuid,
                                                     p_reason text, p_detail jsonb, p_base_seq bigint)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target uuid := (p_event ->> 'targetId')::uuid;
  v_at bigint := least((p_event ->> 'at')::numeric, floor(extract(epoch FROM clock_timestamp()) * 1000))::bigint;
  v_id uuid := (p_event ->> 'id')::uuid;   -- 20261227_001: Kennung, unter der der Eintrag abgelegt wird
BEGIN
  -- 20261227_001 (@FU-150): Spielende und Abschnittsende haben auf allen Geraeten dieselbe Kennung. Zur Klaerung liegen sie
  -- deshalb unter einer je Konto und Geraet abgeleiteten Kennung; die urspruengliche bleibt fuer das Ende der Leitung frei.
  -- Vor der 100er-Grenze: die Wiederholung eines schon abgelegten Endes bleibt "review".
  IF p_event ->> 'type' IN ('MATCH_END', 'SECTION_END') THEN
    v_id := md5('a35-ende:' || (p_event ->> 'id') || ':' || coalesce(p_uid::text, '') || ':' || coalesce(p_device_id::text, ''))::uuid;
    IF EXISTS (SELECT 1 FROM public.match_reviews r WHERE r.event_id = v_id AND r.kind = 'review') THEN
      RETURN match_engine.review_repeat(p_event || jsonb_build_object('id', v_id)) || jsonb_build_object('id', p_event -> 'id');
    END IF;
  END IF;
  IF (SELECT count(*) FROM public.match_reviews r
       WHERE r.match_id = p_match.id AND r.kind = 'review'
         AND r.user_id IS NOT DISTINCT FROM p_uid) >= 100 THEN
    RETURN jsonb_build_object('id', p_event -> 'id', 'status', 'rejected', 'code', 'FORBIDDEN_ACTOR',
                              'detail', '{"reason": "REVIEW_LIMIT"}'::jsonb);
  END IF;
  -- Eine gespeicherte Entscheidung (auch eine zur Klärung gelegte) belegt den eindeutigen Index je Ziel – deshalb steht das
  -- Ziel einer zur Klärung gelegten Entscheidung nur im Detail.
  IF v_target IS NOT NULL
     AND (p_event ->> 'type' IN ('REVIEW_ACCEPT', 'REVIEW_DISCARD')
          OR NOT EXISTS (SELECT 1 FROM public.match_events e WHERE e.id = v_target AND e.match_id = p_match.id)) THEN
    v_target := NULL;
  END IF;
  INSERT INTO public.match_events (
    id, match_id, type, team_id, player_id, timestamp_seconds, period, payload,
    score_home, score_away, event_format, recorded_at, client_time, clock_ms, section,
    target_event_id, base_seq, control_epoch, review_state)
  VALUES (
    v_id, p_match.id, p_event ->> 'type', (p_event ->> 'teamId')::uuid, NULL,
    coalesce((p_event ->> 'clockMs')::numeric, 0) / 1000.0, 'regular', p_event -> 'payload',
    coalesce(p_match.score_a, 0), coalesce(p_match.score_b, 0), 1, clock_timestamp(), to_timestamp(v_at / 1000.0),
    (p_event ->> 'clockMs')::integer, (p_event ->> 'section')::smallint,
    v_target, p_base_seq, (p_event ->> 'controlEpoch')::integer, 'pending');
  INSERT INTO public.match_event_authors (event_id, tournament_id, user_id, device_id, base_state)
  VALUES (v_id, p_match.tournament_id, p_uid, p_device_id, nullif(p_event -> 'baseState', 'null'::jsonb));
  INSERT INTO public.match_reviews (event_id, tournament_id, match_id, field, kind, reason, user_id, device_id, detail, created_at)
  VALUES (v_id, p_match.tournament_id, p_match.id, p_match.field, 'review', p_reason, p_uid, p_device_id,
          coalesce(p_detail, '{}'::jsonb) || jsonb_build_object('deviceAt', v_at)
          || CASE WHEN p_event ->> 'targetId' IS NOT NULL THEN jsonb_build_object('targetId', p_event -> 'targetId')
                  ELSE '{}'::jsonb END
          || CASE WHEN v_id <> (p_event ->> 'id')::uuid THEN jsonb_build_object('sentId', p_event -> 'id')   -- 20261227_001
                  ELSE '{}'::jsonb END,
          clock_timestamp());
  -- B-50 Review M2: die Art der Rechteänderung (revoked/removed/watch_only) geht an das Gerät, damit ein Zuschauer seine
  -- Lesesicht behält; sonst keine Angaben aus match_reviews an das Gerät.
  RETURN jsonb_build_object('id', p_event -> 'id', 'status', 'review', 'code', p_reason)
         || CASE WHEN p_detail ? 'change' THEN jsonb_build_object('detail', jsonb_build_object('change', p_detail -> 'change'))
                 ELSE '{}'::jsonb END;
END;
$$;

-- 2. Weiche nach einer Uebernahme
CREATE OR REPLACE FUNCTION match_engine.review_route(p_match public.matches, p_epoch_now integer, p_event jsonb,
                                                     p_device_at bigint, p_uid uuid, p_device_id uuid, p_actor text,
                                                     p_status text)
RETURNS jsonb
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  c_record_types constant text[] := ARRAY['GOAL', 'OWN_GOAL', 'YELLOW_CARD', 'YELLOW_RED_CARD', 'RED_CARD', 'TIME_PENALTY',
                                          'FOUL', 'SUBSTITUTION'];
  c_live_states constant text[] := ARRAY['running', 'paused', 'section_break', 'decision_pending', 'shootout'];
  v_epoch integer := (p_event ->> 'controlEpoch')::integer;
  v_type text := p_event ->> 'type';
  v_taken timestamptz;
  v_own_start timestamptz;
  v_detail jsonb;
  v_target uuid := (p_event ->> 'targetId')::uuid;   -- 20261227_001
BEGIN
  IF p_device_id IS NULL OR v_epoch IS NULL OR p_epoch_now IS NULL OR v_epoch >= p_epoch_now
     OR v_type IN ('REVIEW_ACCEPT', 'REVIEW_DISCARD') THEN
    RETURN NULL;
  END IF;
  IF p_actor = 'leitung' AND NOT (p_status = ANY (c_live_states) OR v_type IN ('MATCH_START', 'REOPEN')) THEN
    RETURN NULL;
  END IF;
  SELECT l.claimed_at INTO v_own_start
    FROM public.field_control_log l
   WHERE l.tournament_id = p_match.tournament_id AND l.field = p_match.field AND l.epoch = v_epoch
     AND l.holder_user_id = p_uid AND l.holder_device_id = p_device_id;
  IF v_own_start IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT l.claimed_at INTO v_taken
    FROM public.field_control_log l
   WHERE l.tournament_id = p_match.tournament_id AND l.field = p_match.field AND l.epoch > v_epoch
   ORDER BY l.epoch
   LIMIT 1;
  v_detail := jsonb_build_object('controlEpoch', v_epoch, 'epochNow', p_epoch_now,
                                 'takenAt', floor(extract(epoch FROM v_taken) * 1000)::bigint);
  -- 20261227_001 (A, @FU-056): Nachtrag am beendeten Spiel geht den normalen Weg (die Nachtrag-Regel fuellt nur leere
  -- Angaben), auch nach der Uebernahme -- ausser jemand anderes hat das Ziel seit der Uebernahme geaendert.
  IF v_type = 'AMEND' AND p_status = 'finished' AND v_taken IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.match_events g
                  WHERE g.id = v_target AND g.match_id = p_match.id AND g.event_format IS NOT NULL AND g.review_state IS NULL)
     AND NOT EXISTS (SELECT 1 FROM public.match_events x LEFT JOIN public.match_event_authors b ON b.event_id = x.id
                      WHERE x.match_id = p_match.id AND x.target_event_id = v_target
                        AND x.event_format IS NOT NULL AND x.review_state IS NULL AND x.recorded_at >= v_taken
                        AND (b.user_id IS DISTINCT FROM p_uid OR b.device_id IS DISTINCT FROM p_device_id)) THEN
    RETURN NULL;
  END IF;
  IF v_taken IS NULL OR p_device_at >= floor(extract(epoch FROM v_taken) * 1000)::bigint THEN
    RETURN jsonb_build_object('route', 'review', 'reason', 'CONTROL_LOST', 'detail', v_detail || '{"timing": "after"}'::jsonb);
  END IF;
  -- Review m3: vor dem Beginn der eigenen Steuer-Epoche kann das Gerät nicht eingetragen haben (zurückdatiert oder Uhr
  -- falsch) – nicht von selbst einsortieren.
  IF p_device_at < floor(extract(epoch FROM v_own_start) * 1000)::bigint THEN
    RETURN jsonb_build_object('route', 'review', 'reason', 'CONTROL_LOST',
                              'detail', v_detail || '{"timing": "before", "why": "IMPLAUSIBLE_TIME"}'::jsonb);
  END IF;
  -- 20261227_001 (B, @FU-147 bis @FU-149): Ruecknahme und Aenderung eines eigenen gezaehlten Eintrags, den seit der
  -- Uebernahme niemand anderes geaendert hat, zaehlen von selbst. Die Ruecknahme eines Tores nur bei laufendem oder
  -- angehaltenem Spiel: in der Abschnittspause naehme der Server sie an, das zugehoerige Eigentor aber nicht.
  IF v_type IN ('RETRACT', 'AMEND') THEN
    IF NOT (p_status = ANY (c_live_states)
            AND EXISTS (SELECT 1 FROM public.match_events g
                          JOIN public.match_event_authors ga ON ga.event_id = g.id
                         WHERE g.id = v_target AND g.match_id = p_match.id AND g.event_format IS NOT NULL
                           AND g.review_state IS NULL AND g.type = ANY (c_record_types)
                           AND ga.user_id = p_uid AND ga.device_id = p_device_id
                           AND (v_type <> 'RETRACT' OR g.type NOT IN ('GOAL', 'OWN_GOAL') OR p_status IN ('running', 'paused')))
            AND NOT EXISTS (SELECT 1 FROM public.match_events x LEFT JOIN public.match_event_authors b ON b.event_id = x.id
                                  WHERE x.match_id = p_match.id AND x.target_event_id = v_target
                                    AND x.event_format IS NOT NULL AND x.review_state IS NULL AND x.recorded_at >= v_taken
                                    AND (b.user_id IS DISTINCT FROM p_uid OR b.device_id IS DISTINCT FROM p_device_id))) THEN
      RETURN jsonb_build_object('route', 'review', 'reason', 'CONTROL_LOST',
                                'detail', v_detail || '{"timing": "before", "why": "STATUS_EVENT"}'::jsonb);
    END IF;
  ELSIF NOT (v_type = ANY (c_record_types)) THEN
    RETURN jsonb_build_object('route', 'review', 'reason', 'CONTROL_LOST',
                              'detail', v_detail || '{"timing": "before", "why": "STATUS_EVENT"}'::jsonb);
  END IF;
  -- 20261227_001: Doppelung nur fuer Spielstand-, Karten-, Straf-, Foul- und Wechsel-Eintraege (bei Ruecknahmen ist team_id
  -- leer). (D, @FU-151): ein Eigentor, dessen Ruecknahme schon gezaehlt hat (Tor vor der Uebernahme am Server), ist kein
  -- neues Tor -- es folgt seiner Ruecknahme. Gemessen wird die Geraetezeit aus dem Hinweis.
  IF v_type = ANY (c_record_types)
     AND NOT (v_type = 'OWN_GOAL' AND EXISTS (
       SELECT 1 FROM public.match_events r
         JOIN public.match_reviews n ON n.event_id = r.id AND n.kind = 'notice'
         JOIN public.match_events g ON g.id = r.target_event_id
        WHERE r.match_id = p_match.id AND r.type = 'RETRACT' AND r.review_state IS NULL
          AND n.user_id = p_uid AND n.device_id = p_device_id
          AND g.match_id = p_match.id AND g.type = 'GOAL'
          AND g.team_id IS DISTINCT FROM (p_event ->> 'teamId')::uuid
          AND g.recorded_at < v_taken
          AND abs(p_device_at - (n.detail ->> 'deviceAt')::bigint) <= 5000))
     AND EXISTS (SELECT 1 FROM public.match_events e
               JOIN public.match_event_authors a ON a.event_id = e.id
              WHERE e.match_id = p_match.id AND e.event_format IS NOT NULL AND e.review_state IS NULL
                AND e.recorded_at >= v_taken AND e.type = v_type
                AND e.team_id IS NOT DISTINCT FROM (p_event ->> 'teamId')::uuid
                AND (a.user_id IS DISTINCT FROM p_uid OR a.device_id IS DISTINCT FROM p_device_id)) THEN
    RETURN jsonb_build_object('route', 'review', 'reason', 'CONTROL_LOST',
                              'detail', v_detail || '{"timing": "before", "why": "DUPLICATE"}'::jsonb);
  END IF;
  IF EXISTS (SELECT 1 FROM public.match_events e
              WHERE e.match_id = p_match.id AND e.event_format IS NOT NULL AND e.review_state IS NULL
                AND e.recorded_at >= v_taken AND e.type IN ('RESULT_ENTRY', 'CORRECTION')) THEN
    RETURN jsonb_build_object('route', 'review', 'reason', 'CONTROL_LOST',
                              'detail', v_detail || '{"timing": "before", "why": "OVERRIDE"}'::jsonb);
  END IF;
  -- 20261227_001 (C, @FU-151): wartet die Ruecknahme des Tores dieses Geraets in der Klaerung, wartet das dazugehoerige
  -- Eigentor mit (Geraetezeit hoechstens 5 s auseinander: beide entstehen aus demselben Tipp).
  IF v_type = 'OWN_GOAL' AND EXISTS (
       SELECT 1 FROM public.match_events r
         JOIN public.match_event_authors ra ON ra.event_id = r.id
         JOIN public.match_events g ON g.id = r.target_event_id
        WHERE r.match_id = p_match.id AND r.type = 'RETRACT' AND r.review_state = 'pending'
          AND ra.user_id = p_uid AND ra.device_id = p_device_id
          AND g.match_id = p_match.id AND g.type = 'GOAL'
          AND g.team_id IS DISTINCT FROM (p_event ->> 'teamId')::uuid
          AND abs(p_device_at - floor(extract(epoch FROM r.client_time) * 1000)::bigint) <= 5000) THEN
    RETURN jsonb_build_object('route', 'review', 'reason', 'CONTROL_LOST',
                              'detail', v_detail || '{"timing": "before", "why": "PAIR_IN_REVIEW"}'::jsonb);
  END IF;
  RETURN jsonb_build_object('route', 'auto', 'reason', 'CONTROL_LOST', 'detail', v_detail || '{"timing": "before"}'::jsonb);
END;
$$;

COMMIT;
