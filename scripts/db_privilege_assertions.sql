-- db_privilege_assertions.sql — feste Liste von Spalten-/Funktions-/Tabellenrechten (R6).
--
-- Warum das hier und nicht im Textdiff/Katalogvergleich von db-drift-check.sh: Beide Beine dort
-- laufen gegen Dumps mit `--no-privileges` (siehe Kopfkommentar des Skripts und
-- supabase/migrations/README.md) — GRANT/REVOKE-Anweisungen sind für sie unsichtbar. Ein Live-
-- GRANT SELECT ON profiles TO anon (die genaue Lücke, die 20260924_001_restrict_profiles.sql
-- schließt) würde vom Textdiff NIE bemerkt. Diese Datei prüft deshalb LIVE, über die
-- eingebauten has_column_privilege()/has_function_privilege()/has_table_privilege()-Funktionen,
-- die für jede Rolle ausführbar sind (kein Superuser/Owner nötig — im Wegwerf-Container mit
-- einer eigens angelegten, rechtelosen Rolle gegengeprüft, siehe Report).
--
-- Fixrunde 1 (task-R6-review.md, L1+L2+M1): Die ursprüngliche Liste hatte 11 Zeilen und prüfte
-- nur "endet keine Zeile auf |f" — eine geleerte oder auf Kommentare gekürzte Datei wäre dadurch
-- ebenfalls "grün" gewesen (L2, Befund 1). scripts/db-drift-check.sh erzwingt deshalb zusätzlich
-- eine FESTE NAMENSLISTE (PRIVILEGE_ASSERTION_NAMES) — jede fehlende oder unerwartete Zeile ist
-- ein Fehler, unabhängig vom "|f"-Check. Ergänzt wurden außerdem (L1) MAINTAIN (seit PG17 Teil
-- von "ALL", vom alten REVOKE mit Einzelliste übersehen — anon/authenticated konnten
-- LOCK TABLE/ANALYZE auf profiles ausführen) und (L2) INSERT/DELETE/TRUNCATE auf profiles sowie
-- UPDATE auf email/auth_provider (ein UPDATE-Recht dort wäre ein echter Angriff: Nutzer setzt
-- die eigene email auf die des Opfers und auth_provider='google', die RPC bestätigt das dann für
-- den Angreifer). Dazu (M1) anon-no-select-profiles-display-name, weil der anon-GRANT auf
-- profiles seit Fixrunde 1 komplett entfällt (siehe Migrations-Kopfkommentar, Abschnitt M1).
--
-- Ausführung: von scripts/db-drift-check.sh per `psql --dbname="$SUPABASE_DB_READONLY_URL" -f`
-- unter der nur-lesenden Rolle ci_schema_reader. Gibt eine Zeile pro Prüfung aus:
-- "<name>|t" (grün) oder "<name>|f" (rot). Das aufrufende Skript wertet jedes "|f" als Fehler
-- UND vergleicht die Namensliste gegen PRIVILEGE_ASSERTION_NAMES (siehe dort).
--
-- Positivkontrollen (die letzten Zeilen) sind Pflicht, sonst wäre die Assertion vakuum-grün: sie
-- müssen "t" liefern, sonst hat schon die Messmethode selbst ein Problem (z.B. falscher Rollen-
-- oder Funktionsname), nicht erst der geprüfte Zustand.
--
-- R5b (task-R5b-brief.md, Abschnitt 4): public.role_permissions -- anon bekommt GAR KEIN
-- Tabellenrecht (REVOKE ALL), authenticated NUR SELECT (kein INSERT/UPDATE/DELETE), und
-- ci_schema_reader bekommt SELECT dazu (siehe Migrationskommentar an der Tabelle für die
-- Begründung: diese eine Tabelle braucht echten Zeilenzugriff für die nur-lesende CI-Rolle,
-- anders als jede andere Tabelle -- has_table_privilege() prüft hier nur den GRANT, nicht die
-- RLS-Policy; der eigentliche Zeileninhalt wird separat live verglichen, siehe
-- scripts/db-drift-check.sh, Abschnitt "role_permissions-Inhalt vs. rolePermissions.json").

\pset format unaligned
\pset tuples_only on
\pset fieldsep '|'

-- Tabellenrechte (L1: REVOKE ALL statt Einzelliste — MAINTAIN nicht vergessen; L2: INSERT/
-- DELETE/TRUNCATE ergänzt). anon hat seit Fixrunde 1 (M1) GAR KEIN Tabellenrecht mehr auf
-- profiles, authenticated nur die unten einzeln geprüften Spalten-GRANTs.
SELECT 'anon-no-insert-profiles' AS name,
       NOT has_table_privilege('anon', 'public.profiles', 'INSERT') AS ok
UNION ALL
SELECT 'authenticated-no-insert-profiles',
       NOT has_table_privilege('authenticated', 'public.profiles', 'INSERT')
UNION ALL
SELECT 'anon-no-delete-profiles',
       NOT has_table_privilege('anon', 'public.profiles', 'DELETE')
UNION ALL
SELECT 'authenticated-no-delete-profiles',
       NOT has_table_privilege('authenticated', 'public.profiles', 'DELETE')
UNION ALL
SELECT 'anon-no-truncate-profiles',
       NOT has_table_privilege('anon', 'public.profiles', 'TRUNCATE')
UNION ALL
SELECT 'authenticated-no-truncate-profiles',
       NOT has_table_privilege('authenticated', 'public.profiles', 'TRUNCATE')
UNION ALL
SELECT 'anon-no-maintain-profiles',
       NOT has_table_privilege('anon', 'public.profiles', 'MAINTAIN')
UNION ALL
SELECT 'authenticated-no-maintain-profiles',
       NOT has_table_privilege('authenticated', 'public.profiles', 'MAINTAIN')
UNION ALL
-- Spalten-SELECT
SELECT 'anon-no-select-profiles-email',
       NOT has_column_privilege('anon', 'public.profiles', 'email', 'SELECT')
UNION ALL
SELECT 'authenticated-no-select-profiles-email',
       NOT has_column_privilege('authenticated', 'public.profiles', 'email', 'SELECT')
UNION ALL
SELECT 'anon-no-select-profiles-auth-provider',
       NOT has_column_privilege('anon', 'public.profiles', 'auth_provider', 'SELECT')
UNION ALL
SELECT 'authenticated-no-select-profiles-auth-provider',
       NOT has_column_privilege('authenticated', 'public.profiles', 'auth_provider', 'SELECT')
UNION ALL
SELECT 'anon-no-select-profiles-preferences',
       NOT has_column_privilege('anon', 'public.profiles', 'preferences', 'SELECT')
UNION ALL
SELECT 'authenticated-no-select-profiles-preferences',
       NOT has_column_privilege('authenticated', 'public.profiles', 'preferences', 'SELECT')
UNION ALL
SELECT 'anon-no-select-profiles-display-name',
       NOT has_column_privilege('anon', 'public.profiles', 'display_name', 'SELECT')
UNION ALL
-- Spalten-UPDATE
SELECT 'authenticated-no-update-profiles-role',
       NOT has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE')
UNION ALL
SELECT 'authenticated-no-update-profiles-email',
       NOT has_column_privilege('authenticated', 'public.profiles', 'email', 'UPDATE')
UNION ALL
SELECT 'authenticated-no-update-profiles-auth-provider',
       NOT has_column_privilege('authenticated', 'public.profiles', 'auth_provider', 'UPDATE')
UNION ALL
-- Funktionsrechte
SELECT 'anon-no-execute-merge-user-data',
       NOT has_function_privilege('anon', 'public.merge_user_data(uuid,uuid)', 'EXECUTE')
UNION ALL
SELECT 'authenticated-no-execute-merge-user-data',
       NOT has_function_privilege('authenticated', 'public.merge_user_data(uuid,uuid)', 'EXECUTE')
UNION ALL
-- R5b: role_permissions -- anon nichts, authenticated nur SELECT.
SELECT 'anon-no-select-role-permissions',
       NOT has_table_privilege('anon', 'public.role_permissions', 'SELECT')
UNION ALL
SELECT 'authenticated-no-insert-role-permissions',
       NOT has_table_privilege('authenticated', 'public.role_permissions', 'INSERT')
UNION ALL
SELECT 'authenticated-no-update-role-permissions',
       NOT has_table_privilege('authenticated', 'public.role_permissions', 'UPDATE')
UNION ALL
SELECT 'authenticated-no-delete-role-permissions',
       NOT has_table_privilege('authenticated', 'public.role_permissions', 'DELETE')
UNION ALL
-- Positivkontrollen (siehe Kopfkommentar) — müssen "t" sein.
SELECT 'positive-authenticated-select-display-name',
       has_column_privilege('authenticated', 'public.profiles', 'display_name', 'SELECT')
UNION ALL
SELECT 'positive-anon-execute-auth-provider-for-email',
       has_function_privilege('anon', 'public.auth_provider_for_email(text)', 'EXECUTE')
UNION ALL
SELECT 'positive-authenticated-select-role-permissions',
       has_table_privilege('authenticated', 'public.role_permissions', 'SELECT')
UNION ALL
SELECT 'positive-ci-schema-reader-select-role-permissions',
       has_table_privilege('ci_schema_reader', 'public.role_permissions', 'SELECT')
UNION ALL
-- R7-Fixrunde 1 (N-4, final-review-2.md): Ohne diese beiden Zeilen bliebe ein Live-ACL-Drift
-- (ein versehentliches REVOKE EXECUTE) dem Drift-Check verborgen, obwohl der Container-Harness
-- ihn fängt (DB-Mutation M4 des Reviews: EXECUTE auf is_active_tournament_member für anon
-- entzogen → Public-Read-Stichprobe wird ROT) — die beiden Umgebungen prüfen unterschiedliche
-- Dinge (Wegwerf-Container vs. Live-ACL), beide müssen dieselbe Lücke fangen können. Die Folge
-- eines Live-Drifts wäre der stille Ausfall von Public View und Monitoren (anonymer Zugriff auf
-- ein öffentliches Turnier läuft über genau diese beiden Funktionen).
SELECT 'positive-anon-execute-is-active-tournament-member',
       has_function_privilege('anon', 'public.is_active_tournament_member(uuid)', 'EXECUTE')
UNION ALL
SELECT 'positive-anon-execute-has-tournament-permission',
       has_function_privilege('anon', 'public.has_tournament_permission(uuid,text)', 'EXECUTE')
UNION ALL
-- B2 (.superpowers/sdd/2026-09-25-pr-b-schreibweg/task-B2-brief.md, R16/R17): match_event_authors
-- ist NICHT oeffentlich -- anon bekommt GAR KEIN Tabellenrecht (REVOKE ALL), authenticated darf
-- nur SELECT (die Zeilen selbst filtert has_tournament_permission(..., 'writeMatchData') in der
-- Policy -- kein INSERT/UPDATE/DELETE, nur append_match_events (B3b) schreibt hier).
SELECT 'anon-no-select-match-event-authors',
       NOT has_table_privilege('anon', 'public.match_event_authors', 'SELECT')
UNION ALL
SELECT 'authenticated-no-insert-match-event-authors',
       NOT has_table_privilege('authenticated', 'public.match_event_authors', 'INSERT')
UNION ALL
SELECT 'authenticated-no-update-match-event-authors',
       NOT has_table_privilege('authenticated', 'public.match_event_authors', 'UPDATE')
UNION ALL
SELECT 'authenticated-no-delete-match-event-authors',
       NOT has_table_privilege('authenticated', 'public.match_event_authors', 'DELETE')
UNION ALL
-- match_transitions/app_config: anon+authenticated+ci_schema_reader duerfen lesen, niemand darf
-- per Rolle schreiben (nur eine NEUE Migration schreibt, siehe Migrationskommentare).
SELECT 'authenticated-no-insert-match-transitions',
       NOT has_table_privilege('authenticated', 'public.match_transitions', 'INSERT')
UNION ALL
SELECT 'authenticated-no-update-match-transitions',
       NOT has_table_privilege('authenticated', 'public.match_transitions', 'UPDATE')
UNION ALL
SELECT 'authenticated-no-delete-match-transitions',
       NOT has_table_privilege('authenticated', 'public.match_transitions', 'DELETE')
UNION ALL
SELECT 'authenticated-no-insert-app-config',
       NOT has_table_privilege('authenticated', 'public.app_config', 'INSERT')
UNION ALL
SELECT 'authenticated-no-update-app-config',
       NOT has_table_privilege('authenticated', 'public.app_config', 'UPDATE')
UNION ALL
SELECT 'authenticated-no-delete-app-config',
       NOT has_table_privilege('authenticated', 'public.app_config', 'DELETE')
UNION ALL
SELECT 'positive-authenticated-select-match-event-authors',
       has_table_privilege('authenticated', 'public.match_event_authors', 'SELECT')
UNION ALL
-- Abschluss-Fixrunde (final-review-B.md, I1): ohne diesen GRANT scheitert pg_dump --schema-only
-- (scripts/db-drift-check.sh, Live-Dump als ci_schema_reader) live mit "permission denied for
-- table match_event_authors", sobald diese Migration eingespielt ist -- die Tabelle hat (anders
-- als match_transitions/app_config) keine eigene SELECT-Policy fuer ci_schema_reader, RLS liefert
-- also weiterhin 0 Zeilen; dieser GRANT sichert nur den Schema-Dump ab, keinen Datenzugriff.
SELECT 'positive-ci-schema-reader-select-match-event-authors',
       has_table_privilege('ci_schema_reader', 'public.match_event_authors', 'SELECT')
UNION ALL
SELECT 'positive-anon-select-match-transitions',
       has_table_privilege('anon', 'public.match_transitions', 'SELECT')
UNION ALL
SELECT 'positive-ci-schema-reader-select-match-transitions',
       has_table_privilege('ci_schema_reader', 'public.match_transitions', 'SELECT')
UNION ALL
SELECT 'positive-anon-select-app-config',
       has_table_privilege('anon', 'public.app_config', 'SELECT')
UNION ALL
SELECT 'positive-ci-schema-reader-select-app-config',
       has_table_privilege('ci_schema_reader', 'public.app_config', 'SELECT')
UNION ALL
-- B3a (.superpowers/sdd/2026-09-25-pr-b-schreibweg/task-B3a-brief.md, R17; Fixrunde 1: Review
-- M7, Ruling S12) -- SQL-Rechenfunktion (supabase/migrations/20260928_002_match_engine.sql):
-- 6 Funktionen in public + 35 interne Teilfunktionen im nicht exponierten Schema match_engine = 41.
-- compute_match_state ist STABLE, die anderen 40 IMMUTABLE; keine ist SECURITY DEFINER (RLS gilt);
-- alle haben search_path=public, pg_temp; keine hat EXECUTE fuer PUBLIC (auch nicht implizit:
-- proacl IS NULL hiesse Standard-EXECUTE fuer PUBLIC); das Schema match_engine hat kein USAGE fuer
-- PUBLIC; in public liegt kein match__-Helfer mehr. Die Zahlen sind fest, damit ein fehlender
-- Einspielvorgang nicht vakuum-gruen wird -- neue Helfer muessen sie mitziehen. B3b
-- (20260928_003) fuegt sechs IMMUTABLE-Helfer in match_engine hinzu: 41 + 6 = 47 (46 IMMUTABLE).
-- C0b (20261001_001_amend_event.sql) fuegt vier IMMUTABLE-Helfer hinzu (detail_value_valid,
-- detail_fields, details_from_payload, apply_amend) und ersetzt enter_decision(jsonb,text) durch
-- enter_decision(jsonb,text,numeric): 47 + 4 = 51 (50 IMMUTABLE).
-- A-02 (20261003_001_match_slots.sql) fuegt den IMMUTABLE-Pruefhelfer slot_source_valid(jsonb) fuer
-- die CHECKs matches_slot_x_source_valid hinzu: 51 + 1 = 52 (51 IMMUTABLE).
SELECT 'compute-match-state-security-invoker',
       NOT (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = 'public.compute_match_state(uuid)'::regprocedure)
UNION ALL
SELECT 'compute-match-state-stable',
       (SELECT p.provolatile = 's' FROM pg_proc p WHERE p.oid = 'public.compute_match_state(uuid)'::regprocedure)
UNION ALL
SELECT 'match-apply-event-immutable',
       (SELECT p.provolatile = 'i' FROM pg_proc p
         WHERE p.oid = 'public.match_apply_event(jsonb,jsonb,jsonb,jsonb)'::regprocedure)
UNION ALL
-- A-13b-S (20261110_006): Zaehlung und Eigenschaften gelten fuer die Rechenfunktion; die zehn Hilfen fuer „Gruppe
-- abschliessen“ (group_key ... conflict_or_reject) im selben Schema sind ausgenommen und eigens geprueft.
SELECT 'match-engine-function-count-52',
       (SELECT count(*) = 52 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE ((n.nspname = 'match_engine' AND p.proname NOT IN ('group_key', 'group_state', 'places_to_play_out', 'same_team_set', 'standing_decision_valid', 'shared_allowed', 'write_side', 'add_notice', 'apply_follow_up', 'conflict_or_reject') AND p.proname <> 'plan_group_sides'
                                  -- A-21a-S (20261113_003): Abschluss-Hilfen, nur aus Server-Funktionen (lifecycle-helpers-no-client-execute)
                                  AND p.proname NOT IN ('tournament_state', 'match_winner', 'finish_open_items', 'finish_warnings', 'json_int_between', 'json_text_length_between', 'final_standing_row_valid', 'scorer_row_valid', 'final_standings_shape_valid', 'place_numbers_valid', 'final_standings_consistent', 'closed_intake', 'actor_name', 'final_standings_payload')
                                  -- A-35 (20261117_005): Klaerungs-Hilfen, nur aus append_match_events (klaerungsliste-helpers-no-client-execute)
                                  AND p.proname NOT IN ('rights_change', 'review_store', 'review_repeat', 'review_route', 'review_target_check', 'review_copy', 'revoked_intake')
                                  -- B2 (20261130_001): K.-o.-Weiterrueck-Hilfen, nur aus dem Ausloeser matches_advance_knockout (ko-weiterrueck-functions-no-client-execute)
                                  AND p.proname NOT IN ('knockout_winner_side', 'advance_knockout'))
              OR (n.nspname = 'public' AND p.proname IN ('match_initial_state', 'match_apply_event',
                  'match_continue', 'match_reduce', 'match_server_state', 'compute_match_state'))))
UNION ALL
SELECT 'match-engine-immutable-count-51',
       (SELECT count(*) = 51 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE ((n.nspname = 'match_engine' AND p.proname NOT IN ('group_key', 'group_state', 'places_to_play_out', 'same_team_set', 'standing_decision_valid', 'shared_allowed', 'write_side', 'add_notice', 'apply_follow_up', 'conflict_or_reject') AND p.proname <> 'plan_group_sides'
                                  -- A-21a-S (20261113_003): Abschluss-Hilfen, nur aus Server-Funktionen (lifecycle-helpers-no-client-execute)
                                  AND p.proname NOT IN ('tournament_state', 'match_winner', 'finish_open_items', 'finish_warnings', 'json_int_between', 'json_text_length_between', 'final_standing_row_valid', 'scorer_row_valid', 'final_standings_shape_valid', 'place_numbers_valid', 'final_standings_consistent', 'closed_intake', 'actor_name', 'final_standings_payload')
                                  -- A-35 (20261117_005): Klaerungs-Hilfen, nur aus append_match_events (klaerungsliste-helpers-no-client-execute)
                                  AND p.proname NOT IN ('rights_change', 'review_store', 'review_repeat', 'review_route', 'review_target_check', 'review_copy', 'revoked_intake')
                                  -- B2 (20261130_001): K.-o.-Weiterrueck-Hilfen, nur aus dem Ausloeser matches_advance_knockout (ko-weiterrueck-functions-no-client-execute)
                                  AND p.proname NOT IN ('knockout_winner_side', 'advance_knockout'))
              OR (n.nspname = 'public' AND p.proname IN ('match_initial_state', 'match_apply_event',
                  'match_continue', 'match_reduce', 'match_server_state', 'compute_match_state'))) AND p.provolatile = 'i')
UNION ALL
SELECT 'match-engine-no-security-definer',
       (SELECT count(*) = 0 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE (n.nspname = 'match_engine'
              OR (n.nspname = 'public' AND p.proname IN ('match_initial_state', 'match_apply_event',
                  'match_continue', 'match_reduce', 'match_server_state', 'compute_match_state'))) AND p.prosecdef)
UNION ALL
SELECT 'match-engine-search-path-all-52',
       (SELECT count(*) = 52 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE ((n.nspname = 'match_engine' AND p.proname NOT IN ('group_key', 'group_state', 'places_to_play_out', 'same_team_set', 'standing_decision_valid', 'shared_allowed', 'write_side', 'add_notice', 'apply_follow_up', 'conflict_or_reject') AND p.proname <> 'plan_group_sides'
                                  -- A-21a-S (20261113_003): Abschluss-Hilfen, nur aus Server-Funktionen (lifecycle-helpers-no-client-execute)
                                  AND p.proname NOT IN ('tournament_state', 'match_winner', 'finish_open_items', 'finish_warnings', 'json_int_between', 'json_text_length_between', 'final_standing_row_valid', 'scorer_row_valid', 'final_standings_shape_valid', 'place_numbers_valid', 'final_standings_consistent', 'closed_intake', 'actor_name', 'final_standings_payload')
                                  -- A-35 (20261117_005): Klaerungs-Hilfen, nur aus append_match_events (klaerungsliste-helpers-no-client-execute)
                                  AND p.proname NOT IN ('rights_change', 'review_store', 'review_repeat', 'review_route', 'review_target_check', 'review_copy', 'revoked_intake')
                                  -- B2 (20261130_001): K.-o.-Weiterrueck-Hilfen, nur aus dem Ausloeser matches_advance_knockout (ko-weiterrueck-functions-no-client-execute)
                                  AND p.proname NOT IN ('knockout_winner_side', 'advance_knockout'))
              OR (n.nspname = 'public' AND p.proname IN ('match_initial_state', 'match_apply_event',
                  'match_continue', 'match_reduce', 'match_server_state', 'compute_match_state'))) AND p.proconfig = ARRAY['search_path=public, pg_temp'])
UNION ALL
SELECT 'match-engine-functions-no-public-execute',
       (SELECT count(*) = 0 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE (n.nspname = 'match_engine'
              OR (n.nspname = 'public' AND p.proname IN ('match_initial_state', 'match_apply_event',
                  'match_continue', 'match_reduce', 'match_server_state', 'compute_match_state'))) AND (p.proacl IS NULL OR EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)))
UNION ALL
SELECT 'match-engine-schema-no-public-usage',
       (SELECT n.nspacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(n.nspacl) a WHERE a.grantee = 0)
          FROM pg_namespace n WHERE n.nspname = 'match_engine')
UNION ALL
SELECT 'no-match-helpers-in-public',
       NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                    WHERE n.nspname = 'public' AND p.proname LIKE 'match\_\_%')
UNION ALL
SELECT 'positive-anon-execute-compute-match-state',
       has_function_privilege('anon', 'public.compute_match_state(uuid)', 'EXECUTE')
UNION ALL
SELECT 'positive-authenticated-execute-compute-match-state',
       has_function_privilege('authenticated', 'public.compute_match_state(uuid)', 'EXECUTE')
UNION ALL
SELECT 'positive-authenticated-execute-match-apply-event',
       has_function_privilege('authenticated', 'public.match_apply_event(jsonb,jsonb,jsonb,jsonb)', 'EXECUTE')
UNION ALL
SELECT 'positive-anon-usage-match-engine',
       has_schema_privilege('anon', 'match_engine', 'USAGE')
UNION ALL
SELECT 'positive-anon-execute-match-engine-payload-valid',
       has_function_privilege('anon', 'match_engine.payload_valid(jsonb,jsonb)', 'EXECUTE')
UNION ALL
-- B3b (.superpowers/sdd/2026-09-25-pr-b-schreibweg/task-B3b-brief.md, R17) -- Schreibweg
-- (supabase/migrations/20260928_003_append_match_events.sql): append_match_events ist SECURITY
-- DEFINER mit festem search_path, EXECUTE nur authenticated (nicht PUBLIC, nicht anon);
-- server_time ist STABLE und fuer anon + authenticated ausfuehrbar; die sechs B3b-Helfer in
-- match_engine braucht nur der Definer (kein EXECUTE fuer anon/authenticated).
SELECT 'append-match-events-security-definer',
       (SELECT p.prosecdef FROM pg_proc p
         WHERE p.oid = 'public.append_match_events(uuid,jsonb,integer,uuid)'::regprocedure)
UNION ALL
SELECT 'append-match-events-search-path',
       (SELECT p.proconfig = ARRAY['search_path=public, pg_temp'] FROM pg_proc p
         WHERE p.oid = 'public.append_match_events(uuid,jsonb,integer,uuid)'::regprocedure)
UNION ALL
SELECT 'append-match-events-no-public-execute',
       (SELECT p.proacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
          FROM pg_proc p WHERE p.oid = 'public.append_match_events(uuid,jsonb,integer,uuid)'::regprocedure)
UNION ALL
SELECT 'anon-no-execute-append-match-events',
       NOT has_function_privilege('anon', 'public.append_match_events(uuid,jsonb,integer,uuid)', 'EXECUTE')
UNION ALL
SELECT 'server-time-stable',
       (SELECT p.provolatile = 's' AND NOT p.prosecdef FROM pg_proc p WHERE p.oid = 'public.server_time()'::regprocedure)
UNION ALL
-- Fixrunde 1 (Review M7): alle sechs B3b-Helfer fuer anon, authenticated UND service_role gesperrt.
SELECT 'b3b-helpers-no-execute-anon-authenticated-service-role',
       NOT EXISTS (
         SELECT 1
           FROM unnest(ARRAY['match_engine.normalize_uuid(jsonb)', 'match_engine.cfg_num(jsonb)',
                             'match_engine.envelope(jsonb,text,text)', 'match_engine.dedupe_key(jsonb)',
                             'match_engine.server_rules(integer,text,integer,integer,jsonb,jsonb,text)',
                             'match_engine.cache_columns(jsonb,jsonb)']) AS f(sig)
          CROSS JOIN unnest(ARRAY['anon', 'authenticated', 'service_role']) AS r(role)
          WHERE has_function_privilege(r.role, f.sig, 'EXECUTE'))
UNION ALL
-- Fixrunde 1 (Nachtrag C3): service_role hat keinen EXECUTE auf append_match_events -- ohne
-- auth.uid() waere der Aufruf ohnehin wirkungslos (42501); least privilege.
SELECT 'service-role-no-execute-append-match-events',
       NOT has_function_privilege('service_role', 'public.append_match_events(uuid,jsonb,integer,uuid)', 'EXECUTE')
UNION ALL
SELECT 'positive-authenticated-execute-append-match-events',
       has_function_privilege('authenticated', 'public.append_match_events(uuid,jsonb,integer,uuid)', 'EXECUTE')
UNION ALL
SELECT 'positive-anon-execute-server-time',
       has_function_privilege('anon', 'public.server_time()', 'EXECUTE')
UNION ALL
SELECT 'positive-authenticated-execute-server-time',
       has_function_privilege('authenticated', 'public.server_time()', 'EXECUTE')
UNION ALL
-- C0b (.superpowers/sdd/2026-09-26-pr-c-ausgang/task-C0b-brief.md, 20261001_001_amend_event.sql):
-- die alte enter_decision-Signatur ist entfernt; alle Engine-Teilfunktionen ausser den sechs
-- definer-only B3b-Helfern sind fuer anon UND authenticated ausfuehrbar (compute_match_state ist
-- SECURITY INVOKER -- fehlt ein Grant, scheitert es sonst erst zur Laufzeit, Review M5); der
-- Spalten-Schutz-Trigger auf matches (V4, Ruling PC2) existiert, ist aktiv, BEFORE UPDATE je Zeile,
-- seine Funktion ist SECURITY INVOKER (current_user-Unterscheidung) mit festem search_path und ohne
-- EXECUTE fuer PUBLIC; sein Helfer public.match_has_engine_events ist SECURITY DEFINER (Fixrunde 1,
-- M1) mit festem search_path, EXECUTE genau fuer anon/authenticated (nicht PUBLIC, nicht
-- service_role). Fixrunde 1 (M6): Objekte ueber to_regprocedure() -- fehlt eines (z. B. live vor
-- dem Einspielen, V7), liefert die Zeile "f" statt die ganze Abfrage abzubrechen.
SELECT 'no-enter-decision-without-at',
       to_regprocedure('match_engine.enter_decision(jsonb,text)') IS NULL
UNION ALL
SELECT 'match-engine-non-b3b-executable-anon-authenticated',
       (SELECT count(*) > 0 AND bool_and(has_function_privilege('anon', p.oid, 'EXECUTE')
                                          AND has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'match_engine'
           AND p.proname NOT IN ('normalize_uuid', 'cfg_num', 'envelope', 'dedupe_key', 'server_rules', 'cache_columns')
           -- A-13b-S (20261110_006): die Hilfen fuer „Gruppe abschliessen“ liegen in match_engine, sind aber nur aus den
           -- Server-Funktionen erreichbar (eigene Assertion group-completion-helpers-no-client-execute).
           AND p.proname NOT IN ('group_key', 'group_state', 'places_to_play_out', 'same_team_set', 'standing_decision_valid', 'shared_allowed', 'write_side', 'add_notice', 'apply_follow_up', 'conflict_or_reject') AND p.proname <> 'plan_group_sides'
                                  -- A-21a-S (20261113_003): Abschluss-Hilfen, nur aus Server-Funktionen (lifecycle-helpers-no-client-execute)
                                  AND p.proname NOT IN ('tournament_state', 'match_winner', 'finish_open_items', 'finish_warnings', 'json_int_between', 'json_text_length_between', 'final_standing_row_valid', 'scorer_row_valid', 'final_standings_shape_valid', 'place_numbers_valid', 'final_standings_consistent', 'closed_intake', 'actor_name', 'final_standings_payload')
                                  -- A-35 (20261117_005): Klaerungs-Hilfen, nur aus append_match_events (klaerungsliste-helpers-no-client-execute)
                                  AND p.proname NOT IN ('rights_change', 'review_store', 'review_repeat', 'review_route', 'review_target_check', 'review_copy', 'revoked_intake')
                                  -- B2 (20261130_001): K.-o.-Weiterrueck-Hilfen, nur aus dem Ausloeser matches_advance_knockout (ko-weiterrueck-functions-no-client-execute)
                                  AND p.proname NOT IN ('knockout_winner_side', 'advance_knockout'))
UNION ALL
SELECT 'positive-anon-execute-match-engine-apply-amend',
       coalesce(has_function_privilege('anon', to_regprocedure('match_engine.apply_amend(jsonb,jsonb)'), 'EXECUTE'), false)
UNION ALL
SELECT 'matches-guard-engine-columns-trigger-active',
       EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgrelid = to_regclass('public.matches') AND t.tgname = 'matches_guard_engine_columns'
                  AND NOT t.tgisinternal AND t.tgenabled = 'O'
                  AND t.tgfoid = to_regprocedure('public.matches_guard_engine_columns()')
                  AND (t.tgtype & 1) = 1 AND (t.tgtype & 2) = 2 AND (t.tgtype & 16) = 16)
UNION ALL
SELECT 'matches-guard-engine-columns-invoker-search-path',
       coalesce((SELECT NOT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp'] FROM pg_proc p
                  WHERE p.oid = to_regprocedure('public.matches_guard_engine_columns()')), false)
UNION ALL
SELECT 'matches-guard-engine-columns-no-public-execute',
       coalesce((SELECT p.proacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.matches_guard_engine_columns()')), false)
UNION ALL
SELECT 'match-has-engine-events-definer-search-path',
       coalesce((SELECT p.prosecdef AND p.provolatile = 's' AND p.proconfig = ARRAY['search_path=public, pg_temp'] FROM pg_proc p
                  WHERE p.oid = to_regprocedure('public.match_has_engine_events(uuid)')), false)
UNION ALL
SELECT 'match-has-engine-events-execute-only-anon-authenticated',
       coalesce((SELECT p.proacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.match_has_engine_events(uuid)')), false)
-- A-36a (20261026_001_match_origin.sql): Herkunft des Platzes unveraenderlich. Trigger BEFORE UPDATE
-- (ROW, BEFORE, UPDATE) aktiv, Trigger-Funktion in public ohne PUBLIC-EXECUTE. Die Zaehlung der
-- match_engine-Funktionen (52) bleibt, die Funktion liegt in public. Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'matches-keep-origin-trigger-active',
       EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgrelid = to_regclass('public.matches') AND t.tgname = 'matches_keep_origin'
                  AND NOT t.tgisinternal AND t.tgenabled = 'O'
                  AND t.tgfoid = to_regprocedure('public.matches_keep_origin()')
                  AND (t.tgtype & 1) = 1 AND (t.tgtype & 2) = 2 AND (t.tgtype & 16) = 16)
UNION ALL
SELECT 'matches-keep-origin-no-public-execute',
       coalesce((SELECT p.proacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.matches_keep_origin()')), false)
-- A-30a (20261028_004_match_kit_colors.sql): getragene Farben. Trigger AFTER INSERT ROW auf match_events (nur
-- MATCH_START, WHEN-Bedingung) und BEFORE INSERT OR UPDATE ROW auf matches aktiv; beide Funktionen in public ohne
-- EXECUTE fuer PUBLIC, anon, authenticated; die Projektion ist SECURITY DEFINER, der Schutz SECURITY INVOKER
-- (current_user-Unterscheidung), beide mit festem search_path. Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'match-events-kit-from-match-start-trigger-active',
       EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgrelid = to_regclass('public.match_events') AND t.tgname = 'match_events_kit_from_match_start'
                  AND NOT t.tgisinternal AND t.tgenabled = 'O'
                  AND t.tgfoid = to_regprocedure('public.matches_kit_from_match_start()')
                  AND (t.tgtype & 1) = 1 AND (t.tgtype & 2) = 0 AND (t.tgtype & 4) = 4 AND (t.tgtype & 16) = 0
                  AND pg_get_triggerdef(t.oid) LIKE '%WHEN ((new.type = ''MATCH_START''::text))%')
UNION ALL
SELECT 'matches-guard-kit-columns-trigger-active',
       EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgrelid = to_regclass('public.matches') AND t.tgname = 'matches_guard_kit_columns'
                  AND NOT t.tgisinternal AND t.tgenabled = 'O'
                  AND t.tgfoid = to_regprocedure('public.matches_guard_kit_columns()')
                  AND (t.tgtype & 1) = 1 AND (t.tgtype & 2) = 2 AND (t.tgtype & 4) = 4 AND (t.tgtype & 16) = 16)
UNION ALL
SELECT 'matches-kit-from-match-start-definer-no-client-execute',
       coalesce((SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']
                        AND p.proacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.matches_kit_from_match_start()')), false)
UNION ALL
SELECT 'matches-guard-kit-columns-invoker-no-client-execute',
       coalesce((SELECT NOT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']
                        AND p.proacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.matches_guard_kit_columns()')), false)
-- R8 (20261118_001_verschieben_server.sql, C-VERSCHIEBEN-NUR-CLIENT): Server-Pruefung beim Verschieben. Trigger
-- BEFORE UPDATE OF scheduled_start, original_start (ROW) aktiv; Funktion SECURITY INVOKER (current_user-Unterscheidung)
-- mit festem search_path, ohne EXECUTE fuer PUBLIC, anon, authenticated; die Aenderungszaehlung zaehlt original_start.
-- Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'matches-guard-schedule-times-trigger-active',
       EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgrelid = to_regclass('public.matches') AND t.tgname = 'matches_guard_schedule_times'
                  AND NOT t.tgisinternal AND t.tgenabled = 'O'
                  AND t.tgfoid = to_regprocedure('public.matches_guard_schedule_times()')
                  AND (t.tgtype & 1) = 1 AND (t.tgtype & 2) = 2 AND (t.tgtype & 4) = 0 AND (t.tgtype & 16) = 16
                  AND pg_get_triggerdef(t.oid) LIKE '%BEFORE UPDATE OF scheduled_start, original_start ON public.matches%')
UNION ALL
SELECT 'matches-guard-schedule-times-invoker-no-client-execute',
       coalesce((SELECT NOT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']
                        AND p.proacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.matches_guard_schedule_times()')), false)
UNION ALL
SELECT 'matches-bump-change-revision-counts-original-start',
       EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgrelid = to_regclass('public.matches') AND t.tgname = 'matches_bump_change_revision'
                  AND NOT t.tgisinternal AND t.tgenabled = 'O'
                  AND pg_get_triggerdef(t.oid) LIKE '%(old.original_start IS DISTINCT FROM new.original_start)%')
UNION ALL
-- A-08h (Befund C-MATCH-EVENTS-DIREKTWEG, @FU-084, @FU-085): Clients schreiben match_events nur noch
-- über append_match_events (SECURITY DEFINER). anon und authenticated haben KEIN INSERT/UPDATE/DELETE
-- auf der Tabelle; SELECT bleibt (Gegenbeispiel unten). Ohne Tabellenrecht kommt ein eindeutiges 42501.
SELECT 'anon-no-insert-match-events',
       NOT has_table_privilege('anon', 'public.match_events', 'INSERT')
UNION ALL
SELECT 'anon-no-update-match-events',
       NOT has_table_privilege('anon', 'public.match_events', 'UPDATE')
UNION ALL
SELECT 'anon-no-delete-match-events',
       NOT has_table_privilege('anon', 'public.match_events', 'DELETE')
UNION ALL
SELECT 'authenticated-no-insert-match-events',
       NOT has_table_privilege('authenticated', 'public.match_events', 'INSERT')
UNION ALL
SELECT 'authenticated-no-update-match-events',
       NOT has_table_privilege('authenticated', 'public.match_events', 'UPDATE')
UNION ALL
SELECT 'authenticated-no-delete-match-events',
       NOT has_table_privilege('authenticated', 'public.match_events', 'DELETE')
UNION ALL
-- Gegenbeispiel: Lesen bleibt (Zuschauer, Monitor, Realtime; match_events_select_v3).
SELECT 'authenticated-select-match-events',
       has_table_privilege('authenticated', 'public.match_events', 'SELECT')
UNION ALL
-- Policy-Ebene: has_table_privilege sieht RLS nicht. Auf match_events gibt es daher keine Policy
-- ausser SELECT (kein INSERT/UPDATE/DELETE/ALL, egal fuer welche Rolle).
SELECT 'match-events-only-select-policy',
       NOT EXISTS (SELECT 1 FROM pg_policies
                    WHERE schemaname = 'public' AND tablename = 'match_events' AND cmd <> 'SELECT')
-- A-10 (20261028_005_guard_all_matches.sql, @EK-060, @FU-090, @TM-027): Spalten-Schutz fuer ALLE Spiele
-- (BEFORE INSERT OR UPDATE, Funktion ohne die Bedingung match_has_engine_events -- faengt die Rueckkehr der
-- Bedingung live), reset_match_results (SECURITY DEFINER, EXECUTE nur authenticated), Zaehlung
-- tournaments.change_revision (Bump-Trigger AFTER UPDATE als SECURITY DEFINER, Schutz-Trigger BEFORE INSERT OR
-- UPDATE als SECURITY INVOKER; beide ohne EXECUTE fuer Clients). Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'matches-guard-engine-columns-insert-and-update',
       EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgrelid = to_regclass('public.matches') AND t.tgname = 'matches_guard_engine_columns'
                  AND NOT t.tgisinternal AND t.tgenabled = 'O'
                  AND t.tgfoid = to_regprocedure('public.matches_guard_engine_columns()')
                  AND (t.tgtype & 1) = 1 AND (t.tgtype & 2) = 2 AND (t.tgtype & 4) = 4 AND (t.tgtype & 16) = 16)
UNION ALL
SELECT 'matches-guard-engine-columns-unconditional',
       coalesce((SELECT p.prosrc NOT LIKE '%match_has_engine_events%' FROM pg_proc p
                  WHERE p.oid = to_regprocedure('public.matches_guard_engine_columns()')), false)
UNION ALL
SELECT 'reset-match-results-definer-search-path',
       coalesce((SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp'] FROM pg_proc p
                  WHERE p.oid = to_regprocedure('public.reset_match_results(uuid,uuid[])')), false)
UNION ALL
SELECT 'reset-match-results-execute-only-authenticated',
       coalesce((SELECT p.proacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.reset_match_results(uuid,uuid[])')), false)
UNION ALL
SELECT 'matches-bump-change-revision-trigger-active',
       EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgrelid = to_regclass('public.matches') AND t.tgname = 'matches_bump_change_revision'
                  AND NOT t.tgisinternal AND t.tgenabled = 'O'
                  AND t.tgfoid = to_regprocedure('public.matches_bump_change_revision()')
                  AND (t.tgtype & 1) = 1 AND (t.tgtype & 2) = 0 AND (t.tgtype & 4) = 0 AND (t.tgtype & 16) = 16)
UNION ALL
SELECT 'matches-bump-change-revision-definer-no-client-execute',
       coalesce((SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']
                        AND p.proacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.matches_bump_change_revision()')), false)
UNION ALL
SELECT 'tournaments-guard-change-revision-trigger-active',
       EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgrelid = to_regclass('public.tournaments') AND t.tgname = 'tournaments_guard_change_revision'
                  AND NOT t.tgisinternal AND t.tgenabled = 'O'
                  AND t.tgfoid = to_regprocedure('public.tournaments_guard_change_revision()')
                  AND (t.tgtype & 1) = 1 AND (t.tgtype & 2) = 2 AND (t.tgtype & 4) = 4 AND (t.tgtype & 16) = 16)
UNION ALL
SELECT 'tournaments-guard-change-revision-invoker-no-client-execute',
       coalesce((SELECT NOT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']
                        AND p.proacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.tournaments_guard_change_revision()')), false)
-- UR (20261028_006_event_author_names.sql, @FU-080, @FU-082, @FU-065): Lesefunktion fuer die Namen der Urheber
-- von Spiel-Eintraegen (SECURITY DEFINER, STABLE, fester search_path; EXECUTE nur authenticated -- anon,
-- service_role und PUBLIC nicht, @FU-065: keine Konto-Angabe fuer Zuschauer/oeffentliche Ansicht).
-- Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'match-event-author-names-definer-search-path',
       coalesce((SELECT p.prosecdef AND p.provolatile = 's' AND p.proconfig = ARRAY['search_path=public, pg_temp'] FROM pg_proc p
                  WHERE p.oid = to_regprocedure('public.match_event_author_names(uuid)')), false)
UNION ALL
SELECT 'match-event-author-names-execute-only-authenticated',
       coalesce((SELECT p.proacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.match_event_author_names(uuid)')), false)
-- SW (20261028_007_entered_shootout_needs_draw.sql, @EK-062): cache_columns nach 20261028_007 -- IMMUTABLE, kein
-- SECURITY DEFINER, fester search_path, kein EXECUTE fuer PUBLIC/anon/authenticated/service_role (nur
-- append_match_events ruft sie als Definer). Regressionswache: schon VOR dem Live-Einspielen "t" (Rechte unveraendert).
UNION ALL
SELECT 'cache-columns-immutable-no-client-execute',
       coalesce((SELECT p.provolatile = 'i' AND NOT p.prosecdef
                        AND p.proconfig = ARRAY['search_path=public, pg_temp']
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0)
                        AND NOT EXISTS (SELECT 1 FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS r(role)
                                         WHERE has_function_privilege(r.role, p.oid, 'EXECUTE'))
                   FROM pg_proc p WHERE p.oid = to_regprocedure('match_engine.cache_columns(jsonb,jsonb)')), false)

-- A-11 (20261110_001_role_permissions_mvp.sql, @ZP-041, @ZM-019, @HE-042): Rechte-Namen inkl. der fuenf MVP-Rechte im
-- CHECK von role_permissions; genau eine UPDATE-Policy auf matches, die (USING und WITH CHECK) manageSchedule prueft
-- und writeMatchData nicht mehr; je eine INSERT-/UPDATE-/DELETE-Policy auf monitors ueber manageScreens statt owner_id.
-- Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'role-permissions-check-mvp-rights',
       coalesce((SELECT bool_and(position(quote_literal(r.name) IN pg_get_constraintdef(c.oid)) > 0)
                   FROM pg_constraint c
                   CROSS JOIN unnest(ARRAY['writeMatchData', 'correctEvents', 'tournamentSettings', 'teams', 'restructure',
                                           'deleteTournament', 'manageMembers', 'leadMatches', 'manageSchedule',
                                           'manageLifecycle', 'manageScreens', 'manageHelpers', 'readDisplay']) AS r(name)
                  WHERE c.conrelid = to_regclass('public.role_permissions') AND c.conname = 'role_permissions_permission_check'), false)
UNION ALL
SELECT 'matches-update-only-manage-schedule',
       coalesce((SELECT count(*) = 1
                        AND bool_and(position('manageSchedule' IN coalesce(p.qual, '')) > 0
                                     AND position('manageSchedule' IN coalesce(p.with_check, '')) > 0)
                        AND NOT bool_or(position('writeMatchData' IN coalesce(p.qual, '') || coalesce(p.with_check, '')) > 0)
                   FROM pg_policies p
                  WHERE p.schemaname = 'public' AND p.tablename = 'matches' AND p.cmd = 'UPDATE'), false)
UNION ALL
SELECT 'monitors-writes-manage-screens',
       coalesce((SELECT count(*) FILTER (WHERE p.cmd = 'INSERT') = 1
                        AND count(*) FILTER (WHERE p.cmd = 'UPDATE') = 1
                        AND count(*) FILTER (WHERE p.cmd = 'DELETE') = 1
                        AND bool_and(position('manageScreens' IN coalesce(p.qual, '') || coalesce(p.with_check, '')) > 0)
                        AND NOT bool_or(position('owner_id' IN coalesce(p.qual, '') || coalesce(p.with_check, '')) > 0)
                   FROM pg_policies p
                  WHERE p.schemaname = 'public' AND p.tablename = 'monitors' AND p.cmd IN ('INSERT', 'UPDATE', 'DELETE')), false)

-- A-27 (20261110_002_device_roles.sql, @HE-082, @AN-045, @AN-006, @ME-059, @HE-062; C-ANON-POLICIES, C-REG):
-- Geraete-Rollen in beiden Rollen-CHECKs; has_tournament_permission laesst anonyme Sitzungen nur mit Geraete-Rolle zu;
-- genau eine INSERT-Policy auf tournaments (nur echtes Konto) und die 3-Turniere-Regel ist weg; anon hat auf keiner
-- public-Tabelle Schreibrechte (faengt auch kuenftige Tabellen); Guard-Trigger aktiv; Registrierungs-Hook nur fuer den
-- Auth-Dienst ausfuehrbar. Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'role-checks-device-roles',
       coalesce((SELECT count(*) = 2 AND bool_and(position('''helper''' IN pg_get_constraintdef(c.oid)) > 0
                                                AND position('''screen''' IN pg_get_constraintdef(c.oid)) > 0)
                   FROM pg_constraint c
                  WHERE (c.conrelid = to_regclass('public.tournament_collaborators') AND c.conname = 'tournament_collaborators_role_check')
                     OR (c.conrelid = to_regclass('public.role_permissions') AND c.conname = 'role_permissions_role_check')), false)
UNION ALL
SELECT 'has-permission-device-roles-for-anonymous',
       coalesce((SELECT position('is_real_account' IN pg_get_functiondef(p.oid)) > 0
                        AND position('''helper'', ''screen''' IN pg_get_functiondef(p.oid)) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.has_tournament_permission(uuid,text)')), false)
UNION ALL
SELECT 'tournaments-insert-real-account-only',
       coalesce((SELECT count(*) = 1 AND bool_and(position('is_real_account' IN coalesce(p.with_check, '')) > 0)
                   FROM pg_policies p
                  WHERE p.schemaname = 'public' AND p.tablename = 'tournaments' AND p.cmd = 'INSERT'), false)
       AND to_regprocedure('public.anonymous_tournament_limit()') IS NULL
UNION ALL
SELECT 'anon-no-write-public-tables',
       NOT EXISTS (SELECT 1 FROM pg_class c
                    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
                      AND (has_table_privilege('anon', c.oid, 'INSERT') OR has_table_privilege('anon', c.oid, 'UPDATE')
                           OR has_table_privilege('anon', c.oid, 'DELETE') OR has_table_privilege('anon', c.oid, 'TRUNCATE')))
UNION ALL
SELECT 'device-roles-guard-trigger',
       coalesce((SELECT t.tgenabled = 'O'
                        AND (t.tgtype & 2) <> 0     -- BEFORE
                        AND (t.tgtype & 1) <> 0     -- FOR EACH ROW
                        AND (t.tgtype & 4) <> 0     -- INSERT
                        AND (t.tgtype & 16) <> 0    -- UPDATE
                        AND t.tgfoid = to_regprocedure('public.protect_device_roles()')
                   FROM pg_trigger t
                  WHERE t.tgrelid = to_regclass('public.tournament_collaborators') AND t.tgname = 'protect_device_roles'
                    AND NOT t.tgisinternal), false)
UNION ALL
SELECT 'hook-before-user-created-auth-admin-only',
       coalesce((SELECT has_function_privilege('supabase_auth_admin', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0)
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.hook_before_user_created(jsonb)')), false)
-- A-27 Fixrunde 1 (Review K1, @AN-006, C-ANON-ZU-KONTO): Trigger block_anonymous_upgrade auf auth.users aktiv (BEFORE UPDATE,
-- FOR EACH ROW), Funktion ohne EXECUTE fuer PUBLIC/anon/authenticated. Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'auth-users-block-anonymous-upgrade',
       coalesce((SELECT t.tgenabled = 'O' AND (t.tgtype & 2) <> 0 AND (t.tgtype & 1) <> 0 AND (t.tgtype & 16) <> 0
                        AND t.tgfoid = to_regprocedure('public.block_anonymous_upgrade()')
                        AND NOT has_function_privilege('anon', t.tgfoid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', t.tgfoid, 'EXECUTE')
                        AND NOT EXISTS (SELECT 1 FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                         WHERE p.oid = t.tgfoid AND a.grantee = 0)
                   FROM pg_trigger t
                   JOIN pg_class c ON c.oid = t.tgrelid
                   JOIN pg_namespace n ON n.oid = c.relnamespace
                  -- ueber den Katalog statt to_regclass('auth.users'): die CI-Leserolle hat kein USAGE auf Schema auth
                  WHERE n.nspname = 'auth' AND c.relname = 'users'
                    AND t.tgname = 'block_anonymous_upgrade' AND NOT t.tgisinternal), false)

-- A-34 (20261110_003_field_control.sql, @FU-026, @FU-027, @FU-030, @HE-049): Steuer je Feld. Tabelle field_control mit RLS,
-- ohne Policy und ohne Tabellenrechte fuer anon/authenticated (nur Definer-Funktionen); take_field_control und
-- field_control_state SECURITY DEFINER mit search_path, EXECUTE nur authenticated (nicht anon, nicht PUBLIC); die interne
-- field_control_info fuer keinen Client; append_match_events prueft die Steuer (geht beim Ersetzen der Funktion durch
-- eine spaetere Migration nicht still verloren, brief-A-34 L9). Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'field-control-no-client-access',
       coalesce((SELECT c.relrowsecurity
                        AND NOT EXISTS (SELECT 1 FROM pg_policy pol WHERE pol.polrelid = c.oid)
                        AND NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
                        AND NOT has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
                   FROM pg_class c WHERE c.oid = to_regclass('public.field_control')), false)
UNION ALL
SELECT 'field-control-rpcs-execute-only-authenticated',
       coalesce((SELECT count(*) = 2
                        AND bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                                     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                                     AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                                      WHERE a.grantee = 0))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.take_field_control(uuid,integer,uuid,text,integer)'),
                                  to_regprocedure('public.field_control_state(uuid,uuid)'))), false)
       AND coalesce((SELECT NOT p.prosecdef
                            AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                            AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                            AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                             WHERE a.grantee = 0)
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.field_control_info(uuid,integer,uuid)')), false)
UNION ALL
SELECT 'append-match-events-checks-field-control',
       coalesce((SELECT position('public.field_control' IN pg_get_functiondef(p.oid)) > 0
                        AND position('''NOT_CONTROLLER''' IN pg_get_functiondef(p.oid)) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)')), false)

-- CA-2 (20261110_004_coadmin_einsatz.sql, @HE-085, @BM-070/@ME-070; C-SHARE, C-HEARTBEAT-NUR-EIGENTUEMER): die drei
-- Freigabe-Funktionen pruefen das Recht tournamentSettings (nicht mehr owner_id), SECURITY DEFINER mit search_path,
-- make_tournament_public behaelt die Freigabe-Sperre HF001 und gibt einen vorhandenen Code zurueck (Auflage 5);
-- monitor_heartbeats hat genau eine Policy, SELECT nur fuer authenticated ueber manageScreens (nicht owner_id,
-- nicht tournamentSettings -- Mutationsprobe M5 bliebe in der Matrix gruen, deshalb hier am Policy-Text).
-- Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'share-rpcs-permission-based',
       coalesce((SELECT count(*) = 3
                        AND bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                                     AND position('has_tournament_permission(tournament_id, ''tournamentSettings'')' IN pg_get_functiondef(p.oid)) > 0
                                     AND position('owner_id' IN pg_get_functiondef(p.oid)) = 0)
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.make_tournament_public(uuid)'),
                                  to_regprocedure('public.make_tournament_private(uuid)'),
                                  to_regprocedure('public.regenerate_share_code(uuid)'))), false)
UNION ALL
SELECT 'make-public-keeps-existing-code',
       coalesce((SELECT position('''HF001''' IN pg_get_functiondef(p.oid)) > 0
                        AND position('IF v_is_public AND v_existing_code IS NOT NULL THEN' IN pg_get_functiondef(p.oid)) > 0
                        -- die Klausel selbst, nicht der Kommentar (Review CA-2 Auflage 5a)
                        AND pg_get_functiondef(p.oid) ~ 'WHERE t\.id = tournament_id\s+FOR UPDATE;'
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.make_tournament_public(uuid)')), false)
UNION ALL
SELECT 'heartbeats-select-manage-screens',
       coalesce((SELECT count(*) = 1
                        AND bool_and(p.cmd = 'SELECT' AND p.policyname = 'heartbeats_select_v2'
                                     AND p.roles = ARRAY['authenticated']::name[]
                                     AND position('''manageScreens''' IN coalesce(p.qual, '')) > 0
                                     AND position('owner_id' IN coalesce(p.qual, '')) = 0)
                   FROM pg_policies p
                  WHERE p.schemaname = 'public' AND p.tablename = 'monitor_heartbeats'), false)

-- 20261110_007_ci_schema_reader_grants.sql (Werkzeugkette): die Drift-Check-Rolle darf field_control lesen. Ohne diesen
-- GRANT scheitert pg_dump --schema-only (scripts/db-drift-check.sh, Live-Dump als ci_schema_reader) mit "permission
-- denied for table field_control" (seit A-34 live). Keine Policy fuer ci_schema_reader -- RLS liefert weiter 0 Zeilen.
-- Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'positive-ci-schema-reader-select-field-control',
       coalesce(has_table_privilege('ci_schema_reader', to_regclass('public.field_control'), 'SELECT'), false)

-- 20261110_007_ci_schema_reader_grants.sql (Befund C-GRANTS-NUR-LIVE): das Leserecht auf match_corrections hat das
-- Datenbank-Programm (21.09.) nur live vergeben; seit _007 steht es im Repo. Ohne den GRANT scheitert pg_dump
-- --schema-only als Leserolle auf einem aus dem Repo aufgebauten Stand mit "permission denied for table
-- match_corrections". Live schon "t"; im Container vor _007 "f".
UNION ALL
SELECT 'positive-ci-schema-reader-select-match-corrections',
       coalesce(has_table_privilege('ci_schema_reader', to_regclass('public.match_corrections'), 'SELECT'), false)
-- A-25b (20261110_005_result_entry_forfeit.sql, @W2A-022, @W2A-024, @W2A-026; C-NICHTANTRITT-FEHLT): forfeit_absent ist
-- Schutzspalte (Client-Rollen aendern sie nie, INSERT neutral NULL) und append_match_events schreibt sie -- in der
-- Fassung MIT Feldsteuerung (Review-Auflage 4: Basis 20261110_003, sonst waere A-34 zurueckgedreht).
-- Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'matches-guard-engine-columns-forfeit-absent',
       coalesce((SELECT position('NEW.forfeit_absent := NULL;' IN p.prosrc) > 0
                        AND position('NEW.forfeit_absent IS DISTINCT FROM OLD.forfeit_absent' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.matches_guard_engine_columns()')), false)
UNION ALL
SELECT 'append-match-events-writes-forfeit-absent',
       coalesce((SELECT position('forfeit_absent = v_cache ->> ''forfeit_absent''' IN pg_get_functiondef(p.oid)) > 0
                        AND position('public.field_control' IN pg_get_functiondef(p.oid)) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)')), false)

-- Spiel beenden (20261110_009_spiel_beenden.sql, @FU-112, @FU-115, Review M3): append_match_events laesst das Ergebnis der
-- Turnierleitung in ein angepfiffenes Spiel ohne Feldsteuerung zu -- VOR dem c3-Block (kein Anspruch), weiter MIT
-- Feldsteuerung und Wertungs-Ausnahme (Basis 20261110_005); RESULT_ENTRY aus running gibt es fuer die Leitung.
-- Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'append-match-events-end-by-lead-without-claim',
       coalesce((SELECT position('IF NOT v_end_by_lead' IN pg_get_functiondef(p.oid)) > 0
                        AND position('v_forfeit_reopen' IN pg_get_functiondef(p.oid)) > 0
                        AND position('public.field_control' IN pg_get_functiondef(p.oid)) > 0
                        AND EXISTS (SELECT 1 FROM public.match_transitions t
                                     WHERE t.from_status = 'running' AND t.event_type = 'RESULT_ENTRY' AND t.actor = 'leitung')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)')), false)

-- A-13b-S (20261110_006_group_completion.sql, @TM-046, @TM-113, @W2A-070, @W2A-072; Plan § 8, Soll 12/13): Gruppe abschliessen
-- am Server. Vor dem Live-Einspielen: "f".
--  (1) Die vier Tabellen haben keine Client-Schreibrechte; anon liest keine; bracket_log hat gar kein Tabellenrecht
--      (Lesen nur ueber bracket_log_read); authenticated liest group_completions, bracket_notices, clarifications.
UNION ALL
SELECT 'group-completion-tables-no-client-writes',
       coalesce((SELECT bool_and(to_regclass('public.' || t) IS NOT NULL
                                 AND NOT has_table_privilege('anon', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                                 AND NOT has_table_privilege('authenticated', 'public.' || t, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                                 AND has_table_privilege('authenticated', 'public.' || t, 'SELECT') = (t <> 'bracket_log'))
                   FROM unnest(ARRAY['group_completions', 'bracket_log', 'bracket_notices', 'clarifications']) AS t), false)
--  (2) Die sechs RPCs: SECURITY DEFINER mit festem search_path, nur authenticated darf sie ausfuehren.
UNION ALL
SELECT 'group-completion-rpcs-definer-authenticated-only',
       coalesce((SELECT count(*) = 6
                        AND bool_and(p.prosecdef AND p.proconfig IS NOT NULL
                                     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.record_standing_decision(uuid,text,jsonb,text,integer)'),
                                  to_regprocedure('public.complete_group(uuid,text,uuid[],integer[],jsonb,text[],jsonb,boolean)'),
                                  to_regprocedure('public.reopen_group(uuid,text,text,boolean)'),
                                  to_regprocedure('public.resolve_bracket_notice(bigint)'),
                                  to_regprocedure('public.resolve_clarification(bigint)'),
                                  to_regprocedure('public.bracket_log_read(uuid)'))), false)
--  (3) Die Hilfen in match_engine sind nur aus den Server-Funktionen erreichbar (kein EXECUTE fuer Client-Rollen) und
--      haben einen festen search_path (Review A-13b-S, Soll).
UNION ALL
SELECT 'group-completion-helpers-no-client-execute',
       coalesce((SELECT count(*) = 10
                        AND bool_and(NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                                     AND p.proconfig = ARRAY['search_path=public, pg_temp'])
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('match_engine.group_key(text)'),
                                  to_regprocedure('match_engine.group_state(uuid,text)'),
                                  to_regprocedure('match_engine.places_to_play_out(jsonb)'),
                                  to_regprocedure('match_engine.same_team_set(jsonb,jsonb)'),
                                  to_regprocedure('match_engine.standing_decision_valid(jsonb)'),
                                  to_regprocedure('match_engine.shared_allowed(uuid,text,integer[],jsonb)'),
                                  to_regprocedure('match_engine.write_side(uuid,text,uuid,jsonb,boolean)'),
                                  to_regprocedure('match_engine.add_notice(uuid,uuid,text,text,uuid,uuid)'),
                                  to_regprocedure('match_engine.apply_follow_up(uuid,uuid,text,uuid,uuid,jsonb,jsonb,text,uuid,jsonb)'),
                                  to_regprocedure('match_engine.conflict_or_reject(boolean,uuid,uuid,text,text,jsonb,text,uuid)'))), false)
--  (4) Sperrreihenfolge R-GA4v2-8 (MG14): complete_group sperrt die Spiele vor der Turnierzeile.
UNION ALL
SELECT 'complete-group-locks-matches-before-tournament',
       coalesce((SELECT position('ORDER BY m.id' IN p.prosrc) > 0
                        AND position('ORDER BY m.id' IN p.prosrc)
                            < position('FROM public.tournaments WHERE id = p_tournament_id' IN p.prosrc)
                   FROM pg_proc p
                  WHERE p.oid = to_regprocedure('public.complete_group(uuid,text,uuid[],integer[],jsonb,text[],jsonb,boolean)')), false)
--  (5) Trigger: Korrektur macht einen Abschluss stale (SECURITY DEFINER, MG10); Voll-Speichern behaelt die Entscheidungen
--      (Soll 12, MG15); reassigned_at schreibt nur der Server (Soll 13).
UNION ALL
SELECT 'group-completion-triggers',
       coalesce((SELECT count(*) = 3 FROM pg_trigger tg
                  WHERE NOT tg.tgisinternal AND tg.tgenabled <> 'D'
                    AND ((tg.tgrelid = 'public.matches'::regclass AND tg.tgname = 'matches_mark_group_stale'
                          AND tg.tgqual IS NOT NULL
                          AND (SELECT prosecdef FROM pg_proc WHERE oid = tg.tgfoid))
                      OR (tg.tgrelid = 'public.matches'::regclass AND tg.tgname = 'matches_guard_ga4_columns'
                          AND position('reassigned_at' IN (SELECT prosrc FROM pg_proc WHERE oid = tg.tgfoid)) > 0)
                      OR (tg.tgrelid = 'public.tournaments'::regclass AND tg.tgname = 'tournaments_keep_standing_decisions'
                          AND position('standingDecisions' IN (SELECT prosrc FROM pg_proc WHERE oid = tg.tgfoid)) > 0))), false)
--  (6) Leserolle des Drift-Checks (Daniel 21.10., ci-grants-sql-freigabe.md § 8): ci_schema_reader liest die vier Tabellen
--      (pg_dump --schema-only sperrt jede Tabelle und braucht SELECT), und NUR lesen.
UNION ALL
SELECT 'ci-schema-reader-select-group-completion',
       coalesce((SELECT bool_and(to_regclass('public.' || t) IS NOT NULL
                                 AND has_table_privilege('ci_schema_reader', 'public.' || t, 'SELECT')
                                 AND NOT has_table_privilege('ci_schema_reader', 'public.' || t, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
                   FROM unnest(ARRAY['group_completions', 'bracket_log', 'bracket_notices', 'clarifications']) AS t), false)
-- A-16 (20261110_008_helper_join.sql, @HE-004 @HE-062 @HE-073 @HE-084 @HE-104 @HE-105; C-HELFER-OHNE-KONTO): Helfer-Beitritt
-- per QR. Zwei Tabellen ohne Client-Rechte (RLS an, keine Policy; ci_schema_reader liest fuer den Schema-Dump, ohne
-- BYPASSRLS); zehn Client-Funktionen SECURITY DEFINER mit search_path und Eigentuemer postgres, EXECUTE nur authenticated
-- (join_code_info zusaetzlich anon, Scan ohne Sitzung); interne Funktionen fuer keinen Client; Positivliste der
-- Definer-Schreiber auf tournament_collaborators (M4a, B-20 erweitert sie ausdruecklich); Loesch-Policy schuetzt
-- Geraete-Zeilen (M2); protect_collaborator_row in der A-16-Fassung (md5, M4; Durchgang nur mit dem Schalter, den
-- change_helper_access nur um seine UPDATEs setzt, Review M-1); Pruefzahl am Server (S-1); Rollen-Schutz
-- der Geraete-Zeilen (K-3); keine verborgenen Zeichen in Namen (S-4). Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'helper-join-tables-no-client-access',
       coalesce((SELECT count(*) = 2
                        AND bool_and(c.relrowsecurity
                                     AND NOT EXISTS (SELECT 1 FROM pg_policy pol WHERE pol.polrelid = c.oid)
                                     AND NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
                                     AND NOT has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE'))
                   FROM pg_class c
                  WHERE c.oid IN (to_regclass('public.tournament_join_codes'), to_regclass('public.tournament_join_requests'))), false)
UNION ALL
SELECT 'helper-join-ci-schema-reader-select',
       coalesce(has_table_privilege('ci_schema_reader', to_regclass('public.tournament_join_codes'), 'SELECT')
                AND has_table_privilege('ci_schema_reader', to_regclass('public.tournament_join_requests'), 'SELECT'), false)
UNION ALL
SELECT 'helper-join-ci-schema-reader-no-bypassrls',
       coalesce((SELECT NOT r.rolbypassrls FROM pg_roles r WHERE r.rolname = 'ci_schema_reader'), false)
UNION ALL
SELECT 'helper-join-rpcs-definer-owner-search-path',
       coalesce((SELECT count(*) = 11
                        AND bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                                     AND pg_get_userbyid(p.proowner) = 'postgres'
                                     AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                                      WHERE a.grantee = 0))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.join_code_info(text)'),
                                  to_regprocedure('public.request_helper_access(text,text,text)'),
                                  to_regprocedure('public.helper_access_status(uuid)'),
                                  to_regprocedure('public.ensure_helper_code(uuid)'),
                                  to_regprocedure('public.rotate_helper_code(uuid,text)'),
                                  to_regprocedure('public.list_helper_access(uuid)'),
                                  to_regprocedure('public.helper_request_count(uuid)'),
                                  to_regprocedure('public.decide_join_request(uuid,boolean,integer,smallint)'),
                                  to_regprocedure('public.change_helper_access(uuid,text)'),
                                  to_regprocedure('public.match_event_author_devices(uuid)'),
                                  to_regprocedure('public.is_device_membership(uuid,text)'))), false)
UNION ALL
SELECT 'helper-join-rpcs-execute-authenticated-only',
       coalesce((SELECT count(*) = 10
                        AND bool_and(has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.request_helper_access(text,text,text)'),
                                  to_regprocedure('public.helper_access_status(uuid)'),
                                  to_regprocedure('public.ensure_helper_code(uuid)'),
                                  to_regprocedure('public.rotate_helper_code(uuid,text)'),
                                  to_regprocedure('public.list_helper_access(uuid)'),
                                  to_regprocedure('public.helper_request_count(uuid)'),
                                  to_regprocedure('public.decide_join_request(uuid,boolean,integer,smallint)'),
                                  to_regprocedure('public.change_helper_access(uuid,text)'),
                                  to_regprocedure('public.match_event_author_devices(uuid)'),
                                  to_regprocedure('public.is_device_membership(uuid,text)'))), false)
       AND coalesce(has_function_privilege('anon', to_regprocedure('public.join_code_info(text)'), 'EXECUTE')
                    AND has_function_privilege('authenticated', to_regprocedure('public.join_code_info(text)'), 'EXECUTE'), false)
UNION ALL
SELECT 'helper-join-internal-no-client-execute',
       coalesce((SELECT count(*) = 4
                        AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                                     AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                     AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                                      WHERE a.grantee = 0))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.helper_code_cutoff(date)'),
                                  to_regprocedure('public.tournament_closed_for_helpers(uuid)'),
                                  to_regprocedure('public.generate_helper_code()'),
                                  to_regprocedure('public.protect_helper_access_row()'))), false)
UNION ALL
SELECT 'helper-join-definer-writers-tournament-collaborators',
       coalesce((SELECT string_agg(p.proname, ',' ORDER BY p.proname)
                   FROM pg_proc p
                  WHERE p.pronamespace NOT IN ('pg_catalog'::regnamespace, 'information_schema'::regnamespace) AND p.prosecdef
                    AND p.prosrc ~* '(insert\s+into|update(\s+only)?|delete\s+from(\s+only)?)\s+("?public"?\s*\.\s*)?"?tournament_collaborators'),
                '') = 'change_helper_access,decide_join_request'
UNION ALL
SELECT 'helper-join-collaborators-delete-no-device-rows',
       coalesce((SELECT count(*) = 1
                        AND bool_and(p.policyname = 'collaborators_delete_v4' AND p.roles = ARRAY['authenticated']::name[]
                                     AND position('is_device_membership' IN coalesce(p.qual, '')) > 0)
                   FROM pg_policies p
                  WHERE p.schemaname = 'public' AND p.tablename = 'tournament_collaborators' AND p.cmd = 'DELETE'), false)
UNION ALL
SELECT 'helper-join-protect-collaborator-row-a16',
       coalesce((SELECT md5(p.prosrc) = '378a7e1ed6b72381c9b6924e0e664bc3'
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.protect_collaborator_row()')), false)
       AND coalesce((SELECT position('set_config(''hallenfussball.helper_access_write'', ''on'', true)' IN p.prosrc) > 0
                            AND position('set_config(''hallenfussball.helper_access_write'', '''', true)' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.change_helper_access(uuid,text)')), false)
UNION ALL
SELECT 'helper-join-decide-checks-check-number',
       coalesce((SELECT position('p_check_number IS DISTINCT FROM v_req.check_number' IN p.prosrc) > 0
                        AND position('''CHECK_MISMATCH''' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.decide_join_request(uuid,boolean,integer,smallint)')), false)
UNION ALL
SELECT 'helper-join-device-role-guard-trigger',
       coalesce((SELECT t.tgenabled = 'O' AND (t.tgtype & 2) = 2 AND (t.tgtype & 16) = 16
                        AND t.tgfoid = to_regprocedure('public.protect_helper_access_row()')
                   FROM pg_trigger t
                  WHERE t.tgrelid = to_regclass('public.tournament_collaborators') AND t.tgname = 'protect_helper_access_row'
                    AND NOT t.tgisinternal), false)
UNION ALL
SELECT 'helper-join-names-without-hidden-chars',
       coalesce((SELECT count(*) = 2
                        AND bool_and(position('u200B' IN pg_get_constraintdef(c.oid)) > 0
                                     AND position('u202E' IN pg_get_constraintdef(c.oid)) > 0)
                   FROM pg_constraint c
                  WHERE c.conrelid = to_regclass('public.tournament_join_requests') AND c.contype = 'c'
                    AND (pg_get_constraintdef(c.oid) LIKE '%display_name%' OR pg_get_constraintdef(c.oid) LIKE '%device_label%')), false)

-- A-21a-S (20261113_003_tournament_lifecycle.sql, plan-endstand-abschluss.md R-EA-1..R-EA-12; @LZ-009, @LZ-022, @LZ-036,
-- @LZ-038, @LZ-039, @HE-038, @ZM-012): Lebenszyklus und Abschluss-Sperre am Server. Vor dem Live-Einspielen: "f".
--  (1) Spalten und CHECK ohne 'running' (wird gelesen, nie gespeichert)
UNION ALL
SELECT 'lifecycle-columns-check',
       coalesce((SELECT count(*) = 2 FROM pg_attribute a
                  WHERE a.attrelid = to_regclass('public.tournaments') AND NOT a.attisdropped
                    AND a.attname IN ('lifecycle_status', 'finished_at')), false)
       AND coalesce((SELECT position('''draft''' IN pg_get_constraintdef(c.oid)) > 0
                            AND position('''finished''' IN pg_get_constraintdef(c.oid)) > 0
                            AND position('''running''' IN pg_get_constraintdef(c.oid)) = 0
                       FROM pg_constraint c
                      WHERE c.conrelid = to_regclass('public.tournaments') AND c.conname = 'tournaments_lifecycle_status_check'), false)
--  (2) Vier Tabellen: RLS an, keine Client-Schreibrechte, anon nichts, authenticated liest nur Endstand/Verlauf/spaete Eintraege
UNION ALL
SELECT 'lifecycle-tables-rls-no-client-writes',
       coalesce((SELECT count(*) = 4
                        AND bool_and(c.relrowsecurity
                                     AND NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
                                     AND NOT has_table_privilege('authenticated', c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')
                                     AND has_table_privilege('authenticated', c.oid, 'SELECT') = (c.relname <> 'device_outbox_reports'))
                   FROM pg_class c
                  WHERE c.oid IN (to_regclass('public.tournament_final_standings'), to_regclass('public.tournament_lifecycle_log'),
                                  to_regclass('public.late_entries'), to_regclass('public.device_outbox_reports'))), false)
--  (3) B5: Endstand lesen Eigentuemer/Co-Admin/Helfer (writeMatchData), nicht der Bildschirm; Verlauf/spaete Eintraege nur
--      manageLifecycle
UNION ALL
SELECT 'lifecycle-select-policies',
       coalesce((SELECT count(*) = 3
                        AND bool_and(p.roles = ARRAY['authenticated']::name[]
                                     AND position(CASE p.tablename WHEN 'tournament_final_standings' THEN 'writeMatchData'
                                                                   ELSE 'manageLifecycle' END IN p.qual) > 0
                                     AND position('is_active_tournament_member' IN p.qual) = 0)
                   FROM pg_policies p
                  WHERE p.schemaname = 'public'
                    AND p.tablename IN ('tournament_final_standings', 'tournament_lifecycle_log', 'late_entries')), false)
       AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'device_outbox_reports')
--  (4) Leserolle des Drift-Checks liest die vier Tabellen, nur lesen
UNION ALL
SELECT 'lifecycle-ci-schema-reader-select',
       coalesce((SELECT bool_and(to_regclass('public.' || t) IS NOT NULL
                                 AND has_table_privilege('ci_schema_reader', 'public.' || t, 'SELECT')
                                 AND NOT has_table_privilege('ci_schema_reader', 'public.' || t, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
                   FROM unnest(ARRAY['tournament_final_standings', 'tournament_lifecycle_log', 'late_entries',
                                     'device_outbox_reports']) AS t), false)
--  (5) RPCs der Turnierleitung/Geraete: SECURITY DEFINER, search_path, nur authenticated
UNION ALL
SELECT 'lifecycle-rpcs-definer-authenticated-only',
       coalesce((SELECT count(*) = 4
                        AND bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                                     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.finish_tournament(uuid,jsonb,jsonb,uuid)'),
                                  to_regprocedure('public.finish_preflight(uuid)'),
                                  to_regprocedure('public.reopen_tournament(uuid,text,uuid)'),
                                  to_regprocedure('public.report_device_outbox(uuid,uuid,integer,integer)'))), false)
--  (6) Oeffentliches Lesen (Zuschauer, Monitor): DEFINER, anon und authenticated; Torschuetzen nur mit Schalter
UNION ALL
SELECT 'lifecycle-public-reads',
       coalesce((SELECT count(*) = 2
                        AND bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                                     AND has_function_privilege('anon', p.oid, 'EXECUTE')
                                     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                     AND position('final_standings_payload' IN p.prosrc) > 0)
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.public_final_standings(text)'),
                                  to_regprocedure('public.display_final_standings(uuid)'))), false)
       AND coalesce((SELECT position('publicScorers' IN p.prosrc) > 0 AND position('- ''scorers''' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('match_engine.final_standings_payload(public.tournaments)')), false)
--  (7) Hilfen und Trigger-Funktionen: kein EXECUTE fuer Client-Rollen; Lese-Funktion tournament_lifecycle als INVOKER
UNION ALL
SELECT 'lifecycle-helpers-no-client-execute',
       coalesce((SELECT count(*) = 18
                        AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                                     AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('match_engine.tournament_state(uuid)'),
                                  to_regprocedure('match_engine.match_winner(public.matches)'),
                                  to_regprocedure('match_engine.finish_open_items(uuid)'),
                                  to_regprocedure('match_engine.finish_warnings(uuid)'),
                                  to_regprocedure('match_engine.json_int_between(jsonb,numeric,numeric)'),
                                  to_regprocedure('match_engine.json_text_length_between(jsonb,integer,integer)'),
                                  to_regprocedure('match_engine.final_standing_row_valid(jsonb)'),
                                  to_regprocedure('match_engine.scorer_row_valid(jsonb)'),
                                  to_regprocedure('match_engine.final_standings_shape_valid(jsonb)'),
                                  to_regprocedure('match_engine.place_numbers_valid(integer[])'),
                                  to_regprocedure('match_engine.final_standings_consistent(uuid,jsonb)'),
                                  to_regprocedure('match_engine.closed_intake(uuid,uuid,jsonb,uuid,uuid)'),
                                  to_regprocedure('match_engine.actor_name(uuid,uuid)'),
                                  to_regprocedure('match_engine.final_standings_payload(public.tournaments)'),
                                  to_regprocedure('public.tournament_is_closed(uuid)'),
                                  to_regprocedure('public.guard_closed_tournament()'),
                                  to_regprocedure('public.tournaments_guard_lifecycle()'),
                                  to_regprocedure('public.tournaments_lifecycle_follow_status()'))), false)
       AND coalesce((SELECT NOT p.prosecdef AND has_function_privilege('anon', p.oid, 'EXECUTE')
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.tournament_lifecycle(uuid)')), false)
--  (8) R-EA-8a, Review B3, I-5: append_match_events ruft closed_intake auf -- und zwar VOR dem field_control-INSERT
UNION ALL
SELECT 'lifecycle-append-closed-intake-before-field-control',
       coalesce((SELECT position('match_engine.closed_intake(' IN p.prosrc) > 0
                        AND position('match_engine.closed_intake(' IN p.prosrc) < position('INSERT INTO public.field_control' IN p.prosrc)
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)')), false)
--  (9) R-EA-8b, Review B4: JEDE Tabelle in public, die per Fremdschluessel (direkt oder ueber andere Tabellen) an tournaments
--      haengt, traegt <Tabelle>_guard_closed (guard_closed_tournament, aktiv) ODER steht mit Grund auf der Ausnahmeliste
--      (Kopf von 20261113_003). Ergebnis: Liste der Tabellen ohne beides (leer = gut).
UNION ALL
SELECT 'lifecycle-guard-triggers-complete',
       coalesce((WITH RECURSIVE dep(oid) AS (
                   SELECT 'public.tournaments'::regclass::oid
                   UNION
                   SELECT c.conrelid FROM pg_constraint c JOIN dep ON c.confrelid = dep.oid WHERE c.contype = 'f')
                 SELECT string_agg(cl.relname, ',' ORDER BY cl.relname)
                   FROM dep JOIN pg_class cl ON cl.oid = dep.oid
                  WHERE cl.relnamespace = 'public'::regnamespace AND cl.relname <> 'tournaments'
                    AND cl.relname NOT IN ('tournament_collaborators', 'tournament_join_codes', 'tournament_join_requests',
                                           'monitors', 'monitor_heartbeats', 'monitor_screens', 'device_outbox_reports',
                                           'late_entries', 'tournament_lifecycle_log', 'tournament_final_standings',
                                           'match_event_authors',
                                           -- A-35 (20261117_005): schreibt nur append_match_events nach closed_intake bzw. der Trigger auf
                                           -- field_control (selbst gesperrt) -- nach dem Abschluss unerreichbar
                                           'match_reviews', 'field_control_log', 'revoked_device_contacts')
                    -- Hallenton (20261121_001): hall_speakers, hall_field_leads, hall_sound_settings ohne Sperr-Trigger,
                    -- weil Lebenszeichen, Quittung und Ausschalten nach dem Abschluss erlaubt bleiben (Status sichtbar).
                    -- Die Ausnahme gilt NUR, solange jeder AENDERNDE Weg (Zuordnen, Tonwahl, Testton) hall_require_open
                    -- aufruft und diese tournament_is_closed prueft (Hochladen/Loeschen: Assertion
                    -- hallenton-closed-tournament-blocks-changes) -- faellt die Pruefung weg, verlangt diese Zeile wieder
                    -- den Sperr-Trigger.
                    AND NOT (cl.relname IN ('hall_speakers', 'hall_field_leads', 'hall_sound_settings')
                             AND coalesce((SELECT count(*) = 4 AND bool_and(position('PERFORM public.hall_require_open(p_tournament_id);' IN p.prosrc) > 0)
                                             FROM pg_proc p
                                            WHERE p.oid IN (to_regprocedure('public.hall_speaker_assign(uuid,integer[],uuid,text,boolean)'),
                                                            to_regprocedure('public.hall_test_tone_request(uuid,integer)'),
                                                            to_regprocedure('public.hall_sound_settings_set(uuid,text,text,text,integer[])'),
                                      to_regprocedure('public.hall_output_heard(uuid,integer)'))), false)
                             AND coalesce((SELECT position('IF public.tournament_is_closed(p_tournament_id) THEN' IN p.prosrc) > 0
                                             FROM pg_proc p WHERE p.oid = to_regprocedure('public.hall_require_open(uuid)')), false))
                    -- Zuschauer-Zaehlung (20261124_003): public_view_counts ohne Sperr-Trigger, weil das Zaehlen nach dem Abschluss
                    -- weitergeht (Zuschauer sehen den Endstand weiter an; ein Sperr-Trigger wuerde jeden Aufruf mit 55000 abweisen).
                    -- Die Ausnahme gilt NUR, solange kein Client ein Recht auf die Tabelle hat (RLS an, keine Policy, nichts fuer
                    -- anon/authenticated/PUBLIC) und der einzige Schreibweg count_public_view SECURITY DEFINER ist -- sonst
                    -- verlangt diese Zeile wieder den Sperr-Trigger (Assertionen zuschauer-zaehlung-*).
                    AND NOT (cl.relname = 'public_view_counts'
                             AND cl.relrowsecurity
                             AND NOT EXISTS (SELECT 1 FROM pg_policy pol WHERE pol.polrelid = cl.oid)
                             AND NOT has_table_privilege('anon', cl.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                             AND NOT has_table_privilege('authenticated', cl.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                             AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(cl.relacl, acldefault('r', cl.relowner))) a WHERE a.grantee = 0)
                             AND coalesce((SELECT p.prosecdef FROM pg_proc p
                                            WHERE p.oid = to_regprocedure('public.count_public_view(text,text,text,text,boolean)')), false))
                    AND NOT EXISTS (SELECT 1 FROM pg_trigger t
                                     WHERE t.tgrelid = cl.oid AND t.tgname = cl.relname || '_guard_closed'
                                       AND t.tgfoid = to_regprocedure('public.guard_closed_tournament()')
                                       AND t.tgenabled = 'O' AND NOT t.tgisinternal)), '') = ''
       AND to_regprocedure('public.guard_closed_tournament()') IS NOT NULL
-- (10) Die elf Sperr-Trigger: BEFORE INSERT OR UPDATE OR DELETE, je Zeile; Kind-Ausnahme nur is_public + Verwaltungsspalten
UNION ALL
SELECT 'lifecycle-guard-triggers-shape',
       coalesce((SELECT count(*) = 11 AND bool_and((t.tgtype & 1) = 1 AND (t.tgtype & 2) = 2 AND (t.tgtype & 28) = 28)
                   FROM pg_trigger t
                  WHERE t.tgfoid = to_regprocedure('public.guard_closed_tournament()') AND NOT t.tgisinternal), false)
       AND coalesce((SELECT position('ARRAY[''is_public'', ''version'', ''updated_at'', ''change_revision'', ''owner_id'']' IN p.prosrc) > 0
                            AND position('55000' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.guard_closed_tournament()')), false)
-- (11) tournaments: Waechter BEFORE INSERT OR UPDATE (INVOKER, Client-Rolle sichtbar), Folge-Trigger BEFORE INSERT OR UPDATE OF status
UNION ALL
SELECT 'lifecycle-tournaments-triggers',
       coalesce((SELECT count(*) = 2 FROM pg_trigger t
                  WHERE t.tgrelid = to_regclass('public.tournaments') AND NOT t.tgisinternal AND t.tgenabled = 'O'
                    AND (t.tgtype & 2) = 2 AND (t.tgtype & 4) = 4 AND (t.tgtype & 16) = 16
                    AND ((t.tgname = 'tournaments_guard_lifecycle' AND t.tgfoid = to_regprocedure('public.tournaments_guard_lifecycle()')
                          AND NOT (SELECT prosecdef FROM pg_proc WHERE oid = t.tgfoid) AND t.tgattr::text = '')
                      OR (t.tgname = 'tournaments_lifecycle_follow_status'
                          AND t.tgfoid = to_regprocedure('public.tournaments_lifecycle_follow_status()')
                          AND t.tgattr::text <> ''))), false)
-- (12) Schalter app.lifecycle_write wirkt nur ausserhalb der Client-Rollen (Muster A-16 A1, ME12)
UNION ALL
SELECT 'lifecycle-switch-outside-client-roles',
       coalesce((SELECT position('current_setting(''app.lifecycle_write'', true)' IN p.prosrc) > 0
                        AND position('AND current_user NOT IN (''authenticated'', ''anon'')' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.tournaments_guard_lifecycle()')), false)
-- (13) R-EA-2: finish_tournament sperrt die Spiele (nach id) vor der Turnierzeile; request_id vor dem Zustand
UNION ALL
SELECT 'lifecycle-finish-locks-matches-before-tournament',
       coalesce((SELECT position('ORDER BY m.id FOR UPDATE' IN p.prosrc) > 0
                        AND position('ORDER BY m.id FOR UPDATE' IN p.prosrc)
                            < position('FROM public.tournaments WHERE id = p_tournament_id AND deleted_at IS NULL FOR UPDATE' IN p.prosrc)
                        AND position('WHERE request_id = p_request_id' IN p.prosrc)
                            < position('IF v_t.lifecycle_status = ''finished''' IN p.prosrc)
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.finish_tournament(uuid,jsonb,jsonb,uuid)')), false)
-- (14) R-EA-12, I-4: Helfer-Beitritt geschlossen nur nach Loeschen oder Abschluss/Abbruch (eine Quelle, kein status-Haken)
UNION ALL
SELECT 'lifecycle-closed-for-helpers-single-source',
       to_regclass('public.tournament_join_codes') IS NULL
       OR coalesce((SELECT position('lifecycle_status IN (''finished'', ''cancelled'')' IN p.prosrc) > 0
                            AND position('to_jsonb' IN p.prosrc) = 0 AND position('t.status' IN p.prosrc) = 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.tournament_closed_for_helpers(uuid)')), false)
-- (15) Review B3: spaete Eintraege je Spiel und Ereignis nur einmal
UNION ALL
SELECT 'lifecycle-late-entries-unique-event',
       coalesce((SELECT count(*) = 1 FROM pg_constraint c
                  WHERE c.conrelid = to_regclass('public.late_entries') AND c.contype = 'u'
                    AND pg_get_constraintdef(c.oid) = 'UNIQUE (match_id, event_id)'), false)
-- (16) Ein Verlaufseintrag je request_id (@LZ-021)
UNION ALL
SELECT 'lifecycle-log-request-id-unique',
       coalesce((SELECT count(*) = 1 FROM pg_constraint c
                  WHERE c.conrelid = to_regclass('public.tournament_lifecycle_log') AND c.contype = 'u'
                    AND pg_get_constraintdef(c.oid) = 'UNIQUE (request_id)'), false)

-- B-14 (20261117_104_public_payload.sql, E-A2, @ZM-096..@ZM-102, @ME-018, Review Focus 6): oeffentliche Daten nur ueber
-- public_tournament/display_tournament (SECURITY DEFINER, EXECUTE anon+authenticated, nie PUBLIC); keine SELECT-Policy
-- fuer anon/public und keine mit is_public auf den acht Tabellen; Baustein public_view ohne Client-Rechte;
-- is_reading_member nur fuer authenticated; neue Tabellen in public ohne Standardrechte fuer anon
-- (C-ANON-STANDARDRECHTE-NEUE-TABELLEN). Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'public-read-functions-definer-execute-anon',
       coalesce((SELECT count(*) = 2
                        AND bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                                     AND has_function_privilege('anon', p.oid, 'EXECUTE')
                                     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                     AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                                      WHERE a.grantee = 0))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.public_tournament(text,bigint)'),
                                  to_regprocedure('public.display_tournament(uuid,text,bigint)'))), false)
UNION ALL
SELECT 'public-read-no-anon-select-policies',
       coalesce((SELECT count(*) = 8
                        AND NOT bool_or(p.roles && ARRAY['anon', 'public']::name[])
                        AND NOT bool_or(position('is_public' IN coalesce(p.qual, '')) > 0)
                   FROM pg_policies p
                  WHERE p.schemaname = 'public' AND p.cmd IN ('SELECT', 'ALL')
                    AND p.tablename IN ('tournaments', 'teams', 'team_players', 'matches', 'match_events', 'monitors',
                                        'sponsors', 'match_corrections')), false)
UNION ALL
SELECT 'public-read-view-schema-no-client-access',
       coalesce(to_regnamespace('public_view') IS NOT NULL
                AND NOT has_schema_privilege('anon', 'public_view', 'USAGE')
                AND NOT has_schema_privilege('authenticated', 'public_view', 'USAGE')
                AND NOT EXISTS (SELECT 1 FROM pg_proc p
                                 WHERE p.pronamespace = to_regnamespace('public_view')
                                   AND (has_function_privilege('anon', p.oid, 'EXECUTE')
                                        OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))), false)
UNION ALL
SELECT 'public-read-reading-member-execute-only-authenticated',
       coalesce((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND position('''screen''' IN pg_get_functiondef(p.oid)) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.is_reading_member(uuid)')), false)
UNION ALL
SELECT 'public-read-default-privileges-no-anon',
       NOT EXISTS (SELECT 1 FROM pg_default_acl d, aclexplode(d.defaclacl) a
                    WHERE d.defaclrole = 'postgres'::regrole AND d.defaclnamespace = 'public'::regnamespace
                      AND d.defaclobjtype = 'r' AND a.grantee = 'anon'::regrole)
UNION ALL
SELECT 'public-read-reshare-keeps-code',
       coalesce((SELECT position('share_code = NULL' IN pg_get_functiondef(p.oid)) = 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.make_tournament_private(uuid)')), false)
       AND coalesce((SELECT position('IF v_existing_code IS NOT NULL THEN' IN pg_get_functiondef(p.oid)) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.make_tournament_public(uuid)')), false)
-- B-14 NB-1 (Review #346 Nachblick): Sicherheitskern unveraendert -- md5 der Funktionstexte (public_view.*,
-- public_tournament, display_tournament, is_reading_member; Reihenfolge Schema, Name, Argumente) wie in
-- 20261117_104_public_payload.sql, und die vier Trigger aus A1 aktiv. Aendert eine spaetere Migration eine dieser
-- Funktionen, muss der Wert hier mitgezogen werden (bewusst). Vor dem Live-Einspielen: "f".
-- Mitgezogen fuer 20261118_007_public_entscheidung_basis.sql (public_view.config_for reicht basis durch; vorher
-- b066d903d80edc87778e7e65b2958366). 007 live seit 30.10.2026 (md5(prosrc) config_for ad6a688f…).
-- Mitgezogen fuer 20261118_008_monitor_endstand.sql (U): config_for gibt clockMode/finalPhaseMinutes heraus (vorher, Fassung
-- 007: d9d204bec11e731e6b68287dd79d0bfc). 008 live seit 30.10.2026 (md5(prosrc) config_for 4aed3d49…).
-- Mitgezogen fuer 20261119_001_gatherings.sql (A1 Veranstaltung): public_payload gibt gathering_code fuer Zuschauer heraus
-- (vorher, Fassung 008: 764632d34bde5c11bfce47b6afbadb9f). Bis zum Einspielen von 20261119_001 laesst der Drift-Check die
-- Zeile aus (Liste der noch nicht eingespielten Migrationen).
-- Mitgezogen fuer 20261124_001_zeitstrafe_endet_bei_gegentor.sql (public_view.match_events traegt ends_on_goal der Zeitstrafe;
-- vorher, Fassung 20261119_001: 7544746eff25aabcb93314c5c159b56a). Vor dem Einspielen live: "f" (Regime: erst einspielen, dann mergen).
-- Mitgezogen fuer 20261212_001_golden_goal_fortsetzen.sql (public_view.match_events blendet das durch das Fortsetzen nach Golden Goal zurueckgenommene Tor aus;
-- vorher, Fassung 20261124_001: e1c9a897fac994492caffa7151912c61). Vor dem Einspielen live: "f" (Zuordnung im Drift-Check).
-- Mitgezogen fuer 20261229_001_weiterkommen_festlegen.sql (public_payload liefert advance_team_id/advance_shared;
-- vorher, Fassung 20261212_001: bd1e07d1a86730dd41125d1378d6ad04). Vor dem Einspielen live: "f" (Zuordnung im Drift-Check).
-- Mitgezogen fuer 20261230_001_monitor_zaehlrichtung.sql (config_for gibt zusaetzlich timerDirection heraus, nur countdown/elapsed;
-- vorher, Fassung 20261229_001: b766fb2eb02e02ce0a5ea3b78ea51313). Vor dem Einspielen live: "f" (Zuordnung im Drift-Check).
-- Mitgezogen fuer 20261231_001_korrektur_entfallenes_tor.sql (public_view.match_events laesst durch Korrektur entfallene Tore weg;
-- vorher, Fassung 20261230_001: 5f80104f2cb708f84fadb1f9f65ac601). Vor dem Einspielen live: "f" (Zuordnung im Drift-Check).
UNION ALL
SELECT 'public-read-core-unchanged',
       coalesce((SELECT count(*) = 12
                        AND md5(string_agg(pg_get_functiondef(p.oid), E'\n'
                                           ORDER BY n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)))
                            = '47a54685953cd82d262866425d8fc807'
                   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                  WHERE n.nspname = 'public_view'
                     OR p.oid IN (to_regprocedure('public.public_tournament(text,bigint)'),
                                  to_regprocedure('public.display_tournament(uuid,text,bigint)'),
                                  to_regprocedure('public.is_reading_member(uuid)'))), false)
       AND (SELECT count(*) = 4 FROM pg_trigger t
             WHERE NOT t.tgisinternal AND t.tgenabled = 'O'
               AND (t.tgrelid, t.tgname) IN (('public.matches'::regclass, 'matches_updated_at_insert'),
                                             ('public.teams'::regclass, 'teams_updated_at_insert'),
                                             ('public.matches'::regclass, 'matches_public_structure_delete'),
                                             ('public.teams'::regclass, 'teams_public_structure_delete')))
-- B-48b (20261113_101_monitor_heartbeat_wake_lock.sql, @ME-064, @ME-026/@ME-027 Datenteil; Befund C-HEARTBEAT): genau
-- eine record_monitor_heartbeat mit Kennung als Text und p_wake_lock, SECURITY DEFINER mit search_path, EXECUTE nur
-- anon/authenticated (nicht PUBLIC), prueft gegen config -> 'monitors', den Papierkorb und tournamentSettings (Rumpf am
-- Text, sonst blieben M1/M2-Mutanten der Matrix im Katalog unsichtbar); monitor_heartbeats mit Kennung als Text,
-- Schluessel (tournament_id, monitor_id), ohne FK auf die unbenutzte Tabelle monitors, Pruefregel wake_lock aktiv.
-- Vor dem Live-Einspielen: "f".
UNION ALL
SELECT 'monitor-heartbeat-rpc-checks-config-monitors',
       coalesce((SELECT count(*) = 1
                        AND bool_and(pg_get_function_identity_arguments(p.oid) = 'p_monitor_key text, p_tournament_id uuid, p_slide_index integer, p_cache_status text, p_user_agent text, p_wake_lock text'
                                     AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                                     AND has_function_privilege('anon', p.oid, 'EXECUTE')
                                     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                     AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                                      WHERE a.grantee = 0)
                                     AND position('t.config -> ''monitors''' IN p.prosrc) > 0
                                     AND position('m.item ->> ''id'' = p_monitor_key' IN p.prosrc) > 0
                                     AND position('t.deleted_at IS NULL' IN p.prosrc) > 0
                                     AND position('public.has_tournament_permission(t.id, ''tournamentSettings'')' IN p.prosrc) > 0)
                   FROM pg_proc p
                  WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'record_monitor_heartbeat'), false)
UNION ALL
SELECT 'monitor-heartbeat-key-per-tournament-wake-lock',
       coalesce((SELECT format_type(a.atttypid, a.atttypmod) = 'text'
                   FROM pg_attribute a
                  WHERE a.attrelid = to_regclass('public.monitor_heartbeats') AND a.attname = 'monitor_id' AND NOT a.attisdropped), false)
       AND coalesce((SELECT pg_get_constraintdef(c.oid) = 'PRIMARY KEY (tournament_id, monitor_id)'
                       FROM pg_constraint c WHERE c.conrelid = to_regclass('public.monitor_heartbeats') AND c.contype = 'p'), false)
       AND NOT EXISTS (SELECT 1 FROM pg_constraint c
                        WHERE c.conrelid = to_regclass('public.monitor_heartbeats') AND c.contype = 'f'
                          AND c.confrelid = to_regclass('public.monitors'))
       AND EXISTS (SELECT 1 FROM pg_constraint c
                    WHERE c.conrelid = to_regclass('public.monitor_heartbeats') AND c.contype = 'c' AND c.convalidated
                      AND c.conname = 'monitor_heartbeats_wake_lock_check'
                      AND position('''not_applicable''' IN pg_get_constraintdef(c.oid)) > 0)
-- A-35 Klaerungsliste (20261117_005_klaerungsliste.sql, @FU-038, @FU-017, @HE-056, @HE-080). Vor dem Live-Einspielen: "f".
-- (1) match_reviews, field_control_log, revoked_device_contacts: RLS an, keine Schreibrechte fuer Client-Rollen; field_control_log ohne Lesen.
UNION ALL
SELECT 'klaerungsliste-tables-rls-no-client-writes',
       coalesce((SELECT bool_and(c.relrowsecurity) AND count(*) = 3 FROM pg_class c
                  WHERE c.oid IN (to_regclass('public.match_reviews'), to_regclass('public.field_control_log'),
                                  to_regclass('public.revoked_device_contacts'))), false)
       AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'revoked_device_contacts')
       AND coalesce(NOT has_table_privilege('authenticated', 'public.revoked_device_contacts', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
                    AND NOT has_table_privilege('anon', 'public.revoked_device_contacts', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE'), false)
       AND coalesce(NOT has_table_privilege('authenticated', 'public.match_reviews', 'INSERT, UPDATE, DELETE, TRUNCATE')
                    AND NOT has_table_privilege('anon', 'public.match_reviews', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
                    AND NOT has_table_privilege('authenticated', 'public.field_control_log', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
                    AND NOT has_table_privilege('anon', 'public.field_control_log', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
                    AND has_table_privilege('ci_schema_reader', 'public.match_reviews', 'SELECT')
                    AND has_table_privilege('ci_schema_reader', 'public.field_control_log', 'SELECT')
                    AND to_regclass('public.match_reviews') IS NOT NULL, false)
-- (2) Klaerungsliste lesen nur mit leadMatches (Turnierleitung), genau eine Policy, nur SELECT; field_control_log ohne Policy
UNION ALL
SELECT 'klaerungsliste-select-policy',
       coalesce((SELECT count(*) = 1 AND bool_and(p.cmd = 'SELECT' AND p.roles = '{authenticated}'
                                                  AND p.qual LIKE '%has_tournament_permission(tournament_id, ''leadMatches''::text)%')
                   FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'match_reviews'), false)
       AND to_regclass('public.field_control_log') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'field_control_log')
-- (3) Hilfen ohne EXECUTE fuer Client-Rollen; Trigger-Funktion ohne EXECUTE
UNION ALL
SELECT 'klaerungsliste-helpers-no-client-execute',
       coalesce((SELECT count(*) = 8 AND bool_and(NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                                  AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
                   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                  WHERE (n.nspname = 'match_engine' AND p.proname IN ('rights_change', 'review_store', 'review_repeat', 'review_route',
                                                                      'review_target_check', 'review_copy', 'revoked_intake'))
                     OR (n.nspname = 'public' AND p.proname = 'field_control_log_write')), false)
-- (4) list_match_reviews: SECURITY DEFINER, search_path fest, EXECUTE nur authenticated, prueft leadMatches
UNION ALL
SELECT 'klaerungsliste-rpc-definer-authenticated-only',
       coalesce((SELECT p.prosecdef AND p.proconfig::text LIKE '%search_path=public, pg_temp%'
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                        AND position('has_tournament_permission(p_tournament_id, ''leadMatches'')' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.list_match_reviews(uuid)')), false)
-- (5) append_match_events: Fassung 20261113_003 + Klaerung -- Recht verloren vor dem Ablehnen, Weiche vor dem Rechnen,
--     closed_intake weiter vor dem field_control-INSERT; Uebergaenge REVIEW_* fuer die Leitung aus allen acht Zustaenden.
UNION ALL
SELECT 'klaerungsliste-append-routes-reviews',
       coalesce((SELECT position('match_engine.revoked_intake(' IN p.prosrc) > 0
                        AND position('match_engine.revoked_intake(' IN p.prosrc)
                            < position('''status'', ''rejected'', ''code'', ''FORBIDDEN_ACTOR'') ORDER BY ord)' IN p.prosrc)
                        AND position('match_engine.review_route(' IN p.prosrc) > 0
                        AND position('match_engine.review_route(' IN p.prosrc) < position('public.match_continue(v_state' IN p.prosrc)
                        AND position('match_engine.review_repeat(' IN p.prosrc) > 0
                        AND position('match_engine.closed_intake(' IN p.prosrc) > 0
                        AND position('match_engine.closed_intake(' IN p.prosrc) < position('INSERT INTO public.field_control' IN p.prosrc)
                        AND position('IF NOT v_end_by_lead' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)')), false)
       AND coalesce((SELECT count(*) = 16 AND bool_and(t.actor = 'leitung' AND t.to_status = '=')
                       FROM public.match_transitions t WHERE t.event_type IN ('REVIEW_ACCEPT', 'REVIEW_DISCARD')), false)
-- ---------------------------------------------------------------------------------------------------------------
-- W-M (20261118_004_abschluss_nachzug.sql): Server-Nachzug Abschluss (Klaerungsliste, Kindermodus, spaete Eintraege)
-- ---------------------------------------------------------------------------------------------------------------
-- (1) finish_open_items meldet offene Eintraege der Klaerungsliste (review_open, gueltige Entscheidung = review_state NULL)
UNION ALL
SELECT 'abschluss-nachzug-open-items-review-open',
       coalesce((SELECT position('''review_open''' IN p.prosrc) > 0
                        AND position('FROM public.match_reviews r' IN p.prosrc) > 0
                        AND position('r.kind = ''review''' IN p.prosrc) > 0
                        AND position('AND d.review_state IS NULL' IN p.prosrc) > 0
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('match_engine.finish_open_items(uuid)')), false)
-- (2) final_standings_payload: Kindermodus ueberstimmt alle Schalter (gleiche Lesart wie public_payload)
UNION ALL
SELECT 'abschluss-nachzug-payload-kids-mode',
       coalesce((SELECT position('public_view.switches(p_tournament.config) ->> ''kidsMode''' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('match_engine.final_standings_payload(public.tournaments)')), false)
-- (3) list_late_entries: SECURITY DEFINER, search_path fest, EXECUTE nur authenticated, prueft manageLifecycle
UNION ALL
SELECT 'abschluss-nachzug-late-entries-rpc',
       coalesce((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                        AND position('has_tournament_permission(p_tournament_id, ''manageLifecycle'')' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.list_late_entries(uuid)')), false)
-- Monitor-Endstand (20261118_008_monitor_endstand.sql, @ZM-121 Z. 1/2): Endstand ueber den Monitor-Link wie
-- display_tournament (Kennung in config.monitors, ohne Teilen), nach dem Wiederoeffnen der gespeicherte Stand; Antwort nur
-- ueber final_standings_payload (Kindermodus, Torschuetzen-Schalter). DEFINER, search_path fest, anon + authenticated, nicht PUBLIC.
UNION ALL
SELECT 'monitor-endstand-display-link',
       coalesce((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND position('RETURN match_engine.final_standings_payload(v_t);' IN p.prosrc) > 0
                        AND position('WHERE m ->> ''id'' = p_monitor_id' IN p.prosrc) > 0
                        AND position('FROM public.tournament_final_standings fs WHERE fs.tournament_id = v_t.id' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.display_final_standings(uuid,text)')), false)
-- (2) Zuschauer-Endstand nach dem Wiederoeffnen (@LZ-077 Z. 2): Zweig (B), Teilen-Pruefung und final_standings_payload bleiben.
UNION ALL
SELECT 'monitor-endstand-public-reopen',
       coalesce((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND position('20261118_008 (B)' IN p.prosrc) > 0
                        AND position('t.share_code = p_share_code AND coalesce(t.is_public, false) AND t.deleted_at IS NULL' IN p.prosrc) > 0
                        AND position('RETURN match_engine.final_standings_payload(v_t);' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.public_final_standings(text)')), false)
-- R5 PR 1 (20261118_006, Sofort-Kanal, Zone 1 „Änderungssignal“): Signal ohne Inhalt je Anweisung und Turnier.
-- (1) Sieben Trigger AFTER ... FOR EACH STATEMENT auf matches (I/U/D), teams (I/U/D), tournaments (U), aktiv.
UNION ALL
SELECT 'monitor-signal-triggers-statement-active',
       coalesce((SELECT count(*) = 7
                        AND bool_and((t.tgtype & 1) = 0 AND (t.tgtype & 2) = 0 AND t.tgenabled = 'O')
                        AND count(DISTINCT c.relname || ':' || (t.tgtype & 28)::text) = 7
                        AND bool_and(c.relname IN ('matches', 'teams') OR (c.relname = 'tournaments' AND (t.tgtype & 16) = 16))
                   FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
                  WHERE t.tgfoid = (SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                                      WHERE n.nspname = 'public' AND p.proname = 'monitor_display_signal' AND p.pronargs = 0)
                    AND NOT t.tgisinternal), false)
-- (2) Trigger-Funktion: SECURITY DEFINER, search_path fest, kein EXECUTE fuer Client-Rollen, oeffentlicher Kanal
--     display:<id> mit Inhalt nur {at}, eigener EXCEPTION-Zweig (ein Signal kippt nie eine Aenderung).
UNION ALL
SELECT 'monitor-signal-definer-no-client-execute',
       coalesce((SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']
                        AND p.proacl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND position('realtime.send(jsonb_build_object(''at'', v_at), ''changed'', ''display:'' || v_id, false)' IN p.prosrc) > 0
                        AND position('EXCEPTION WHEN OTHERS THEN' IN p.prosrc) > 0
                   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                  WHERE n.nspname = 'public' AND p.proname = 'monitor_display_signal' AND p.pronargs = 0), false)
-- C-REOPEN-NACH-ABPFIFF-SPAET (20261118_009, @SL-147 Z. 2, @ZM-180): ein „Spiel fortsetzen“ des Helfers, das spaeter als
-- 2 Minuten nach dem Eintreffen des Abpfiffs ankommt, legt append_match_events zur Klaerung (AFTER_END) statt es anzuwenden.
-- Die Weiche steht NACH der Rechenfunktion (eine Ablehnung bleibt Ablehnung), gemessen an recorded_at des Abpfiffs.
UNION ALL
SELECT 'fortsetzen-spaet-append-reopen-review',
       coalesce((SELECT position('20261118_009' IN p.prosrc) > 0
                        AND position('v_reopen_late_ms := v_now_ms - floor(extract(epoch FROM v_server_mark) * 1000)::bigint;' IN p.prosrc) > 0
                        AND position('''CONTINUE_LATE''' IN p.prosrc) > position('public.match_continue(v_state' IN p.prosrc)
                        AND position('IF v_result ->> ''status'' = ''accepted'' AND v_reopen_late_ms IS NOT NULL THEN' IN p.prosrc) > 0
                        AND p.prosecdef
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)')), false)
-- C-REOPEN-NACH-FOLGESPIEL (20261204_001, @ZM-180 Z. 3, @SL-146 Z. 2, @SL-258): ein Fortsetzen (REOPEN), das einem anderen Spiel
-- desselben Felds im Weg steht (nach diesem Spiel angepfiffen, Regel D @SL-263; ein frueher angepfiffenes, noch laufendes Spiel
-- sperrt nicht), legt append_match_events zur Klaerung (AFTER_END, Zusatz FOLLOW_MATCH_STARTED) statt es anzuwenden. Die Weiche
-- steht NACH der Rechenfunktion. Vor dem Einspielen: "f". Nach dem Einspielen muss md5(prosrc) live der Pruefsumme in
-- 20261204_001 (Fail-fast) entsprechen -- die Pruefung steht in der Freigabe-Unterlage.
UNION ALL
SELECT 'folgespiel-append-reopen-review',
       coalesce((SELECT position('20261204_001' IN p.prosrc) > 0
                        AND position('''FOLLOW_MATCH_STARTED''' IN p.prosrc) > position('public.match_continue(v_state' IN p.prosrc)
                        AND position('IF v_result ->> ''status'' = ''accepted'' AND v_reopen_follow_id IS NOT NULL THEN' IN p.prosrc) > 0
                        AND position('20261118_009' IN p.prosrc) > 0
                        AND p.prosecdef
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)')), false)
-- ---------------------------------------------------------------------------------------------------------------
-- A1 Veranstaltung (20261119_001_gatherings.sql, @VA-011, @VA-021, @VA-019): Schreiben nur ueber Server-Funktionen,
-- Lesen nur readGathering, oeffentlich nur public_gathering. Vor dem Live-Einspielen: "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
-- (1) Tabellen: RLS an; anon nichts; authenticated nur SELECT auf gatherings, nichts auf gathering_members; ci_schema_reader SELECT.
UNION ALL
SELECT 'gatherings-tables-rls-no-client-writes',
       coalesce((SELECT bool_and(c.relrowsecurity) AND count(*) = 2 FROM pg_class c
                  WHERE c.oid IN (to_regclass('public.gatherings'), to_regclass('public.gathering_members'))), false)
       AND coalesce((SELECT bool_and(NOT has_table_privilege('anon', t, p)
                                     AND (has_table_privilege('authenticated', t, p) = (t = 'public.gatherings' AND p = 'SELECT')))
                       FROM unnest(ARRAY['public.gatherings', 'public.gathering_members']) AS t,
                            unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'MAINTAIN']) AS p
                      WHERE to_regclass(t) IS NOT NULL), false)
       AND coalesce(has_table_privilege('ci_schema_reader', 'public.gatherings', 'SELECT')
                    AND has_table_privilege('ci_schema_reader', 'public.gathering_members', 'SELECT'), false)
-- (2) genau eine Policy: gatherings_select, nur authenticated, has_gathering_permission(id, 'readGathering')
UNION ALL
SELECT 'gatherings-select-policy',
       coalesce((SELECT count(*) = 1 AND bool_and(p.policyname = 'gatherings_select' AND p.cmd = 'SELECT'
                                                  AND p.roles = ARRAY['authenticated']::name[]
                                                  AND p.qual LIKE '%has_gathering_permission(id, ''readGathering''::text)%')
                   FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename IN ('gatherings', 'gathering_members')), false)
-- (3) Verwaltung: SECURITY DEFINER, search_path fest, EXECUTE nur authenticated (nicht anon, service_role, PUBLIC)
UNION ALL
SELECT 'gatherings-rpcs-definer-authenticated-only',
       coalesce((SELECT count(*) = 5 AND bool_and(p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']
                                                  AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                                  AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                                                  AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                                                  AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.has_gathering_permission(uuid,text)'), to_regprocedure('public.create_gathering(text)'),
                                  to_regprocedure('public.rename_gathering(uuid,text)'), to_regprocedure('public.delete_gathering(uuid)'),
                                  to_regprocedure('public.set_gathering_tournaments(uuid,uuid[],uuid[])'))), false)
-- (4) oeffentlicher Abruf: SECURITY DEFINER, search_path fest, anon + authenticated, nicht PUBLIC; Positivliste am Text
UNION ALL
SELECT 'gatherings-public-read',
       coalesce((SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']
                        AND has_function_privilege('anon', p.oid, 'EXECUTE') AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND position('FROM st s WHERE coalesce(s.is_public, false)' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.public_gathering(text)')), false)
-- (5) Schutz: tournaments_protect_gathering_id (BEFORE INSERT OR UPDATE, INVOKER), touch-Trigger, Mitglieder-Waechter aktiv;
--     Abschluss-Sperre laesst gathering_id frei (@VA-019).
UNION ALL
SELECT 'gatherings-guards',
       coalesce((SELECT count(*) = 4 FROM pg_trigger t
                  WHERE NOT t.tgisinternal AND t.tgenabled = 'O'
                    AND t.tgname IN ('tournaments_protect_gathering_id', 'tournaments_touch_gathering_trash',
                                     'tournaments_touch_gathering_delete', 'gathering_members_guard')), false)
       AND coalesce((SELECT NOT p.prosecdef AND position('NEW.gathering_id := NULL;' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.tournaments_protect_gathering_id()')), false)
       AND coalesce((SELECT position('''config'', ''gathering_id''' IN p.prosrc) > 0   -- seit 20261207_001 folgt save_fingerprint in c_free
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.tournaments_guard_lifecycle()')), false)
-- ===============================================================================================================
-- Hallenton (20261121_001_hallenton.sql, Record Hallenton @HT-022/@HT-044): eigener Block, Pruefskript
-- scripts/hallenton-check.sh, Rollen-Zeilen scripts/rls-matrix.d/spur-hallenton.sh.
-- ===============================================================================================================
-- (1) Drei Tabellen: RLS an, keine Policy, kein Tabellenrecht fuer PUBLIC/anon/authenticated; SELECT nur ci_schema_reader.
UNION ALL
SELECT 'hallenton-tables-rls-no-client-access',
       coalesce((SELECT count(*) = 3
                        AND bool_and(c.relrowsecurity)
                        AND bool_and(NOT EXISTS (SELECT 1 FROM pg_policy pol WHERE pol.polrelid = c.oid))
                        AND bool_and(NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                                     AND NOT has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                                     AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a WHERE a.grantee = 0)
                                     AND has_table_privilege('ci_schema_reader', c.oid, 'SELECT'))
                   FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                  WHERE n.nspname = 'public' AND c.relname IN ('hall_speakers', 'hall_field_leads', 'hall_sound_settings')), false)
-- (2) Neun RPCs: SECURITY DEFINER, search_path fest, EXECUTE nur authenticated -- has_function_privilege('anon', …) = false,
--     kein PUBLIC, kein service_role (@HT-044: ein Fremder ohne Anmeldung erreicht keine davon).
UNION ALL
SELECT 'hallenton-rpcs-definer-authenticated-only',
       coalesce((SELECT count(*) = 9
                        AND bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                                     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                                     AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                                     AND p.proacl IS NOT NULL
                                     AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.hall_speaker_assign(uuid,integer[],uuid,text,boolean)'),
                                  to_regprocedure('public.hall_speaker_release(uuid,integer[],uuid)'),
                                  to_regprocedure('public.hall_speaker_heartbeat(uuid,uuid,integer[],text,boolean)'),
                                  to_regprocedure('public.hall_field_lead_heartbeat(uuid,integer,uuid)'),
                                  to_regprocedure('public.hall_test_tone_request(uuid,integer)'),
                                  to_regprocedure('public.hall_test_tone_ack(uuid,integer,uuid,uuid)'),
                                  to_regprocedure('public.hall_sound_settings_set(uuid,text,text,text,integer[])'),
                                  to_regprocedure('public.hall_sound_status(uuid,uuid)'),
                                  to_regprocedure('public.hall_output_heard(uuid,integer)'))), false)
-- (3) Rechtepruefung im Rumpf: sieben RPCs mit manageScreens (Turnierleitung, Co-Admin), das Lebenszeichen der Leitung mit
--     writeMatchData UND Steuer des Felds; der Stand mit manageScreens (voll) bzw. writeMatchData (Zustand je Feld).
UNION ALL
SELECT 'hallenton-rpcs-check-permission',
       coalesce((SELECT count(*) = 7 AND bool_and(position('PERFORM public.hall_require(p_tournament_id, ''manageScreens'');' IN p.prosrc) > 0)
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.hall_speaker_assign(uuid,integer[],uuid,text,boolean)'),
                                  to_regprocedure('public.hall_speaker_release(uuid,integer[],uuid)'),
                                  to_regprocedure('public.hall_speaker_heartbeat(uuid,uuid,integer[],text,boolean)'),
                                  to_regprocedure('public.hall_test_tone_request(uuid,integer)'),
                                  to_regprocedure('public.hall_test_tone_ack(uuid,integer,uuid,uuid)'),
                                  to_regprocedure('public.hall_sound_settings_set(uuid,text,text,text,integer[])'),
                                  to_regprocedure('public.hall_output_heard(uuid,integer)'))), false)
       AND coalesce((SELECT position('PERFORM public.hall_require(p_tournament_id, ''writeMatchData'');' IN p.prosrc) > 0
                            AND position('fc.holder_user_id = auth.uid() AND fc.holder_device_id = p_device_id' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.hall_field_lead_heartbeat(uuid,integer,uuid)')), false)
       AND coalesce((SELECT position('v_full := public.has_tournament_permission(p_tournament_id, ''manageScreens'');' IN p.prosrc) > 0
                            AND position('NOT public.has_tournament_permission(p_tournament_id, ''writeMatchData'')' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.hall_sound_status(uuid,uuid)')), false)
       AND coalesce((SELECT position('t.deleted_at IS NULL' IN p.prosrc) > 0
                            AND position('NOT public.has_tournament_permission(p_tournament_id, p_permission)' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.hall_require(uuid,text)')), false)
-- (4) Interne Hilfen und das Loeschen nach Turnierende: kein EXECUTE fuer anon/authenticated/service_role, kein PUBLIC.
UNION ALL
SELECT 'hallenton-internal-no-client-execute',
       coalesce((SELECT count(*) = 5
                        AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                                     AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                     AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                                     AND p.proacl IS NOT NULL
                                     AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.hall_ms(timestamp with time zone)'),
                                  to_regprocedure('public.hall_checked_fields(uuid,integer[])'),
                                  to_regprocedure('public.hall_require(uuid,text)'),
                                  to_regprocedure('public.hall_require_open(uuid)'),
                                  to_regprocedure('public.hall_sound_purge_ended()'))), false)
-- (5) Lebenszeichen ohne Browser-Kennzeichen: Grund aus fester Liste, Geraetename 1-60 Zeichen, keine Spalte user_agent.
UNION ALL
SELECT 'hallenton-heartbeat-fixed-reasons-no-user-agent',
       -- sechs Zustaende (20261121_001) ODER acht (seit 20261125_001: dazu output_lost, output_unconfirmed) -- die Zeile gilt vor und nach
       -- dem Einspielen; die strenge Pruefung der acht steht in hallenton-output-states-heartbeat
       coalesce((SELECT pg_get_constraintdef(con.oid) IN ('CHECK (((state IS NULL) OR (state = ANY (ARRAY[''ready''::text, ''not_activated''::text, ''background''::text, ''slept''::text, ''custom_sound_failed''::text, ''volume_zero''::text]))))',
                                                          'CHECK (((state IS NULL) OR (state = ANY (ARRAY[''ready''::text, ''not_activated''::text, ''background''::text, ''slept''::text, ''custom_sound_failed''::text, ''volume_zero''::text, ''output_lost''::text, ''output_unconfirmed''::text]))))')
                   FROM pg_constraint con WHERE con.conrelid = to_regclass('public.hall_speakers') AND con.conname = 'hall_speakers_state_check'), false)
       AND coalesce((SELECT position('char_length(device_name) >= 1' IN pg_get_constraintdef(con.oid)) > 0
                            AND position('char_length(device_name) <= 60' IN pg_get_constraintdef(con.oid)) > 0
                       FROM pg_constraint con WHERE con.conrelid = to_regclass('public.hall_speakers') AND con.conname = 'hall_speakers_device_name_form'), false)
       AND NOT EXISTS (SELECT 1 FROM pg_attribute a
                        WHERE a.attrelid IN (to_regclass('public.hall_speakers'), to_regclass('public.hall_field_leads'))
                          AND a.attname IN ('user_agent', 'ip', 'ip_address') AND NOT a.attisdropped)
-- (6) Nach dem Turnierende (@HT-046): die aendernden Wege pruefen tournament_is_closed -- Zuordnen, Tonwahl, Testton, „Gehört“ ueber
--     hall_require_open (55000 TOURNAMENT_FINISHED), Hochladen/Loeschen in der Policy-Hilfe. Lebenszeichen, Quittung und
--     Ausschalten ohne Sperre (Status bleibt sichtbar).
UNION ALL
SELECT 'hallenton-closed-tournament-blocks-changes',
       coalesce((SELECT position('IF public.tournament_is_closed(p_tournament_id) THEN' IN p.prosrc) > 0
                        AND position('USING ERRCODE = ''55000''' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.hall_require_open(uuid)')), false)
       AND coalesce((SELECT count(*) = 4 AND bool_and(position('PERFORM public.hall_require_open(p_tournament_id);' IN p.prosrc) > 0)
                       FROM pg_proc p
                      WHERE p.oid IN (to_regprocedure('public.hall_speaker_assign(uuid,integer[],uuid,text,boolean)'),
                                      to_regprocedure('public.hall_test_tone_request(uuid,integer)'),
                                      to_regprocedure('public.hall_sound_settings_set(uuid,text,text,text,integer[])'),
                                      to_regprocedure('public.hall_output_heard(uuid,integer)'))), false)
       AND coalesce((SELECT position('IF NOT v_deleted AND p_op IN (''insert'', ''delete'') AND public.tournament_is_closed(v_tid) THEN' IN p.prosrc) > 0
                            AND position('IF v_deleted AND p_op = ''insert'' THEN' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.hall_sound_object_allowed(text,text)')), false)
-- (7) Policy-Hilfe fuer den eigenen Ton: Definer, search_path fest, EXECUTE nur authenticated, prueft manageScreens,
--     hoechstens 10 Dateien je Turnier.
UNION ALL
SELECT 'hallenton-storage-helper-authenticated-only',
       coalesce((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0)
                        AND position('public.has_tournament_permission(v_tid, ''manageScreens'')' IN p.prosrc) > 0
                        AND position('c_max_files constant integer := 10;' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.hall_sound_object_allowed(text,text)')), false)
-- (8) Handschritt supabase/handschritte/20261121_001_hallenton_storage_policies.sql: genau die drei Policies mit diesem
--     Wortlaut (INSERT/SELECT/DELETE, nur authenticated, permissiv), keine UPDATE-Policy. Live immer gepruefte Zeile; nur
--     im reinen Postgres-Container der CI fehlt storage.objects ganz, dann gilt sie als erfuellt.
UNION ALL
SELECT 'hallenton-storage-policies-present',
       NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname = 'storage' AND c.relname = 'objects')
       OR coalesce((SELECT string_agg(pp.policyname || '|' || pp.cmd || '|' || pp.roles::text || '|' || pp.permissive || '|'
                                      || coalesce(replace(pp.qual, 'public.', ''), '') || '|'
                                      || coalesce(replace(pp.with_check, 'public.', ''), ''), ' # ' ORDER BY pp.policyname)
                      FROM pg_policies pp
                     WHERE pp.schemaname = 'storage' AND pp.tablename = 'objects' AND pp.policyname LIKE 'hallenton\_%')
                   = 'hallenton_sounds_delete|DELETE|{authenticated}|PERMISSIVE|((bucket_id = ''hallenton-sounds''::text) AND hall_sound_object_allowed(name, ''delete''::text))|'
                     || ' # hallenton_sounds_insert|INSERT|{authenticated}|PERMISSIVE||((bucket_id = ''hallenton-sounds''::text) AND hall_sound_object_allowed(name, ''insert''::text))'
                     || ' # hallenton_sounds_select|SELECT|{authenticated}|PERMISSIVE|((bucket_id = ''hallenton-sounds''::text) AND hall_sound_object_allowed(name, ''select''::text))|', false)
-- (9) Keine fremde Policy oeffnet den Bucket: auf storage.objects keine UPDATE/ALL-Policy, die hallenton-sounds nennt,
--     und keine Policy ohne Bucket-Filter (bucket_id) -- die vorhandenen Dashboard-Policies (Logos, Sponsoren, Exporte)
--     sollen je auf ihren Bucket filtern. Ohne storage.objects (CI-Container) erfuellt.
UNION ALL
SELECT 'hallenton-storage-no-open-policy',
       NOT EXISTS (SELECT 1 FROM pg_policies pp
                    WHERE pp.schemaname = 'storage' AND pp.tablename = 'objects'
                      AND ((pp.cmd IN ('UPDATE', 'ALL')
                            AND (coalesce(pp.qual, '') || coalesce(pp.with_check, '')) LIKE '%hallenton-sounds%')
                           OR (coalesce(pp.qual, '') || coalesce(pp.with_check, '')) NOT LIKE '%bucket_id%'))
-- ---------------------------------------------------------------------------------------------------------------
-- A1b Monitore der Veranstaltung (20261122_001_gathering_screens.sql, @VA-034 bis @VA-041, @VA-043): Bildschirme nur ueber
-- Server-Funktionen, Schluessel nie fuer Clients lesbar, Abfrage nur per Schluessel. Vor dem Live-Einspielen: "f" (vom
-- Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
-- (1) Tabelle: RLS an, keine Policy, anon/authenticated nichts, ci_schema_reader SELECT.
UNION ALL
SELECT 'gathering-screens-table-no-client-rights',
       coalesce((SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = to_regclass('public.gathering_screens')), false)
       AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'gathering_screens')
       AND coalesce((SELECT bool_and(NOT has_table_privilege(r, 'public.gathering_screens', p))
                       FROM unnest(ARRAY['anon', 'authenticated']) AS r,
                            unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'MAINTAIN']) AS p
                      WHERE to_regclass('public.gathering_screens') IS NOT NULL), false)
       AND coalesce(has_table_privilege('ci_schema_reader', 'public.gathering_screens', 'SELECT'), false)
-- (2) Funktionen: SECURITY DEFINER mit festem search_path; Verwaltung/Umschalten/Status nur authenticated; Bildschirm-Abfrage
--     und Endstand anon + authenticated; interne Hilfen ohne EXECUTE fuer Client-Rollen; nie PUBLIC.
UNION ALL
SELECT 'gathering-screens-rpcs',
       coalesce((SELECT count(*) = 9 AND bool_and(p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']
                                                  AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                                  AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                                                  AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('public.create_gathering_screen(uuid,text,jsonb,jsonb)'),
                                  to_regprocedure('public.update_gathering_screen(uuid,text,jsonb,jsonb)'),
                                  to_regprocedure('public.rotate_gathering_screen_key(uuid)'),
                                  to_regprocedure('public.delete_gathering_screen(uuid)'),
                                  to_regprocedure('public.adopt_tournament_monitor(uuid,uuid,text)'),
                                  to_regprocedure('public.set_gathering_screen_location(uuid,text)'),
                                  to_regprocedure('public.set_gathering_on_screen(uuid,boolean)'),
                                  to_regprocedure('public.gathering_screen_status(uuid)'),
                                  to_regprocedure('public.gathering_screens_overview(uuid)'))), false)
       AND coalesce((SELECT count(*) = 2 AND bool_and(p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']
                                                      AND has_function_privilege('anon', p.oid, 'EXECUTE')
                                                      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                                      AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0))
                       FROM pg_proc p
                      WHERE p.oid IN (to_regprocedure('public.gathering_screen_display(text,bigint)'),
                                      to_regprocedure('public.gathering_screen_final_standings(text)'))), false)
       AND coalesce((SELECT count(*) = 11 AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                                                       AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                                       AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0))
                       FROM pg_proc p
                      WHERE p.oid IN (to_regprocedure('public.gathering_screen_reason(uuid,uuid)'),
                                      to_regprocedure('public.gathering_tournament_list(uuid)'),
                                      to_regprocedure('public.tournaments_clear_on_screen()'),
                                      to_regprocedure('public.gathering_clear_ineligible_on_screen(uuid)'),
                                      to_regprocedure('public.gathering_lock_for_screens(uuid)'),
                                      to_regprocedure('public.gathering_on_screen_for_caller(uuid)'),
                                      to_regprocedure('public.gathering_screen_tournament_or_fail(uuid)'),
                                      to_regprocedure('public.gathering_public_on_screen(uuid)'),
                                      to_regprocedure('public.gathering_location_key(text)'),
                                      to_regprocedure('public.gathering_screen_config_check(jsonb,jsonb)'),
                                      to_regprocedure('public.gathering_screen_new_key()'))), false)
-- (3) Waechter: das Turnier in der Halle kommt nie still zurueck (Trigger aktiv); Schluessel-Format und Zulaessigkeit am Text.
UNION ALL
SELECT 'gathering-screens-guards',
       coalesce((SELECT count(*) = 3 FROM pg_trigger t
                  WHERE NOT t.tgisinternal AND t.tgenabled = 'O'
                    AND t.tgname IN ('tournaments_clear_on_screen', 'tournaments_clear_on_screen_delete',
                                     'gathering_screens_updated_at')), false)
       AND coalesce((SELECT position('p_key !~ ''^[0-9a-f]{32}$''' IN p.prosrc) > 0
                            AND position('public.gathering_screen_reason(v_g.id, v_g.on_screen_tournament_id) IS NULL' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.gathering_screen_display(text,bigint)')), false)
-- ---------------------------------------------------------------------------------------------------------------
-- Hallenton Torhymne (20261123_001_hallenton_torhymne.sql, Record Hallenton @HT-024, @HT-046): Pruefskript
-- scripts/hallenton-check.sh (Kategorie T), Rollen-Zeilen scripts/rls-matrix.d/spur-hallenton.sh. Vor dem Live-Einspielen
-- "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
-- (1) hall_goal_anthems_set: SECURITY DEFINER, search_path fest, EXECUTE nur authenticated (anon nicht, service_role nicht,
--     kein PUBLIC); prueft manageScreens und das offene Turnier (55000), bevor es schreibt.
UNION ALL
SELECT 'hallenton-goal-anthems-rpc-authenticated-only',
       coalesce((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                        AND p.proacl IS NOT NULL
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND position('PERFORM public.hall_require(p_tournament_id, ''manageScreens'');' IN p.prosrc) > 0
                        AND position('PERFORM public.hall_require_open(p_tournament_id);' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.hall_goal_anthems_set(uuid,text[])')), false)
-- (2) Liste der Torhymnen: Spalte text[] NOT NULL, Vorbelegung leer, Pruefregel mit hoechstens 5 Eintraegen, der Pfad-Form
--     und ohne Komma in einem Eintrag (Nachpruefung H3c, N1).
UNION ALL
SELECT 'hallenton-goal-anthems-column-checked',
       coalesce((SELECT a.attnotnull AND format_type(a.atttypid, a.atttypmod) = 'text[]'
                        AND pg_get_expr(d.adbin, d.adrelid) = '''{}''::text[]'
                   FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
                  WHERE a.attrelid = to_regclass('public.hall_sound_settings') AND a.attname = 'goal_anthem_paths'
                    AND NOT a.attisdropped), false)
       AND coalesce((SELECT position('cardinality(goal_anthem_paths) > 5' IN pg_get_constraintdef(con.oid)) > 0
                            AND position('(mp3|wav|m4a)' IN pg_get_constraintdef(con.oid)) > 0
                            AND position(''',''::text' IN pg_get_constraintdef(con.oid)) > 0
                       FROM pg_constraint con
                      WHERE con.conrelid = to_regclass('public.hall_sound_settings')
                        AND con.conname = 'hall_sound_settings_goal_anthems'), false)
-- (3) Lebenszeichen nach dem Turnierende: 55000 ueber hall_require_open (Ruling W1 aus H3b-3, dauerhaft).
UNION ALL
SELECT 'hallenton-heartbeat-closed-tournament',
       coalesce((SELECT position('PERFORM public.hall_require_open(p_tournament_id);' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.hall_speaker_heartbeat(uuid,uuid,integer[],text,boolean)')), false)

-- ---------------------------------------------------------------------------------------------------------------
-- Leibchen Schritt 2a (20261124_002_leibchen_schritt2.sql, Record Spiel leiten @SL-150, @SL-201, @SL-202, @SL-213, @SL-227 bis
-- @SL-229, @SL-236): Pruefskript scripts/leibchen-kit-check.sh. Vor dem Live-Einspielen "f".
-- ---------------------------------------------------------------------------------------------------------------
-- (1) match_kit_set: SECURITY DEFINER, search_path fest, EXECUTE nur authenticated (anon nicht, service_role nicht, kein PUBLIC);
--     prueft die drei Rechte (Anpfiff-Recht, Turnierleitung im laufenden Spiel, Vorab-Festlegung) und sperrt die Spielzeile.
UNION ALL
SELECT 'leibchen-kit-set-rpc-authenticated-only',
       coalesce((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                        AND p.proacl IS NOT NULL
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND position('public.has_tournament_permission(v_tid, ''writeMatchData'')' IN p.prosrc) > 0
                        AND position('public.has_tournament_permission(v_tid, ''leadMatches'')' IN p.prosrc) > 0
                        AND position('public.has_tournament_permission(v_tid, ''manageSchedule'')' IN p.prosrc) > 0
                        AND position('WHERE id = p_match_id FOR UPDATE' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.match_kit_set(uuid,text,jsonb,uuid,integer)')), false)
-- (2) Form: Spalte mit Pruefregel, Waechter und Anpfiff-Projektion kennen kit_decision, die Zuruecknahme bei Teamwechsel ist aktiv und
--     sortiert nach dem Waechter, der Hilfsbaustein hat kein EXECUTE fuer Client-Rollen.
UNION ALL
SELECT 'leibchen-kit-set-shape',
       coalesce((SELECT count(*) = 1 FROM pg_attribute a
                  WHERE a.attrelid = 'public.matches'::regclass AND a.attname = 'kit_decision' AND NOT a.attisdropped
                    AND format_type(a.atttypid, a.atttypmod) = 'text'), false)
       AND coalesce((SELECT position('''bib''::text' IN pg_get_constraintdef(con.oid)) > 0
                            AND position('''none''::text' IN pg_get_constraintdef(con.oid)) > 0 AND con.convalidated
                       FROM pg_constraint con
                      WHERE con.conrelid = 'public.matches'::regclass AND con.conname = 'matches_kit_decision_valid'), false)
       AND coalesce((SELECT position('NEW.kit_decision IS DISTINCT FROM OLD.kit_decision' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.matches_guard_kit_columns()')), false)
       AND coalesce((SELECT position('kit_decision' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.matches_kit_from_match_start()')), false)
       AND coalesce((SELECT t.tgenabled = 'O' AND t.tgtype & 2 = 2 AND t.tgtype & 16 = 16
                            AND pg_get_triggerdef(t.oid) LIKE '%UPDATE OF team_a_id, team_b_id%'
                            AND 'matches_guard_kit_columns' < t.tgname
                       FROM pg_trigger t
                      WHERE t.tgrelid = 'public.matches'::regclass AND t.tgname = 'matches_kit_reset_on_team_change'), false)
       AND coalesce((SELECT NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                            AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                            AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.match_kit_team_color(uuid)')), false)

-- ---------------------------------------------------------------------------------------------------------------
-- Zuschauer-Zaehlung (20261124_003_zuschauer_zaehlung.sql, Record Reichweite Zuschauersicht @RZ-024 bis @RZ-030): Pruefskript
-- scripts/zuschauer-zaehlung-check.sh. Vor dem Live-Einspielen "f".
-- ---------------------------------------------------------------------------------------------------------------
-- (1) Tabelle: RLS an, keine Policy, kein Tabellenrecht fuer PUBLIC/anon/authenticated (@RZ-030: niemand liest oder schreibt
--     ueber die Schnittstelle); SELECT nur fuer service_role (der Betreiber liest direkt).
UNION ALL
SELECT 'zuschauer-zaehlung-table-no-client-access',
       coalesce((SELECT c.relrowsecurity
                        AND NOT EXISTS (SELECT 1 FROM pg_policy pol WHERE pol.polrelid = c.oid)
                        AND NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                        AND NOT has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a WHERE a.grantee = 0)
                        AND has_table_privilege('service_role', c.oid, 'SELECT')
                   FROM pg_class c WHERE c.oid = to_regclass('public.public_view_counts')), false)
-- (1b) 20261124_004_zuschauer_zaehlung_ci_leser.sql (Werkzeugkette): die Drift-Check-Rolle MUSS die Tabelle lesen duerfen (sonst
--     scheitert pg_dump --schema-only mit "permission denied for table public_view_counts") und sonst nichts (kein INSERT, UPDATE,
--     DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN). Vor dem Live-Einspielen "f".
UNION ALL
SELECT 'zuschauer-zaehlung-ci-schema-reader-select',
       coalesce((SELECT has_table_privilege('ci_schema_reader', c.oid, 'SELECT')
                        AND NOT has_table_privilege('ci_schema_reader', c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                   FROM pg_class c WHERE c.oid = to_regclass('public.public_view_counts')), false)
-- (2) count_public_view: SECURITY DEFINER, search_path fest, EXECUTE nur anon/authenticated/service_role, nicht PUBLIC.
UNION ALL
SELECT 'zuschauer-zaehlung-rpc-definer-anon',
       coalesce((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND has_function_privilege('service_role', p.oid, 'EXECUTE')
                        AND p.proacl IS NOT NULL
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.count_public_view(text,text,text,text,boolean)')), false)
-- Hallenton Zustaende des Ausgangs und Abmelden (20261125_001_hallenton_ausgang_zustaende.sql, Record Hallenton @HT-053, @HT-054,
-- @HT-055, @HT-057): Pruefskript scripts/hallenton-check.sh (Kategorie A), Rollen-Zeilen scripts/rls-matrix.d/spur-hallenton.sh.
-- Vor dem Live-Einspielen "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
-- (1) Zustand aus fester Liste mit genau acht Werten (die sechs bisherigen, dazu output_lost und output_unconfirmed) -- in der
--     Pruefregel UND im Lebenszeichen (sonst meldet die Tabelle 23514 statt 22023); das Lebenszeichen sperrt weiter nach dem Ende.
UNION ALL
SELECT 'hallenton-output-states-heartbeat',
       coalesce((SELECT pg_get_constraintdef(con.oid) = 'CHECK (((state IS NULL) OR (state = ANY (ARRAY[''ready''::text, ''not_activated''::text, ''background''::text, ''slept''::text, ''custom_sound_failed''::text, ''volume_zero''::text, ''output_lost''::text, ''output_unconfirmed''::text]))))'
                   FROM pg_constraint con WHERE con.conrelid = to_regclass('public.hall_speakers') AND con.conname = 'hall_speakers_state_check'), false)
       AND coalesce((SELECT position('p_state NOT IN (''ready'', ''not_activated'', ''background'', ''slept'', ''custom_sound_failed'', ''volume_zero'', ''output_lost'', ''output_unconfirmed'')' IN p.prosrc) > 0
                            AND position('PERFORM public.hall_require_open(p_tournament_id);' IN p.prosrc) > 0
                            AND position('PERFORM public.hall_require(p_tournament_id, ''manageScreens'');' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.hall_speaker_heartbeat(uuid,uuid,integer[],text,boolean)')), false)
-- (2) hall_speaker_unassign: SECURITY DEFINER, search_path fest, EXECUTE nur authenticated (anon nicht, service_role nicht, kein
--     PUBLIC); prueft manageScreens und das offene Turnier (55000), bevor es loescht; gibt keine Geraete-Kennung heraus.
UNION ALL
SELECT 'hallenton-speaker-unassign-rpc-authenticated-only',
       coalesce((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                        AND p.proacl IS NOT NULL
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND position('PERFORM public.hall_require(p_tournament_id, ''manageScreens'');' IN p.prosrc) > 0
                        AND position('PERFORM public.hall_require_open(p_tournament_id);' IN p.prosrc) > 0
                        AND position('device_id' IN p.prosrc) = 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.hall_speaker_unassign(uuid,integer[])')), false)
-- ---------------------------------------------------------------------------------------------------------------
-- Zuschauer-Zaehlung Stufe 1b (20261126_001_zuschauer_zaehlung_os_browser.sql, Record Reichweite Zuschauersicht @RZ-031, @RZ-032):
-- Pruefskript scripts/zuschauer-zaehlung-check.sh. Vor dem Live-Einspielen "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
-- (1) Tabelle: genau die neun Spalten (nur die zwei Familien kommen dazu, keine Kennung), beide Familien text NOT NULL mit Vorgabe
--     'sonstige' und fester Werteliste, Primaerschluessel ueber alle sieben Schluesselspalten.
UNION ALL
SELECT 'zuschauer-zaehlung-os-browser-columns',
       coalesce((SELECT string_agg(a.attname, ',' ORDER BY a.attnum)
                          IN ('tournament_id,window_start,channel,device_class,installed,views,heartbeats,os_family,browser_family',
                              -- mit Stufe 1c (20261127_001) kommen die zwei Stoerungs-Zaehler dazu; beide Staende sind gueltig
                              'tournament_id,window_start,channel,device_class,installed,views,heartbeats,os_family,browser_family,outages_short,outages_long')
                   FROM pg_attribute a
                  WHERE a.attrelid = to_regclass('public.public_view_counts') AND a.attnum > 0 AND NOT a.attisdropped), false)
       AND coalesce((SELECT count(*) = 2
                       FROM pg_attribute a
                       JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
                      WHERE a.attrelid = to_regclass('public.public_view_counts') AND a.attname IN ('os_family', 'browser_family')
                        AND a.attnotnull AND a.atttypid = 'text'::regtype
                        AND pg_get_expr(d.adbin, d.adrelid) = '''sonstige''::text'), false)
       AND coalesce((SELECT pg_get_constraintdef(con.oid) = 'CHECK ((os_family = ANY (ARRAY[''ios''::text, ''android''::text, ''windows''::text, ''macos''::text, ''sonstige''::text])))'
                       FROM pg_constraint con WHERE con.conrelid = to_regclass('public.public_view_counts') AND con.conname = 'public_view_counts_os_family_check'), false)
       AND coalesce((SELECT pg_get_constraintdef(con.oid) = 'CHECK ((browser_family = ANY (ARRAY[''safari''::text, ''chrome''::text, ''firefox''::text, ''samsung''::text, ''sonstige''::text])))'
                       FROM pg_constraint con WHERE con.conrelid = to_regclass('public.public_view_counts') AND con.conname = 'public_view_counts_browser_family_check'), false)
       AND coalesce((SELECT string_agg(a.attname, ',' ORDER BY k.ord)
                            = 'tournament_id,window_start,channel,device_class,installed,os_family,browser_family'
                       FROM pg_constraint c
                       CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
                       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
                      WHERE c.conrelid = to_regclass('public.public_view_counts') AND c.contype = 'p'), false)
-- (2) Ableitung: die Hilfsfunktion ist unveraenderlich, kein SECURITY DEFINER, fester search_path und fuer PUBLIC/anon/authenticated
--     NICHT ausfuehrbar (nur count_public_view ruft sie, als Eigentuemer); count_public_view liest die Kennung aus den Kopfzeilen und
--     enthaelt kein RAISE (nie ein Fehler fuer den Zuschauer, @RZ-032).
UNION ALL
SELECT 'zuschauer-zaehlung-os-browser-derive-function',
       coalesce((SELECT p.provolatile = 'i' AND NOT p.prosecdef AND p.proretset
                        AND p.proconfig @> ARRAY['search_path=pg_catalog, pg_temp']
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND p.proacl IS NOT NULL
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.public_view_agent_families(text)')), false)
       AND coalesce((SELECT position('public_view_agent_families' IN p.prosrc) > 0
                            AND position('request.headers' IN p.prosrc) > 0
                            AND position('user-agent' IN p.prosrc) > 0
                            AND position('RAISE' IN p.prosrc) = 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.count_public_view(text,text,text,text,boolean)')), false)
-- ---------------------------------------------------------------------------------------------------------------
-- Zuschauer-Zaehlung Stufe 1c (20261127_001_zuschauer_zaehlung_netzstoerung.sql, Record Reichweite Zuschauersicht @RZ-033 bis @RZ-036):
-- Pruefskript scripts/zuschauer-zaehlung-check.sh. Vor dem Live-Einspielen "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
-- Die zwei Zaehler: integer NOT NULL, Vorgabe 0, Pruefregel >= 0; Primaerschluessel unveraendert (dieselben sieben Spalten); count_public_view
-- kennt die zwei neuen Arten und bleibt SECURITY DEFINER mit festem search_path.
UNION ALL
SELECT 'zuschauer-zaehlung-netzstoerung-columns',
       coalesce((SELECT count(*) = 2
                   FROM pg_attribute a
                   JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
                  WHERE a.attrelid = to_regclass('public.public_view_counts') AND a.attname IN ('outages_short', 'outages_long')
                    AND a.attnotnull AND a.atttypid = 'integer'::regtype AND NOT a.attisdropped
                    AND pg_get_expr(d.adbin, d.adrelid) = '0'), false)
       AND coalesce((SELECT pg_get_constraintdef(con.oid) = 'CHECK ((outages_short >= 0))'
                       FROM pg_constraint con WHERE con.conrelid = to_regclass('public.public_view_counts') AND con.conname = 'public_view_counts_outages_short_check'), false)
       AND coalesce((SELECT pg_get_constraintdef(con.oid) = 'CHECK ((outages_long >= 0))'
                       FROM pg_constraint con WHERE con.conrelid = to_regclass('public.public_view_counts') AND con.conname = 'public_view_counts_outages_long_check'), false)
       AND coalesce((SELECT string_agg(a.attname, ',' ORDER BY k.ord)
                            = 'tournament_id,window_start,channel,device_class,installed,os_family,browser_family'
                       FROM pg_constraint c
                       CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
                       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
                      WHERE c.conrelid = to_regclass('public.public_view_counts') AND c.contype = 'p'), false)
       AND coalesce((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                            AND position('stoerung_kurz' IN p.prosrc) > 0 AND position('stoerung_lang' IN p.prosrc) > 0
                            AND position('RAISE' IN p.prosrc) = 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.count_public_view(text,text,text,text,boolean)')), false)
-- ---------------------------------------------------------------------------------------------------------------
-- B2 (20261130_001_ko_weiterrueck_server.sql, hf-xos.2, @TM-017, @TM-052, @TM-061, @TM-070, @TM-155): Sieger und Verlierer eines
-- beendeten Finalrunden-Spiels besetzen die Folgespiele am Server. Pruefskript scripts/ko-weiterrueck-check.sh. Vor dem
-- Live-Einspielen "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
-- Die drei neuen Funktionen (zwei Hilfen in match_engine, die Trigger-Funktion in public) sind fuer anon und authenticated nicht
-- ausfuehrbar (auch nicht ueber PUBLIC), alle mit festem search_path; nur die Trigger-Funktion ist SECURITY DEFINER (Verlauf und
-- Hinweise haben kein Client-Schreibrecht); der AFTER-UPDATE-Ausloeser auf matches ist da und aktiv.
UNION ALL
SELECT 'ko-weiterrueck-functions-no-client-execute',
       coalesce((SELECT count(*) = 3
                        AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                                     AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                     AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0)
                                     AND p.proconfig @> ARRAY['search_path=public, pg_temp'])
                        AND bool_and(p.prosecdef = (p.oid = to_regprocedure('public.matches_advance_knockout()')))
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('match_engine.knockout_winner_side(public.matches)'),
                                  to_regprocedure('match_engine.advance_knockout(uuid,uuid,boolean)'),
                                  to_regprocedure('public.matches_advance_knockout()'))), false)
       AND EXISTS (SELECT 1 FROM pg_trigger t
                    WHERE t.tgrelid = to_regclass('public.matches') AND t.tgname = 'matches_advance_knockout'
                      AND NOT t.tgisinternal AND t.tgenabled = 'O'
                      AND t.tgfoid = to_regprocedure('public.matches_advance_knockout()'))
-- Speichern in einem Schritt (20261207_001_speichern_in_einem_schritt.sql, Weg 3, @FU-140): save_tournament ist SECURITY INVOKER (die
-- Policies und Schutz-Ausloeser gelten wie fuer die einzelnen Anfragen), search_path und lock_timeout fest, EXECUTE nur authenticated
-- (nicht anon, service_role, PUBLIC); die Ausloeser-Funktion hat kein Client-Recht; der Ausloeser leert die Kennung bei fremder
-- Versionsaenderung. Vor dem Einspielen: "f" (vom Drift-Check bis dahin ausgelassen). Verhalten: scripts/speichern-eins-check.sh.
UNION ALL
SELECT 'speichern-eins-save-tournament-invoker-authenticated-only',
       coalesce((SELECT NOT p.prosecdef
                        AND p.proconfig @> ARRAY['search_path=public, pg_temp', 'lock_timeout=3s']
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0)
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                   FROM pg_proc p
                  WHERE p.oid = to_regprocedure('public.save_tournament(uuid,integer,text,boolean,jsonb,jsonb,jsonb,jsonb,uuid[],jsonb,jsonb,uuid[])')), false)
       AND coalesce((SELECT NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                            AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                            AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.tournaments_clear_save_fingerprint()')), false)
       AND EXISTS (SELECT 1 FROM pg_trigger t
                    WHERE t.tgrelid = to_regclass('public.tournaments') AND t.tgname = 'tournaments_clear_save_fingerprint'
                      AND NOT t.tgisinternal AND t.tgenabled = 'O'
                      AND t.tgfoid = to_regprocedure('public.tournaments_clear_save_fingerprint()'))
       AND EXISTS (SELECT 1 FROM pg_attribute a
                    WHERE a.attrelid = to_regclass('public.tournaments') AND a.attname = 'save_fingerprint'
                      AND a.attnum > 0 AND NOT a.attisdropped AND a.atttypid = 'text'::regtype)
       AND coalesce((SELECT position('''gathering_id'', ''save_fingerprint'']' IN p.prosrc) > 0
                       FROM pg_proc p WHERE p.oid = to_regprocedure('public.tournaments_guard_lifecycle()')), false)
-- Fortsetzen PR-5 (20261210_001_fortsetzen_frist_handabpfiff.sql, @SL-147, @SL-146, @AP-015): match_engine.apply_effect traegt die
-- 30-Sekunden-Frist fuer das Fortsetzen (Kennzeichen 20261210_001, kein ALREADY_CONTINUED mehr, kein Vergleich mit dem Ende des
-- Abschnitts), ist wie bisher eine reine Rechenfunktion (nicht SECURITY DEFINER, IMMUTABLE, search_path fest) und die Rechte
-- bleiben wie in 20261110_009: EXECUTE fuer authenticated, anon und service_role (anon darf, wie bei allen Rechenfunktionen
-- der Engine, positive-anon-execute-match-engine-*), nicht fuer PUBLIC. Vor dem Einspielen: "f" (vom Drift-Check bis dahin
-- ausgelassen). Nach dem Einspielen muss md5(prosrc) live der Pruefsumme in 20261210_001 (Fail-fast) entsprechen.
UNION ALL
SELECT 'fortsetzen-frist-handabpfiff-engine',
       coalesce((SELECT position('20261210_001' IN p.prosrc) > 0
                        AND position('c_continue_window_ms constant bigint := 30000;' IN p.prosrc) > 0
                        AND position('"reason": "ALREADY_CONTINUED"' IN p.prosrc) = 0
                        AND position('overtimeSeconds' IN substr(p.prosrc, position('WHEN ''REOPEN'' THEN' IN p.prosrc),
                                                                 position('WHEN ''CLOCK_ADJUST'' THEN' IN p.prosrc) - position('WHEN ''REOPEN'' THEN' IN p.prosrc))) = 0
                        AND NOT p.prosecdef
                        AND p.provolatile = 'i'
                        AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0)
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND has_function_privilege('service_role', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('match_engine.apply_effect(jsonb,jsonb,jsonb)')), false)
-- Golden Goal fortsetzen (20261212_001_golden_goal_fortsetzen.sql, @SL-279): match_engine.apply_effect nimmt beim Fortsetzen nach einem Golden Goal das
-- beendende Tor zurueck (Kennzeichen 20261212_001, Zweig 'goldenGoal'), bleibt eine reine Rechenfunktion (nicht SECURITY DEFINER, IMMUTABLE, search_path fest,
-- EXECUTE fuer authenticated, anon, service_role, nicht PUBLIC); public.append_match_events misst die Ankunft nach einem Golden Goal ab dem Tor
-- (c_continue_window_golden_ms), bleibt SECURITY DEFINER mit festem search_path, EXECUTE fuer authenticated, nicht fuer anon und PUBLIC. Vor dem Einspielen: "f"
-- (vom Drift-Check bis dahin ausgelassen). Nach dem Einspielen muss md5(prosrc) live der Pruefsumme in 20261212_001 (Fail-fast) entsprechen.
UNION ALL
SELECT 'golden-goal-fortsetzen-engine',
       coalesce((SELECT position('20261212_001' IN p.prosrc) > 0
                        AND position('goldenGoal' IN substr(p.prosrc, position('WHEN ''REOPEN'' THEN' IN p.prosrc),
                                                            position('WHEN ''CLOCK_ADJUST'' THEN' IN p.prosrc) - position('WHEN ''REOPEN'' THEN' IN p.prosrc))) > 0
                        AND position('c_continue_window_ms constant bigint := 30000;' IN p.prosrc) > 0
                        AND NOT p.prosecdef
                        AND p.provolatile = 'i'
                        AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0)
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND has_function_privilege('service_role', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('match_engine.apply_effect(jsonb,jsonb,jsonb)')), false)
       AND coalesce((SELECT position('v_gg_goal_id' IN p.prosrc) > 0
                        AND p.prosecdef
                        AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0)
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)')), false)
-- Fortsetzen PR-9 Teil A (20261213_001_fortsetzen_weichen.sql, @SL-266, @SL-267): public.append_match_events legt ein Fortsetzen zur Klaerung (AFTER_END), wenn das K.-o.-Folgespiel
-- schon angepfiffen ist (FOLLOW_UP_STARTED) oder die Turnierleitung das Ergebnis korrigiert hat (CORRECTED_AFTER_END), und lehnt ein zweites Fortsetzen ab (ALREADY_CONTINUED); bleibt
-- SECURITY DEFINER mit festem search_path, EXECUTE fuer authenticated, nicht fuer anon und PUBLIC. Vor dem Einspielen: "f" (vom Drift-Check bis dahin ausgelassen). Nach dem Einspielen muss
-- md5(prosrc) live der Pruefsumme in 20261213_001 (Fail-fast) entsprechen.
UNION ALL
SELECT 'fortsetzen-weichen-append',
       coalesce((SELECT position('20261213_001' IN p.prosrc) > 0
                        AND position('v_reopen_ko_follow_id' IN p.prosrc) > 0
                        AND position('ALREADY_CONTINUED' IN p.prosrc) > 0
                        AND position('CORRECTED_AFTER_END' IN p.prosrc) > 0
                        AND p.prosecdef
                        AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0)
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)')), false)

-- ---------------------------------------------------------------------------------------------------------------
-- Konto loeschen auf Anfrage (20261219_001_konto_loeschen.sql, Record Recht/Impressum/Datenschutz @RE-009, @RE-010, @RE-011):
-- Pruefskript scripts/konto-loeschen-check.sh. Vor dem Live-Einspielen "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
-- (1) Die fuenf Regeln (auth.users ueber pg_class/pg_namespace, nicht to_regclass: ci_schema_reader hat kein USAGE auf Schema auth): drei Verweise auf auth.users sind ON DELETE SET NULL, tournaments.owner_id ist RESTRICT (Turniere schuetzen das Konto),
--     der Fremdschluessel tournament_collaborators.invited_by existiert nicht mehr (die Spalte bleibt).
UNION ALL
SELECT 'konto-loeschen-fk-rules',
       coalesce((SELECT count(*) = 3
                   FROM pg_constraint c
                  WHERE c.contype = 'f' AND c.confrelid = (SELECT r.oid FROM pg_class r JOIN pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = 'auth' AND r.relname = 'users') AND c.confdeltype = 'n'
                    AND c.conname IN ('matches_last_modified_by_fkey', 'tournaments_last_modified_by_fkey', 'match_corrections_corrected_by_fkey')), false)
       AND coalesce((SELECT c.confdeltype = 'r' AND c.confrelid = (SELECT r.oid FROM pg_class r JOIN pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = 'auth' AND r.relname = 'users')
                       FROM pg_constraint c
                      WHERE c.conrelid = to_regclass('public.tournaments') AND c.conname = 'tournaments_owner_id_fkey' AND c.contype = 'f'), false)
       AND NOT EXISTS (SELECT 1 FROM pg_constraint c
                        WHERE c.conrelid = to_regclass('public.tournament_collaborators') AND c.conname = 'tournament_collaborators_invited_by_fkey')
       AND EXISTS (SELECT 1 FROM pg_attribute a
                    WHERE a.attrelid = to_regclass('public.tournament_collaborators') AND a.attname = 'invited_by' AND NOT a.attisdropped)
-- (2) Die Vorpruefung: SECURITY DEFINER mit festem search_path, nur service_role darf sie aufrufen (nicht PUBLIC, anon, authenticated).
UNION ALL
SELECT 'konto-loeschen-check-function-service-role-only',
       coalesce((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND p.proacl IS NOT NULL
                        AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
                        AND has_function_privilege('service_role', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.account_deletion_check(uuid)')), false)
-- ---------------------------------------------------------------------------------------------------------------
-- Korrektur-Paket PR C (20261223_001_korrektur_strafstoss.sql, @EK-018, @EK-053, @EK-064): Verhalten in scripts/korrektur-strafstoss-check.sh.
-- Vor dem Live-Einspielen "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
UNION ALL
SELECT 'korrektur-strafstoss-engine',
       coalesce((SELECT count(*) = 6
                   FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('match_engine.payload_valid(jsonb,jsonb)'),
                                  to_regprocedure('match_engine.apply_correction(jsonb,jsonb,jsonb)'),
                                  to_regprocedure('match_engine.apply_retract(jsonb,jsonb,jsonb)'),
                                  to_regprocedure('match_engine.apply_effect(jsonb,jsonb,jsonb)'),
                                  to_regprocedure('match_engine.cache_columns(jsonb,jsonb)'),
                                  to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)'))
                    AND position('20261223_001' IN p.prosrc) > 0
                    AND p.proconfig @> ARRAY['search_path=public, pg_temp']), false)

-- ---------------------------------------------------------------------------------------------------------------
-- A7-1 (20261225_001_ko_fortsetzen_zurueckdrehen.sql, @AP-015, @SL-266, @TM-157): Verhalten in scripts/ko-fortsetzen-check.sh.
-- Vor dem Live-Einspielen "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
UNION ALL
SELECT 'ko-fortsetzen-zurueckdrehen',
       coalesce((SELECT position('20261225_001' IN p.prosrc) > 0
                        AND p.proconfig @> ARRAY['search_path=public, pg_temp', 'lock_timeout=3s']
                   FROM pg_proc p WHERE p.oid = to_regprocedure('match_engine.advance_knockout(uuid,uuid,boolean)')), false)
   AND EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgrelid = to_regclass('public.matches') AND t.tgname = 'matches_advance_knockout'
                  AND position('running' IN pg_get_triggerdef(t.oid)) > 0 AND position('paused' IN pg_get_triggerdef(t.oid)) > 0)

-- ---------------------------------------------------------------------------------------------------------------
-- M1 (20261226_001_runde_und_achtelfinale.sql, @TM-217 bis @TM-221, @TM-187): Verhalten in scripts/nachruecken-check.sh.
-- Die neue Hilfe plan_group_sides ist wie die anderen Abschluss-Hilfen aus den match_engine-Zaehlungen oben ausgenommen.
-- Vor dem Live-Einspielen "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
UNION ALL
SELECT 'nachruecken-runde-achtelfinale',
       coalesce((SELECT position('match_engine.plan_group_sides' IN p.prosrc) > 0 AND p.prosecdef
                        AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                        AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   FROM pg_proc p
                  WHERE p.oid = to_regprocedure('public.complete_group(uuid,text,uuid[],integer[],jsonb,text[],jsonb,boolean)')), false)
   AND coalesce((SELECT NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   FROM pg_proc p WHERE p.oid = to_regprocedure('match_engine.plan_group_sides(jsonb,text,uuid[],integer[])')), false)
   AND EXISTS (SELECT 1 FROM pg_constraint c
                WHERE c.conrelid = to_regclass('public.matches') AND c.conname = 'matches_phase_check'
                  AND position('roundOf16' IN pg_get_constraintdef(c.oid)) > 0)

-- ---------------------------------------------------------------------------------------------------------------
-- hf-gi8h (20261227_001_klaerung_ruecknahme_ende.sql, @FU-147 bis @FU-151): Verhalten in scripts/klaerung-ruecknahme-check.sh.
-- Vor dem Live-Einspielen "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
UNION ALL
SELECT 'klaerung-ruecknahme-ende',
       coalesce((SELECT count(*) = 2 FROM pg_proc p
                  WHERE p.oid IN (to_regprocedure('match_engine.review_route(public.matches,integer,jsonb,bigint,uuid,uuid,text,text)'),
                                  to_regprocedure('match_engine.review_store(public.matches,jsonb,uuid,uuid,text,jsonb,bigint)'))
                    AND position('20261227_001' IN p.prosrc) > 0
                    AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                    AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                    AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')), false)

-- ---------------------------------------------------------------------------------------------------------------
-- hf-q518 (20261228_001_sieger_nach_schiessen.sql, @EK-071): Verhalten in scripts/sieger-nach-schiessen-check.sh.
-- Vor dem Live-Einspielen "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
UNION ALL
SELECT 'sieger-nach-schiessen-engine',
       coalesce((SELECT position('20261228_001' IN p.prosrc) > 0
                        AND p.proconfig @> ARRAY['search_path=public, pg_temp']
                   FROM pg_proc p WHERE p.oid = to_regprocedure('match_engine.cache_columns(jsonb,jsonb)')), false)

-- ---------------------------------------------------------------------------------------------------------------
-- hf-pt8f (20261229_001_weiterkommen_festlegen.sql, @TM-062, @TM-083, @ET-004): Verhalten in scripts/weiterkommen-festlegen-check.sh.
-- Vor dem Live-Einspielen "f" (vom Drift-Check bis dahin ausgelassen).
-- ---------------------------------------------------------------------------------------------------------------
-- (1) Genau eine set_advancement mit sechs Parametern, SECURITY DEFINER, search_path und lock_timeout fest, EXECUTE fuer
--     authenticated, nicht fuer anon und PUBLIC.
UNION ALL
SELECT 'weiterkommen-festlegen-rpc',
       coalesce((SELECT count(*) = 1
                        AND bool_and(pg_get_function_identity_arguments(p.oid)
                                     = 'p_match_id uuid, p_team_id uuid, p_reason text, p_expected_team_id uuid, p_shared boolean, p_expected_shared boolean')
                        AND bool_and(p.prosecdef)
                        AND bool_and(p.proconfig @> ARRAY['search_path=public, pg_temp', 'lock_timeout=3s'])
                        AND bool_and(has_function_privilege('authenticated', p.oid, 'EXECUTE'))
                        AND NOT bool_or(has_function_privilege('anon', p.oid, 'EXECUTE'))
                        AND NOT bool_or(EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0))
                   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                  WHERE n.nspname = 'public' AND p.proname = 'set_advancement'), false)
-- (2) Beide Spalten und beide CHECKs vorhanden, die Schutz-Funktion nennt beide Spalten, der Ausloeser reagiert auf die
--     Festlegung.
UNION ALL
SELECT 'weiterkommen-festlegen-schutz',
       (SELECT count(*) = 2 FROM pg_attribute a
         WHERE a.attrelid = to_regclass('public.matches') AND a.attname IN ('advance_team_id', 'advance_shared') AND NOT a.attisdropped)
   AND (SELECT count(*) = 2 FROM pg_constraint c
         WHERE c.conrelid = to_regclass('public.matches') AND c.contype = 'c'
           AND c.conname IN ('matches_advance_team_is_side', 'matches_advance_shared_or_team'))
   AND coalesce((SELECT position('advance_team_id' IN p.prosrc) > 0 AND position('advance_shared' IN p.prosrc) > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.matches_guard_ga4_columns()')), false)
   AND EXISTS (SELECT 1 FROM pg_trigger t
                WHERE t.tgrelid = to_regclass('public.matches') AND t.tgname = 'matches_advance_knockout'
                  AND position('advance_team_id' IN pg_get_triggerdef(t.oid)) > 0)
;
