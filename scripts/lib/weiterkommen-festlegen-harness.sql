-- scripts/lib/weiterkommen-festlegen-harness.sql — Hilfen (Schema "wk") fuer scripts/weiterkommen-festlegen-check.sh.
-- NUR im Wegwerf-Container; nie in eine echte Datenbank einspielen. Baut auf group-completion-, ko-weiterrueck-,
-- tournament-lifecycle- und speichern-eins-harness.sql auf und wird danach geladen. Die Hilfen werden VOR der Migration
-- angelegt (Lauf ohne Migration): Rumpf erst beim Aufruf pruefen.
SET check_function_bodies = off;
CREATE SCHEMA IF NOT EXISTS wk;
GRANT USAGE ON SCHEMA wk TO anon, authenticated, service_role;

-- "Weiterkommen festlegen" als Person: ok | ok:CODE | rejected:CODE | error:SQLSTATE
CREATE OR REPLACE FUNCTION wk.adv(p_person text, p_match uuid, p_team uuid, p_reason text, p_expected uuid DEFAULT NULL,
                                  p_shared boolean DEFAULT false, p_expected_shared boolean DEFAULT false)
RETURNS text LANGUAGE sql AS $fn$
  SELECT harness.rpc(harness.p(p_person), harness.pa(p_person), format(
    'SELECT public.set_advancement(%L::uuid, %L::uuid, %L, %L::uuid, %L::boolean, %L::boolean)',
    p_match, p_team, p_reason, p_expected, p_shared, p_expected_shared))
$fn$;
-- Antwort der letzten Festlegung: Schluessel als Teamname
CREATE OR REPLACE FUNCTION wk.lastteam(p_key text) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT harness.tname((harness.last() ->> p_key)::uuid)
$fn$;

-- Festlegung eines Spiels: Team|geteilt
CREATE OR REPLACE FUNCTION wk.fest(p_match uuid) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT harness.tname(advance_team_id) || '|' || advance_shared::text FROM public.matches WHERE id = p_match
$fn$;

-- Verlaufszeilen der Festlegung: Team|Fall|geteilt|Grund|Person
CREATE OR REPLACE FUNCTION wk.log(t uuid) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT coalesce(string_agg(harness.tname((l.detail ->> 'teamId')::uuid) || '|' || coalesce(l.detail ->> 'case', '-') || '|'
                             || coalesce(l.detail ->> 'shared', '-') || '|' || coalesce(l.reason, '-') || '|'
                             || coalesce((SELECT name FROM harness.people WHERE id = l.actor), '?'), ',' ORDER BY l.id), '')
    FROM public.bracket_log l WHERE l.tournament_id = t AND l.kind = 'set_advancement'
$fn$;
CREATE OR REPLACE FUNCTION wk.logcount(t uuid) RETURNS bigint LANGUAGE sql VOLATILE AS $fn$
  SELECT count(*) FROM public.bracket_log WHERE tournament_id = t
$fn$;

-- Finalrunden-Spiel ohne Herkunft anlegen (Viertelfinale, Platz 5 und 7)
CREATE OR REPLACE FUNCTION wk.extra(t uuid, p_type text, p_a text, p_b text, p_nr int, p_phase text DEFAULT 'final')
RETURNS uuid LANGUAGE plpgsql AS $fn$
DECLARE v uuid := harness.u('wk:' || p_nr || ':' || t);
BEGIN
  INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, phase, is_final, final_type)
  VALUES (v, t, 1, 9, harness.team(t, p_a), harness.team(t, p_b), p_nr, p_phase, true, p_type);
  RETURN v;
END $fn$;
-- Folgespiel eines Viertelfinales: Heimseite = Sieger von p_src, Gast fest
CREATE OR REPLACE FUNCTION wk.follow(t uuid, p_src uuid, p_b text, p_nr int) RETURNS uuid LANGUAGE plpgsql AS $fn$
DECLARE v uuid := harness.u('wk:' || p_nr || ':' || t); s jsonb := jsonb_build_object('kind', 'matchResult', 'matchId', p_src, 'role', 'winner');
BEGIN
  INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, team_a_placeholder, match_number, phase,
                              is_final, origin_a, slot_a_source)
  VALUES (v, t, 2, 10, NULL, harness.team(t, p_b), 'Sieger Viertelfinale', p_nr, 'semifinal', true, s, s);
  RETURN v;
END $fn$;

-- Offene Punkte des Abschlusses: Art:Spielnummer
CREATE OR REPLACE FUNCTION wk.items(t uuid) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT coalesce(string_agg((x ->> 'kind') || coalesce(':' || (x ->> 'matchNumber'), ''), ',' ORDER BY o), '')
    FROM jsonb_array_elements(match_engine.finish_open_items(t)) WITH ORDINALITY AS y(x, o)
$fn$;
-- Abschluss mit Endstand "Name,Name,..." und Platzziffern: ok | rejected:CODE[:Grund] | error:SQLSTATE
CREATE OR REPLACE FUNCTION wk.finish(p_person text, t uuid, p_names text, p_places int[]) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE s text; r jsonb;
BEGIN
  s := lc.finish(p_person, t, lc.snap(t, p_names, p_places), gen_random_uuid());
  r := harness.last();
  RETURN s || coalesce(':' || (r ->> 'reason'), '');
END $fn$;

-- oeffentliche Antwort (Zuschauer ueber Code, Monitor ueber Kennung m1) als anon
CREATE OR REPLACE FUNCTION wk.payload(t uuid, p_who text) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE v text;
BEGIN
  v := harness.val(NULL, false, CASE p_who
         WHEN 'zuschauer' THEN format('SELECT public.public_tournament(%L)::text', (SELECT share_code FROM public.tournaments WHERE id = t))
         ELSE format('SELECT public.display_tournament(%L::uuid, %L)::text', t, 'm1') END, 'anon');
  IF v LIKE 'error:%' THEN RETURN jsonb_build_object('fehler', v); END IF;
  RETURN v::jsonb;
END $fn$;
-- Felder der Festlegung eines Spiels in der oeffentlichen Antwort: Team|geteilt ('fehlt' = Schluessel nicht da)
CREATE OR REPLACE FUNCTION wk.pub(t uuid, p_who text, m uuid) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT coalesce((SELECT harness.tname((x ->> 'advance_team_id')::uuid) || '|' || coalesce(x ->> 'advance_shared', 'fehlt')
                     FROM jsonb_array_elements(wk.payload(t, p_who) -> 'matches') x WHERE x ->> 'id' = m::text), 'kein-spiel')
$fn$;

-- Zeilen OHNE die beiden neuen Spalten (Einspielen darf keine Datenzeile aendern)
CREATE OR REPLACE FUNCTION wk.rows_hash() RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT md5(coalesce((SELECT string_agg((to_jsonb(m) - 'advance_team_id' - 'advance_shared')::text, '|' ORDER BY m.id) FROM public.matches m), '')
          || coalesce((SELECT string_agg(to_jsonb(t)::text, '|' ORDER BY t.id) FROM public.tournaments t), '')
          || coalesce((SELECT string_agg(to_jsonb(l)::text, '|' ORDER BY l.id) FROM public.bracket_log l), '')
          || coalesce((SELECT string_agg(to_jsonb(n)::text, '|' ORDER BY n.id) FROM public.bracket_notices n), ''))
      || ':' || (SELECT count(*) FROM public.matches) || '/' || (SELECT count(*) FROM public.bracket_log)
$fn$;
-- Text einer Funktion durch eine fremde Fassung ersetzen (Kommentar 20261229_001 inklusive), Rueckgabe: Original
CREATE OR REPLACE FUNCTION wk.fremd(p_fn text) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE d text := pg_get_functiondef(to_regprocedure(p_fn)); n text;
BEGIN
  n := regexp_replace(d, 'AS \$function\$', E'AS $function$\n-- 20261229_001 fremde Fassung\n');
  IF n = d THEN RAISE EXCEPTION 'wk.fremd: nichts ersetzt'; END IF;
  EXECUTE n;
  RETURN d;
END $fn$;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA wk TO anon, authenticated, service_role;
