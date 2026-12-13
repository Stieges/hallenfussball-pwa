-- supabase/migrations/20261213_001_fortsetzen_weichen.sql
-- „Spiel fortsetzen“: Weichen am Server (Fortsetzen PR-9 Teil A, nur Datenbank; @SL-266, @SL-267 Z. 1 bis 3, @AP-015 Z. 12; Product Owner 09.12.2026 „Alle nach Vorschlag a“):
--   1. K.-o.-Folgespiel schon angepfiffen (auf irgendeinem Feld): das Fortsetzen oeffnet das beendete Spiel nicht, es liegt zur Klaerung (Grund AFTER_END, why FOLLOW_UP_STARTED,
--      followMatchId und followField). Folgespiel = Spiel, dessen Herkunft origin_a/origin_b `{"kind": "matchResult", "matchId": <dieses Spiel>}` ist (src/core/models/matchOrigin.ts,
--      wie match_engine.advance_knockout, 20261130_001). Ein Gruppenspiel und ein noch nicht angepfiffenes Folgespiel sperren nicht.
--   2. Zwei Geraete (@SL-267 Z. 1/2): zuerst Angekommenes gilt; laeuft das Spiel nach einem Fortsetzen schon wieder, lehnt der Server ein weiteres Fortsetzen ab
--      (INVALID_TRANSITION, Grund ALREADY_CONTINUED; die App zeigt „schon fortgesetzt“, Teil B), ohne etwas zu aendern.
--   3. Fortsetzen nach Korrektur (@SL-267 Z. 3, Frage 4 Weg a, „die Korrektur hat Vorrang“): hat die Turnierleitung das Ergebnis korrigiert und ist danach nichts wieder
--      geoeffnet worden, bleibt das Spiel beendet mit dem korrigierten Ergebnis; das Fortsetzen eines Helfers liegt zur Klaerung (AFTER_END, why CORRECTED_AFTER_END, correctionId).
-- NICHT Teil dieser Datei (Befund, siehe PR-Text): @SL-267 Z. 4 (das Fortsetzen kam zuerst, die Korrektur danach, die Korrektur beendet das laufende Spiel wieder) -- dafuer fehlt
--   dem Server ein erlaubter Weg: die Rechenfunktion nimmt kein CORRECTION in einem laufenden Spiel an, und angenommene Ereignis-Zeilen sind unveraenderlich und nicht loeschbar
--   (match_events_guard_engine_rows, Ruling G2). Weiterruecken zurueckdrehen (@SL-266 Z. 3, @AP-015 Z. 1) ist PR-11.
-- Inhalt: NUR CREATE OR REPLACE public.append_match_events. Text woertlich aus 20261212_001_golden_goal_fortsetzen.sql (juengste Fassung) plus NUR hinzugefuegte Zeilen
--   (Kennzeichen „20261213_001 NEU“): drei Variablen, drei Berechnungen vor dem Block der Klaerungsliste, zwei Zweige nach dem Zweig von 20261204_001. Keine Zeile der Fassung
--   20261212_001 wird entfernt oder geaendert. Keine Tabelle, Spalte, Policy, kein Trigger, keine Rechteaenderung (CREATE OR REPLACE behaelt EXECUTE). Der Zwilling in der
--   Engine entfaellt: die Weichen liegen allein in der Serverschicht (wie die Folgespiel-Regel 20261204_001, Test: src/__tests__/architecture/fortsetzenWeichenTwins.test.ts).
-- Fail-fast: append_match_events nur in der Fassung 20261212_001 (md5 des Funktionstexts 569491e1c4c7e962c6ec6e5b845cd8b9) oder schon in dieser Fassung (md5 19ffbf3f139a2257e8a054b1d6af6ef4) -- LOKAL aus den
--   Dateitexten berechnet; jede andere Fassung (auch eine juengere) bricht ohne Aenderung ab.
-- RUECKWEG: supabase/rollbacks/20261213_001_fortsetzen_weichen_rollback.sql (Funktion wieder woertlich aus 20261212_001).
-- Produktion: nur nach Freigabe des woertlichen SQL durch den Product Owner; der PR spielt nichts ein. Die App-Regel, die Meldung „schon fortgesetzt“ und die Bilder (Teil B) folgen erst nach dem Einspielen.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  v_append text;
BEGIN
  IF to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)') IS NULL
     OR to_regprocedure('match_engine.review_store(public.matches,jsonb,uuid,uuid,text,jsonb,bigint)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'matches' AND column_name IN ('origin_a', 'origin_b')
                     GROUP BY table_name HAVING count(*) = 2) THEN
    RAISE EXCEPTION '20261213_001_fortsetzen_weichen: Voraussetzungen fehlen – zuerst 20261212_001 und 20261026_001 einspielen';
  END IF;
  SELECT prosrc INTO v_append FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');
  IF md5(v_append) NOT IN ('569491e1c4c7e962c6ec6e5b845cd8b9', '19ffbf3f139a2257e8a054b1d6af6ef4') THEN
    RAISE EXCEPTION '20261213_001_fortsetzen_weichen: append_match_events hat eine unbekannte Fassung (erwartet 20261212_001 oder diese) – erst klaeren';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.append_match_events(p_match_id uuid, p_events jsonb,
                                                      p_client_format integer, p_device_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_cascade_types constant text[] := ARRAY['MATCH_START', 'RESUME', 'SECTION_START', 'REOPEN', 'UNSKIP'];
  v_uid uuid := auth.uid();
  v_min_format integer;
  v_tournament_id uuid;
  v_actor text;
  v_match public.matches%ROWTYPE;
  v_tournament public.tournaments%ROWTYPE;
  v_ctx jsonb;
  v_transitions jsonb;
  v_stored jsonb;
  v_state jsonb;
  v_base_seq bigint;
  v_last_at bigint;
  v_now timestamptz;
  v_now_ms bigint;
  v_results jsonb := '[]'::jsonb;
  v_cascade boolean := false;
  v_raw jsonb;
  v_raw_type text;
  v_event jsonb;
  v_result_id jsonb;
  v_result jsonb;
  v_existing record;
  v_at_server bigint;
  v_at_eval bigint;
  v_phase_before text;
  v_step jsonb;
  v_seq bigint;
  v_accepted integer := 0;
  v_started_now boolean := false;
  v_cache jsonb;
  v_stored_count integer;
  -- ZA-3 Fixrunde 1 (W1, @SL-147): Fristen zusaetzlich an der Serveruhr, mit Nachsende-Spielraum.
  -- Gleiche Werte in TS: handlers/reopen.ts (CONTINUE_WINDOW_MS, SERVER_CLOCK_TOLERANCE_MS),
  -- handlers/retract.ts (MATCH_START_UNDO_MS).
  c_continue_window_ms constant bigint := 120000;
  c_match_start_undo_ms constant bigint := 30000;
  c_server_clock_tolerance_ms constant bigint := 600000;
  v_server_reject jsonb;
  v_server_mark timestamptz;
  -- 20261118_009 (@SL-147 Z. 2, @ZM-180, C-REOPEN-NACH-ABPFIFF-SPAET): Abstand (ms) zwischen dem Eintreffen des Abpfiffs
  -- und dem Eintreffen eines Helfer-REOPEN, wenn er ueber der Frist c_continue_window_ms liegt (sonst NULL).
  v_reopen_late_ms bigint;
  -- 20261204_001 NEU (@ZM-180 Z. 3, C-REOPEN-NACH-FOLGESPIEL): Spiel desselben Felds, das einem Fortsetzen (REOPEN) im Weg steht
  -- (wurde nach diesem Spiel angepfiffen; Rueckfall bei unbekanntem Anpfiff: laeuft/pausiert); NULL = keins.
  v_reopen_follow_id uuid;
  -- 20261212_001 NEU (@SL-279, C-GOLDEN-GOAL-RUECKNAHME): Golden Goal zaehlt wie ein Abpfiff -- die Ankunftsfristen sind die des Abpfiffs (@SL-147,
  -- c_continue_window_ms und Spielraum), gemessen ab dem Eintreffen des beendenden Tors bei der Datenbank (recorded_at dieses Tors), nicht ab dem
  -- Ende der regulaeren Zeit und nicht nach der Geraetezeit.
  v_gg_goal_id text;
  -- 20261213_001 NEU (Fortsetzen PR-9 Teil A, @SL-266, @SL-267 Z. 1 bis 3, @AP-015 Z. 12): Weichen beim Fortsetzen (REOPEN).
  --   v_reopen_ko_follow_id: K.-o.-Folgespiel (Herkunft origin_a/origin_b zeigt auf dieses Spiel), das auf irgendeinem Feld schon angepfiffen ist; NULL = keins.
  --   v_reopen_corrected: die Turnierleitung hat das Ergebnis nach dem Ende korrigiert und danach ist nichts wieder geoeffnet worden (nur fuer das Fortsetzen eines Helfers).
  --   v_already_reject: das Spiel laeuft nach einem Fortsetzen schon wieder -- ein zweites Fortsetzen aendert nichts (zuerst Angekommenes gilt).
  v_reopen_ko_follow_id uuid;
  v_reopen_corrected boolean;
  v_already_reject jsonb;
  -- A-25a (@FU-094, R-A25a-1): K.-o.-Kennzeichen aus derselben Quelle wie die Regeln beim Anpfiff.
  v_knockout boolean;
  v_shootout_violation text;
  -- A-34 (Steuer je Feld, brief-A-34.md): Zeile des Feldes dieses Spiels, fuer den ganzen Aufruf gesperrt.
  c_live_states constant text[] := ARRAY['running', 'paused', 'section_break', 'decision_pending', 'shootout'];
  v_fc public.field_control%ROWTYPE;
  v_claim_pending boolean;
  v_claimed_in_call boolean := false;
  v_control_reject jsonb;
  v_epoch_sent integer;
  -- A-25n (R-A25b-1): REOPEN, das eine Nichtantritt-Wertung zuruecknimmt (Spiel wird wieder 'scheduled', nicht laufend).
  v_forfeit_reopen boolean;
  -- Spiel beenden (20261110_009, Review M3): Ergebnis der Turnierleitung in ein angepfiffenes Spiel -- ohne Feldsteuerung.
  v_end_by_lead boolean;
  -- A-35 (Klaerungsliste): Weiche je Ereignis (match_engine.review_route), Entscheidung, Kopie beim Uebernehmen.
  c_review_copy_types constant text[] := ARRAY['GOAL', 'OWN_GOAL', 'YELLOW_CARD', 'YELLOW_RED_CARD', 'RED_CARD',
                                               'TIME_PENALTY', 'FOUL', 'SUBSTITUTION'];
  v_route jsonb;
  v_review_reject jsonb;
  v_copy jsonb;
  v_copy_step jsonb;
  v_copy_seq bigint;
BEGIN
  -- 1. Aufrufer, Eingabe, Client-Format.
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'append_match_events: nicht angemeldet (auth.uid() ist NULL)' USING ERRCODE = '42501';
  END IF;
  IF p_events IS NULL OR jsonb_typeof(p_events) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'append_match_events: p_events muss ein jsonb-Array sein' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_events) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'append_match_events: p_events braucht 1 bis 200 Ereignisse (war: %)', jsonb_array_length(p_events)
      USING ERRCODE = '22023';
  END IF;

  SELECT CASE WHEN jsonb_typeof(c.value) = 'number' THEN c.value::numeric::integer END
    INTO v_min_format
    FROM public.app_config c
   WHERE c.key = 'min_client_format';
  v_min_format := coalesce(v_min_format, 1);
  IF p_client_format IS NULL OR p_client_format < v_min_format THEN
    RETURN jsonb_build_object('error', 'CLIENT_OUTDATED', 'minClientFormat', v_min_format,
                              'serverTime', floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint);
  END IF;

  -- 2./3. Spiel und Akteursklasse (R7). Rechtepruefung VOR der Sperre: wer kein Recht hat, darf
  -- das Spiel auch nicht sperren. Fixrunde 1 (M3, M6): ein nicht existierendes Spiel und ein
  -- soft-geloeschtes Turnier (tournaments.deleted_at) ergeben dieselbe Antwort wie ein fehlendes
  -- Recht -- kein Existenz-Orakel, kein Schreiben in den Papierkorb.
  SELECT m.tournament_id INTO v_tournament_id
    FROM public.matches m
    JOIN public.tournaments t ON t.id = m.tournament_id
   WHERE m.id = p_match_id
     AND t.deleted_at IS NULL;

  IF v_tournament_id IS NOT NULL AND public.has_tournament_permission(v_tournament_id, 'leadMatches') THEN
    v_actor := 'leitung';
  ELSIF v_tournament_id IS NOT NULL AND public.has_tournament_permission(v_tournament_id, 'writeMatchData') THEN
    v_actor := 'helper';
  -- A-35 (I-4, @FU-017, @HE-056, @HE-080): wer hier eingetragen hat und jetzt entzogen, entfernt oder zum Zuschauer gemacht
  -- ist, bekommt seine Eintraege zur Klaerung statt FORBIDDEN_ACTOR (nichts wird angewendet, Antwort ohne Stand).
  ELSIF v_tournament_id IS NOT NULL AND match_engine.rights_change(v_tournament_id, v_uid) IS NOT NULL THEN
    RETURN match_engine.revoked_intake(v_tournament_id, p_match_id, p_events, v_uid, p_device_id);
  ELSE
    SELECT jsonb_agg(jsonb_build_object(
             'id', coalesce(to_jsonb(match_engine.normalize_uuid(e -> 'id')), e -> 'id', 'null'::jsonb),
             'status', 'rejected', 'code', 'FORBIDDEN_ACTOR') ORDER BY ord)
      INTO v_results
      FROM jsonb_array_elements(p_events) WITH ORDINALITY AS x(e, ord);
    RETURN jsonb_build_object('results', v_results, 'state', NULL,
                              'serverTime', floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint);
  END IF;

  -- R12/R3: ein Spiel je Aufruf, Geraete werden je Spiel serialisiert.
  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id FOR UPDATE;
  SELECT * INTO v_tournament FROM public.tournaments WHERE id = v_match.tournament_id;
  IF v_match.id IS NULL OR v_tournament.deleted_at IS NOT NULL THEN
    -- Zwischen Rechtepruefung und Sperre geloescht (sehr selten): nichts schreiben.
    RAISE EXCEPTION 'append_match_events: Spiel % nicht mehr beschreibbar', p_match_id USING ERRCODE = '55000';
  END IF;
  -- A-21a (R-EA-5, Review B3): abgeschlossenes Turnier -> spaete Eintraege aufbewahren (late_entries), nichts anwenden,
  -- keine field_control-Zeile. Steht VOR dem Feld-INSERT (I-5: wer append neu fasst, uebernimmt diesen Block hier).
  IF public.tournament_is_closed(v_match.tournament_id) THEN
    RETURN match_engine.closed_intake(v_match.tournament_id, p_match_id, p_events, v_uid, p_device_id);
  END IF;
  IF v_match.team_a_id IS NULL OR v_match.team_b_id IS NULL THEN
    RAISE EXCEPTION 'append_match_events: Spiel % hat noch keine zwei Teams', p_match_id USING ERRCODE = '22023';
  END IF;

  -- Serverzeit NACH der Sperre: ein wartender Aufruf klemmt nicht hinter einen spaeter
  -- gespeicherten Vorgaenger.
  v_now := clock_timestamp();
  v_now_ms := floor(extract(epoch FROM v_now) * 1000)::bigint;
  v_ctx := jsonb_build_object('matchId', p_match_id::text,
                              'teamAId', v_match.team_a_id::text,
                              'teamBId', v_match.team_b_id::text);

  -- A-34 c0: Zeile des Feldes sperren. Mit Geraete-ID vorher anlegen (frei, Epoche 0), damit zwei gleichzeitige
  -- Erst-Ansprueche auf dasselbe Feld sich an dieser Zeile anstellen (@FU-030: genau ein Geraet steuert). Ohne
  -- Geraete-ID (App vor B-49) entsteht keine Zeile; eine bestehende wird trotzdem gesperrt und geprueft.
  IF p_device_id IS NOT NULL THEN
    INSERT INTO public.field_control (tournament_id, field, epoch)
    VALUES (v_match.tournament_id, v_match.field, 0)
    ON CONFLICT (tournament_id, field) DO NOTHING;
  END IF;
  SELECT * INTO v_fc FROM public.field_control
   WHERE tournament_id = v_match.tournament_id AND field = v_match.field
     FOR UPDATE;

  -- 4. Aktueller Zustand: gespeicherte Engine-Ereignisse, genau wie compute_match_state sie liest
  -- (S1 actor = leitung, S2 at aus client_time), aber im Definer-Kontext (alle Zeilen).
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'from', t.from_status, 'type', t.event_type, 'actor', t.actor, 'to', t.to_status)
           ORDER BY t.from_status, t.event_type), '[]'::jsonb)
    INTO v_transitions
    FROM public.match_transitions t;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id::text,
           'type', e.type,
           'actor', 'leitung',
           'at', floor(extract(epoch FROM coalesce(e.client_time, e.recorded_at)) * 1000)::bigint,
           'section', e.section,
           'clockMs', e.clock_ms,
           'teamId', e.team_id::text,
           'targetId', e.target_event_id::text,
           'payload', e.payload) ORDER BY e.seq), '[]'::jsonb)
    INTO v_stored
    FROM public.match_events e
   WHERE e.match_id = p_match_id
     AND e.event_format IS NOT NULL
     AND e.review_state IS NULL;

  v_last_at := (SELECT (x.e ->> 'at')::bigint FROM jsonb_array_elements(v_stored) WITH ORDINALITY AS x(e, ord)
                ORDER BY x.ord DESC LIMIT 1);
  SELECT coalesce(max(e.seq), 0) INTO v_base_seq FROM public.match_events e WHERE e.match_id = p_match_id;

  v_stored_count := jsonb_array_length(v_stored);

  -- Einmal reduzieren, danach je Ereignis anschliessen (B3a-Review M3).
  v_state := public.match_reduce(v_stored, v_ctx, v_transitions, 'log') -> 'state';

  -- 5. Je Ereignis in Array-Reihenfolge.
  FOR v_raw IN
    SELECT x.e FROM jsonb_array_elements(p_events) WITH ORDINALITY AS x(e, ord) ORDER BY x.ord
  LOOP
    v_raw_type := CASE WHEN jsonb_typeof(v_raw) = 'object' AND jsonb_typeof(v_raw -> 'type') = 'string'
                       THEN v_raw ->> 'type' END;
    -- a. Umschlag (S9/S10).
    v_event := match_engine.envelope(v_raw, v_ctx ->> 'teamAId', v_ctx ->> 'teamBId');
    v_result_id := coalesce(v_event -> 'id',
                            CASE WHEN jsonb_typeof(v_raw) = 'object' THEN v_raw -> 'id' END,
                            'null'::jsonb);

    IF v_cascade THEN
      v_result := jsonb_build_object('id', v_result_id, 'status', 'rejected', 'code', 'DEPENDS_ON_REJECTED');
    ELSIF v_event IS NULL THEN
      v_result := jsonb_build_object('id', v_result_id, 'status', 'rejected', 'code', 'INVALID_PAYLOAD');
    ELSE
      -- b. Idempotenz (R11/K3) gegen die Tabelle.
      SELECT e.match_id, e.seq,
             match_engine.dedupe_key(jsonb_build_object(
               'type', e.type, 'teamId', e.team_id::text, 'targetId', e.target_event_id::text,
               'section', e.section, 'clockMs', e.clock_ms, 'payload', e.payload)) AS content
        INTO v_existing
        FROM public.match_events e
       WHERE e.id = (v_event ->> 'id')::uuid;

      IF FOUND THEN
        IF v_existing.match_id = p_match_id AND v_existing.content = match_engine.dedupe_key(v_event) THEN
          v_result := jsonb_build_object('id', v_event -> 'id', 'status', 'duplicate', 'seq', v_existing.seq);
        ELSE
          v_result := jsonb_build_object('id', v_event -> 'id', 'status', 'rejected', 'code', 'ID_CONFLICT');
        END IF;
        -- A-35: ein schon zur Klaerung gelegter Eintrag bleibt beim Wiederholen „zu klaeren“ (nie duplicate = angenommen).
        IF v_result ->> 'status' = 'duplicate' THEN
          v_result := coalesce(match_engine.review_repeat(v_event), v_result);
        END IF;
      ELSE
        -- c. Zeit (R2, S11).
        v_at_server := greatest(coalesce(v_last_at, 0), least((v_event -> 'at')::numeric, v_now_ms))::bigint;
        v_at_eval := floor(extract(epoch FROM to_timestamp(v_at_server / 1000.0)) * 1000)::bigint;
        v_event := v_event || jsonb_build_object('at', v_at_eval, 'actor', v_actor);

        -- c3. A-34 Steuer je Feld (@FU-026, @FU-030, @SL-018, @SL-046, @FU-081): an einem laufenden Spiel und fuer
        -- Anpfiff/Wiedereroeffnen nimmt der Server nur Eintraege des steuernden Geraets an (Konto bzw. Geraetesitzung
        -- UND Geraete-ID). An nicht laufenden Spielen sonst keine Steuer (Auflage Bauplan § 20: Direkteintrag,
        -- Korrektur, Absetzen, Nachtrag). Reine Serverpruefung (kein TS-Zwilling), vor den Fristen c2 und der
        -- Rechenfunktion, nach der Idempotenz (ein Duplikat bleibt ein Duplikat).
        v_control_reject := NULL;
        v_claim_pending := false;
        -- A-25n (R-A25b-1, @W2A-026): das Zuruecknehmen einer Wertung startet kein Spiel (Ziel 'scheduled') -- es
        -- braucht keine Steuer, wie Direkteintrag und Korrektur an nicht laufenden Spielen (Auflage Bauplan § 20).
        v_forfeit_reopen := coalesce(v_event ->> 'type' = 'REOPEN' AND v_state ->> 'status' = 'finished'
                                     AND v_state -> 'overrides' -> -1 ->> 'kind' = 'forfeit', false);
        -- Spiel beenden (20261110_009, @FU-112, @FU-115, Review M3): die Turnierleitung beendet ein angepfiffenes Spiel mit
        -- ihrem Ergebnis auch, wenn ein anderes Geraet das Feld steuert -- VOR dem ganzen c3-Block: keine Ablehnung, kein
        -- Anspruch auf ein freies Feld, keine Epochen-Pruefung (der Halter bleibt). Nicht im Strafstossschiessen (@FU-118:
        -- dort gilt c3, die Rechenfunktion lehnt ohnehin ab); Helfer pruefen c3 und die Rechenfunktion (@FU-113).
        v_end_by_lead := coalesce(v_actor = 'leitung' AND v_event ->> 'type' = 'RESULT_ENTRY'
                                  AND v_state ->> 'status' IN ('running', 'paused', 'section_break', 'decision_pending'), false);
        IF NOT v_end_by_lead
           AND (v_state ->> 'status' = ANY (c_live_states)
                OR (v_event ->> 'type' IN ('MATCH_START', 'REOPEN') AND NOT v_forfeit_reopen)) THEN
          IF v_fc.holder_user_id IS NULL THEN
            -- Feld frei: mit Geraete-ID wird der Aufrufer Halter, sobald das Ereignis angenommen ist (f2);
            -- ohne Geraete-ID bleibt es frei und ungeprueft (brief-A-34 L7).
            v_claim_pending := p_device_id IS NOT NULL;
          ELSIF v_fc.holder_user_id = v_uid AND v_fc.holder_device_id = p_device_id THEN
            -- Halter: ein Eintrag aus einer frueheren Steuer-Epoche desselben Geraets zaehlt nicht. null = unbekannt
            -- (zaehlt); nach einem Anspruch in diesem Aufruf gehoeren die folgenden Ereignisse schon dazu.
            v_epoch_sent := (v_event ->> 'controlEpoch')::integer;
            IF NOT v_claimed_in_call AND v_epoch_sent IS NOT NULL AND v_epoch_sent <> v_fc.epoch THEN
              v_control_reject := jsonb_build_object('id', v_event -> 'id', 'status', 'rejected', 'code', 'NOT_CONTROLLER',
                'detail', jsonb_build_object('reason', 'STALE_EPOCH')
                          || public.field_control_info(v_match.tournament_id, v_match.field, p_device_id));
            END IF;
          ELSE
            v_control_reject := jsonb_build_object('id', v_event -> 'id', 'status', 'rejected', 'code', 'NOT_CONTROLLER',
              'detail', jsonb_build_object('reason', 'OTHER_DEVICE')
                        || public.field_control_info(v_match.tournament_id, v_match.field, p_device_id));
          END IF;
        END IF;

        -- c2. ZA-3 Fixrunde 1 (W1, @SL-147): `at` ist nur nach oben geklemmt -- ein zurueckdatiertes `at`
        -- hielte die Fristen sonst kuenstlich offen. Gemessen wird zusaetzlich die Serverzeit seit dem
        -- Eintreffen des Abpfiffs (Helfer-REOPEN) bzw. des Anpfiffs (RETRACT des Anpfiffs), mit Spielraum
        -- fuer das Nachsenden ohne Netz. Die Rechenfunktion kennt keine Serverzeit; die Pruefung gilt nur hier.
        v_server_reject := NULL;
        v_reopen_late_ms := NULL;
        v_reopen_follow_id := NULL;  -- 20261204_001 NEU
        v_reopen_ko_follow_id := NULL;  -- 20261213_001 NEU
        v_reopen_corrected := false;  -- 20261213_001 NEU
        v_already_reject := NULL;  -- 20261213_001 NEU
        IF v_event ->> 'type' = 'REOPEN' AND v_actor = 'helper' THEN
          SELECT max(e.recorded_at) INTO v_server_mark FROM public.match_events e
           WHERE e.match_id = p_match_id AND e.event_format IS NOT NULL AND e.review_state IS NULL AND e.type = 'MATCH_END';
          IF v_server_mark IS NOT NULL
             AND v_now_ms - floor(extract(epoch FROM v_server_mark) * 1000)::bigint > c_continue_window_ms + c_server_clock_tolerance_ms THEN
            v_server_reject := jsonb_build_object('id', v_event -> 'id', 'status', 'rejected', 'code', 'FORBIDDEN_ACTOR',
                                                  'detail', '{"reason": "CONTINUE_WINDOW_EXPIRED"}'::jsonb);
          END IF;
          -- 20261118_009 (@SL-147, Daniel 30.10.): Massgeblich sind zwei Zeitpunkte an der Uhr der Datenbank -- das Eintreffen
          -- des Abpfiffs (recorded_at des juengsten MATCH_END, wie oben) und das Eintreffen dieser Meldung (v_now, nach der
          -- Sperre). Ueber 2 Minuten (c_continue_window_ms), aber im Nachsende-Spielraum: nicht ablehnen, sondern unten (nach
          -- der Rechenfunktion) in die Klaerungsliste legen. Die Geraetezeit (`at`) zaehlt hier nie: sie kann zurueckgestellt sein.
          IF v_server_reject IS NULL AND v_server_mark IS NOT NULL
             AND v_now_ms - floor(extract(epoch FROM v_server_mark) * 1000)::bigint > c_continue_window_ms THEN
            v_reopen_late_ms := v_now_ms - floor(extract(epoch FROM v_server_mark) * 1000)::bigint;
          END IF;
          -- 20261212_001 NEU (@SL-279): nach einem Golden Goal gibt es kein MATCH_END; die Eintreffzeit des Tors ersetzt die des Abpfiffs, die Fristen
          -- sind dieselben wie nach einem Abpfiff (@SL-147: bis 2 Minuten angenommen, danach Klaerungsliste, ab 12 Minuten abgelehnt).
          -- Steht das Tor noch nicht in der Tabelle (gleicher Aufruf), gibt es keine Marke und keine Serverpruefung (die Rechenfunktion prueft die Tippzeit).
          IF v_state ->> 'baseDecidedBy' = 'goldenGoal' THEN
            v_server_reject := NULL;
            v_reopen_late_ms := NULL;
            SELECT g ->> 'id' INTO v_gg_goal_id FROM jsonb_array_elements(coalesce(v_state -> 'goals', '[]'::jsonb)) WITH ORDINALITY AS x(g, ord)
              WHERE NOT (coalesce(v_state -> 'retracted', '[]'::jsonb) ? (g ->> 'id')) ORDER BY ord DESC LIMIT 1;
            SELECT e.recorded_at INTO v_server_mark FROM public.match_events e
             WHERE e.match_id = p_match_id AND e.id::text = v_gg_goal_id;
            IF v_server_mark IS NOT NULL
               AND v_now_ms - floor(extract(epoch FROM v_server_mark) * 1000)::bigint > c_continue_window_ms + c_server_clock_tolerance_ms THEN
              v_server_reject := jsonb_build_object('id', v_event -> 'id', 'status', 'rejected', 'code', 'FORBIDDEN_ACTOR',
                                                    'detail', '{"reason": "CONTINUE_WINDOW_EXPIRED"}'::jsonb);
            END IF;
            IF v_server_reject IS NULL AND v_server_mark IS NOT NULL
               AND v_now_ms - floor(extract(epoch FROM v_server_mark) * 1000)::bigint > c_continue_window_ms THEN
              v_reopen_late_ms := v_now_ms - floor(extract(epoch FROM v_server_mark) * 1000)::bigint;
            END IF;
          END IF;
        ELSIF v_event ->> 'type' = 'RETRACT'
              AND v_state -> 'accepted' -> (v_event ->> 'targetId') ->> 'type' = 'MATCH_START' THEN
          SELECT max(e.recorded_at) INTO v_server_mark FROM public.match_events e
           WHERE e.match_id = p_match_id AND e.event_format IS NOT NULL AND e.review_state IS NULL AND e.type = 'MATCH_START';
          IF v_server_mark IS NOT NULL
             AND v_now_ms - floor(extract(epoch FROM v_server_mark) * 1000)::bigint > c_match_start_undo_ms + c_server_clock_tolerance_ms THEN
            v_server_reject := jsonb_build_object('id', v_event -> 'id', 'status', 'rejected', 'code', 'INVALID_PAYLOAD');
          END IF;
        END IF;

        -- 20261204_001 NEU (@ZM-180 Z. 3, @FU-133, @SL-146, @SL-258, @SL-263, C-REOPEN-NACH-FOLGESPIEL): ein Fortsetzen (Helfer UND
        -- Turnierleitung) oeffnet das beendete Spiel nicht mehr, wenn auf demselben Feld ein anderes Spiel NACH diesem Spiel
        -- angepfiffen wurde (matches.actual_start, setzt nur der Server beim angenommenen Anpfiff; das spaetere Spiel laeuft,
        -- ist pausiert (auch Abschnittspause, Entscheidung, Strafstossschiessen: der Zwischenspeicher fuehrt sie als 'paused')
        -- oder schon beendet). Ein FRUEHER angepfiffenes Spiel (haengend: Uhr angehalten, Abpfiff vergessen) sperrt NICHT (Regel D,
        -- @SL-263). Wertung und Direkteintrag setzen actual_start nicht und sperren deshalb nie; ein zurueckgenommener Anpfiff und
        -- das Zuruecksetzen setzen es auf NULL; ausgefallene Spiele zaehlen nie. Rueckfall bei unbekanntem Anpfiff (dieses ODER das
        -- andere Spiel ohne actual_start, z. B. Direkteintrag, Altdaten): nur ein laufendes oder pausiertes anderes Spiel sperrt
        -- (sicher: Klaerungsliste statt falschem Oeffnen); sind beide Anpfiffe bekannt, zaehlt allein der Vergleich. Gemeldet wird
        -- das ERSTE nach diesem Spiel angepfiffene Spiel (aufsteigend nach actual_start). Das Zuruecknehmen einer
        -- Nichtantritt-Wertung (v_forfeit_reopen, Spiel wird 'scheduled') bleibt unberuehrt. Das Feld ist seit c0 gesperrt
        -- (field_control FOR UPDATE): ein gleichzeitiger Anpfiff des Folgespiels stellt sich an derselben Zeile an.
        -- Grenze (Review 2, R2-1): actual_start ist die ANKUNFTSZEIT des Anpfiffs am Server, nicht die Spielzeit. Kommen Anpfiffe
        -- verschiedener Spiele nach einem Netzausfall in anderer Reihenfolge an (der Ausgang sendet je Spiel eine eigene Warte-
        -- schlange), kann ein rechtzeitiges Fortsetzen faelschlich in der Klaerung landen (sicher: nichts geht verloren) oder ein
        -- beendetes Folgespiel nicht sperren (nur F3). Steht der Anpfiff dieses Spiels im selben Aufruf wie das Fortsetzen, ist
        -- v_match.actual_start hier noch NULL: dann zaehlt nur „laeuft oder pausiert“.
        IF v_event ->> 'type' = 'REOPEN' AND NOT v_forfeit_reopen THEN
          SELECT m2.id INTO v_reopen_follow_id
            FROM public.matches m2
           WHERE m2.tournament_id = v_match.tournament_id AND m2.field = v_match.field AND m2.id <> v_match.id
             AND m2.match_status IS DISTINCT FROM 'skipped'
             AND (   (m2.actual_start IS NOT NULL AND v_match.actual_start IS NOT NULL
                      AND m2.actual_start > v_match.actual_start)
                  OR (m2.match_status IN ('running', 'paused')
                      AND (m2.actual_start IS NULL OR v_match.actual_start IS NULL)))
           ORDER BY m2.actual_start ASC NULLS LAST, m2.id
           LIMIT 1;
        END IF;

        -- 20261213_001 NEU (@SL-267 Z. 1/2): zwei Geraete setzen dasselbe Spiel fort -- es gilt, was zuerst bei der Datenbank ankommt. Laeuft das Spiel nach einem
        -- Fortsetzen schon wieder (Status laeuft/pausiert/Abschnittspause/Entscheidung/Strafstossschiessen, mindestens ein Fortsetzen im Log), aendert ein weiteres
        -- Fortsetzen nichts: abgelehnt mit INVALID_TRANSITION und Grund ALREADY_CONTINUED (die App zeigt „schon fortgesetzt“, Teil B). Die Antwort ersetzt die der
        -- Feldsteuerung (c3): wer zu spaet kommt, erfaehrt „schon fortgesetzt“ statt „anderes Geraet steuert“; es wird nichts geschrieben und kein Feld beansprucht.
        IF v_event ->> 'type' = 'REOPEN' AND NOT v_forfeit_reopen AND v_state ->> 'status' = ANY (c_live_states)
           AND EXISTS (SELECT 1 FROM public.match_events e
                        WHERE e.match_id = p_match_id AND e.event_format IS NOT NULL AND e.review_state IS NULL AND e.type = 'REOPEN') THEN
          v_already_reject := jsonb_build_object('id', v_event -> 'id', 'status', 'rejected', 'code', 'INVALID_TRANSITION',
                                                 'detail', '{"reason": "ALREADY_CONTINUED"}'::jsonb);
          v_control_reject := NULL;
          v_claim_pending := false;
          v_server_reject := v_already_reject;
        END IF;

        -- 20261213_001 NEU (@SL-266, @AP-015 Z. 12): ist das Folgespiel dieses K.-o.-Spiels (ein Spiel, dessen Herkunft origin_a/origin_b `matchResult` mit dieser
        -- Spiel-ID ist) auf irgendeinem Feld schon angepfiffen, oeffnet das Fortsetzen (Helfer UND Turnierleitung) das beendete Spiel nicht. Angepfiffen heisst
        -- wie bei der Folgespiel-Regel desselben Felds (20261204_001): actual_start gesetzt, oder (Rueckfall bei unbekanntem Anpfiff) laeuft/pausiert; Wertung und
        -- Direkteintrag setzen actual_start nicht und sperren deshalb nie (ein ausgefallenes Spiel wurde nie angepfiffen). Gemeldet wird das ERSTE angepfiffene Folgespiel.
        -- Ein Gruppenspiel (kein Spiel verweist auf sein Ergebnis) und ein noch nicht angepfiffenes Folgespiel sperren nicht (@SL-266 Z. 3, 5, 6). Das Zuruecknehmen
        -- einer Nichtantritt-Wertung (v_forfeit_reopen) bleibt unberuehrt. „Korrigieren“ bleibt moeglich (andere Ereignisart, nicht hier geweicht).
        IF v_event ->> 'type' = 'REOPEN' AND NOT v_forfeit_reopen THEN
          SELECT m3.id INTO v_reopen_ko_follow_id
            FROM public.matches m3
           WHERE m3.tournament_id = v_match.tournament_id AND m3.id <> v_match.id
             AND (m3.actual_start IS NOT NULL OR m3.match_status IN ('running', 'paused'))
             AND ((m3.origin_a ->> 'kind' = 'matchResult' AND m3.origin_a ->> 'matchId' = v_match.id::text)
                  OR (m3.origin_b ->> 'kind' = 'matchResult' AND m3.origin_b ->> 'matchId' = v_match.id::text))
           ORDER BY m3.actual_start ASC NULLS LAST, m3.id
           LIMIT 1;
        END IF;

        -- 20261213_001 NEU (@SL-267 Z. 3, Frage 4 Weg a, Entscheidung Product Owner 09.12.: „die Korrektur hat Vorrang“): hat die Turnierleitung das Ergebnis nach dem
        -- Ende korrigiert (die juengste Ueberschreibung ist eine Korrektur UND sie steht im Log nach dem juengsten Fortsetzen, falls es eines gab), bleibt das Spiel
        -- beendet mit dem korrigierten Ergebnis; das Fortsetzen eines Helfers kommt in die Klaerungsliste. Die Turnierleitung selbst oeffnet weiter ohne Frist
        -- (Wieder oeffnen ist ihre bewusste Entscheidung, @FU-071). Kommt das Fortsetzen zuerst und die Korrektur danach (@SL-267 Z. 4), ist das NICHT Teil dieser Datei.
        IF v_event ->> 'type' = 'REOPEN' AND v_actor = 'helper' AND NOT v_forfeit_reopen
           AND v_state -> 'overrides' -> -1 ->> 'kind' = 'correction' THEN
          v_reopen_corrected := coalesce((
            SELECT c.seq > coalesce((SELECT max(r.seq) FROM public.match_events r
                                      WHERE r.match_id = p_match_id AND r.event_format IS NOT NULL AND r.review_state IS NULL AND r.type = 'REOPEN'), 0)
              FROM public.match_events c
             WHERE c.id = (v_state -> 'overrides' -> -1 ->> 'id')::uuid AND c.match_id = p_match_id), false);
        END IF;

        -- A-35 (Klaerungsliste): Entscheidungen der Turnierleitung brauchen keine Feldsteuerung (wie das Beenden im
        -- Spielplan), nur einen offenen Klaerungseintrag dieses Spiels (@FU-038, @FU-095). Eintraege eines Geraets, das das
        -- Steuer verloren hat, gehen zur Klaerung (@FU-036, @FU-038) -- eindeutig vor der Uebernahme gemacht (@FU-037)
        -- am Steuer vorbei in die Rechenfunktion. Geraetezeit = gesendetes `at` (nicht die geklemmte Serverzeit).
        v_route := NULL;
        v_review_reject := NULL;
        v_copy := NULL;
        IF v_actor = 'leitung' AND v_event ->> 'type' IN ('REVIEW_ACCEPT', 'REVIEW_DISCARD') THEN
          v_control_reject := NULL;
          v_claim_pending := false;
          v_review_reject := match_engine.review_target_check(p_match_id, v_event);
        ELSIF NOT v_end_by_lead THEN
          v_route := match_engine.review_route(v_match, v_fc.epoch, v_event, (v_raw ->> 'at')::numeric::bigint, v_uid,
                                               p_device_id, v_actor, v_state ->> 'status');
          IF v_route ->> 'route' = 'auto' THEN
            v_control_reject := NULL;
            v_claim_pending := false;
          END IF;
        END IF;
        -- 20261213_001 NEU (@SL-267 Z. 2): ein zweites Fortsetzen ist „schon fortgesetzt“, auch wenn das Geraet das Steuer inzwischen verloren hat (nicht CONTROL_LOST).
        IF v_already_reject IS NOT NULL THEN
          v_route := NULL;
        END IF;
        IF v_review_reject IS NOT NULL THEN
          v_result := v_review_reject || jsonb_build_object('id', v_event -> 'id');
        ELSIF v_route ->> 'route' = 'review' THEN
          v_result := match_engine.review_store(v_match, v_event || jsonb_build_object('at', (v_raw ->> 'at')::numeric::bigint),
                                                v_uid, p_device_id, v_route ->> 'reason', v_route -> 'detail', v_base_seq);
        ELSE
        IF v_control_reject IS NOT NULL THEN
          v_result := v_control_reject;
        ELSIF v_server_reject IS NOT NULL THEN
          v_result := v_server_reject;
        ELSE
        -- d. Regeln setzt der Server (R4/R4b).
        IF v_event ->> 'type' = 'MATCH_START' THEN
          v_event := jsonb_set(v_event, '{payload,rules}', match_engine.server_rules(
            v_match.duration_minutes, v_match.phase, v_tournament.group_phase_duration,
            v_tournament.final_round_duration, v_tournament.config, v_tournament.finals_config,
            v_match.final_type));
        END IF;

        -- e. Rechenfunktion.
        v_phase_before := v_state ->> 'phase';
        v_step := public.match_continue(v_state, jsonb_build_array(v_event), v_ctx, v_transitions, 'log');
        v_result := v_step -> 'results' -> 0;

        -- e2. A-25a (@FU-094, R-A25a-1): ein Direkteintrag in ein K.-o.-Spiel braucht bei Gleichstand ein
        -- Strafstossergebnis, ein Gruppenspiel darf keins haben. Die Rechenfunktion prueft nur die Form
        -- (sie kennt ohne Anpfiff keine Regeln); die Regel gilt hier, NACH ihr (Rechte-, Feld- und
        -- Zustandspruefungen haben Vorrang) und VOR dem Speichern. Die Payload bleibt unveraendert
        -- (dedupe_key). Zwilling: src/core/match/resultEntryShootout.ts (Geraet vor dem Senden).
        IF v_result ->> 'status' = 'accepted' AND v_event ->> 'type' = 'RESULT_ENTRY' THEN
          v_knockout := coalesce((match_engine.server_rules(
            v_match.duration_minutes, v_match.phase, v_tournament.group_phase_duration,
            v_tournament.final_round_duration, v_tournament.config, v_tournament.finals_config,
            v_match.final_type) ->> 'knockout')::boolean, false);
          v_shootout_violation := CASE
            WHEN NOT v_knockout AND (v_event -> 'payload') ? 'shootout' THEN 'SHOOTOUT_NOT_ALLOWED'
            -- A-25n (R-A25b-2): eine Nichtantritt-Wertung braucht kein Strafstossergebnis (beide fehlen im K.-o.: 0:0).
            WHEN v_knockout AND NOT ((v_event -> 'payload') ? 'shootout') AND NOT ((v_event -> 'payload') ? 'forfeit')
                 AND (v_event -> 'payload' -> 'scores' -> (v_ctx ->> 'teamAId'))
                     = (v_event -> 'payload' -> 'scores' -> (v_ctx ->> 'teamBId')) THEN 'SHOOTOUT_REQUIRED'
          END;
          IF v_shootout_violation IS NOT NULL THEN
            v_result := jsonb_build_object('id', v_event -> 'id', 'status', 'rejected', 'code', 'INVALID_PAYLOAD',
                                           'detail', jsonb_build_object('reason', v_shootout_violation));
          END IF;
        END IF;

        -- A-35 (@FU-095): „Uebernehmen“ wirkt ueber die Kopie des Klaerungseintrags (gleicher Typ, targetId = Eintrag, Akteur
        -- leitung). Gilt die Kopie nicht (z. B. beendetes K.-o.-Spiel), wird die Entscheidung mit deren Grund abgelehnt.
        IF v_result ->> 'status' = 'accepted' AND v_event ->> 'type' = 'REVIEW_ACCEPT' THEN
          v_copy := match_engine.review_copy(v_event, v_at_eval);
          v_copy_step := public.match_continue(v_step -> 'state', jsonb_build_array(v_copy), v_ctx, v_transitions, 'log');
          IF v_copy_step -> 'results' -> 0 ->> 'status' IS DISTINCT FROM 'accepted' THEN
            v_result := (v_copy_step -> 'results' -> 0) || jsonb_build_object('id', v_event -> 'id');
            v_copy := NULL;
          END IF;
        END IF;
        -- A-35: lehnt die Rechenfunktion einen eindeutig vor der Uebernahme gemachten Eintrag ab (@FU-037, z. B. Spiel
        -- inzwischen beendet) oder einen Spielstand-/Karten-/Straf-/Foul-/Wechsel-Eintrag nach dem Ende (@FU-116 Z. 2),
        -- geht er zur Klaerung statt verloren.
        IF v_result ->> 'status' = 'rejected' AND v_route ->> 'route' = 'auto' THEN
          -- @FU-130 (Daniel 23.10.): nach dem Abpfiff angekommen -> AFTER_END (zaehlt erst nach „Uebernehmen“).
          v_result := match_engine.review_store(v_match, v_event || jsonb_build_object('at', (v_raw ->> 'at')::numeric::bigint),
                                                v_uid, p_device_id,
                                                CASE WHEN v_result ->> 'code' = 'MATCH_FINISHED' THEN 'AFTER_END' ELSE 'CONTROL_LOST' END,
                                                (v_route -> 'detail') || jsonb_build_object('rejected', v_result ->> 'code'),
                                                v_base_seq);
        ELSIF v_result ->> 'status' = 'rejected' AND v_result ->> 'code' = 'MATCH_FINISHED'
              AND v_event ->> 'type' = ANY (c_review_copy_types) THEN
          v_result := match_engine.review_store(v_match, v_event || jsonb_build_object('at', (v_raw ->> 'at')::numeric::bigint),
                                                v_uid, p_device_id, 'AFTER_END', '{}'::jsonb, v_base_seq);
        END IF;
        -- 20261118_009 (@SL-147 Z. 2, @ZM-180): ein „Spiel fortsetzen“ des Helfers, das die Rechenfunktion angenommen haette
        -- (Ende durch Ablauf, einmal, Frist nach Geraetezeit), aber spaeter als 2 Minuten nach dem Abpfiff eingetroffen ist,
        -- oeffnet das beendete Spiel nicht mehr: es liegt zur Klaerung (Grund AFTER_END wie andere spaete Eintraege), nichts
        -- wird angewendet, Stand und Zwischenspeicher bleiben „beendet“. Eine Ablehnung der Rechenfunktion bleibt Ablehnung.
        IF v_result ->> 'status' = 'accepted' AND v_reopen_late_ms IS NOT NULL THEN
          v_result := match_engine.review_store(v_match, v_event || jsonb_build_object('at', (v_raw ->> 'at')::numeric::bigint),
                                                v_uid, p_device_id, 'AFTER_END',
                                                jsonb_build_object('why', 'CONTINUE_LATE', 'arrivedAfterMs', v_reopen_late_ms),
                                                v_base_seq);
        END IF;
        -- 20261204_001 NEU (@ZM-180 Z. 3): ein Fortsetzen, das die Rechenfunktion angenommen haette, aber dem Folgespiel desselben
        -- Felds im Weg steht (v_reopen_follow_id, oben), wird nicht angewendet, sondern zur Klaerung gelegt (Grund AFTER_END,
        -- why FOLLOW_MATCH_STARTED); Stand und Zwischenspeicher bleiben „beendet“. Hat der Zweig 009 das Fortsetzen schon zur
        -- Klaerung gelegt (zu spaet), ist der Status nicht mehr 'accepted' und dieser Zweig greift nicht (why bleibt CONTINUE_LATE).
        IF v_result ->> 'status' = 'accepted' AND v_reopen_follow_id IS NOT NULL THEN
          v_result := match_engine.review_store(v_match, v_event || jsonb_build_object('at', (v_raw ->> 'at')::numeric::bigint),
                                                v_uid, p_device_id, 'AFTER_END',
                                                jsonb_build_object('why', 'FOLLOW_MATCH_STARTED', 'followMatchId', v_reopen_follow_id),
                                                v_base_seq);
        END IF;
        -- 20261213_001 NEU (@SL-267 Z. 3, Weg a): ein Fortsetzen nach einer Korrektur der Turnierleitung (v_reopen_corrected, oben) wird nicht angewendet, sondern zur
        -- Klaerung gelegt (Grund AFTER_END, why CORRECTED_AFTER_END, correctionId = die Korrektur); Stand, Spielzeile und Zwischenspeicher bleiben „beendet“ mit dem
        -- korrigierten Ergebnis. Ist das Fortsetzen schon zur Klaerung gelegt (zu spaet, Folgespiel desselben Felds), ist der Status nicht mehr 'accepted' und es bleibt dabei.
        IF v_result ->> 'status' = 'accepted' AND v_reopen_corrected THEN
          v_result := match_engine.review_store(v_match, v_event || jsonb_build_object('at', (v_raw ->> 'at')::numeric::bigint),
                                                v_uid, p_device_id, 'AFTER_END',
                                                jsonb_build_object('why', 'CORRECTED_AFTER_END',
                                                                   'correctionId', v_state -> 'overrides' -> -1 -> 'id'),
                                                v_base_seq);
        END IF;
        -- 20261213_001 NEU (@SL-266, @AP-015 Z. 12): ein Fortsetzen, das dem schon angepfiffenen K.-o.-Folgespiel (v_reopen_ko_follow_id, oben) im Weg steht, wird nicht
        -- angewendet, sondern zur Klaerung gelegt (Grund AFTER_END, why FOLLOW_UP_STARTED, followMatchId und followField = das Folgespiel und sein Feld); das Spiel bleibt beendet.
        IF v_result ->> 'status' = 'accepted' AND v_reopen_ko_follow_id IS NOT NULL THEN
          v_result := match_engine.review_store(v_match, v_event || jsonb_build_object('at', (v_raw ->> 'at')::numeric::bigint),
                                                v_uid, p_device_id, 'AFTER_END',
                                                jsonb_build_object('why', 'FOLLOW_UP_STARTED', 'followMatchId', v_reopen_ko_follow_id,
                                                                   'followField', (SELECT m4.field FROM public.matches m4 WHERE m4.id = v_reopen_ko_follow_id)),
                                                v_base_seq);
        END IF;

        IF v_result ->> 'status' = 'accepted' THEN
          -- f2. A-34: freies Feld -> dieses Geraet steuert ab jetzt (Epoche +1). Die Zeile ist seit c0 gesperrt.
          IF v_claim_pending THEN
            UPDATE public.field_control fc
               SET epoch = fc.epoch + 1, holder_user_id = v_uid, holder_device_id = p_device_id,
                   holder_device_label = NULL, claimed_at = v_now
             WHERE fc.tournament_id = v_match.tournament_id AND fc.field = v_match.field
               AND fc.holder_user_id IS NULL
            RETURNING * INTO v_fc;
            v_claimed_in_call := true;
          END IF;
          -- Ruling S15/M1: hoechstens 2000 gespeicherte Engine-Ereignisse je Spiel -- danach bricht
          -- der ganze Aufruf ab (nichts gespeichert), statt das Spiel ueber statement_timeout zu treiben.
          IF v_stored_count >= 2000 THEN
            RAISE EXCEPTION 'append_match_events: Spiel % hat bereits % gespeicherte Ereignisse (Obergrenze 2000)',
              p_match_id, v_stored_count USING ERRCODE = '54000';
          END IF;
          v_stored_count := v_stored_count + 1;
          v_state := v_step -> 'state';
          -- f. Speichern (R14, R16).
          INSERT INTO public.match_events (
            id, match_id, type, team_id, player_id, timestamp_seconds, period, payload,
            score_home, score_away, event_format, recorded_at, client_time, clock_ms, section,
            target_event_id, base_seq, control_epoch)
          VALUES (
            (v_event ->> 'id')::uuid, p_match_id, v_event ->> 'type', (v_event ->> 'teamId')::uuid, NULL,
            coalesce((v_event ->> 'clockMs')::numeric, 0) / 1000.0,
            CASE v_phase_before WHEN 'overtime' THEN 'overtime' WHEN 'shootout' THEN 'penalty' ELSE 'regular' END,
            v_event -> 'payload',
            match_engine.effective_score(v_state, v_ctx ->> 'teamAId')::integer,
            match_engine.effective_score(v_state, v_ctx ->> 'teamBId')::integer,
            1, v_now, to_timestamp(v_at_server / 1000.0),
            (v_event ->> 'clockMs')::integer, (v_event ->> 'section')::smallint,
            (v_event ->> 'targetId')::uuid, v_base_seq, (v_event ->> 'controlEpoch')::integer)
          RETURNING seq INTO v_seq;

          INSERT INTO public.match_event_authors (event_id, tournament_id, user_id, device_id, base_state)
          VALUES ((v_event ->> 'id')::uuid, v_match.tournament_id, v_uid, p_device_id,
                  nullif(v_event -> 'baseState', 'null'::jsonb));

          v_last_at := v_at_eval;
          -- A-35 (@FU-095): zur Entscheidung „Uebernehmen“ die Kopie direkt dahinter (zaehlt; Urheber = wer den Eintrag gemacht
          -- hat, die Entscheidung traegt die Turnierleitung).
          IF v_copy IS NOT NULL THEN
            IF v_stored_count >= 2000 THEN
              RAISE EXCEPTION 'append_match_events: Spiel % hat bereits % gespeicherte Ereignisse (Obergrenze 2000)',
                p_match_id, v_stored_count USING ERRCODE = '54000';
            END IF;
            v_stored_count := v_stored_count + 1;
            v_state := v_copy_step -> 'state';
            INSERT INTO public.match_events (
              id, match_id, type, team_id, player_id, timestamp_seconds, period, payload,
              score_home, score_away, event_format, recorded_at, client_time, clock_ms, section,
              target_event_id, base_seq, control_epoch)
            VALUES (
              (v_copy ->> 'id')::uuid, p_match_id, v_copy ->> 'type', (v_copy ->> 'teamId')::uuid, NULL,
              coalesce((v_copy ->> 'clockMs')::numeric, 0) / 1000.0,
              CASE v_phase_before WHEN 'overtime' THEN 'overtime' WHEN 'shootout' THEN 'penalty' ELSE 'regular' END,
              v_copy -> 'payload',
              match_engine.effective_score(v_state, v_ctx ->> 'teamAId')::integer,
              match_engine.effective_score(v_state, v_ctx ->> 'teamBId')::integer,
              1, v_now, to_timestamp(v_at_server / 1000.0),
              (v_copy ->> 'clockMs')::integer, (v_copy ->> 'section')::smallint,
              (v_copy ->> 'targetId')::uuid, v_base_seq, NULL)
            RETURNING seq INTO v_copy_seq;
            INSERT INTO public.match_event_authors (event_id, tournament_id, user_id, device_id, base_state)
            SELECT (v_copy ->> 'id')::uuid, v_match.tournament_id, a.user_id, a.device_id, NULL
              FROM public.match_event_authors a
             WHERE a.event_id = (v_copy ->> 'targetId')::uuid;
            v_accepted := v_accepted + 1;
            v_result := v_result || jsonb_build_object('appliedId', v_copy -> 'id', 'appliedSeq', v_copy_seq);
          END IF;
          -- A-35 (@FU-037): eindeutig vor der Uebernahme gemacht -> zaehlt, die Turnierleitung sieht den Hinweis
          -- „nachtraeglich eingefuegt“ (match_reviews kind notice).
          IF v_route ->> 'route' = 'auto' THEN
            INSERT INTO public.match_reviews (event_id, tournament_id, match_id, field, kind, reason, user_id, device_id, detail,
                                              created_at)
            VALUES ((v_event ->> 'id')::uuid, v_match.tournament_id, p_match_id, v_match.field, 'notice', 'CONTROL_LOST',
                    v_uid, p_device_id, (v_route -> 'detail') || jsonb_build_object('deviceAt', (v_raw ->> 'at')::numeric::bigint),
                    clock_timestamp());
          END IF;
          v_accepted := v_accepted + 1;
          v_started_now := v_started_now OR v_event ->> 'type' = 'MATCH_START';
          v_result := v_result || jsonb_build_object('seq', v_seq);
        ELSIF v_result ->> 'status' = 'noop' THEN
          -- g. noop wird nie gespeichert (K7).
          v_state := v_step -> 'state';
        END IF;
        END IF;  -- c2 (Serveruhr)
        END IF;  -- A-35 (Klaerung)
      END IF;
    END IF;

    v_results := v_results || jsonb_build_array(v_result);
    -- R12: abgelehnter zustandsaendernder Schritt -> Rest des Stapels DEPENDS_ON_REJECTED.
    IF v_result ->> 'status' = 'rejected' AND v_raw_type = ANY (c_cascade_types) THEN
      v_cascade := true;
    END IF;
  END LOOP;

  -- 6. Zwischenspeicher einmal je Aufruf (R15).
  IF v_accepted > 0 THEN
    v_cache := match_engine.cache_columns(v_state, v_ctx);
    UPDATE public.matches m SET
      score_a = (v_cache ->> 'score_a')::numeric::integer,
      score_b = (v_cache ->> 'score_b')::numeric::integer,
      overtime_score_a = (v_cache ->> 'overtime_score_a')::numeric::integer,
      overtime_score_b = (v_cache ->> 'overtime_score_b')::numeric::integer,
      penalty_score_a = (v_cache ->> 'penalty_score_a')::numeric::integer,
      penalty_score_b = (v_cache ->> 'penalty_score_b')::numeric::integer,
      match_status = v_cache ->> 'match_status',
      decided_by = v_cache ->> 'decided_by',
      -- A-25n (@W2A-022): wer nicht angetreten ist (nur Wertung im beendeten Spiel, sonst NULL).
      forfeit_absent = v_cache ->> 'forfeit_absent',
      timer_elapsed_seconds = (v_cache ->> 'timer_elapsed_seconds')::numeric::integer,
      timer_start_time = CASE WHEN (v_cache ->> 'running')::boolean
                              THEN to_timestamp((v_cache ->> 'anchor_at')::numeric / 1000.0) END,
      -- Pausenbeginn: bleibt stehen, solange die Uhr schon vorher stand; sonst jetzt.
      timer_paused_at = CASE WHEN (v_cache ->> 'running')::boolean OR NOT (v_cache ->> 'started')::boolean THEN NULL
                             ELSE coalesce(CASE WHEN m.timer_start_time IS NULL THEN m.timer_paused_at END, v_now) END,
      -- ZA-3 (@SL-066): ein zurueckgenommener Anpfiff setzt auch den tatsaechlichen Beginn zurueck.
      actual_start = CASE WHEN v_cache ->> 'match_status' = 'scheduled' THEN NULL
                          WHEN v_started_now THEN coalesce(m.actual_start, v_now) ELSE m.actual_start END,
      actual_end = CASE WHEN v_cache ->> 'match_status' = 'finished'
                        THEN to_timestamp(coalesce((v_cache ->> 'finished_at')::numeric, v_now_ms) / 1000.0) END,
      -- M4 (Fixrunde 1): zusammenfuehren statt ueberschreiben -- fremde Schluessel des alten
      -- Schreibwegs (z. B. refereeName) bleiben erhalten. Nicht mehr aktiv -> NULL wie bisher.
      live_state = CASE WHEN jsonb_typeof(v_cache -> 'live_state') = 'object'
                        THEN CASE WHEN jsonb_typeof(m.live_state) = 'object' THEN m.live_state ELSE '{}'::jsonb END
                             || (v_cache -> 'live_state') END,
      -- C0b-Fixrunde 1 (Review M2, PC6): SKIP -> skipped_at = at_server des SKIP (ueber at_eval,
      -- dieselbe Rundreise wie client_time), skipped_reason = payload.reason; sonst (UNSKIP) NULL.
      skipped_at = CASE WHEN jsonb_typeof(v_cache -> 'skipped_at') = 'number'
                        THEN to_timestamp((v_cache ->> 'skipped_at')::numeric / 1000.0) END,
      skipped_reason = v_cache ->> 'skipped_reason',
      version = coalesce(m.version, 0) + 1,
      last_modified_by = v_uid,
      updated_at = v_now
    WHERE m.id = p_match_id;
  END IF;

  -- 7. Antwort.
  RETURN jsonb_build_object('results', v_results,
                            'state', public.match_server_state(v_state),
                            'serverTime', v_now_ms,
                            -- A-34: Stand des Feldes aus Sicht dieses Geraets (Epoche zum Stempeln, B-49).
                            'control', public.field_control_info(v_match.tournament_id, v_match.field, p_device_id));
END;
$$;
COMMIT;
