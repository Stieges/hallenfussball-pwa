-- supabase/rollbacks/20261229_001_weiterkommen_festlegen_rollback.sql
-- RUECKWEG zu 20261229_001_weiterkommen_festlegen.sql: Funktionen und Ausloeser wörtlich wie davor, Spalten weg.
-- Zuerst die App zurücknehmen (PR 4 und 5), sonst bietet sie ein Werkzeug ohne Funktion an.
-- Nicht während eines laufenden Turniers mit Festlegung: Festlegungen gehen verloren. Schon besetzte Folgespiele und
-- Verlaufszeilen (bracket_log) bleiben. Zweimal ausführen ist harmlos.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- 0. Nur zurückdrehen, was aus 20261229_001 stammt oder schon zurückgedreht ist
DO $pre$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('match_engine.match_winner(public.matches)',
       '8f2e1054f7e79ee9f7ea04b0a24794fa', '5dcff591a5513e2c76f93525104930b1'),
      ('match_engine.finish_open_items(uuid)',
       '2a80a47b82ac4eaf7e065e510d8be1cb', '6972208b3c50bb68c1fa8aa9ff592f38'),
      ('match_engine.final_standings_consistent(uuid,jsonb)',
       'f8f59d9d85e99ade0618e30cd2241298', '85b5eacfd625f1cad6ff2583a2120d50'),
      ('public.matches_guard_ga4_columns()',
       'da4256a4a8afb1711b318ebb4e662a19', 'f0ab51407accbb4f48ac3580d34df353'),
      ('public_view.public_payload(uuid,bigint,text,text)',
       '339aea3bc0ecc439185def6a93cb59c6', 'bb88289d0001e171f423348acd7496ed')) AS v(fn, md5_alt, md5_neu)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_proc p
                    WHERE p.oid = to_regprocedure(r.fn)
                      AND md5(p.prosrc) IN (r.md5_alt, r.md5_neu)) THEN
      RAISE EXCEPTION '20261229_001_weiterkommen_festlegen Rueckweg: % hat eine andere (jüngere) Fassung -- abgebrochen', r.fn;
    END IF;
  END LOOP;
END
$pre$;

-- 1. Das Werkzeug
DROP FUNCTION IF EXISTS public.set_advancement(uuid, uuid, text, uuid, boolean, boolean);

-- 2. Auslöser wörtlich aus 20261225_001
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

-- 3. Sieger-Regel wörtlich aus 20261113_003
CREATE OR REPLACE FUNCTION match_engine.match_winner(p_match public.matches) RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_match.forfeit_absent = 'A' THEN 'B'
    WHEN p_match.forfeit_absent = 'B' THEN 'A'
    WHEN p_match.forfeit_absent IS NOT NULL THEN NULL
    WHEN coalesce(p_match.score_a, 0) + coalesce(p_match.overtime_score_a, 0)
         > coalesce(p_match.score_b, 0) + coalesce(p_match.overtime_score_b, 0) THEN 'A'
    WHEN coalesce(p_match.score_a, 0) + coalesce(p_match.overtime_score_a, 0)
         < coalesce(p_match.score_b, 0) + coalesce(p_match.overtime_score_b, 0) THEN 'B'
    WHEN p_match.penalty_score_a > p_match.penalty_score_b THEN 'A'
    WHEN p_match.penalty_score_a < p_match.penalty_score_b THEN 'B'
  END;
$$;

-- 4. Offene Punkte wörtlich aus 20261118_004
CREATE OR REPLACE FUNCTION match_engine.finish_open_items(p_tournament_id uuid) RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(jsonb_agg(item ORDER BY ord, sortkey), '[]'::jsonb)
    FROM (
      -- Spiele
      SELECT 1 AS ord, lpad(coalesce(m.match_number, 0)::text, 6, '0') || m.id::text AS sortkey,
             jsonb_strip_nulls(jsonb_build_object(
               'kind', CASE WHEN m.match_status IN ('running', 'paused')
                                 AND coalesce(m.live_state ->> 'status', '') <> 'decision_pending'
                            THEN 'match_running' ELSE 'match_undecided' END,
               'matchId', m.id, 'matchNumber', m.match_number, 'field', m.field, 'finalType', m.final_type,
               'groupId', CASE WHEN NOT coalesce(m.is_final, false) THEN match_engine.group_key(m.group_letter) END)) AS item
        FROM public.matches m
       WHERE m.tournament_id = p_tournament_id
         AND (   coalesce(m.match_status, 'scheduled') NOT IN ('finished', 'skipped')
              OR (m.match_status = 'finished' AND coalesce(m.is_final, false) AND m.forfeit_absent IS NULL
                  AND match_engine.match_winner(m) IS NULL))
      UNION ALL
      -- Gruppen ohne geltenden Abschluss
      SELECT 2, g.group_id,
             jsonb_build_object('kind', CASE WHEN gc.group_id IS NULL OR gc.reopened_at IS NOT NULL THEN 'group_open'
                                             WHEN cardinality(gc.open_ranks) > 0 THEN 'tie_open'
                                             ELSE 'group_stale' END,
                                'groupId', g.group_id)
             || CASE WHEN gc.reopened_at IS NULL AND cardinality(gc.open_ranks) > 0
                     THEN jsonb_build_object('places', to_jsonb(gc.open_ranks),
                                             'teamIds', to_jsonb(ARRAY(SELECT gc.ranking[r] FROM unnest(gc.open_ranks) AS r
                                                                         WHERE r <= cardinality(gc.ranking))))
                     ELSE '{}'::jsonb END
        FROM (SELECT DISTINCT match_engine.group_key(m.group_letter) AS group_id
                FROM public.matches m
               WHERE m.tournament_id = p_tournament_id AND NOT coalesce(m.is_final, false)) g
        LEFT JOIN public.group_completions gc ON gc.tournament_id = p_tournament_id AND gc.group_id = g.group_id
       WHERE gc.group_id IS NULL OR gc.reopened_at IS NOT NULL OR gc.stale OR cardinality(gc.open_ranks) > 0
      UNION ALL
      -- offene Folgen-Hinweise
      SELECT 3, lpad(n.id::text, 20, '0'),
             jsonb_build_object('kind', 'notice_open', 'noticeId', n.id, 'matchId', n.match_id, 'side', n.side)
        FROM public.bracket_notices n
       WHERE n.tournament_id = p_tournament_id AND n.resolved_at IS NULL
      UNION ALL
      -- offene Klärungen
      SELECT 4, lpad(c.id::text, 20, '0'),
             jsonb_strip_nulls(jsonb_build_object('kind', 'clarification_open', 'clarificationId', c.id,
                                                  'matchId', c.match_id, 'groupId', c.group_id))
        FROM public.clarifications c
       WHERE c.tournament_id = p_tournament_id AND c.resolved_at IS NULL
      UNION ALL
      -- W-M (a): offene Einträge der Klärungsliste (A-35): kind 'review' ohne gültige Entscheidung -- dieselbe Lesart wie
      -- list_match_reviews („decision null“). Hinweise (kind 'notice') zählen schon und halten nicht auf. Reihenfolge wie
      -- die Klärungsliste (Eingang, dann Kennung).
      SELECT 5, lpad(floor(extract(epoch FROM r.created_at) * 1000000)::bigint::text, 20, '0') || r.event_id::text,
             jsonb_strip_nulls(jsonb_build_object('kind', 'review_open', 'eventId', r.event_id, 'matchId', r.match_id,
                                                  'matchNumber', m.match_number, 'field', r.field))
        FROM public.match_reviews r
        JOIN public.matches m ON m.id = r.match_id
       WHERE r.tournament_id = p_tournament_id AND r.kind = 'review'
         AND NOT EXISTS (SELECT 1 FROM public.match_events d
                          WHERE d.target_event_id = r.event_id AND d.type IN ('REVIEW_ACCEPT', 'REVIEW_DISCARD')
                            AND d.review_state IS NULL)
    ) x;
$$;

-- 5. Endstand gegen die Spiele wörtlich aus 20261113_003
CREATE OR REPLACE FUNCTION match_engine.final_standings_consistent(p_tournament_id uuid, p_snapshot jsonb) RETURNS text
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ids    text[];
  v_places integer[];
  v_active text[];
  v_gc     public.group_completions;
  v_order  text[];
  v_block  integer[];
  v_expect integer[];
  v_blocks jsonb;
  i        integer;
  m        public.matches;
  v_base   integer;
  v_win    text;
  v_lose   text;
BEGIN
  IF NOT match_engine.final_standings_shape_valid(p_snapshot) THEN
    RETURN 'SHAPE';
  END IF;
  -- Review A1: ein vorläufiger Endstand (offenes Platzierungsspiel) wird nie als endgültig gespeichert (R-EA-9).
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_snapshot -> 'ranking') r WHERE r -> 'origin' ->> 'kind' = 'open') THEN
    RETURN 'PROVISIONAL';
  END IF;
  SELECT array_agg(r ->> 'teamId' ORDER BY o), array_agg((r ->> 'place')::numeric::integer ORDER BY o)
    INTO v_ids, v_places
    FROM jsonb_array_elements(p_snapshot -> 'ranking') WITH ORDINALITY AS x(r, o);
  SELECT array_agg(t.id::text ORDER BY t.id::text) INTO v_active
    FROM public.teams t WHERE t.tournament_id = p_tournament_id AND NOT coalesce(t.is_removed, false);
  IF v_active IS NULL OR (SELECT array_agg(x ORDER BY x) FROM unnest(v_ids) AS x) IS DISTINCT FROM v_active THEN
    RETURN 'TEAM_SET';
  END IF;
  IF NOT match_engine.place_numbers_valid(v_places) THEN
    RETURN 'PLACE_NUMBERS';
  END IF;

  -- Jeder gegen jeden: keine Finalrunde, alle Spiele in der Gruppe ''.
  IF NOT EXISTS (SELECT 1 FROM public.matches mm
                  WHERE mm.tournament_id = p_tournament_id
                    AND (coalesce(mm.is_final, false) OR match_engine.group_key(mm.group_letter) <> '')) THEN
    SELECT * INTO v_gc FROM public.group_completions gc
     WHERE gc.tournament_id = p_tournament_id AND gc.group_id = '' AND gc.reopened_at IS NULL;
    IF NOT FOUND THEN
      RETURN 'GROUP_ORDER';
    END IF;
    v_order := ARRAY(SELECT x::text FROM unnest(v_gc.ranking) WITH ORDINALITY AS u(x, o)
                      WHERE x::text = ANY (v_active) ORDER BY o);
    IF v_order IS DISTINCT FROM v_ids THEN
      RETURN 'GROUP_ORDER';
    END IF;
    -- Blöcke aus „Ergebnis so akzeptieren“ (tie_orders kind 'shared'), ohne entfernte Teams; je Team die Nummer seines Blocks.
    v_blocks := (SELECT coalesce(jsonb_agg(d -> 'teamIds'), '[]'::jsonb) FROM jsonb_array_elements(v_gc.tie_orders) d
                  WHERE d ->> 'kind' = 'shared');
    v_block := ARRAY(SELECT (SELECT min(b.o) FROM jsonb_array_elements(v_blocks) WITH ORDINALITY AS b(ids, o)
                              WHERE b.ids ? v_ids[k])
                       FROM generate_subscripts(v_ids, 1) AS k ORDER BY k);
    v_expect := '{}'::integer[];
    FOR i IN 1 .. cardinality(v_ids) LOOP
      v_expect := v_expect || CASE WHEN i > 1 AND v_block[i] IS NOT NULL AND v_block[i] = v_block[i - 1]
                                   THEN v_expect[i - 1] ELSE i END;
    END LOOP;
    IF v_expect IS DISTINCT FROM v_places THEN
      RETURN 'GROUP_PLACES';
    END IF;
  END IF;

  -- Platzierungsspiele: der Sieger steht auf dem oberen, der Verlierer auf dem unteren Platz des Spiels.
  FOR m IN SELECT * FROM public.matches mm
            WHERE mm.tournament_id = p_tournament_id AND coalesce(mm.is_final, false)
              AND mm.final_type IN ('final', 'thirdPlace', 'fifthSixth', 'seventhEighth')
              AND mm.match_status = 'finished' AND mm.team_a_id IS NOT NULL AND mm.team_b_id IS NOT NULL
            ORDER BY mm.id LOOP
    v_base := CASE m.final_type WHEN 'final' THEN 1 WHEN 'thirdPlace' THEN 3 WHEN 'fifthSixth' THEN 5 ELSE 7 END;
    v_win := CASE match_engine.match_winner(m) WHEN 'A' THEN m.team_a_id::text WHEN 'B' THEN m.team_b_id::text END;
    v_lose := CASE match_engine.match_winner(m) WHEN 'A' THEN m.team_b_id::text WHEN 'B' THEN m.team_a_id::text END;
    IF v_win IS NOT NULL
       AND (v_places[array_position(v_ids, v_win)] IS DISTINCT FROM v_base
            OR v_places[array_position(v_ids, v_lose)] IS DISTINCT FROM v_base + 1) THEN
      RETURN 'PLACEMENT_GAME';
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

-- 6. Schutz der Server-Spalten wörtlich aus 20261110_006
CREATE OR REPLACE FUNCTION public.matches_guard_ga4_columns() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.reassigned_at := NULL;
    ELSIF NEW.reassigned_at IS DISTINCT FROM OLD.reassigned_at THEN
      RAISE EXCEPTION 'Nicht erlaubt: „neu besetzt“ setzt nur der Server (Spiel %).', OLD.id
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 7. Öffentliche Antwort wörtlich aus 20261119_001
CREATE OR REPLACE FUNCTION public_view.public_payload(p_tournament_id uuid, p_since_version bigint, p_audience text,
                                                     p_monitor_id text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  c_lag_us constant bigint := 5000000;
  v_t public.tournaments;
  v_now_us bigint := public_view.epoch_us(now());
  v_server_now bigint := floor(extract(epoch FROM now()) * 1000)::bigint;
  v_tournament_us bigint;
  v_teams_us bigint;
  v_matches_us bigint;
  v_structure_us bigint;
  v_max_us bigint;
  v_version bigint;
  v_full boolean;
  v_sw jsonb;
  v_kids boolean;
  v_rankings boolean;
  v_live boolean;
  v_events boolean;
  v_scorers boolean;
  v_screen boolean := p_audience = 'screen';
  v_referees text;
  v_tournament jsonb;
  v_teams jsonb;
  v_matches jsonb;
  v_result jsonb;
BEGIN
  IF p_audience IS NULL OR p_audience NOT IN ('viewer', 'screen') THEN
    RAISE EXCEPTION 'public_view.public_payload: unbekannte Zielgruppe %', p_audience USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_t FROM public.tournaments t WHERE t.id = p_tournament_id AND t.deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('state', 'not_found');
  END IF;

  v_tournament_us := public_view.epoch_us(coalesce(v_t.updated_at, v_t.created_at, '-infinity'::timestamptz));
  SELECT public_view.epoch_us(max(tm.updated_at)) INTO v_teams_us FROM public.teams tm WHERE tm.tournament_id = v_t.id;
  SELECT public_view.epoch_us(max(m.updated_at)) INTO v_matches_us FROM public.matches m WHERE m.tournament_id = v_t.id;
  -- Geloeschte Spiele/Teams (A1): Zeitpunkt der letzten Loeschung aus public_view.structure_changes.
  SELECT public_view.epoch_us(sc.changed_at) INTO v_structure_us
    FROM public_view.structure_changes sc WHERE sc.tournament_id = v_t.id;
  v_max_us := greatest(coalesce(v_tournament_us, 0), coalesce(v_teams_us, 0), coalesce(v_matches_us, 0),
                       coalesce(v_structure_us, 0), 0);
  v_version := greatest(least(v_max_us, v_now_us - c_lag_us), 0);

  IF p_since_version IS NULL OR p_since_version < 0 OR p_since_version > v_version THEN
    v_full := true;
  ELSIF v_max_us <= p_since_version THEN
    RETURN jsonb_build_object('state', 'unchanged', 'version', p_since_version, 'server_now', v_server_now);
  ELSE
    v_full := coalesce(v_tournament_us, 0) > p_since_version OR coalesce(v_teams_us, 0) > p_since_version
              OR coalesce(v_structure_us, 0) > p_since_version;
  END IF;

  v_sw := public_view.switches(v_t.config);
  v_kids := (v_sw ->> 'kidsMode')::boolean;
  v_rankings := NOT v_kids AND (v_sw ->> 'tables')::boolean;
  v_live := NOT v_kids AND (v_sw ->> 'liveScore')::boolean;
  v_events := NOT v_kids AND (v_sw ->> 'events')::boolean;
  v_scorers := NOT v_kids AND (v_sw ->> 'scorers')::boolean;
  -- Schiedsrichter am Bildschirm (@W3-032, Regel 12): config.monitorReferees 'number' (Vorgabe) | 'name' | 'none'.
  v_referees := CASE WHEN NOT v_screen THEN 'none'
                     WHEN v_t.config ->> 'monitorReferees' IN ('name', 'none') THEN v_t.config ->> 'monitorReferees'
                     ELSE 'number' END;

  -- Spiele (alle oder nur die seither geaenderten).
  SELECT coalesce(jsonb_agg(row_json ORDER BY sort_number NULLS LAST, sort_id), '[]'::jsonb) INTO v_matches
    FROM (
      SELECT m.match_number AS sort_number, m.id AS sort_id,
             public_view.without_nulls(jsonb_build_object(
               'id', m.id, 'match_number', m.match_number, 'round', m.round, 'field', m.field, 'slot', m.slot,
               'phase', m.phase, 'group_letter', m.group_letter,
               'slot_a_source', public_view.side_source(m.slot_a_source, m.team_a_id IS NOT NULL, v_rankings),
               'slot_b_source', public_view.side_source(m.slot_b_source, m.team_b_id IS NOT NULL, v_rankings),
               'origin_a', public_view.side_source(jm.j -> 'origin_a', true, v_rankings),
               'origin_b', public_view.side_source(jm.j -> 'origin_b', true, v_rankings),
               'is_final', m.is_final, 'final_type', m.final_type, 'label', m.label,
               'scheduled_start', m.scheduled_start, 'original_start', m.original_start,
               'match_status', m.match_status,
               'live_state', public_view.live_state_for(m.live_state, v_kids), 'timer_start_time', m.timer_start_time,
               'timer_paused_at', m.timer_paused_at, 'timer_elapsed_seconds', m.timer_elapsed_seconds,
               'actual_start', m.actual_start, 'actual_end', m.actual_end, 'skipped_at', m.skipped_at,
               'kit_color_a', jm.j -> 'kit_color_a', 'kit_color_b', jm.j -> 'kit_color_b', 'bib_side', jm.j -> 'bib_side',
               'score_a', CASE WHEN vis.scores THEN m.score_a END,
               'score_b', CASE WHEN vis.scores THEN m.score_b END,
               'overtime_score_a', CASE WHEN vis.scores THEN m.overtime_score_a END,
               'overtime_score_b', CASE WHEN vis.scores THEN m.overtime_score_b END,
               'penalty_score_a', CASE WHEN vis.scores THEN m.penalty_score_a END,
               'penalty_score_b', CASE WHEN vis.scores THEN m.penalty_score_b END,
               'decided_by', CASE WHEN NOT v_kids THEN m.decided_by END,
               'forfeit_absent', CASE WHEN NOT v_kids THEN jm.j -> 'forfeit_absent' END,
               'referee_number', CASE WHEN v_referees <> 'none' THEN m.referee_number END))
             -- Seiten immer mit Schluessel (der Client unterscheidet "kein Team" = null von "fehlt").
             || jsonb_build_object('team_a_id', m.team_a_id, 'team_b_id', m.team_b_id)
             || CASE WHEN ev.list = '[]'::jsonb THEN '{}'::jsonb ELSE jsonb_build_object('events', ev.list) END
             AS row_json
        FROM public.matches m
        -- Spalten spaeterer Pakete (origin_x A-36a, kit_* A-30a, forfeit_absent A-25) ueber die Zeile als JSON: fehlt eine
        -- Spalte, fehlt nur ihr Schluessel (keine Abhaengigkeit von der Einspiel-Reihenfolge).
        CROSS JOIN LATERAL (SELECT to_jsonb(m) AS j) AS jm
        CROSS JOIN LATERAL (
          SELECT NOT v_kids AND (m.match_status IS NULL OR m.match_status NOT IN ('running', 'paused') OR v_live)
                 AS scores) AS vis
        CROSS JOIN LATERAL (
          SELECT CASE WHEN v_kids OR NOT (v_events OR vis.scores) THEN '[]'::jsonb
                      ELSE public_view.match_events(m.id, vis.scores AND v_events, v_events, vis.scores, v_events)
                 END AS list) AS ev
       WHERE m.tournament_id = v_t.id
         AND (v_full OR public_view.epoch_us(m.updated_at) > p_since_version)
    ) AS r;

  -- Voll-Antwort: die eigene Version (auch wenn since voraus war, N5); Delta: nie kleiner als since.
  v_result := jsonb_build_object('version', CASE WHEN v_full THEN v_version ELSE greatest(v_version, p_since_version) END,
                                 'server_now', v_server_now);

  -- Torschuetzen-Zwischenstand (@ZM-099, @ZM-102): nur mit Schalter, aus Toren mit Nummer in Spielen, deren Stand
  -- oeffentlich ist; Eigentore zaehlen fuer keinen Schuetzen.
  IF v_scorers THEN
    v_result := v_result || jsonb_build_object('scorers', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('team_id', g.team_id, 'number', g.number, 'goals', g.goals)
                                ORDER BY g.goals DESC, g.team_id, g.number), '[]'::jsonb)
        FROM (
          SELECT (e ->> 'team_id')::uuid AS team_id, (e -> 'number') AS number, count(*) AS goals
            FROM public.matches m
            CROSS JOIN LATERAL jsonb_array_elements(public_view.match_events(m.id, true, false, false, true)) AS x(e)
           WHERE m.tournament_id = v_t.id
             AND (m.match_status IS NULL OR m.match_status NOT IN ('running', 'paused') OR v_live)
             AND e ->> 'type' = 'GOAL' AND e ? 'number'
           GROUP BY 1, 2) AS g));
  END IF;

  IF NOT v_full THEN
    RETURN v_result || jsonb_build_object('state', 'delta', 'base_version', p_since_version,
                                          'tournament_date', v_t.date, 'matches', v_matches);
  END IF;

  v_tournament := public_view.without_nulls(jsonb_build_object(
      'id', v_t.id, 'title', v_t.title, 'date', v_t.date, 'start_time', v_t.start_time, 'sport', v_t.sport,
      'tournament_type', v_t.tournament_type, 'status', v_t.status,
      'location_name', v_t.location_name, 'location_street', v_t.location_street,
      'location_city', v_t.location_city, 'location_postal_code', v_t.location_postal_code,
      'location_country', v_t.location_country,
      'number_of_fields', v_t.number_of_fields, 'number_of_teams', v_t.number_of_teams,
      'number_of_groups', v_t.number_of_groups, 'group_phase_duration', v_t.group_phase_duration,
      'group_phase_break', v_t.group_phase_break, 'final_round_duration', v_t.final_round_duration,
      'final_round_break', v_t.final_round_break, 'point_system', v_t.point_system,
      'finals_config', v_t.finals_config,
      'referee_config', CASE WHEN v_referees = 'name' THEN v_t.referee_config
                             WHEN v_referees = 'number' AND jsonb_typeof(v_t.referee_config) = 'object'
                               THEN v_t.referee_config - 'refereeNames' END,
      'is_public', coalesce(v_t.is_public, false),
      'share_code', CASE WHEN coalesce(v_t.is_public, false) THEN v_t.share_code END,
      -- 20261119_001 (@VA-013, @VA-014): Code der Veranstaltung nur fuer Zuschauer, nur oeffentlich und zugeordnet.
      'gathering_code', CASE WHEN NOT v_screen AND coalesce(v_t.is_public, false) AND v_t.gathering_id IS NOT NULL
                               THEN (SELECT g.share_code FROM public.gatherings g WHERE g.id = v_t.gathering_id) END,
      'completed_at', v_t.completed_at,
      'lifecycle_status', to_jsonb(v_t) -> 'lifecycle_status',
      'finished_at', to_jsonb(v_t) -> 'finished_at',
      'config', public_view.config_for(v_t.config, p_audience, p_monitor_id, v_rankings)));

  SELECT coalesce(jsonb_agg(public_view.without_nulls(jsonb_build_object(
           'id', tm.id, 'name', tm.name, 'group_letter', tm.group_letter, 'is_removed', tm.is_removed,
           'logo_path', tm.logo_path, 'logo_background_color', tm.logo_background_color,
           'color_primary', tm.color_primary, 'color_secondary', tm.color_secondary))
           ORDER BY tm.sort_order NULLS LAST, tm.name, tm.id), '[]'::jsonb)
    INTO v_teams
    FROM public.teams tm
   WHERE tm.tournament_id = v_t.id;

  RETURN v_result || jsonb_build_object('state', 'full', 'tournament', v_tournament, 'teams', v_teams,
                                        'matches', v_matches);
END;
$$;

-- 8. Spalten zuletzt: vorher darf keine Funktion und kein Auslöser sie mehr nennen
ALTER TABLE public.matches DROP CONSTRAINT IF EXISTS matches_advance_shared_or_team;
ALTER TABLE public.matches DROP COLUMN IF EXISTS advance_shared;
ALTER TABLE public.matches DROP CONSTRAINT IF EXISTS matches_advance_team_is_side;
ALTER TABLE public.matches DROP COLUMN IF EXISTS advance_team_id;

COMMIT;
