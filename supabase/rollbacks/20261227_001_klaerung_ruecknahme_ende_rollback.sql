-- supabase/rollbacks/20261227_001_klaerung_ruecknahme_ende_rollback.sql
-- Rueckweg zu 20261227_001_klaerung_ruecknahme_ende.sql: beide Funktionen woertlich aus 20261117_005_klaerungsliste.sql.
-- Kein Abbruch bei neuen Daten: Eintraege unter abgeleiteter Kennung sind normale Klaerungseintraege, einsortierte
-- Ruecknahmen und Aenderungen bleiben gueltig. Danach gilt fuer eine neue Wiederholung eines alten Endes wieder das alte Verhalten.
-- Rechte bleiben unveraendert (CREATE OR REPLACE behaelt sie).

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $pre$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = to_regprocedure('match_engine.review_store(public.matches,jsonb,uuid,uuid,text,jsonb,bigint)')
                    AND md5(p.prosrc) IN ('28fd23f2054179ad7b021353fb386cc5', '4add017b6cbbc85df4793835e732bde4'))
     OR NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = to_regprocedure('match_engine.review_route(public.matches,integer,jsonb,bigint,uuid,uuid,text,text)')
                    AND md5(p.prosrc) IN ('78203fa2fe3e5cfe4bcfd7a2809a40bf', '138781c59c4548f569f9e0edeaa843a1')) THEN
    RAISE EXCEPTION '20261227_001_klaerung_ruecknahme_ende (Rueckweg): unbekannte Fassung -- erst klaeren';
  END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION match_engine.review_store(p_match public.matches, p_event jsonb, p_uid uuid, p_device_id uuid,
                                                     p_reason text, p_detail jsonb, p_base_seq bigint)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target uuid := (p_event ->> 'targetId')::uuid;
  v_at bigint := least((p_event ->> 'at')::numeric, floor(extract(epoch FROM clock_timestamp()) * 1000))::bigint;
BEGIN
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
    (p_event ->> 'id')::uuid, p_match.id, p_event ->> 'type', (p_event ->> 'teamId')::uuid, NULL,
    coalesce((p_event ->> 'clockMs')::numeric, 0) / 1000.0, 'regular', p_event -> 'payload',
    coalesce(p_match.score_a, 0), coalesce(p_match.score_b, 0), 1, clock_timestamp(), to_timestamp(v_at / 1000.0),
    (p_event ->> 'clockMs')::integer, (p_event ->> 'section')::smallint,
    v_target, p_base_seq, (p_event ->> 'controlEpoch')::integer, 'pending');
  INSERT INTO public.match_event_authors (event_id, tournament_id, user_id, device_id, base_state)
  VALUES ((p_event ->> 'id')::uuid, p_match.tournament_id, p_uid, p_device_id, nullif(p_event -> 'baseState', 'null'::jsonb));
  INSERT INTO public.match_reviews (event_id, tournament_id, match_id, field, kind, reason, user_id, device_id, detail, created_at)
  VALUES ((p_event ->> 'id')::uuid, p_match.tournament_id, p_match.id, p_match.field, 'review', p_reason, p_uid, p_device_id,
          coalesce(p_detail, '{}'::jsonb) || jsonb_build_object('deviceAt', v_at)
          || CASE WHEN p_event ->> 'targetId' IS NOT NULL THEN jsonb_build_object('targetId', p_event -> 'targetId')
                  ELSE '{}'::jsonb END,
          clock_timestamp());
  -- B-50 Review M2: die Art der Rechteänderung (revoked/removed/watch_only) geht an das Gerät, damit ein Zuschauer seine
  -- Lesesicht behält; sonst keine Angaben aus match_reviews an das Gerät.
  RETURN jsonb_build_object('id', p_event -> 'id', 'status', 'review', 'code', p_reason)
         || CASE WHEN p_detail ? 'change' THEN jsonb_build_object('detail', jsonb_build_object('change', p_detail -> 'change'))
                 ELSE '{}'::jsonb END;
END;
$$;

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
  IF v_taken IS NULL OR p_device_at >= floor(extract(epoch FROM v_taken) * 1000)::bigint THEN
    RETURN jsonb_build_object('route', 'review', 'reason', 'CONTROL_LOST', 'detail', v_detail || '{"timing": "after"}'::jsonb);
  END IF;
  -- Review m3: vor dem Beginn der eigenen Steuer-Epoche kann das Gerät nicht eingetragen haben (zurückdatiert oder Uhr
  -- falsch) – nicht von selbst einsortieren.
  IF p_device_at < floor(extract(epoch FROM v_own_start) * 1000)::bigint THEN
    RETURN jsonb_build_object('route', 'review', 'reason', 'CONTROL_LOST',
                              'detail', v_detail || '{"timing": "before", "why": "IMPLAUSIBLE_TIME"}'::jsonb);
  END IF;
  IF NOT (v_type = ANY (c_record_types)) THEN
    RETURN jsonb_build_object('route', 'review', 'reason', 'CONTROL_LOST',
                              'detail', v_detail || '{"timing": "before", "why": "STATUS_EVENT"}'::jsonb);
  END IF;
  IF EXISTS (SELECT 1 FROM public.match_events e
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
  RETURN jsonb_build_object('route', 'auto', 'reason', 'CONTROL_LOST', 'detail', v_detail || '{"timing": "before"}'::jsonb);
END;
$$;

COMMIT;
