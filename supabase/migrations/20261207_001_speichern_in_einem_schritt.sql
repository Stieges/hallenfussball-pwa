-- supabase/migrations/20261207_001_speichern_in_einem_schritt.sql
-- ENTWURF zur Freigabe durch den Product Owner. Nichts eingespielt.
-- Weg 3, PR 2 (Plan docs/superpowers/plans/2026-12-06-speichern-in-einem-schritt.md, Fassung 2c): Das Speichern des ganzen
-- Turniers (Zeiten verschieben, Spielplan, Einstellungen, Assistent) laeuft als EIN Aufruf ganz oder gar nicht
-- (@FU-140; Gegenprobe @FU-126; beruehrt @FU-123, @FU-124, @FU-106, @FU-110, @FU-010, @FU-012, @TM-027, @TM-017, @ZM-180).
--
-- Inhalt (ergaenzend; einzige Aenderung an Bestehendem: tournaments_guard_lifecycle, woertlich aus 20261119_001, nur c_free
--   um save_fingerprint erweitert; keine Spalte, Policy oder Zeile wird geaendert):
--   1. Spalte public.tournaments.save_fingerprint text NULL   Kennung des zuletzt von save_tournament gespeicherten Stands
--   2. Funktion public.tournaments_clear_save_fingerprint()   Ausloeser-Funktion (SECURITY INVOKER, nur als Ausloeser)
--      Ausloeser tournaments_clear_save_fingerprint (BEFORE UPDATE): aendert sich die Version ohne save_tournament, wird die Kennung geleert
--   2b. Abschluss-Sperre tournaments_guard_lifecycle: Fassung 20261119_001 (md5 3958921a7e64a12f2d4b87e530b28d73) woertlich, c_free
--      um save_fingerprint erweitert (md5 dieser Fassung 4e755fddb31908e3a9ed25b47e09cda2). Ohne das lehnt der Waechter bei einem
--      abgeschlossenen Turnier jedes Speichern mit der neuen Kennung ab (55000), und ein Versionswechsel des alten Wegs nach einem
--      neuen Speichern ebenso (die geleerte Kennung zaehlt als Aenderung).
--   3. Funktion public.save_tournament(...)                    SECURITY INVOKER, nur fuer authenticated
--
-- Ablauf von save_tournament (alles in einer Transaktion; Rechte wie bisher, weil INVOKER: dieselben Policies und Schutz-Ausloeser
-- wie die einzelnen Anfragen von heute):
--   1. Spiele der Aenderungsmenge sperren (gesendete Spiel-Kennungen UNION zu loeschende), in Fortschrittsrichtung der Finalrunde
--      (Stufe = laengste Kette "Folgespiel verweist auf Quellspiel", innerhalb einer Stufe nach id). Dieselbe Richtung wie der
--      Ausloeser matches_advance_knockout und complete_group; der Ausloeser verschluckt jeden Fehler (auch 40P01, 55P03), die
--      Weiterbesetzung ginge sonst still verloren (@TM-017).
--   2. Turnierzeile mit Versionspruefung aendern (version = Basis, danach Basis + 1, Kennung gesetzt).
--   3. Bei 0 Zeilen einordnen: gone (@FU-123), Neuanlage (@FU-124), already_applied (Version = Basis + 1 UND gleiche Kennung),
--      sonst conflict (@FU-126). Nichts geschrieben.
--   4. Zaehlpruefung: alle gesendeten Spiel-Kennungen sind gesperrt, sonst P0001 (alles rollt zurueck).
--   5. Teams: umbenennen, neu einfuegen, bestehende aendern (getrennte Anweisungen, kein ON CONFLICT DO UPDATE).
--   6. Spiele: loeschen, neu einfuegen (ON CONFLICT DO NOTHING), bestehende nur in den Zeitplan-Spalten aendern (nie Spielstand,
--      @ZM-180, @FU-012), in EINER Satz-Anweisung, nur Zeilen mit Aenderung, nur gesperrte Kennungen. Besetzungsregel @TM-027 gegen
--      die gesperrte Zeile: ist die Seite lokal offen und am Server besetzt, bleibt der Server-Wert (Zwilling zu keepsRemoteSide).
--   7. Teams loeschen. Rueckgabe {status, version}.
-- Eingaben: jede Zeitplan-Zeile traegt alle 18 Spalten (sonst 22023, es wird nie still NULL geschrieben); neue Teams und Spiele tragen die
--   tournament_id des Aufrufs (sonst 22023).
-- Zaehlabweichung (0 Zeilen durch RLS, fremde oder verschwundene Kennung): RAISE EXCEPTION P0001, nichts bleibt.
-- Zeitgrenze: lock_timeout 3 s (Sperr-Wartezeit endet als 55P03, kein Haengen).
--
-- Voraussetzungen (Fail-fast): public.tournaments (version), public.teams, public.matches mit slot_a_source, slot_b_source,
--   origin_a, origin_b, original_start.
-- RUECKWEG: supabase/rollbacks/20261207_001_speichern_in_einem_schritt_rollback.sql (Funktion, Ausloeser und die neue Spalte
--   entfernen; die Spalte enthaelt nur den Hilfswert der Kennung, keine Turnierdaten).
-- Produktion: nur nach Freigabe des woertlichen SQL durch den Product Owner. Dieser Branch spielt nichts ein.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------------------------------------------
-- 0. Voraussetzungen (Fail-fast, ohne Aenderung)
-- ---------------------------------------------------------------------------------------------------------------
DO $pre$
BEGIN
  IF to_regclass('public.tournaments') IS NULL
     OR to_regclass('public.teams') IS NULL
     OR to_regclass('public.matches') IS NULL
     OR (SELECT count(*) FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'matches'
            AND column_name IN ('slot_a_source', 'slot_b_source', 'origin_a', 'origin_b', 'original_start')) <> 5
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'tournaments' AND column_name = 'version') THEN
    RAISE EXCEPTION '20261207_001_speichern_in_einem_schritt: Voraussetzungen fehlen -- zuerst die Migrationen bis 20261130_001 einspielen';
  END IF;
  -- Nie still eine andere Fassung des Abschluss-Waechters ueberschreiben: Fassung 20261119_001 oder genau die Fassung dieser Datei.
  IF to_regprocedure('public.tournaments_guard_lifecycle()') IS NULL
     OR md5((SELECT prosrc FROM pg_proc WHERE oid = 'public.tournaments_guard_lifecycle()'::regprocedure))
        NOT IN ('3958921a7e64a12f2d4b87e530b28d73', '4e755fddb31908e3a9ed25b47e09cda2') THEN
    RAISE EXCEPTION '20261207_001_speichern_in_einem_schritt: tournaments_guard_lifecycle hat eine unbekannte Fassung -- erst klaeren';
  END IF;
END
$pre$;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Kennung des gespeicherten Stands (nullbar, kein Backfill, keine Policy; Lesewege unveraendert)
-- ---------------------------------------------------------------------------------------------------------------
ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS save_fingerprint text;

COMMENT ON COLUMN public.tournaments.save_fingerprint IS
  'Weg 3: Kennung (SHA-256 aus dem Client) des Stands, den save_tournament zuletzt gespeichert hat. NULL = unbekannt (altes
   Speichern, complete_group, record_standing_decision oder Bestand). Gilt nur bei genau Version = Basis + 1 (already_applied).';

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Ausloeser: Version aendert sich ohne save_tournament -> Kennung leeren (kein falsches already_applied)
--    Die Sitzungsmarke hf.save_tournament setzt save_tournament nur um den eigenen UPDATE der Turnierzeile.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tournaments_clear_save_fingerprint() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.version IS DISTINCT FROM OLD.version
     AND coalesce(current_setting('hf.save_tournament', true), '') <> 'on' THEN
    NEW.save_fingerprint := NULL;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.tournaments_clear_save_fingerprint() IS
  'Weg 3: BEFORE-UPDATE-Ausloeser auf tournaments. Aendert sich die Version ausserhalb von save_tournament (alter Weg, Upsert,
   complete_group, record_standing_decision), wird save_fingerprint geleert. Kein Client-Recht (nur als Ausloeser).';

REVOKE ALL ON FUNCTION public.tournaments_clear_save_fingerprint() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS tournaments_clear_save_fingerprint ON public.tournaments;
CREATE TRIGGER tournaments_clear_save_fingerprint
  BEFORE UPDATE ON public.tournaments
  FOR EACH ROW
  WHEN (NEW.version IS DISTINCT FROM OLD.version)
  EXECUTE FUNCTION public.tournaments_clear_save_fingerprint();

-- ---------------------------------------------------------------------------------------------------------------
-- 2b. Abschluss-Sperre: Fassung 20261119_001 woertlich, c_free um save_fingerprint erweitert
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tournaments_guard_lifecycle() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  -- 20261119_001 (@VA-019, @VA-015): gathering_id frei -- Zuordnen, Loesen und Loeschen der Veranstaltung auch nach dem Abschluss.
  -- 20261207_001 (@FU-140): save_fingerprint frei -- save_tournament setzt die Kennung bei jedem Speichern, der Ausloeser
  -- tournaments_clear_save_fingerprint leert sie bei einem Versionswechsel des alten Wegs; beides gilt auch nach dem Abschluss.
  c_free constant text[] := ARRAY['is_public', 'share_code', 'share_code_created_at', 'version', 'updated_at',
                                  'change_revision', 'owner_id', 'config', 'gathering_id', 'save_fingerprint'];
  v_switch boolean := coalesce(current_setting('app.lifecycle_write', true), '') = 'on'
                      AND current_user NOT IN ('authenticated', 'anon');
  v_skip   text[];
BEGIN
  -- W3: Client-Rollen setzen status nur auf 'draft' oder 'published' (completed/live/archived schließen nichts mehr).
  IF current_user IN ('authenticated', 'anon') AND NEW.status NOT IN ('draft', 'published')
     AND (TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status) THEN
    RAISE EXCEPTION 'Nicht erlaubt: status % setzt nur der Server (Turnier %).', NEW.status, NEW.id
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.lifecycle_status := 'draft';
    NEW.finished_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.lifecycle_status, NEW.finished_at) IS DISTINCT FROM (OLD.lifecycle_status, OLD.finished_at) AND NOT v_switch THEN
    RAISE EXCEPTION 'Nicht erlaubt: den Turnier-Zustand setzt nur der Server (Turnier %).', OLD.id
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.lifecycle_status IN ('finished', 'cancelled') AND NOT v_switch THEN
    -- standingDecisions hält tournaments_keep_standing_decisions für Client-Rollen ohnehin auf dem Serverwert.
    v_skip := CASE WHEN current_user IN ('authenticated', 'anon') THEN ARRAY['publicScorers', 'standingDecisions']
                   ELSE ARRAY['publicScorers'] END;
    IF to_jsonb(NEW) - c_free IS DISTINCT FROM to_jsonb(OLD) - c_free
       OR coalesce(NEW.config, '{}'::jsonb) - v_skip IS DISTINCT FROM coalesce(OLD.config, '{}'::jsonb) - v_skip THEN
      RAISE EXCEPTION 'TOURNAMENT_FINISHED: Turnier ist abgeschlossen (Turnier %).', OLD.id USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.tournaments_guard_lifecycle() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. save_tournament
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_tournament(
  p_tournament_id    uuid,
  p_expected_version integer,
  p_fingerprint      text,
  p_must_exist       boolean,
  p_tournament       jsonb,
  p_teams_new        jsonb,
  p_teams_changed    jsonb,
  p_team_renames     jsonb,
  p_team_delete_ids  uuid[],
  p_matches_new      jsonb,
  p_matches_schedule jsonb,
  p_match_delete_ids uuid[]
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
SET lock_timeout = '3s'
AS $$
DECLARE
  v_teams_new     jsonb := coalesce(p_teams_new, '[]'::jsonb);
  v_teams_changed jsonb := coalesce(p_teams_changed, '[]'::jsonb);
  v_team_renames  jsonb := coalesce(p_team_renames, '[]'::jsonb);
  v_matches_new   jsonb := coalesce(p_matches_new, '[]'::jsonb);
  v_matches_sched jsonb := coalesce(p_matches_schedule, '[]'::jsonb);
  v_team_del      uuid[] := coalesce(p_team_delete_ids, ARRAY[]::uuid[]);
  v_match_del     uuid[] := coalesce(p_match_delete_ids, ARRAY[]::uuid[]);
  v_sent          uuid[];
  v_gesperrt      uuid[] := ARRAY[]::uuid[];
  v_new_ver       integer;
  v_cur_ver       integer;
  v_cur_fp        text;
  v_found         boolean;
  v_bad           text;
  v_cols          text;
  v_sets          text;
  v_cmp_t         text;
  v_cmp_r         text;
  v_row           jsonb;
  v_expected      bigint;
  v_n             bigint;
BEGIN
  -- Eingaben pruefen (kein NULL bei der bestaetigten Basis; richtige Formen)
  IF p_tournament_id IS NULL OR p_expected_version IS NULL OR p_fingerprint IS NULL OR p_must_exist IS NULL THEN
    RAISE EXCEPTION 'save_tournament: Turnier, Basisversion, Kennung und Pflichtangabe duerfen nicht fehlen' USING ERRCODE = '22023';
  END IF;
  IF p_tournament IS NULL OR jsonb_typeof(p_tournament) <> 'object'
     OR jsonb_typeof(v_teams_new) <> 'array' OR jsonb_typeof(v_teams_changed) <> 'array' OR jsonb_typeof(v_team_renames) <> 'array'
     OR jsonb_typeof(v_matches_new) <> 'array' OR jsonb_typeof(v_matches_sched) <> 'array' THEN
    RAISE EXCEPTION 'save_tournament: Turnierzeile muss ein Objekt sein, Teams und Spiele Listen' USING ERRCODE = '22023';
  END IF;

  -- Spaltennamen: nur echte Spalten der Zielzeile (kein Einschleusen ueber Schluessel); Spiel-Zeitplan hat feste Spalten
  SELECT x.k INTO v_bad
    FROM (SELECT 'public.tournaments'::regclass AS rel, jsonb_object_keys(p_tournament) AS k
          UNION ALL SELECT 'public.teams'::regclass, jsonb_object_keys(e) FROM jsonb_array_elements(v_teams_new) e
          UNION ALL SELECT 'public.teams'::regclass, jsonb_object_keys(e) FROM jsonb_array_elements(v_teams_changed) e
          UNION ALL SELECT 'public.matches'::regclass, jsonb_object_keys(e) FROM jsonb_array_elements(v_matches_new) e
          UNION ALL SELECT 'public.matches'::regclass, jsonb_object_keys(e) FROM jsonb_array_elements(v_matches_sched) e) x
   WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a
                      WHERE a.attrelid = x.rel AND a.attname = x.k AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '')
   LIMIT 1;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'save_tournament: unbekannte Spalte %', v_bad USING ERRCODE = '22023';
  END IF;

  -- Jede Zeitplan-Zeile traegt alle 18 Spalten: ein fehlender Schluessel wuerde sonst NULL schreiben (zum Beispiel slot_a_source)
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_matches_sched) e
              WHERE NOT (e ?& ARRAY['team_a_id', 'team_b_id', 'slot_a_source', 'slot_b_source', 'team_a_placeholder', 'team_b_placeholder',
                                    'round', 'field', 'slot', 'group_letter', 'is_final', 'final_type', 'label', 'scheduled_start',
                                    'original_start', 'match_number', 'phase', 'referee_number'])) THEN
    RAISE EXCEPTION 'save_tournament: eine Spielzeile im Zeitplan hat nicht alle Spalten' USING ERRCODE = '22023';
  END IF;

  -- Ein Turnier je Aufruf: neue Teams und Spiele gehoeren zum Turnier des Aufrufs
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_teams_new || v_matches_new) e
              WHERE e ->> 'tournament_id' IS DISTINCT FROM p_tournament_id::text) THEN
    RAISE EXCEPTION 'save_tournament: neues Team oder Spiel mit fremder Turnier-Kennung' USING ERRCODE = '22023';
  END IF;

  -- Alle Spiel-Kennungen der Aenderungsmenge (einmal bestimmt, nicht erneut verglichen)
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_matches_sched) e WHERE e ->> 'id' IS NULL) THEN
    RAISE EXCEPTION 'save_tournament: Spielzeile ohne Kennung' USING ERRCODE = '22023';
  END IF;
  v_sent := ARRAY(SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(v_matches_sched) e
                  UNION
                  SELECT u FROM unnest(v_match_del) AS u);

  -- -------------------------------------------------------------------------------------------------------------
  -- Schritt 1: Spiele sperren, in Fortschrittsrichtung der Finalrunde (Stufe, dann id). LEFT JOIN: Zeilen ohne
  -- erreichbare Quelle (Kreis, Tiefe > 8, fehlendes Quellspiel) fallen nicht heraus, sie bekommen Stufe 0.
  -- -------------------------------------------------------------------------------------------------------------
  IF cardinality(v_sent) > 0 THEN
    SELECT coalesce(array_agg(g.id), ARRAY[]::uuid[]) INTO v_gesperrt
      FROM (
        WITH RECURSIVE kette(id, stufe) AS (
          SELECT m.id, 0
            FROM public.matches m
           WHERE m.tournament_id = p_tournament_id
             AND coalesce(m.slot_a_source, m.origin_a) ->> 'kind' IS DISTINCT FROM 'matchResult'
             AND coalesce(m.slot_b_source, m.origin_b) ->> 'kind' IS DISTINCT FROM 'matchResult'
          UNION
          SELECT f.id, k.stufe + 1
            FROM kette k
            JOIN public.matches f
              ON f.tournament_id = p_tournament_id
             AND ((coalesce(f.slot_a_source, f.origin_a) ->> 'kind' = 'matchResult'
                   AND coalesce(f.slot_a_source, f.origin_a) ->> 'matchId' = k.id::text)
               OR (coalesce(f.slot_b_source, f.origin_b) ->> 'kind' = 'matchResult'
                   AND coalesce(f.slot_b_source, f.origin_b) ->> 'matchId' = k.id::text))
           WHERE k.stufe < 8
        ), stufe AS (
          SELECT kette.id, max(kette.stufe) AS stufe FROM kette GROUP BY kette.id
        )
        SELECT m.id
          FROM public.matches m
          LEFT JOIN stufe s ON s.id = m.id
         WHERE m.tournament_id = p_tournament_id
           AND m.id = ANY (v_sent)
         ORDER BY coalesce(s.stufe, 0), m.id
           FOR UPDATE OF m
      ) g;
  END IF;

  -- -------------------------------------------------------------------------------------------------------------
  -- Schritt 2: Turnierzeile mit Versionspruefung (RLS wie die heutige PATCH-Anweisung)
  -- -------------------------------------------------------------------------------------------------------------
  SELECT string_agg(format('%1$I = r.%1$I', k), ', ' ORDER BY k) INTO v_sets
    FROM jsonb_object_keys(p_tournament) AS k
   WHERE k NOT IN ('id', 'version', 'save_fingerprint');
  v_sets := coalesce(v_sets || ', ', '') || 'version = t.version + 1, save_fingerprint = $3';

  PERFORM set_config('hf.save_tournament', 'on', true);
  EXECUTE format('UPDATE public.tournaments t SET %s FROM jsonb_populate_record(NULL::public.tournaments, $2) r '
                 'WHERE t.id = $1 AND t.version = $4 RETURNING t.version', v_sets)
     INTO v_new_ver
    USING p_tournament_id, p_tournament, p_fingerprint, p_expected_version;
  PERFORM set_config('hf.save_tournament', 'off', true);

  -- -------------------------------------------------------------------------------------------------------------
  -- Schritt 3: bei 0 Zeilen einordnen (ein einfaches SELECT ohne Sperre; wer die Zeile sieht, bekommt conflict, auch ohne Recht)
  -- -------------------------------------------------------------------------------------------------------------
  IF v_new_ver IS NULL THEN
    SELECT t.version, t.save_fingerprint, true INTO v_cur_ver, v_cur_fp, v_found
      FROM public.tournaments t WHERE t.id = p_tournament_id;
    IF NOT coalesce(v_found, false) THEN
      IF p_must_exist THEN
        RETURN jsonb_build_object('status', 'gone', 'version', NULL);     -- @FU-123: nicht neu anlegen
      END IF;
      -- @FU-124: noch nie in der Cloud -> Neuanlage mit Version 1 (Rechte INSERT wie heute)
      v_row := (p_tournament - 'version' - 'save_fingerprint')
               || jsonb_build_object('id', p_tournament_id, 'version', 1, 'save_fingerprint', p_fingerprint);
      SELECT string_agg(quote_ident(k), ', ' ORDER BY k) INTO v_cols FROM jsonb_object_keys(v_row) AS k;
      EXECUTE format('INSERT INTO public.tournaments (%1$s) SELECT %1$s FROM jsonb_populate_record(NULL::public.tournaments, $1)', v_cols)
        USING v_row;
      v_new_ver := 1;
    ELSIF v_cur_ver = p_expected_version + 1 AND v_cur_fp IS NOT DISTINCT FROM p_fingerprint THEN
      RETURN jsonb_build_object('status', 'already_applied', 'version', v_cur_ver);   -- eigener Stand, Antwort ging verloren
    ELSE
      RETURN jsonb_build_object('status', 'conflict', 'version', v_cur_ver);          -- @FU-126: echte Fremdaenderung
    END IF;
  END IF;

  -- -------------------------------------------------------------------------------------------------------------
  -- Zaehlpruefung der Sperren: jede gesendete Spiel-Kennung ist gesperrt (Helfer ohne Recht sperren nichts und erreichen
  -- diese Stelle nicht, sie bekommen oben conflict). Fremde oder verschwundene Kennung: alles rollt zurueck.
  -- -------------------------------------------------------------------------------------------------------------
  IF cardinality(v_gesperrt) <> cardinality(v_sent) THEN
    RAISE EXCEPTION 'save_tournament: % von % Spielen gesperrt (fremde, verschwundene oder nicht aenderbare Kennung)',
      cardinality(v_gesperrt), cardinality(v_sent) USING ERRCODE = 'P0001';
  END IF;

  -- -------------------------------------------------------------------------------------------------------------
  -- Schritt 4: Teams (VOR den Spielen: ein neues Spiel darf nur auf ein vorhandenes Team zeigen)
  -- -------------------------------------------------------------------------------------------------------------
  IF jsonb_array_length(v_team_renames) > 0 THEN
    WITH u AS (
      UPDATE public.teams t SET name = r.name
        FROM jsonb_to_recordset(v_team_renames) AS r(id uuid, name text)
       WHERE t.id = r.id AND t.tournament_id = p_tournament_id
      RETURNING t.id)
    SELECT count(*) INTO v_n FROM u;
    IF v_n <> jsonb_array_length(v_team_renames) THEN
      RAISE EXCEPTION 'save_tournament: % von % Teams umbenannt (0 Zeilen: keine Berechtigung?)', v_n, jsonb_array_length(v_team_renames)
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF jsonb_array_length(v_teams_new) > 0 THEN
    SELECT string_agg(quote_ident(k), ', ' ORDER BY k) INTO v_cols
      FROM (SELECT DISTINCT jsonb_object_keys(e) AS k FROM jsonb_array_elements(v_teams_new) e) x;
    EXECUTE format('INSERT INTO public.teams (%1$s) SELECT %1$s FROM jsonb_populate_recordset(NULL::public.teams, $1)', v_cols)
      USING v_teams_new;
  END IF;

  IF jsonb_array_length(v_teams_changed) > 0 THEN
    SELECT count(*) INTO v_n FROM jsonb_array_elements(v_teams_changed) e
      JOIN public.teams t ON t.id = (e ->> 'id')::uuid AND t.tournament_id = p_tournament_id;
    IF v_n <> jsonb_array_length(v_teams_changed) THEN
      RAISE EXCEPTION 'save_tournament: % von % Teams gibt es im Turnier', v_n, jsonb_array_length(v_teams_changed) USING ERRCODE = 'P0001';
    END IF;
    SELECT string_agg(format('%1$I = d.%1$I', k), ', ' ORDER BY k),
           string_agg(format('t.%I', k), ', ' ORDER BY k),
           string_agg(format('r.%I', k), ', ' ORDER BY k)
      INTO v_sets, v_cmp_t, v_cmp_r
      FROM (SELECT DISTINCT jsonb_object_keys(e) AS k FROM jsonb_array_elements(v_teams_changed) e) x
     WHERE k NOT IN ('id', 'tournament_id');
    IF v_sets IS NOT NULL THEN
      EXECUTE format(
        'WITH r AS (SELECT * FROM jsonb_populate_recordset(NULL::public.teams, $2)), '
        'diff AS (SELECT r.* FROM r JOIN public.teams t ON t.id = r.id AND t.tournament_id = $1 WHERE (%s) IS DISTINCT FROM (%s)), '
        'upd AS (UPDATE public.teams t SET %s FROM diff d WHERE t.id = d.id AND t.tournament_id = $1 RETURNING t.id) '
        'SELECT (SELECT count(*) FROM diff), (SELECT count(*) FROM upd)', v_cmp_t, v_cmp_r, v_sets)
        INTO v_expected, v_n
        USING p_tournament_id, v_teams_changed;
      IF v_expected <> v_n THEN
        RAISE EXCEPTION 'save_tournament: % von % Teams geaendert (0 Zeilen: keine Berechtigung?)', v_n, v_expected USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  -- -------------------------------------------------------------------------------------------------------------
  -- Schritt 5: Spiele (nur gesperrte Kennungen). Loeschen, neu einfuegen, bestehende im Zeitplan aendern.
  -- -------------------------------------------------------------------------------------------------------------
  IF cardinality(v_match_del) > 0 THEN
    WITH d AS (
      DELETE FROM public.matches m
       WHERE m.id = ANY (v_match_del) AND m.tournament_id = p_tournament_id AND m.id = ANY (v_gesperrt)
      RETURNING m.id)
    SELECT count(*) INTO v_n FROM d;
    IF v_n <> cardinality(v_match_del) THEN
      RAISE EXCEPTION 'save_tournament: % von % Spielen geloescht (0 Zeilen: keine Berechtigung?)', v_n, cardinality(v_match_del)
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF jsonb_array_length(v_matches_new) > 0 THEN
    SELECT string_agg(quote_ident(k), ', ' ORDER BY k) INTO v_cols
      FROM (SELECT DISTINCT jsonb_object_keys(e) AS k FROM jsonb_array_elements(v_matches_new) e) x;
    EXECUTE format('INSERT INTO public.matches (%1$s) SELECT %1$s FROM jsonb_populate_recordset(NULL::public.matches, $1) '
                   'ON CONFLICT (id) DO NOTHING', v_cols)
      USING v_matches_new;
  END IF;

  IF jsonb_array_length(v_matches_sched) > 0 THEN
    -- Eine Satz-Anweisung. Besetzungsregel @TM-027 gegen die gesperrte Zeile (m): lokal offene Seite + am Server besetzt -> Server-Wert.
    WITH r AS (
      SELECT * FROM jsonb_populate_recordset(NULL::public.matches, v_matches_sched)
    ), ziel AS (
      SELECT r.id,
             CASE WHEN r.team_a_id IS NULL AND m.team_a_id IS NOT NULL THEN m.team_a_id ELSE r.team_a_id END AS team_a_id,
             CASE WHEN r.team_a_id IS NULL AND m.team_a_id IS NOT NULL THEN m.slot_a_source ELSE r.slot_a_source END AS slot_a_source,
             CASE WHEN r.team_b_id IS NULL AND m.team_b_id IS NOT NULL THEN m.team_b_id ELSE r.team_b_id END AS team_b_id,
             CASE WHEN r.team_b_id IS NULL AND m.team_b_id IS NOT NULL THEN m.slot_b_source ELSE r.slot_b_source END AS slot_b_source,
             r.team_a_placeholder, r.team_b_placeholder, r.round, r.field, r.slot, r.group_letter, r.is_final, r.final_type,
             r.label, r.scheduled_start, r.original_start, r.match_number, r.phase, r.referee_number
        FROM r
        JOIN public.matches m ON m.id = r.id AND m.tournament_id = p_tournament_id
       WHERE m.id = ANY (v_gesperrt)
    ), diff AS (
      SELECT z.*
        FROM ziel z
        JOIN public.matches m ON m.id = z.id
       WHERE (m.team_a_id, m.team_b_id, m.slot_a_source, m.slot_b_source, m.team_a_placeholder, m.team_b_placeholder, m.round, m.field,
              m.slot, m.group_letter, m.is_final, m.final_type, m.label, m.scheduled_start, m.original_start, m.match_number, m.phase,
              m.referee_number)
             IS DISTINCT FROM
             (z.team_a_id, z.team_b_id, z.slot_a_source, z.slot_b_source, z.team_a_placeholder, z.team_b_placeholder, z.round, z.field,
              z.slot, z.group_letter, z.is_final, z.final_type, z.label, z.scheduled_start, z.original_start, z.match_number, z.phase,
              z.referee_number)
    ), upd AS (
      UPDATE public.matches m
         SET team_a_id = d.team_a_id, team_b_id = d.team_b_id, slot_a_source = d.slot_a_source, slot_b_source = d.slot_b_source,
             team_a_placeholder = d.team_a_placeholder, team_b_placeholder = d.team_b_placeholder, round = d.round, field = d.field,
             slot = d.slot, group_letter = d.group_letter, is_final = d.is_final, final_type = d.final_type, label = d.label,
             scheduled_start = d.scheduled_start, original_start = d.original_start, match_number = d.match_number, phase = d.phase,
             referee_number = d.referee_number
        FROM diff d
       WHERE m.id = d.id AND m.tournament_id = p_tournament_id AND m.id = ANY (v_gesperrt)
      RETURNING m.id
    )
    SELECT (SELECT count(*) FROM diff), (SELECT count(*) FROM upd) INTO v_expected, v_n;
    IF v_expected <> v_n THEN
      RAISE EXCEPTION 'save_tournament: % von % Spielen geaendert (0 Zeilen: keine Berechtigung?)', v_n, v_expected USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- -------------------------------------------------------------------------------------------------------------
  -- Schritt 7: Teams loeschen (NACH den Spielen: ein bleibendes Spiel darf nicht auf ein geloeschtes Team zeigen)
  -- -------------------------------------------------------------------------------------------------------------
  IF cardinality(v_team_del) > 0 THEN
    WITH d AS (
      DELETE FROM public.teams t WHERE t.id = ANY (v_team_del) AND t.tournament_id = p_tournament_id RETURNING t.id)
    SELECT count(*) INTO v_n FROM d;
    IF v_n <> cardinality(v_team_del) THEN
      RAISE EXCEPTION 'save_tournament: % von % Teams geloescht (0 Zeilen: keine Berechtigung?)', v_n, cardinality(v_team_del)
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN jsonb_build_object('status', 'ok', 'version', v_new_ver);
END;
$$;

COMMENT ON FUNCTION public.save_tournament(uuid, integer, text, boolean, jsonb, jsonb, jsonb, jsonb, uuid[], jsonb, jsonb, uuid[]) IS
  'Weg 3 (@FU-140): speichert das ganze Turnier in einer Transaktion. SECURITY INVOKER: dieselben Policies und Schutz-Ausloeser wie die
   einzelnen Anfragen. Rueckgabe {status: ok|already_applied|conflict|gone, version}. Spiele werden in Fortschrittsrichtung der
   Finalrunde (Stufe, id) VOR der Turnierzeile gesperrt (Reihenfolge wie matches_advance_knockout und complete_group). Ueberschreibt nie
   Spielstand-Spalten; eine am Server besetzte Seite bleibt (@TM-027). Kein EXECUTE fuer anon.';

REVOKE ALL ON FUNCTION public.save_tournament(uuid, integer, text, boolean, jsonb, jsonb, jsonb, jsonb, uuid[], jsonb, jsonb, uuid[])
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.save_tournament(uuid, integer, text, boolean, jsonb, jsonb, jsonb, jsonb, uuid[], jsonb, jsonb, uuid[])
  TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
