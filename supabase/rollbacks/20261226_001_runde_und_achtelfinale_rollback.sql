-- supabase/rollbacks/20261226_001_runde_und_achtelfinale_rollback.sql
-- Rueckweg zu 20261226_001_runde_und_achtelfinale.sql: complete_group woertlich aus 20261110_006, Rechnung entfernt, Phasen wie vorher.
-- Bricht ab, ohne etwas zu aendern, wenn schon Achtelfinal-Spiele gespeichert sind (die alte Phasen-Regel verboete sie).
-- Bereits gesetzte Besetzungen und Hinweise bleiben, wie sie sind.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $pre$
BEGIN
  IF EXISTS (SELECT 1 FROM public.matches WHERE phase = 'roundOf16') THEN
    RAISE EXCEPTION '20261226_001_runde_und_achtelfinale_rollback: es gibt Achtelfinal-Spiele – Rueckweg abgebrochen, nichts geaendert';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = to_regprocedure('public.complete_group(uuid,text,uuid[],integer[],jsonb,text[],jsonb,boolean)')
                    AND md5(p.prosrc) IN ('157f5f6267844b16a13308188e4a53fe', 'e62ab1ddcc05b18b3de9cb3695b18d61')) THEN
    RAISE EXCEPTION '20261226_001_runde_und_achtelfinale_rollback: complete_group ist nicht die erwartete Fassung (neuere Migration?)';
  END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION public.complete_group(
  p_tournament_id      uuid,
  p_group_id           text,
  p_ranking            uuid[],
  p_open_ranks         integer[],
  p_tie_decisions      jsonb,
  p_known_decision_ids text[],
  p_expected_state     jsonb,
  p_from_queue         boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid              uuid := auth.uid();
  v_t                public.tournaments;
  v_state            jsonb;
  v_expected         jsonb;
  v_open             integer;
  v_group_teams      uuid[];
  v_open_ranks       integer[];
  v_decisions        jsonb := coalesce(p_tie_decisions, '[]'::jsonb);
  v_server_decisions jsonb;
  v_new_decisions    jsonb := '[]'::jsonb;
  v_prev             public.group_completions;
  v_had_prev         boolean;
  v_reopened         boolean;
  v_requested        jsonb;
  v_places           integer[];
  v_changed          jsonb := '[]'::jsonb;
  v_result           text;
  d                  jsonb;
  r                  record;
BEGIN
  IF v_uid IS NULL OR NOT public.has_tournament_permission(p_tournament_id, 'manageLifecycle') THEN
    RAISE EXCEPTION 'complete_group: keine Berechtigung' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_group_id IS NULL OR char_length(p_group_id) > 40
     OR p_ranking IS NULL OR cardinality(p_ranking) = 0 OR array_position(p_ranking, NULL) IS NOT NULL
     OR array_position(coalesce(p_open_ranks, '{}'::integer[]), NULL) IS NOT NULL
     OR jsonb_typeof(v_decisions) <> 'array'
     OR jsonb_typeof(p_expected_state) IS DISTINCT FROM 'array' THEN
    RETURN jsonb_build_object('status', 'rejected', 'code', 'INVALID_INPUT');
  END IF;
  -- 2.1 (Soll 13): sortiert, ohne Doppelte
  v_open_ranks := coalesce(ARRAY(SELECT DISTINCT o FROM unnest(coalesce(p_open_ranks, '{}'::integer[])) AS o ORDER BY o),
                           '{}'::integer[]);
  v_requested := jsonb_build_object('groupId', p_group_id, 'ranking', to_jsonb(p_ranking),
                                    'openRanks', to_jsonb(v_open_ranks), 'tieDecisions', v_decisions);

  -- 2.1 (Auflage 2, R-GA4v2-8): Sperren Spiele -> Turnier -> Abschluss. Alle betroffenen Spiele (Gruppenspiele und
  -- Folgespiele mit Herkunft aus der Gruppe) in EINER Anweisung nach id – dieselbe Richtung wie reset_match_results und
  -- matches_bump_change_revision. PRÜFEN: Verklemmungs-Probe RT-16/RT-17.
  PERFORM 1 FROM public.matches m
   WHERE m.tournament_id = p_tournament_id
     AND (   (NOT coalesce(m.is_final, false) AND match_engine.group_key(m.group_letter) = p_group_id)
          OR (coalesce(m.slot_a_source, m.origin_a) ->> 'kind' = 'groupRank'
              AND coalesce(m.slot_a_source, m.origin_a) ->> 'group' = p_group_id)
          OR (coalesce(m.slot_b_source, m.origin_b) ->> 'kind' = 'groupRank'
              AND coalesce(m.slot_b_source, m.origin_b) ->> 'group' = p_group_id))
   ORDER BY m.id
   FOR UPDATE;
  SELECT * INTO v_t FROM public.tournaments WHERE id = p_tournament_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'complete_group: keine Berechtigung' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_state := match_engine.group_state(p_tournament_id, p_group_id);
  IF v_state = '[]'::jsonb THEN
    RETURN jsonb_build_object('status', 'rejected', 'code', 'UNKNOWN_GROUP');
  END IF;
  SELECT * INTO v_prev FROM public.group_completions
   WHERE tournament_id = p_tournament_id AND group_id = p_group_id FOR UPDATE;
  v_had_prev := FOUND;
  v_reopened := v_had_prev AND v_prev.reopened_at IS NOT NULL;

  -- 1. Stand unverändert? (RT-2, RT-18; @TM-116 Z1, @TM-117, @TM-146 Z2, @TM-147 Z2)
  v_expected := (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(e) ORDER BY e ->> 'id'), '[]'::jsonb)
                   FROM jsonb_array_elements(p_expected_state) e);
  IF v_expected IS DISTINCT FROM v_state THEN
    RETURN match_engine.conflict_or_reject(p_from_queue, p_tournament_id, NULL, p_group_id, 'complete_group',
                                           v_requested, 'STALE_VERSION', v_uid);
  END IF;

  -- 2. Alle Spiele entschieden: beendet, gewertet oder „nicht ausgetragen“ (@TM-054, @W2A-055)
  SELECT count(*) INTO v_open FROM jsonb_array_elements(v_state) s WHERE s ->> 's' NOT IN ('finished', 'skipped');
  IF v_open > 0 THEN
    RETURN jsonb_build_object('status', 'rejected', 'code', 'OPEN_MATCHES', 'open', v_open);
  END IF;

  -- 3. Rangfolge = genau die Teams der Gruppe; offene Plätze im Bereich
  SELECT array_agg(id ORDER BY id) INTO v_group_teams FROM public.teams
   WHERE tournament_id = p_tournament_id AND match_engine.group_key(group_letter) = p_group_id
     AND NOT coalesce(is_removed, false);
  IF v_group_teams IS NULL
     OR (SELECT array_agg(x ORDER BY x) FROM unnest(p_ranking) AS x) IS DISTINCT FROM v_group_teams
     OR EXISTS (SELECT 1 FROM unnest(v_open_ranks) AS o WHERE o < 1 OR o > cardinality(p_ranking)) THEN
    RETURN jsonb_build_object('status', 'rejected', 'code', 'RANKING_MISMATCH');
  END IF;

  -- 4. Schon abgeschlossen (nicht wieder geöffnet, nicht nach Korrektur)? (RT-5, RT-6; @TM-116 Z4)
  IF v_had_prev AND NOT v_reopened AND NOT v_prev.stale THEN
    IF v_prev.ranking = p_ranking AND v_prev.open_ranks = v_open_ranks THEN
      RETURN jsonb_build_object('status', 'ok', 'code', 'ALREADY_COMPLETED');
    END IF;
    RETURN match_engine.conflict_or_reject(p_from_queue, p_tournament_id, NULL, p_group_id, 'complete_group',
                                           v_requested, 'COMPLETED_DIFFERENTLY', v_uid);
  END IF;
  IF p_from_queue AND v_reopened AND v_prev.reopened_by IS DISTINCT FROM v_uid THEN   -- M2: nur fremdes Wiederöffnen
    RETURN match_engine.conflict_or_reject(true, p_tournament_id, NULL, p_group_id, 'complete_group',
                                           v_requested, 'GROUP_REOPENED', v_uid);
  END IF;

  -- 5. Offene Plätze nur beim erneuten Abschluss nach einer Korrektur (@TM-145); sonst erst entscheiden (@TM-049)
  IF cardinality(v_open_ranks) > 0 AND NOT (v_had_prev AND v_prev.stale AND NOT v_reopened) THEN
    RETURN jsonb_build_object('status', 'rejected', 'code', 'TIE_DECISION_REQUIRED');
  END IF;

  -- 6. Entscheidungen der Gruppe: Kopien (online) bzw. neue aus der Warteschlange (F9, @TM-146, @TM-147)
  v_server_decisions := CASE WHEN jsonb_typeof(v_t.config -> 'standingDecisions') = 'array'
                             THEN v_t.config -> 'standingDecisions' ELSE '[]'::jsonb END;
  FOR d IN SELECT value FROM jsonb_array_elements(v_decisions) LOOP
    IF NOT match_engine.standing_decision_valid(d - 'reason')
       OR d ->> 'groupId' IS DISTINCT FROM p_group_id
       OR (d ? 'reason' AND (d ->> 'kind' <> 'order' OR jsonb_typeof(d -> 'reason') <> 'string'
                             OR char_length(btrim(d ->> 'reason')) NOT BETWEEN 1 AND 500)) THEN
      RETURN jsonb_build_object('status', 'rejected', 'code', 'INVALID_TIE_DECISIONS');
    END IF;
    IF d ->> 'kind' = 'shared' THEN
      v_places := ARRAY(SELECT i FROM generate_subscripts(p_ranking, 1) AS i
                         WHERE p_ranking[i]::text IN (SELECT jsonb_array_elements_text(d -> 'teamIds')));
      IF NOT match_engine.shared_allowed(p_tournament_id, p_group_id, v_places, v_t.config) THEN   -- @TM-147 Z3
        RETURN match_engine.conflict_or_reject(p_from_queue, p_tournament_id, NULL, p_group_id, 'complete_group',
                                               v_requested, 'SHARED_NOT_ALLOWED', v_uid);
      END IF;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_server_decisions) x WHERE x ->> 'id' = d ->> 'id') THEN
      -- B1: eine neue Reihenfolge nur mit Grund (wie record_standing_decision, @W2A-004)
      IF d ->> 'kind' = 'order' AND NOT (d ? 'reason') THEN
        RETURN jsonb_build_object('status', 'rejected', 'code', 'REASON_REQUIRED');
      END IF;
      -- B2: am Server schon zurückgenommen -> nicht still wieder eintragen (@TM-116)
      IF EXISTS (SELECT 1 FROM public.bracket_log l
                  WHERE l.tournament_id = p_tournament_id AND l.kind = 'standing_withdraw'
                    AND l.detail ->> 'id' = d ->> 'id') THEN
        RETURN match_engine.conflict_or_reject(p_from_queue, p_tournament_id, NULL, p_group_id, 'complete_group',
                                               v_requested, 'DECIDED_ELSEWHERE', v_uid);
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_server_decisions) x                         -- @TM-146 Z3, @TM-147 Z4
                  WHERE x ->> 'groupId' = p_group_id
                    AND match_engine.same_team_set(x -> 'teamIds', d -> 'teamIds')
                    AND NOT ((x ->> 'id') = ANY (coalesce(p_known_decision_ids, '{}'::text[])))) THEN
        RETURN match_engine.conflict_or_reject(p_from_queue, p_tournament_id, NULL, p_group_id, 'complete_group',
                                               v_requested, 'DECIDED_ELSEWHERE', v_uid);
      END IF;
      v_new_decisions := v_new_decisions || jsonb_build_array(d);
    END IF;
  END LOOP;

  -- 7. Schreiben: neue Entscheidungen ins config (ohne Grund), Verlauf mit Grund; Abschluss; Verlauf
  IF jsonb_array_length(v_new_decisions) > 0 THEN
    UPDATE public.tournaments
       SET config = jsonb_set(coalesce(config, '{}'::jsonb), '{standingDecisions}',
                              v_server_decisions
                              || (SELECT jsonb_agg(x - 'reason') FROM jsonb_array_elements(v_new_decisions) x)),
           version = coalesce(version, 0) + 1,
           updated_at = now()
     WHERE id = p_tournament_id;
    INSERT INTO public.bracket_log (tournament_id, group_id, kind, detail, reason, actor)
    SELECT p_tournament_id, p_group_id, 'standing_decision',
           (x - 'reason' - 'basis') || jsonb_build_object('via', 'complete_group'),
           CASE WHEN x ->> 'kind' = 'order' THEN btrim(x ->> 'reason') END, v_uid
      FROM jsonb_array_elements(v_new_decisions) x;
  END IF;

  INSERT INTO public.group_completions AS gc
    (tournament_id, group_id, ranking, open_ranks, tie_orders, completed_at, completed_by, based_on_state, stale,
     reopened_at, reopened_by)
  VALUES (p_tournament_id, p_group_id, p_ranking, v_open_ranks,
          (SELECT coalesce(jsonb_agg(x - 'reason' - 'basis'), '[]'::jsonb) FROM jsonb_array_elements(v_decisions) x),
          now(), v_uid, v_state, cardinality(v_open_ranks) > 0, NULL, NULL)
  ON CONFLICT (tournament_id, group_id) DO UPDATE
    SET ranking = EXCLUDED.ranking, open_ranks = EXCLUDED.open_ranks, tie_orders = EXCLUDED.tie_orders,
        completed_at = EXCLUDED.completed_at, completed_by = EXCLUDED.completed_by,
        based_on_state = EXCLUDED.based_on_state, stale = EXCLUDED.stale,
        reopened_at = NULL, reopened_by = NULL;

  INSERT INTO public.bracket_log (tournament_id, group_id, kind, detail, actor)
  VALUES (p_tournament_id, p_group_id, 'complete_group',
          jsonb_build_object('ranking', to_jsonb(p_ranking), 'openRanks', to_jsonb(v_open_ranks),
                             'recompleted', v_had_prev, 'fromQueue', coalesce(p_from_queue, false)), v_uid);

  -- 8. Folgespiele (oben schon gesperrt): jede Seite, deren Herkunft ein Platz dieser Gruppe ist (R-GA4v2-2).
  --    FOR UPDATE OF m sperrt nur ein Spiel nach, dessen Herkunft sich seit Schritt 0 geändert hat (Risiko 6).
  FOR r IN
    SELECT m.id, m.match_status, s.side, s.place_src, s.slot_src, s.team_id, (s.place_src ->> 'rank')::integer AS rank
      FROM public.matches m
      CROSS JOIN LATERAL (VALUES ('A', coalesce(m.slot_a_source, m.origin_a), m.slot_a_source, m.team_a_id),
                                 ('B', coalesce(m.slot_b_source, m.origin_b), m.slot_b_source, m.team_b_id))
                         AS s(side, place_src, slot_src, team_id)
     WHERE m.tournament_id = p_tournament_id
       AND s.place_src ->> 'kind' = 'groupRank' AND s.place_src ->> 'group' = p_group_id
     ORDER BY m.id, s.side
     FOR UPDATE OF m
  LOOP
    v_result := match_engine.apply_follow_up(
      p_tournament_id, r.id, r.side,
      CASE WHEN r.rank = ANY (v_open_ranks) OR r.rank > cardinality(p_ranking) THEN NULL ELSE p_ranking[r.rank] END,
      r.team_id, r.place_src, r.slot_src, r.match_status, v_uid, jsonb_build_object('groupId', p_group_id));
    IF v_result IN ('written', 'released') THEN
      v_changed := v_changed || jsonb_build_object('matchId', r.id, 'side', r.side, 'result', v_result);
    END IF;
  END LOOP;

  RETURN jsonb_build_object('status', 'ok', 'state', v_state, 'changed', v_changed,
                            'tournamentVersion', (SELECT version FROM public.tournaments WHERE id = p_tournament_id));
END;
$$;

DROP FUNCTION IF EXISTS match_engine.plan_group_sides(jsonb, text, uuid[], integer[]);

ALTER TABLE public.matches DROP CONSTRAINT IF EXISTS matches_phase_check;
ALTER TABLE public.matches ADD CONSTRAINT matches_phase_check
  CHECK (phase = ANY (ARRAY['groupStage'::text, 'quarterfinal'::text, 'semifinal'::text, 'thirdPlace'::text, 'final'::text]));

COMMIT;
