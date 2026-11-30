-- scripts/lib/ko-weiterrueck-harness.sql — Hilfen (Schema "ko") fuer scripts/ko-weiterrueck-check.sh (B2, hf-xos.2).
-- NUR im Wegwerf-Container; nie in eine echte Datenbank einspielen. Baut auf scripts/lib/group-completion-harness.sql
-- (Schema "harness": Identitaeten wie PostgREST, Fixture-Turniere, append_match_events-Aufrufe) und wird danach geladen.
-- Die Hilfen werden VOR der Migration angelegt (Gegenprobe ohne Migration): Rumpf erst beim Aufruf pruefen.
SET check_function_bodies = off;
CREATE SCHEMA IF NOT EXISTS ko;
GRANT USAGE ON SCHEMA ko TO anon, authenticated, service_role;
CREATE TABLE IF NOT EXISTS ko.fx (name text PRIMARY KEY, doc jsonb NOT NULL);
GRANT ALL ON ko.fx TO anon, authenticated, service_role;

-- Turniertag-Datum: nie ein festes Kalenderdatum (es kippt), sondern der Tag nach dem Lauf (wie helper-join-check.sh).
-- p_date kommt vom Skript (einmal je Lauf, damit beide Container dasselbe Datum haben).
CREATE OR REPLACE FUNCTION ko.set_date(p_tid uuid, p_date date) RETURNS void LANGUAGE sql AS $fn$
  UPDATE public.tournaments SET date = p_date WHERE id = p_tid
$fn$;

-- K.-o.-Turnier aus der Fixture hallencup: Halbfinale 1 = FC Nord - DJK Berg, Halbfinale 2 = SG Mitte - SV Sued; Finale und
-- Spiel um Platz 3 mit Herkunft "Spielergebnis" (matchResult) und noch ohne Team (wie nach complete_group fuer die Halbfinals).
CREATE OR REPLACE FUNCTION ko.ko(p_tag text, p_date date) RETURNS uuid LANGUAGE plpgsql AS $fn$
DECLARE t uuid;
BEGIN
  t := harness.instantiate('hallencup', p_tag);
  PERFORM ko.set_date(t, p_date);
  UPDATE public.matches SET team_a_id = harness.team(t, 'FC Nord'), team_b_id = harness.team(t, 'DJK Berg')
   WHERE id = harness.hf(t, 'A1');
  UPDATE public.matches SET team_a_id = harness.team(t, 'SG Mitte'), team_b_id = harness.team(t, 'SV Süd')
   WHERE id = harness.hf(t, 'B1');
  RETURN t;
END $fn$;

-- Finale bzw. Spiel um Platz 3 ('final' | 'thirdPlace')
CREATE OR REPLACE FUNCTION ko.fin(t uuid, p_type text) RETURNS uuid LANGUAGE sql STABLE AS $fn$
  SELECT id FROM public.matches WHERE tournament_id = t AND final_type = p_type $fn$;

-- Seiten von Finale und Spiel um Platz 3: Team|Herkunft (mr = Spielergebnis, hand = von Hand, - = leer)
CREATE OR REPLACE FUNCTION ko.sides(t uuid) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT 'F=' || coalesce(harness.side(ko.fin(t, 'final'), 'A'), '?') || '/' || coalesce(harness.side(ko.fin(t, 'final'), 'B'), '?')
      || ' P3=' || coalesce(harness.side(ko.fin(t, 'thirdPlace'), 'A'), '?') || '/' || coalesce(harness.side(ko.fin(t, 'thirdPlace'), 'B'), '?') $fn$;

-- Verlauf der Besetzung (nur Arten der K.-o.-Besetzung), Reihenfolge nach Eintrag
CREATE OR REPLACE FUNCTION ko.log(t uuid) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT coalesce(string_agg(kind, ',' ORDER BY id), '') FROM public.bracket_log
   WHERE tournament_id = t AND kind IN ('auto_advance', 'auto_reassign', 'release') $fn$;

-- Verlauf mit Person: Art:Person je Eintrag, Reihenfolge nach Eintrag
CREATE OR REPLACE FUNCTION ko.logwho(t uuid) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT coalesce(string_agg(kind || ':' || coalesce((SELECT name FROM harness.people WHERE id = l.actor), '?'), ',' ORDER BY id), '')
    FROM public.bracket_log l WHERE tournament_id = t AND kind IN ('auto_advance', 'auto_reassign', 'release') $fn$;

-- Folgen-Hinweise (Art:Seite:Herkunft/aktuell[:erledigt]) fuer ein Spiel bzw. alle, nach Text sortiert (nicht nach id: die
-- Sperr-Reihenfolge der Folgespiele richtet sich nach der Spiel-ID und ist zufaellig)
CREATE OR REPLACE FUNCTION ko.hinw(t uuid, p_match uuid DEFAULT NULL) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT coalesce(string_agg(x, ',' ORDER BY x), '') FROM (
    SELECT n.kind || ':' || n.side || ':' || harness.tname(n.origin_team_id) || '/' || harness.tname(n.current_team_id)
           || CASE WHEN n.resolved_at IS NULL THEN '' ELSE ':erledigt' END AS x
      FROM public.bracket_notices n WHERE n.tournament_id = t AND (p_match IS NULL OR n.match_id = p_match)) s $fn$;
CREATE OR REPLACE FUNCTION ko.open_notices(t uuid) RETURNS bigint LANGUAGE sql VOLATILE AS $fn$
  SELECT count(*) FROM public.bracket_notices WHERE tournament_id = t AND resolved_at IS NULL $fn$;

-- Zahl der Spiele, die als neu besetzt gesetzt sind (matches.reassigned_at)
CREATE OR REPLACE FUNCTION ko.neu(t uuid) RETURNS bigint LANGUAGE sql VOLATILE AS $fn$
  SELECT count(*) FROM public.matches WHERE tournament_id = t AND reassigned_at IS NOT NULL $fn$;
CREATE OR REPLACE FUNCTION ko.rev(t uuid) RETURNS integer LANGUAGE sql VOLATILE AS $fn$
  SELECT change_revision FROM public.tournaments WHERE id = t $fn$;
CREATE OR REPLACE FUNCTION ko.mversion(m uuid) RETURNS integer LANGUAGE sql VOLATILE AS $fn$
  SELECT version FROM public.matches WHERE id = m $fn$;

-- Ergebniszeile eines Spiels
CREATE OR REPLACE FUNCTION ko.row(m uuid) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT coalesce(score_a::text, '-') || ':' || coalesce(score_b::text, '-') || '|' || coalesce(match_status, '-')
      || '|ot=' || coalesce(overtime_score_a::text, '-') || ':' || coalesce(overtime_score_b::text, '-')
      || '|p=' || coalesce(penalty_score_a::text, '-') || ':' || coalesce(penalty_score_b::text, '-')
      || '|' || coalesce(decided_by, '-') || '|f=' || coalesce(forfeit_absent, '-')
    FROM public.matches WHERE id = m $fn$;

-- RESULT_ENTRY bzw. CORRECTION fuer ein K.-o.-Spiel (Tore je Seite A/B); p_extra: {"shootout":{"A":3,"B":2}} oder {"forfeit":{"absent":"B"}}
CREATE OR REPLACE FUNCTION ko.res(p_person text, m uuid, p_type text, sa int, sb int, p_extra jsonb DEFAULT '{}')
RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE a uuid; b uuid; pl jsonb; base text; x jsonb := p_extra;
BEGIN
  SELECT team_a_id, team_b_id INTO a, b FROM public.matches WHERE id = m;
  pl := jsonb_build_object('scores', jsonb_build_object(a, sa, b, sb));
  IF x ? 'shootout' THEN
    pl := pl || jsonb_build_object('shootout', jsonb_build_object(a, (x -> 'shootout' ->> 'A')::int, b, (x -> 'shootout' ->> 'B')::int));
  END IF;
  IF x ? 'forfeit' THEN pl := pl || jsonb_build_object('forfeit', x -> 'forfeit'); END IF;
  IF p_type = 'CORRECTION' THEN
    PERFORM harness.claims(harness.p('olli'), false, 'authenticated');
    base := public.compute_match_state(m) ->> 'lastScoreEventId';
    PERFORM set_config('role', 'postgres', true);
    pl := pl || jsonb_build_object('reason', 'Eingabefehler', 'basedOn', base);
  END IF;
  RETURN harness.events(p_person, m, jsonb_build_array(jsonb_build_object(
    'id', harness.u('ev:' || m || clock_timestamp()), 'type', p_type, 'at', 2000,
    'section', NULL, 'clockMs', NULL, 'teamId', NULL, 'targetId', NULL, 'payload', pl)));
END $fn$;

-- einfaches Ereignis (MATCH_START, GOAL, MATCH_END, REOPEN, SKIP, ...) als Person, optional mit Geraet und Team
CREATE OR REPLACE FUNCTION ko.nowms() RETURNS bigint LANGUAGE sql AS $fn$ SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint $fn$;
CREATE OR REPLACE FUNCTION ko.ev(p_person text, m uuid, p_type text, p_payload jsonb DEFAULT '{}', p_device uuid DEFAULT NULL,
                                 p_team uuid DEFAULT NULL, p_at bigint DEFAULT 3000)
RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE v jsonb; s text;
BEGIN
  PERFORM harness.claims(harness.p(p_person), harness.pa(p_person), 'authenticated');
  BEGIN
    v := public.append_match_events(m, jsonb_build_array(jsonb_build_object(
      'id', harness.u('ev:' || m || p_type || clock_timestamp()), 'type', p_type, 'at', p_at,
      'section', 1, 'clockMs', 0, 'teamId', p_team, 'targetId', NULL, 'payload', p_payload)), 1, p_device);
    s := coalesce((SELECT string_agg(x ->> 'status' || coalesce(':' || (x ->> 'code'), ''), ',')
                     FROM jsonb_array_elements(v -> 'results') x), 'leer');
  EXCEPTION WHEN OTHERS THEN
    s := 'error:' || SQLSTATE;
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN s;
END $fn$;

-- Live-Spiel im Cockpit (Helfer-Geraet): Anpfiff, je Tor ein GOAL (Tore von A, dann von B), Abpfiff. Regeln: K.-o., Strafstoss.
CREATE OR REPLACE FUNCTION ko.live(p_person text, m uuid, p_goals_a int, p_goals_b int, p_finish boolean DEFAULT true)
RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE
  n bigint := ko.nowms() - 600000; dev uuid := harness.u('device:' || p_person); a uuid; b uuid; i int; k int := 0; s text := '';
BEGIN
  SELECT team_a_id, team_b_id INTO a, b FROM public.matches WHERE id = m;
  s := ko.ev(p_person, m, 'MATCH_START', '{"rules":{"sections":1,"sectionSeconds":600,"breakSeconds":60,"knockout":true,"tiebreak":"shootout","overtimeSeconds":300,"shootersPerTeam":5,"suddenDeathAfter":5,"penaltySeconds":120}}', dev, NULL, n);
  FOR i IN 1 .. p_goals_a LOOP k := k + 1; s := s || '/' || ko.ev(p_person, m, 'GOAL', '{}', dev, a, n + 1000 * k); END LOOP;
  FOR i IN 1 .. p_goals_b LOOP k := k + 1; s := s || '/' || ko.ev(p_person, m, 'GOAL', '{}', dev, b, n + 1000 * k); END LOOP;
  IF p_finish THEN s := s || '/' || ko.ev(p_person, m, 'MATCH_END', '{}', dev, NULL, n + 1000 * (k + 1)); END IF;
  RETURN s;
END $fn$;

-- Ereignisfolge einer Engine-Fixture (src/core/match/__fixtures__/*.json) auf ein echtes Spiel abspielen. teamA/teamB der
-- Fixture werden auf p_ta/p_tb abgebildet; "at" wird in die letzten 18 Minuten verschoben.
CREATE OR REPLACE FUNCTION ko.replay(p_person text, m uuid, p_fx text, p_ta uuid, p_tb uuid) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE v_doc jsonb; v_ev jsonb; v jsonb; s text; v_base bigint := ko.nowms() - 1100000; dev uuid := harness.u('device:' || p_person);
BEGIN
  SELECT doc INTO v_doc FROM ko.fx WHERE name = p_fx;
  SELECT jsonb_agg(jsonb_build_object('teamId', NULL, 'targetId', NULL, 'section', NULL, 'clockMs', NULL)
                   || (e - 'actor' - 'actorUser')
                   || jsonb_build_object('id', harness.u(m::text || (e ->> 'id')), 'at', (e ->> 'at')::bigint + v_base)
                   || CASE WHEN e ? 'teamId' THEN jsonb_build_object('teamId', CASE e ->> 'teamId' WHEN 'teamA' THEN p_ta ELSE p_tb END)
                           ELSE '{}'::jsonb END
                   ORDER BY ord)
    INTO v_ev FROM jsonb_array_elements(v_doc -> 'events') WITH ORDINALITY AS x(e, ord);
  PERFORM harness.claims(harness.p(p_person), harness.pa(p_person), 'authenticated');
  BEGIN
    v := public.append_match_events(m, v_ev, 1, dev);
    s := coalesce((SELECT string_agg(x ->> 'status' || coalesce(':' || (x ->> 'code'), ''), ',' ORDER BY ord)
                     FROM jsonb_array_elements(v -> 'results') WITH ORDINALITY AS y(x, ord)), 'leer');
  EXCEPTION WHEN OTHERS THEN
    s := 'error:' || SQLSTATE;
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN s;
END $fn$;

-- Nach "Spiel wieder oeffnen" (Spiel laeuft wieder): n Tore fuer die Gastseite (B), dann Abpfiff; Geraet wie ko.live.
CREATE OR REPLACE FUNCTION ko.finish_more(p_person text, m uuid, p_goals_b int) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE n bigint := ko.nowms() - 60000; dev uuid := harness.u('device:' || p_person); b uuid; i int; s text := '';
BEGIN
  SELECT team_b_id INTO b FROM public.matches WHERE id = m;
  FOR i IN 1 .. p_goals_b LOOP s := s || ko.ev(p_person, m, 'GOAL', '{}', dev, b, n + 1000 * i) || '/'; END LOOP;
  RETURN s || ko.ev(p_person, m, 'MATCH_END', '{}', dev, NULL, n + 1000 * (p_goals_b + 1));
END $fn$;

-- "Spiel wieder oeffnen" fuer ein live gespieltes Spiel (selbes Geraet, Zeit nach dem Abpfiff, vor ko.finish_more)
CREATE OR REPLACE FUNCTION ko.reopen_live(p_person text, m uuid) RETURNS text LANGUAGE sql AS $fn$
  SELECT ko.ev(p_person, m, 'REOPEN', '{}', harness.u('device:' || p_person), NULL, ko.nowms() - 90000)
$fn$;

-- Entscheidungsart des Turniers setzen (Server-Regel: tournaments.finals_config.tiebreaker; die Regeln im Ereignis gelten am Server nicht)
CREATE OR REPLACE FUNCTION ko.set_tiebreak(p_tid uuid, p_tiebreak text) RETURNS void LANGUAGE sql AS $fn$
  UPDATE public.tournaments
     SET finals_config = jsonb_set(coalesce(finals_config, '{}'::jsonb) - 'tiebreakerByRound', '{tiebreaker}', to_jsonb(p_tiebreak))
   WHERE id = p_tid
$fn$;

-- Turnier abschliessen (wie die Lebenszyklus-Funktionen: Schalter app.lifecycle_write), nur fuer die Gegenprobe
CREATE OR REPLACE FUNCTION ko.close(p_tid uuid) RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  PERFORM set_config('app.lifecycle_write', 'on', true);
  UPDATE public.tournaments SET lifecycle_status = 'finished', finished_at = now() WHERE id = p_tid;
END $fn$;

-- Inhalt der Tabellen matches, tournaments, bracket_log, bracket_notices fuer die Turniere p_tids als Pruefsumme je Tabelle,
-- ohne Zeitstempel-Spalten (jede Spalte vom Typ timestamp/timestamptz; nur ob matches.reassigned_at gesetzt ist, wird verglichen) und ohne Zaehler-Ids der Verlaufstabellen.
CREATE OR REPLACE FUNCTION ko.rows_hash(p_tids uuid[]) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE
  v_mt text[] := ARRAY(SELECT column_name::text FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'matches' AND data_type LIKE 'timestamp%');
  v_tt text[] := ARRAY(SELECT column_name::text FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tournaments' AND data_type LIKE 'timestamp%');
  v_m text; v_t text; v_l text; v_n text; v_cnt text;
BEGIN
  SELECT coalesce(md5(string_agg(((to_jsonb(m) - v_mt) || jsonb_build_object('reassigned_at_gesetzt', m.reassigned_at IS NOT NULL))::text, '|' ORDER BY m.id)), 'leer'), count(*)::text INTO v_m, v_cnt
    FROM public.matches m WHERE m.tournament_id = ANY (p_tids);
  SELECT coalesce(md5(string_agg((to_jsonb(t) - v_tt)::text, '|' ORDER BY t.id)), 'leer') INTO v_t FROM public.tournaments t WHERE t.id = ANY (p_tids);
  SELECT coalesce(md5(string_agg((to_jsonb(l) - 'id' - 'created_at')::text, '|' ORDER BY l.id)), 'leer') INTO v_l
    FROM public.bracket_log l WHERE l.tournament_id = ANY (p_tids);
  SELECT coalesce(md5(string_agg((to_jsonb(n) - 'id' - 'created_at' - 'resolved_at')::text, '|' ORDER BY n.id)), 'leer') INTO v_n
    FROM public.bracket_notices n WHERE n.tournament_id = ANY (p_tids);
  RETURN 'matches=' || v_m || '(' || v_cnt || ') tournaments=' || v_t || ' bracket_log=' || v_l || ' bracket_notices=' || v_n;
END $fn$;

-- Pruefsumme ALLER Zeilen der vier Tabellen (Einspielen darf keine Zeile aendern); mit Zeitstempeln und Zaehlern, die Migration
-- laeuft nicht zwischen zwei Aenderungen. Zusaetzlich Zeilenzahlen.
CREATE OR REPLACE FUNCTION ko.all_rows_hash() RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT md5(coalesce((SELECT string_agg(to_jsonb(m)::text, '|' ORDER BY m.id) FROM public.matches m), '')
          || coalesce((SELECT string_agg(to_jsonb(t)::text, '|' ORDER BY t.id) FROM public.tournaments t), '')
          || coalesce((SELECT string_agg(to_jsonb(l)::text, '|' ORDER BY l.id) FROM public.bracket_log l), '')
          || coalesce((SELECT string_agg(to_jsonb(n)::text, '|' ORDER BY n.id) FROM public.bracket_notices n), ''))
      || ':' || (SELECT count(*) FROM public.matches) || '/' || (SELECT count(*) FROM public.tournaments)
      || '/' || (SELECT count(*) FROM public.bracket_log) || '/' || (SELECT count(*) FROM public.bracket_notices) $fn$;

-- Deterministische Eintraege fuer den Bestands-Nullbeweis (zwei Container muessen dieselben Zeilen erzeugen: feste Ereignis-IDs,
-- keine Uhrzeit in der ID). Sonst wie harness.entry bzw. harness.correction.
CREATE OR REPLACE FUNCTION ko.entry_d(p_person text, p_tid uuid, p_a text, p_b text, p_sa int, p_sb int) RETURNS text LANGUAGE sql AS $fn$
  SELECT harness.events(p_person, harness.gm(p_tid, p_a, p_b), jsonb_build_array(jsonb_build_object(
    'id', harness.u('entry-d:' || p_tid || p_a || p_b), 'type', 'RESULT_ENTRY', 'at', 1000,
    'section', NULL, 'clockMs', NULL, 'teamId', NULL, 'targetId', NULL,
    'payload', jsonb_build_object('scores', jsonb_build_object(harness.team(p_tid, p_a), p_sa, harness.team(p_tid, p_b), p_sb)))))
$fn$;
CREATE OR REPLACE FUNCTION ko.corr_d(p_person text, p_tid uuid, p_a text, p_b text, p_sa int, p_sb int) RETURNS text
LANGUAGE plpgsql AS $fn$
DECLARE v_match uuid := harness.gm(p_tid, p_a, p_b); v_base text;
BEGIN
  PERFORM harness.claims(harness.p('olli'), false, 'authenticated');
  v_base := public.compute_match_state(v_match) ->> 'lastScoreEventId';
  PERFORM set_config('role', 'postgres', true);
  RETURN harness.events(p_person, v_match, jsonb_build_array(jsonb_build_object(
    'id', harness.u('corr-d:' || v_match || p_sa || ':' || p_sb), 'type', 'CORRECTION', 'at', 2000,
    'section', NULL, 'clockMs', NULL, 'teamId', NULL, 'targetId', NULL,
    'payload', jsonb_build_object('scores', jsonb_build_object(harness.team(p_tid, p_a), p_sa, harness.team(p_tid, p_b), p_sb),
                                  'reason', 'Korrektur', 'basedOn', v_base))));
END;
$fn$;

-- Pruefsumme (Spiel-ID, Version) je Spiel eines Turniers und Zahl der geaenderten Spiele gegenueber einem frueheren Stand
CREATE OR REPLACE FUNCTION ko.versions(p_tid uuid) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT coalesce(string_agg(id::text || '=' || coalesce(version, 0), ',' ORDER BY id), '') FROM public.matches WHERE tournament_id = p_tid $fn$;
CREATE OR REPLACE FUNCTION ko.changed(p_tid uuid, p_before text) RETURNS integer LANGUAGE sql VOLATILE AS $fn$
  SELECT count(*)::integer FROM (SELECT unnest(string_to_array(ko.versions(p_tid), ',')) EXCEPT SELECT unnest(string_to_array(p_before, ','))) x $fn$;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ko TO anon, authenticated, service_role;
