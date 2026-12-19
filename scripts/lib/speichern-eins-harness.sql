-- scripts/lib/speichern-eins-harness.sql — Hilfen (Schema "sv") fuer scripts/speichern-eins-check.sh (Weg 3, PR 2, save_tournament).
-- NUR im Wegwerf-Container; nie in eine echte Datenbank einspielen. Baut auf scripts/lib/group-completion-harness.sql (Schema
-- "harness": Identitaeten wie PostgREST, Fixture-Turniere) und scripts/lib/ko-weiterrueck-harness.sql (Schema "ko") auf und wird danach
-- geladen. Die Hilfen werden VOR der Migration angelegt (Lauf ohne Migration): Rumpf erst beim Aufruf pruefen.
SET check_function_bodies = off;
CREATE SCHEMA IF NOT EXISTS sv;
GRANT USAGE ON SCHEMA sv TO anon, authenticated, service_role;

-- letzte Fehlermeldung eines Aufrufs (fuer die Berichte der Abweichungen)
CREATE TABLE IF NOT EXISTS sv.lasterr (k int PRIMARY KEY DEFAULT 1, state text, msg text);
GRANT ALL ON sv.lasterr TO anon, authenticated, service_role;

-- Aufruf von save_tournament als Person (Identitaet wie PostgREST): 'status:version' | 'error:SQLSTATE'.
-- p_opts-Schluessel: tournament, teams_new, teams_changed, renames, team_del (uuid-Liste), matches_new, matches_sched, match_del,
-- gucs (Objekt: Sitzungseinstellungen fuer Testausloeser, nur in dieser Transaktion).
CREATE OR REPLACE FUNCTION sv.save(p_person text, p_tid uuid, p_ver integer, p_fp text, p_opts jsonb DEFAULT '{}', p_must boolean DEFAULT true)
RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE v jsonb; s text; g record;
BEGIN
  FOR g IN SELECT key, value FROM jsonb_each_text(coalesce(p_opts -> 'gucs', '{}'::jsonb)) LOOP
    PERFORM set_config(g.key, g.value, true);
  END LOOP;
  PERFORM harness.claims(harness.p(p_person), harness.pa(p_person), 'authenticated');
  BEGIN
    v := public.save_tournament(
      p_tid, p_ver, p_fp, p_must,
      coalesce(p_opts -> 'tournament', '{}'::jsonb),
      coalesce(p_opts -> 'teams_new', '[]'::jsonb),
      coalesce(p_opts -> 'teams_changed', '[]'::jsonb),
      coalesce(p_opts -> 'renames', '[]'::jsonb),
      ARRAY(SELECT jsonb_array_elements_text(coalesce(p_opts -> 'team_del', '[]'::jsonb))::uuid),
      coalesce(p_opts -> 'matches_new', '[]'::jsonb),
      coalesce(p_opts -> 'matches_sched', '[]'::jsonb),
      ARRAY(SELECT jsonb_array_elements_text(coalesce(p_opts -> 'match_del', '[]'::jsonb))::uuid));
    s := (v ->> 'status') || ':' || coalesce(v ->> 'version', '-');
  EXCEPTION WHEN OTHERS THEN
    s := 'error:' || SQLSTATE;
    INSERT INTO sv.lasterr VALUES (1, SQLSTATE, SQLERRM) ON CONFLICT (k) DO UPDATE SET state = EXCLUDED.state, msg = EXCLUDED.msg;
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN s;
END;
$fn$;
CREATE OR REPLACE FUNCTION sv.err() RETURNS text LANGUAGE sql STABLE AS $fn$ SELECT state || ': ' || msg FROM sv.lasterr WHERE k = 1 $fn$;

-- Zeitplan-Zeilen aller Spiele eines Turniers (genau die Spalten, die der Client im Zeitplan sendet)
CREATE OR REPLACE FUNCTION sv.sched(p_tid uuid) RETURNS jsonb LANGUAGE sql STABLE AS $fn$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', id, 'team_a_id', team_a_id, 'team_b_id', team_b_id, 'slot_a_source', slot_a_source, 'slot_b_source', slot_b_source,
           'team_a_placeholder', team_a_placeholder, 'team_b_placeholder', team_b_placeholder, 'round', round, 'field', field,
           'slot', slot, 'group_letter', group_letter, 'is_final', is_final, 'final_type', final_type, 'label', label,
           'scheduled_start', scheduled_start, 'original_start', original_start, 'match_number', match_number, 'phase', phase,
           'referee_number', referee_number) ORDER BY match_number), '[]'::jsonb)
    FROM public.matches WHERE tournament_id = p_tid
$fn$;

-- Alle Zeilen um p_min Minuten nach hinten (original_start = bisherige Uhrzeit, wenn noch leer), nur Spiele ab p_from (Anfangsuhrzeit)
CREATE OR REPLACE FUNCTION sv.shift(p_rows jsonb, p_min integer, p_from time DEFAULT '00:00') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $fn$
  SELECT coalesce(jsonb_agg(CASE WHEN (e ->> 'scheduled_start')::time >= p_from THEN
           e || jsonb_build_object('scheduled_start', ((e ->> 'scheduled_start')::time + make_interval(mins => p_min))::text,
                                   'original_start', coalesce(e ->> 'original_start', e ->> 'scheduled_start'))
         ELSE e END ORDER BY ord), '[]'::jsonb)
    FROM jsonb_array_elements(p_rows) WITH ORDINALITY AS x(e, ord)
$fn$;

-- Zeile mit der Kennung p_id aus einer Liste ersetzen
CREATE OR REPLACE FUNCTION sv.patch(p_rows jsonb, p_id uuid, p_patch jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $fn$
  SELECT coalesce(jsonb_agg(CASE WHEN e ->> 'id' = p_id::text THEN e || p_patch ELSE e END ORDER BY ord), '[]'::jsonb)
    FROM jsonb_array_elements(p_rows) WITH ORDINALITY AS x(e, ord)
$fn$;

-- Turnierzeile als Nutzlast (wie mapTournamentToSupabase ohne version): ohne Zeitstempel, ohne Kennungen/Codes
CREATE OR REPLACE FUNCTION sv.trow(p_tid uuid) RETURNS jsonb LANGUAGE sql STABLE AS $fn$
  SELECT to_jsonb(t) - 'id' - 'version' - 'save_fingerprint' - 'created_at' - 'updated_at'
    FROM public.tournaments t WHERE t.id = p_tid
$fn$;

-- Zustand des Turniers (Turnierzeile, Teams, Spiele; alle Spalten) als Pruefsumme: "vorher = nachher" nach einem Fehler
CREATE OR REPLACE FUNCTION sv.snap(p_tid uuid) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT md5(coalesce((SELECT to_jsonb(t)::text FROM public.tournaments t WHERE t.id = p_tid), '')
          || coalesce((SELECT string_agg(to_jsonb(x)::text, '|' ORDER BY x.id) FROM public.teams x WHERE x.tournament_id = p_tid), '')
          || coalesce((SELECT string_agg(to_jsonb(m)::text, '|' ORDER BY m.id) FROM public.matches m WHERE m.tournament_id = p_tid), ''))
$fn$;

-- Zeilenversionen (xmin) der Zeilen des Turniers: unveraendert, wenn nichts geschrieben wurde (already_applied)
CREATE OR REPLACE FUNCTION sv.xmins(p_tid uuid) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT md5(coalesce((SELECT t.xmin::text FROM public.tournaments t WHERE t.id = p_tid), '')
          || coalesce((SELECT string_agg(x.id::text || x.xmin::text, '|' ORDER BY x.id) FROM public.teams x WHERE x.tournament_id = p_tid), '')
          || coalesce((SELECT string_agg(m.id::text || m.xmin::text, '|' ORDER BY m.id) FROM public.matches m WHERE m.tournament_id = p_tid), ''))
$fn$;

-- Leser-Sitzung (A1): fragt p_secs Sekunden lang alle 50 ms Turnierversion und Uhrzeit des Spiels p_match ab (je Abfrage ein neuer
-- Stand, READ COMMITTED). Zaehlt alt (alte Version, alte Uhrzeit), neu (neue Version, neue Uhrzeit) und gemischt (neue Version
-- mit alter Uhrzeit oder alte Version mit neuer Uhrzeit).
CREATE OR REPLACE FUNCTION sv.watch(p_tid uuid, p_match uuid, p_old_ver integer, p_old_time time, p_new_time time, p_secs numeric)
RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE v integer; st time; alt int := 0; neu int := 0; mix int := 0; t0 timestamptz := clock_timestamp();
BEGIN
  WHILE clock_timestamp() < t0 + make_interval(secs => p_secs) LOOP
    SELECT t.version, m.scheduled_start INTO v, st FROM public.tournaments t, public.matches m WHERE t.id = p_tid AND m.id = p_match;
    IF v = p_old_ver AND st = p_old_time THEN alt := alt + 1;
    ELSIF v = p_old_ver + 1 AND st = p_new_time THEN neu := neu + 1;
    ELSE mix := mix + 1; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  RETURN 'alt=' || alt || ' neu=' || neu || ' gemischt=' || mix;
END;
$fn$;

-- Testausloeser (nur im Wegwerf-Container): nach der Satz-Anweisung auf matches warten (sv.sleep Sekunden) bzw. scheitern (sv.fail = on)
CREATE OR REPLACE FUNCTION sv.test_trigger() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF coalesce(current_setting('sv.sleep', true), '') <> '' THEN PERFORM pg_sleep(current_setting('sv.sleep')::numeric); END IF;
  IF coalesce(current_setting('sv.fail', true), '') = 'on' THEN RAISE EXCEPTION 'sv: Testfehler mitten in der Funktion' USING ERRCODE = 'P0001'; END IF;
  RETURN NULL;
END;
$fn$;
CREATE OR REPLACE FUNCTION sv.test_trigger_on() RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  DROP TRIGGER IF EXISTS zz_sv_test ON public.matches;
  CREATE TRIGGER zz_sv_test AFTER UPDATE ON public.matches FOR EACH STATEMENT EXECUTE FUNCTION sv.test_trigger();
END;
$fn$;
CREATE OR REPLACE FUNCTION sv.test_trigger_off() RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  DROP TRIGGER IF EXISTS zz_sv_test ON public.matches;
END;
$fn$;

-- K.-o.-Turnier mit FESTEN Spiel-Kennungen (A10, B3): Finale und Spiel um Platz 3 mit KLEINEREN Kennungen als die beiden Halbfinals,
-- sonst verklemmt "ORDER BY id" nicht. p_n macht die Kennungen je Lauf eindeutig (Kennung beginnt mit der Laufnummer, Rest fest).
-- p_teams = false: Halbfinals bleiben ohne Teams (Gruppen noch nicht abgeschlossen, fuer complete_group). Rueckgabe: Turnier-Kennung.
CREATE OR REPLACE FUNCTION sv.ko_fixed(p_tag text, p_date date, p_n integer, p_teams boolean DEFAULT true) RETURNS uuid LANGUAGE plpgsql AS $fn$
DECLARE
  t uuid;
  v_old uuid[]; v_new uuid[];
  i int;
BEGIN
  IF p_teams THEN
    t := ko.ko(p_tag, p_date);
  ELSE
    t := harness.instantiate('hallencup', p_tag);
    PERFORM ko.set_date(t, p_date);
  END IF;
  v_new := ARRAY[(lpad(p_n::text, 8, '0') || '-0000-4000-8000-0000000000a1')::uuid, (lpad(p_n::text, 8, '0') || '-0000-4000-8000-0000000000a2')::uuid,
                 (lpad(p_n::text, 8, '0') || '-0000-4000-8000-000000000f01')::uuid, (lpad(p_n::text, 8, '0') || '-0000-4000-8000-000000000f02')::uuid];
  -- Reihenfolge: Finale, Spiel um Platz 3, Halbfinale 1, Halbfinale 2
  v_old := ARRAY[ko.fin(t, 'final'), ko.fin(t, 'thirdPlace'), harness.hf(t, 'A1'), harness.hf(t, 'B1')];
  ALTER TABLE public.matches DISABLE TRIGGER matches_keep_origin;   -- Herkunft ist sonst unveraenderlich (HF002); nur im Wegwerf-Container
  FOR i IN 1 .. 4 LOOP
    UPDATE public.matches SET id = v_new[i] WHERE id = v_old[i];
  END LOOP;
  FOR i IN 1 .. 4 LOOP
    UPDATE public.matches SET
      slot_a_source = replace(slot_a_source::text, v_old[i]::text, v_new[i]::text)::jsonb,
      slot_b_source = replace(slot_b_source::text, v_old[i]::text, v_new[i]::text)::jsonb,
      origin_a = replace(origin_a::text, v_old[i]::text, v_new[i]::text)::jsonb,
      origin_b = replace(origin_b::text, v_old[i]::text, v_new[i]::text)::jsonb
     WHERE tournament_id = t;
  END LOOP;
  ALTER TABLE public.matches ENABLE TRIGGER matches_keep_origin;
  RETURN t;
END;
$fn$;

-- Mischspiel (H3): Seite B des Spiels p_match bekommt die Herkunft "Dritter der Gruppe A" (groupRank), Seite A bleibt matchResult
CREATE OR REPLACE FUNCTION sv.make_mixed(p_match uuid) RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  ALTER TABLE public.matches DISABLE TRIGGER matches_keep_origin;   -- Herkunft ist sonst unveraenderlich (HF002); nur im Wegwerf-Container
  UPDATE public.matches
     SET slot_b_source = jsonb_build_object('kind', 'groupRank', 'group', 'A', 'rank', 3),
         origin_b = jsonb_build_object('kind', 'groupRank', 'group', 'A', 'rank', 3)
   WHERE id = p_match;
  ALTER TABLE public.matches ENABLE TRIGGER matches_keep_origin;
END;
$fn$;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA sv TO anon, authenticated, service_role;
