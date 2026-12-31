#!/usr/bin/env bash
#
# db-drift-check.sh — Vergleicht das LIVE-Schema gegen die Baseline-Migration
# (plus alle Migrationsdateien, die NACH der Baseline hinzugekommen sind).
#
# Warum es das gibt: Der alte Drift-Check (.github/workflows/supabase-drift-check.yml)
# verglich nur generierte TypeScript-Typen gegen src/types/supabase.ts. Eine fehlende
# Tabelle, Policy oder ein fehlender Trigger im Repo erzeugt dort KEINEN Typ-Unterschied —
# genau die Lücke, die von Mai bis September 2026 niemand bemerkt hat. Dieses Skript
# vergleicht das tatsächliche Schema, nicht Typen.
#
# Abschluss-Fixrunde (final-review-B.md, I3): beide pg_dump-Aufrufe (rekonstruiert UND live,
# plus der --linked-Fallback) laufen jetzt mit `--schema=public --schema=match_engine` statt nur
# `--schema=public` — die 47 Funktionen der SQL-Rechenfunktion (B3a, 20260928_002_match_engine.sql)
# liegen in einem eigenen, nicht über die API exponierten Schema (Ruling S12) und wären sonst für
# diesen Check unsichtbar gewesen: ein Hotfix am Funktionsrumpf im Dashboard hätte den Drift-Check
# nie rot gemacht. db_catalog_counts.py braucht dafür keine Änderung — seine Regex-Zählung für
# Funktionen ist bereits schema-unabhängig (`^CREATE (?:OR REPLACE )?FUNCTION\b`, siehe dortiger
# Kopfkommentar), match_engine enthält keine Tabellen/Policies/Trigger/Indizes/RLS-Zeilen, die die
# öffentlich-schema-spezifischen Regex-Muster (TABLE_RE u.a.) falsch zählen könnten.
#
# Vergleichsziel ist NUR die Baseline (supabase/migrations/00000000000000_baseline_live_schema.sql)
# plus die Migrationsdateien, die nach ihr hinzukommen — NICHT alle 23 Bestandsmigrationen.
# Grund: Drei Bestandsdateien (20260121_005_anonymous_limit.sql,
# 20260128_002_consolidate_rls_v3.sql, 20260129_001_monitor_heartbeats.sql) versuchen Policies
# anzulegen, die in der Baseline bereits existieren — PostgreSQL kennt kein
# `CREATE POLICY IF NOT EXISTS`. Ein Prüfer, der an dieser bekannten Kollision scheitert, ist rot
# ohne Aussage. Details: supabase/migrations/README.md.
#
# Welche Migrationen "neuer als die Baseline" sind, wird NICHT fest verdrahtet (keine Dateiliste,
# kein Datum im Skript). Die Baseline-Datei trägt selbst einen maschinenlesbaren Marker
# ("baseline-includes-through: <dateiname>"), der den Namen der letzten bereits enthaltenen
# Bestandsmigration nennt. Jede Migrationsdatei, deren Name (lexikografisch = bei den hier
# verwendeten YYYYMMDD_NNN-Namen chronologisch) GRÖSSER ist als dieser Marker, wird nachgespielt.
# Künftige Migrationen werden dadurch automatisch erfasst, ohne dass dieses Skript geändert
# werden muss — nur wenn die Baseline selbst neu erzeugt wird, muss der Marker in ihr
# nachgezogen werden.
#
# Vergleich läuft auf zwei Beinen (beide müssen grün sein), plus einer optionalen Rechte-
# Assertion, die nur läuft, wenn SUPABASE_DB_READONLY_URL gesetzt ist:
#   1. Normalisierter Textdiff des Schemas.
#   2. Katalogzählung (Tabellen/Spalten/Policies/Funktionen/Trigger/Indizes/RLS-Tabellen),
#      dynamisch aus dem SQL-Text ermittelt (scripts/db_catalog_counts.py) — keine
#      fest verdrahteten Zahlen, sie ändern sich mit jeder Migration.
#   3. Rechte-Assertion (R6, scripts/db_privilege_assertions.sql): feste Liste von Spalten-/
#      Funktionsrechten, live per has_column_privilege()/has_function_privilege() geprüft — die
#      GRANT/REVOKE-Anweisungen, die Beine 1+2 wegen --no-privileges nie sehen.
#
# Beide Seiten werden mit DEMSELBEN pg_dump-Binary aus DEMSELBEN Container erzeugt — das ist
# entscheidend, weil unterschiedliche Dump-Werkzeuge allein durch Formatierung (Quoting,
# IF NOT EXISTS, Kommentarstil) einen Dauerunterschied erzeugen wuerden, der nichts mit Drift
# zu tun hat. `supabase db dump` scheidet fuer die Live-Seite aus: Es setzt intern
# SET ROLE "postgres", was die nur-lesende Rolle zu Recht nicht darf (belegt 2026-09-21).
#
# HINWEIS zu --live-dump-file: Die uebergebene Datei muss im pg_dump-Format vorliegen,
# nicht im Format von `supabase db dump`. (Frueher: Live --linked, Rekonstruiert --db-url
# gegen einen lokalen Vergleichscontainer) — bewusst DIESELBE CLI-Dump-Pipeline auf beiden Seiten,
# damit Formatierungsunterschiede (Identifier-Quoting, IF NOT EXISTS, Kommentarstil) gar nicht erst
# entstehen. Ein roher `pg_dump` direkt aus dem Container sieht spürbar anders aus (TOC-Kommentare,
# \restrict-Zeilen, keine IF-NOT-EXISTS-Klauseln) und würde einen dauerhaften Formatunterschied
# erzeugen, der nichts mit echtem Schema-Drift zu tun hat.
#
# Was noch normalisiert wird (dieselben Kategorien, die schon beim Bau der Baseline entfernt
# wurden — siehe deren Kopfkommentar): GRANT-Zeilen, ALTER ... OWNER TO-Zeilen,
# ALTER DEFAULT PRIVILEGES-Zeilen, REVOKE-Zeilen. Plattform-Boilerplate, die jedes
# Supabase-Projekt bei der Provisionierung selbst mitbringt und die pro Dump-Lauf leicht
# unterschiedlich sortiert sein kann.
#
# Nutzung:
#   scripts/db-drift-check.sh                       # normaler Lauf, braucht SUPABASE_ACCESS_TOKEN
#   scripts/db-drift-check.sh --nur-leserecht-waechter  # ohne Zugang zur Live-Datenbank: spielt Baseline + ALLE Migrationen
#                                                     # (auch die in PENDING-LIVE.txt) in den Wegwerf-Container und prueft nur den
#                                                     # Waechter "jede Relation hat SELECT fuer ci_schema_reader" (siehe unten).
#   scripts/db-drift-check.sh --live-dump-file FILE  # Testmodus: FILE wird statt eines echten
#                                                     # Live-Dumps als "Live-Schema" verwendet.
#                                                     # Für den Rot-Beweis (künstliche Abweichung),
#                                                     # NICHT für den normalen Betrieb.
#
# Ändert NICHTS an der Live-Datenbank (nur `supabase db dump`, ein reiner Lesevorgang).
#
# PENDING-LIVE (A-11 Fixrunde A6): supabase/migrations/PENDING-LIVE.txt listet Migrationen, deren Code schon auf `main`
# ist, die aber erst in einem späteren DB-Fenster live gehen (eine Zeile je Migration:
# `<dateiname> <frist YYYY-MM-DD> <commit-vorher>`). NUR dieses Skript liest die Datei – rls-role-matrix.sh,
# local-db-apply.sh und die CI-Tests spielen jede Migration weiter ein. Für jede gelistete Migration:
#   (a) sie wird beim Nachspielen übersprungen,
#   (b) ihre Rechte-Assertions (Zuordnung fest in pending_assertions_for() unten, kein Namensraten) werden ausgelassen,
#   (c) role_permissions live wird gegen rolePermissions.json aus <commit-vorher> verglichen (`git show`), ebenso
#       match_transitions live gegen src/core/match/matchTransitions.json aus <commit-vorher> (c2),
#   (d) ist die Frist überschritten (heute > Frist, UTC), bricht der Lauf hart ab,
#   (e) jeder Lauf druckt, was ausgenommen ist.
# Nach dem Einspielen entfernt der Controller die Zeile (Freigabe-Unterlage des Pakets, § 2).
#
set -euo pipefail

POSTGRES_IMAGE="supabase/postgres:17.6.1.063" # muss zur Live-Postgres-Version passen (siehe Baseline-Kopfkommentar)
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="$REPO_ROOT/supabase/migrations"
BASELINE_FILE="$MIGRATIONS_DIR/00000000000000_baseline_live_schema.sql"
BASELINE_BASENAME="$(basename "$BASELINE_FILE")"
WORKDIR="$(mktemp -d)"
CONTAINER_NAME="db-drift-check-$$"
LIVE_DUMP_OVERRIDE=""
GUARD_ONLY=""
PUBLICATION_ONLY_FILE=""
HOST_PORT=""

cleanup() {
  docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
  rm -rf "$WORKDIR"
}
trap cleanup EXIT

while [[ $# -gt 0 ]]; do
  case "$1" in
    --live-dump-file)
      LIVE_DUMP_OVERRIDE="$2"
      shift 2
      ;;
    --nur-leserecht-waechter)
      # Waechter ohne Live-Zugang (laeuft auf jedem PR mit Migration, siehe .github/workflows/ci-leserecht-waechter.yml)
      GUARD_ONLY=1
      shift
      ;;
    --realtime-publication-from)
      # Testmodus (A-13b-S M1): nur Abschnitt 4d gegen eine Datei mit `schema.tabelle` je Zeile (statt live), nach dem
      # Lesen von PENDING-LIVE; kein Container, kein Dump. Für Gegenproben der Publikationsliste.
      PUBLICATION_ONLY_FILE="$2"
      shift 2
      ;;
    -h|--help)
      grep '^#' "$0" | sed 's/^#//'
      exit 0
      ;;
    *)
      echo "Unbekannte Option: $1" >&2
      exit 2
      ;;
  esac
done

if [[ ! -f "$BASELINE_FILE" ]]; then
  echo "::error::Baseline-Datei fehlt: $BASELINE_FILE" >&2
  exit 1
fi

# --- 1. Marker aus der Baseline lesen, neuere Migrationsdateien bestimmen -----------------
# Gemeinsame Logik mit scripts/rls-role-matrix.sh und scripts/local-db-apply.sh — siehe
# scripts/lib/migrations-since-baseline.sh (T1, "die Liste darf es nur EINMAL geben").
source "$REPO_ROOT/scripts/lib/migrations-since-baseline.sh"
NEWER_MIGRATIONS_RAW="$(migrations_newer_than_baseline "$MIGRATIONS_DIR" "$BASELINE_FILE")" || exit 1
NEWER_MIGRATIONS=()
if [[ -n "$NEWER_MIGRATIONS_RAW" ]]; then
  # bash 3.2 (macOS-Standard) kennt kein mapfile — portable while-read-Schleife.
  while IFS= read -r line; do
    NEWER_MIGRATIONS+=("$line")
  done <<< "$NEWER_MIGRATIONS_RAW"
fi

# --- 1b. PENDING-LIVE (A-11 Fixrunde A6, siehe Kopfkommentar) ----------------------------
PENDING_FILE="$MIGRATIONS_DIR/PENDING-LIVE.txt"
JSON_REL_PATH="src/features/auth/permissions/rolePermissions.json"

# (b) Welche Rechte-Assertions gehören zu welcher noch nicht eingespielten Migration -- fest zugeordnet.
# Eine gelistete Migration ohne Eintrag hier ist ein harter Fehler (nie still alles auslassen).
pending_assertions_for() {
  case "$1" in
    20261110_001_role_permissions_mvp.sql)
      echo "role-permissions-check-mvp-rights matches-update-only-manage-schedule monitors-writes-manage-screens"
      ;;
    20261110_002_device_roles.sql)
      echo "role-checks-device-roles has-permission-device-roles-for-anonymous tournaments-insert-real-account-only anon-no-write-public-tables device-roles-guard-trigger hook-before-user-created-auth-admin-only auth-users-block-anonymous-upgrade"
      ;;
    20261110_003_field_control.sql)
      echo "field-control-no-client-access field-control-rpcs-execute-only-authenticated append-match-events-checks-field-control"
      ;;
    20261110_004_coadmin_einsatz.sql)
      echo "share-rpcs-permission-based make-public-keeps-existing-code heartbeats-select-manage-screens"
      ;;
    20261110_007_ci_schema_reader_grants.sql)
      echo "positive-ci-schema-reader-select-field-control positive-ci-schema-reader-select-match-corrections"
      ;;
    20261110_005_result_entry_forfeit.sql)
      echo "matches-guard-engine-columns-forfeit-absent append-match-events-writes-forfeit-absent"
      ;;
    20261110_006_group_completion.sql)
      echo "group-completion-tables-no-client-writes group-completion-rpcs-definer-authenticated-only group-completion-helpers-no-client-execute complete-group-locks-matches-before-tournament group-completion-triggers ci-schema-reader-select-group-completion"
      ;;
    20261110_008_helper_join.sql)
      echo "helper-join-tables-no-client-access helper-join-ci-schema-reader-select helper-join-ci-schema-reader-no-bypassrls helper-join-rpcs-definer-owner-search-path helper-join-rpcs-execute-authenticated-only helper-join-internal-no-client-execute helper-join-definer-writers-tournament-collaborators helper-join-collaborators-delete-no-device-rows helper-join-protect-collaborator-row-a16 helper-join-decide-checks-check-number helper-join-device-role-guard-trigger helper-join-names-without-hidden-chars"
      ;;
    20261113_003_tournament_lifecycle.sql)
      echo "lifecycle-columns-check lifecycle-tables-rls-no-client-writes lifecycle-select-policies lifecycle-ci-schema-reader-select lifecycle-rpcs-definer-authenticated-only lifecycle-public-reads lifecycle-helpers-no-client-execute lifecycle-append-closed-intake-before-field-control lifecycle-guard-triggers-complete lifecycle-guard-triggers-shape lifecycle-tournaments-triggers lifecycle-switch-outside-client-roles lifecycle-finish-locks-matches-before-tournament lifecycle-closed-for-helpers-single-source lifecycle-late-entries-unique-event lifecycle-log-request-id-unique"
      ;;
    20261110_009_spiel_beenden.sql)
      echo "append-match-events-end-by-lead-without-claim"
      ;;
    20261117_104_public_payload.sql)
      echo "public-read-functions-definer-execute-anon public-read-no-anon-select-policies public-read-view-schema-no-client-access public-read-reading-member-execute-only-authenticated public-read-default-privileges-no-anon public-read-reshare-keeps-code public-read-core-unchanged"
      ;;
    20261113_101_monitor_heartbeat_wake_lock.sql)
      echo "monitor-heartbeat-rpc-checks-config-monitors monitor-heartbeat-key-per-tournament-wake-lock"
      ;;
    20261118_001_verschieben_server.sql)
      echo "matches-guard-schedule-times-trigger-active matches-guard-schedule-times-invoker-no-client-execute matches-bump-change-revision-counts-original-start"
      ;;
    20261124_003_zuschauer_zaehlung.sql)
      echo "zuschauer-zaehlung-table-no-client-access zuschauer-zaehlung-rpc-definer-anon"
      # Zuschauer-Zaehlung (@RZ-024..030): neue Tabelle ohne Client-Recht + eine Funktion; Verhalten in scripts/zuschauer-zaehlung-check.sh,
      # Rechte als Assertionen am Ende von db_privilege_assertions.sql (die Ausnahme in lifecycle-guard-triggers-complete haengt daran).
      ;;
    20261124_004_zuschauer_zaehlung_ci_leser.sql)
      echo "zuschauer-zaehlung-ci-schema-reader-select"
      # Werkzeugkette: Leserecht der Drift-Check-Rolle auf public_view_counts (ohne es scheitert pg_dump live); Beweis in scripts/zuschauer-zaehlung-check.sh
      ;;
    20261130_001_ko_weiterrueck_server.sql)
      echo "ko-weiterrueck-functions-no-client-execute"
      # B2 (hf-xos.2): drei neue Funktionen und ein Ausloeser auf matches; Verhalten in scripts/ko-weiterrueck-check.sh. Die Zaehlungen der
      # match_engine-Assertionen (52/51/52) und die Liste der B3b-Hilfen nehmen die zwei neuen Hilfen aus (gleiche Zahl vor und nach dem Einspielen).
      ;;
    # Weg 3 (@FU-140): save_tournament (INVOKER, nur authenticated), Ausloeser-Funktion und Ausloeser auf tournaments, neue Spalte save_fingerprint
    20261207_001_speichern_in_einem_schritt.sql)
      echo "speichern-eins-save-tournament-invoker-authenticated-only"
      ;;
    # Fortsetzen PR-5 (@SL-147, @AP-015): nur CREATE OR REPLACE match_engine.apply_effect (30 s, Abpfiff von Hand, mehrfach)
    20261210_001_fortsetzen_frist_handabpfiff.sql)
      echo "fortsetzen-frist-handabpfiff-engine"
      ;;
    # Golden Goal fortsetzen (@SL-279): CREATE OR REPLACE match_engine.apply_effect (Rücknahme des beendenden Tors), public.append_match_events (Ankunft ab dem Tor)
    # und public_view.match_events (zurückgenommenes Tor nicht mehr öffentlich; deshalb zieht public-read-core-unchanged mit)
    20261212_001_golden_goal_fortsetzen.sql)
      echo "golden-goal-fortsetzen-engine public-read-core-unchanged"
      ;;
    # Fortsetzen PR-9 Teil A (@SL-266, @SL-267): CREATE OR REPLACE public.append_match_events (Weichen: K.-o.-Folgespiel angepfiffen, zwei Geräte, Fortsetzen nach Korrektur)
    20261213_001_fortsetzen_weichen.sql)
      echo "fortsetzen-weichen-append"
      ;;
    20261118_005_endstand_tabellenwerte.sql)
      # R3-5b: nur CREATE OR REPLACE match_engine.final_standing_row_valid (tableValues) -- keine eigene Rechte-Assertion
      ;;
    20261118_007_public_entscheidung_basis.sql)
      # C-PUBLIC-ENTSCHEIDUNG-BASIS-LEER: nur CREATE OR REPLACE public_view.config_for (basis durchreichen); die md5 des
      # Sicherheitskerns (public-read-core-unchanged) ist auf die neue Fassung gezogen. Den Rumpf beweist
      # scripts/public-payload-check.sh (Kategorie P, Gegenprobe G14)
      echo "public-read-core-unchanged"
      ;;
    20261110_010_standing_decision_null_version.sql)
      # N6d: nur record_standing_decision (NULL-Version gilt als 0) -- keine eigene Rechte-Assertion
      ;;
    20261118_002_spielregeln_zeitstrafe_schuetzen.sql)
      # M1 (R2 PR 4): nur der Rumpf von match_engine.server_rules (Rechte unveraendert) -- keine eigene Rechte-Assertion;
      # den Rumpf prueft der Schema-Vergleich (pg_dump match_engine), die Werte match-engine-parity.sh (Regel-Fixtures 35-41)
      ;;
    20261218_001_schuetzen_vorgabe_5.sql)
      # @W2A-012: nur der Rumpf von match_engine.server_rules (Vorgabe 5 Schuetzen, Rechte unveraendert) -- keine eigene Rechte-Assertion
      ;;
    20261118_006_monitor_aenderungssignal.sql)
      echo "monitor-signal-triggers-statement-active monitor-signal-definer-no-client-execute"
      ;;
    20261117_005_klaerungsliste.sql)
      echo "klaerungsliste-tables-rls-no-client-writes klaerungsliste-select-policy klaerungsliste-helpers-no-client-execute klaerungsliste-rpc-definer-authenticated-only klaerungsliste-append-routes-reviews"
      ;;
    20261118_004_abschluss_nachzug.sql)
      echo "abschluss-nachzug-open-items-review-open abschluss-nachzug-payload-kids-mode abschluss-nachzug-late-entries-rpc"
      ;;
    # @ZM-121 Z. 1/2: neue Fassung display_final_standings(uuid, text) fuer den Monitor-Link (scripts/monitor-endstand-check.sh)
    20261118_008_monitor_endstand.sql)
      echo "monitor-endstand-display-link monitor-endstand-public-reopen public-read-core-unchanged"
      ;;
    # C-REOPEN-NACH-ABPFIFF-SPAET (@SL-147 Z. 2): nur CREATE OR REPLACE append_match_events (spaetes Fortsetzen -> Klaerung)
    20261118_009_fortsetzen_spaet.sql)
      echo "fortsetzen-spaet-append-reopen-review"
      ;;
    # C-REOPEN-NACH-FOLGESPIEL (@ZM-180 Z. 3, @SL-146 Z. 2): nur CREATE OR REPLACE append_match_events (Fortsetzen nach dem Folgespiel -> Klaerung)
    20261204_001_fortsetzen_nach_folgespiel.sql)
      echo "folgespiel-append-reopen-review"
      ;;
    # A1 Veranstaltung (@VA-011, @VA-021): gatherings, gathering_members, Server-Funktionen, gathering_code in public_payload
    20261119_001_gatherings.sql)
      echo "gatherings-tables-rls-no-client-writes gatherings-select-policy gatherings-rpcs-definer-authenticated-only gatherings-public-read gatherings-guards public-read-core-unchanged"
      ;;
    # Hallenton (@HT-022/@HT-044): Zuordnung, Lebenszeichen, Testton, Tonwahl, eigener Ton (scripts/hallenton-check.sh)
    20261121_001_hallenton.sql)
      echo "hallenton-tables-rls-no-client-access hallenton-rpcs-definer-authenticated-only hallenton-rpcs-check-permission hallenton-internal-no-client-execute hallenton-heartbeat-fixed-reasons-no-user-agent hallenton-closed-tournament-blocks-changes hallenton-storage-helper-authenticated-only hallenton-storage-policies-present hallenton-storage-no-open-policy"
      ;;
    # A1b Monitore der Veranstaltung (@VA-034 bis @VA-043): gathering_screens, Umschalten, Bildschirm-Abfrage per Schluessel
    20261122_001_gathering_screens.sql)
      echo "gathering-screens-table-no-client-rights gathering-screens-rpcs gathering-screens-guards"
      ;;
    # C-ZEITSTRAFE-GEGENTOR-FEHLT: nur CREATE OR REPLACE public_view.match_events (ends_on_goal der Zeitstrafe); die md5 des
    # Sicherheitskerns (public-read-core-unchanged) ist auf die neue Fassung gezogen. Den Rumpf beweist
    # scripts/public-payload-check.sh (Kategorie P, Gegenprobe G18/G19)
    20261124_001_zeitstrafe_endet_bei_gegentor.sql)
      echo "public-read-core-unchanged"
      ;;
    # Leibchen Schritt 2a (@SL-150, @SL-201, @SL-202, @SL-213, @SL-227 bis @SL-229, @SL-236): matches.kit_decision, match_kit_set,
    # Teamwechsel nimmt die Wahl zurueck (scripts/leibchen-kit-check.sh)
    20261124_002_leibchen_schritt2.sql)
      echo "leibchen-kit-set-rpc-authenticated-only leibchen-kit-set-shape"
      ;;
    # Hallenton Torhymne (@HT-024, @HT-046): Liste der Torhymnen, hall_goal_anthems_set, Lebenszeichen 55000 nach dem Ende
    20261123_001_hallenton_torhymne.sql)
      echo "hallenton-goal-anthems-rpc-authenticated-only hallenton-goal-anthems-column-checked hallenton-heartbeat-closed-tournament"
      ;;
    # Hallenton Zustaende des Ausgangs und Abmelden (@HT-053 bis @HT-055, @HT-057): zwei neue Zustaende, hall_speaker_unassign
    20261125_001_hallenton_ausgang_zustaende.sql)
      echo "hallenton-output-states-heartbeat hallenton-speaker-unassign-rpc-authenticated-only"
      ;;
    # Zuschauer-Zaehlung Stufe 1b (@RZ-031, @RZ-032): Spalten os_family/browser_family, Hilfsfunktion der Ableitung (scripts/zuschauer-zaehlung-check.sh)
    20261126_001_zuschauer_zaehlung_os_browser.sql)
      echo "zuschauer-zaehlung-os-browser-columns zuschauer-zaehlung-os-browser-derive-function"
      ;;
    # Zuschauer-Zaehlung Stufe 1c (@RZ-033 bis @RZ-036): Zaehler outages_short/outages_long, neue Arten in count_public_view (scripts/zuschauer-zaehlung-check.sh)
    20261127_001_zuschauer_zaehlung_netzstoerung.sql)
      echo "zuschauer-zaehlung-netzstoerung-columns"
      ;;
    # Konto loeschen auf Anfrage (@RE-009, @RE-010, @RE-011): fuenf Fremdschluessel-Regeln, Vorpruefung nur service_role (scripts/konto-loeschen-check.sh)
    20261219_001_konto_loeschen.sql)
      echo "konto-loeschen-fk-rules konto-loeschen-check-function-service-role-only"
      ;;
    # Korrektur-Paket PR C (@EK-018, @EK-053, @EK-064): CREATE OR REPLACE von sechs Funktionen (Strafstoss in der Korrektur); Verhalten in
    # scripts/korrektur-strafstoss-check.sh
    20261223_001_korrektur_strafstoss.sql)
      echo "korrektur-strafstoss-engine"
      ;;
    # A7-1 (@AP-015, @SL-266, @TM-157): CREATE OR REPLACE von advance_knockout und neuer Ausloeser-Bedingung; Verhalten in
    # scripts/ko-fortsetzen-check.sh
    20261225_001_ko_fortsetzen_zurueckdrehen.sql)
      echo "ko-fortsetzen-zurueckdrehen"
      ;;
    # M1 (@TM-217 bis @TM-221, @TM-187): CREATE OR REPLACE von complete_group, neue Rechnung, Phase Achtelfinale; Verhalten in
    # scripts/nachruecken-check.sh
    20261226_001_runde_und_achtelfinale.sql)
      echo "nachruecken-runde-achtelfinale"
      ;;
    # hf-gi8h (@FU-147 bis @FU-151): CREATE OR REPLACE von review_route und review_store; Verhalten in
    # scripts/klaerung-ruecknahme-check.sh
    20261227_001_klaerung_ruecknahme_ende.sql)
      echo "klaerung-ruecknahme-ende"
      ;;
    # hf-q518 (@EK-071): CREATE OR REPLACE von cache_columns; Verhalten in scripts/sieger-nach-schiessen-check.sh
    20261228_001_sieger_nach_schiessen.sql)
      echo "sieger-nach-schiessen-engine"
      ;;
    # hf-pt8f (@TM-062, @ET-004): Spalten advance_team_id/advance_shared, set_advancement, ersetzt Sieger-Regel, Ausloeser und
    # public_payload (deshalb zieht public-read-core-unchanged mit); Verhalten in scripts/weiterkommen-festlegen-check.sh
    20261229_001_weiterkommen_festlegen.sql)
      echo "weiterkommen-festlegen-rpc weiterkommen-festlegen-schutz public-read-core-unchanged"
      ;;
    # hf-0svt (@ZM-139): nur CREATE OR REPLACE public_view.config_for (timerDirection); die md5 des Sicherheitskerns
    # (public-read-core-unchanged) ist auf die neue Fassung gezogen. Den Rumpf beweist scripts/public-payload-check.sh (G20/G21)
    20261230_001_monitor_zaehlrichtung.sql)
      echo "public-read-core-unchanged"
      ;;
    # hf-9ld9 (@EK-011, @EK-039): nur CREATE OR REPLACE public_view.match_events (durch Korrektur entfallenes Tor nicht oeffentlich);
    # public-read-core-unchanged ist auf die neue Fassung gezogen. Den Rumpf beweist scripts/public-payload-check.sh (Abschnitt K)
    20261231_001_korrektur_entfallenes_tor.sql)
      echo "public-read-core-unchanged"
      ;;
    *)
      return 1
      ;;
  esac
}

# (f) Welche Tabellen eine noch nicht eingespielte Migration in supabase_realtime aufnimmt -- fest zugeordnet wie (b).
# Abschnitt 4d erwartet live die volle Liste REALTIME_PUBLICATION_TABLES OHNE diese Tabellen, solange die Migration in
# PENDING-LIVE.txt steht. Migrationen ohne Publikationsänderung geben nichts aus.
pending_publication_tables_for() {
  case "$1" in
    20261110_006_group_completion.sql)
      echo "public.group_completions public.bracket_notices public.clarifications"
      ;;
  esac
}

PENDING_NAMES=()
PENDING_ASSERTIONS=()
PENDING_PUBLICATION_TABLES=()
PENDING_JSON_COMMIT=""
TODAY_UTC="$(date -u +%Y-%m-%d)"
if [[ -f "$PENDING_FILE" && -z "$GUARD_ONLY" ]]; then
  while IFS= read -r pending_raw || [[ -n "$pending_raw" ]]; do
    pending_line="${pending_raw%%#*}"
    pending_line="$(echo "$pending_line" | sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//')"
    [[ -z "$pending_line" ]] && continue
    read -r p_name p_due p_commit p_extra <<< "$pending_line"
    if [[ -z "${p_commit:-}" || -n "${p_extra:-}" ]] \
      || ! [[ "$p_due" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] \
      || ! [[ "$p_commit" =~ ^[0-9a-f]{7,40}$ ]]; then
      echo "::error::PENDING-LIVE.txt: Zeile nicht im Format '<dateiname> <frist YYYY-MM-DD> <commit-vorher>': '$pending_raw'" >&2
      exit 1
    fi
    if [[ ! -f "$MIGRATIONS_DIR/$p_name" ]]; then
      echo "::error::PENDING-LIVE.txt nennt $p_name, die Datei gibt es in supabase/migrations nicht (Zeile veraltet?)." >&2
      exit 1
    fi
    if [[ "$TODAY_UTC" > "$p_due" ]]; then
      echo "::error::PENDING-LIVE: Frist $p_due für $p_name überschritten (heute $TODAY_UTC). Die Migration ist nicht live eingespielt oder die Zeile wurde nach dem Einspielen nicht entfernt -- einspielen bzw. Zeile entfernen, dann neu laufen lassen." >&2
      exit 1
    fi
    if ! p_assertions="$(pending_assertions_for "$p_name")"; then
      echo "::error::PENDING-LIVE: für $p_name ist in scripts/db-drift-check.sh (pending_assertions_for) keine Zuordnung der Rechte-Assertions hinterlegt." >&2
      exit 1
    fi
    if [[ -n "$PENDING_JSON_COMMIT" && "$PENDING_JSON_COMMIT" != "$p_commit" ]]; then
      echo "::error::PENDING-LIVE: alle Zeilen brauchen denselben <commit-vorher> (Vergleichsstand der rolePermissions.json): $PENDING_JSON_COMMIT vs. $p_commit." >&2
      exit 1
    fi
    PENDING_JSON_COMMIT="$p_commit"
    PENDING_NAMES+=("$p_name")
    for a in $p_assertions; do PENDING_ASSERTIONS+=("$a"); done
    p_pub_tables="$(pending_publication_tables_for "$p_name")"
    for a in $p_pub_tables; do PENDING_PUBLICATION_TABLES+=("$a"); done
    echo "PENDING-LIVE: ausgenommen bis $p_due (noch nicht live): $p_name"
    echo "PENDING-LIVE:   nicht nachgespielt; Rechte-Assertions ausgelassen: $p_assertions"
    [[ -n "$p_pub_tables" ]] && echo "PENDING-LIVE:   Realtime-Publikation live noch ohne: $p_pub_tables"
    echo "PENDING-LIVE:   role_permissions live wird gegen $JSON_REL_PATH aus Commit $p_commit verglichen"
  done < "$PENDING_FILE"
fi
if [[ -n "$GUARD_ONLY" ]]; then
  echo "Waechter-Modus: PENDING-LIVE.txt wird nicht gelesen, ALLE Migrationen werden nachgespielt (kein Live-Zugang noetig)."
elif [[ ${#PENDING_NAMES[@]} -eq 0 ]]; then
  echo "PENDING-LIVE: keine Ausnahmen -- alle Migrationen werden geprüft."
fi

is_pending() {
  local candidate="$1" pending
  for pending in "${PENDING_NAMES[@]:-}"; do
    [[ -n "$pending" && "$candidate" == "$pending" ]] && return 0
  done
  return 1
}
is_pending_assertion() {
  local candidate="$1" pending
  for pending in "${PENDING_ASSERTIONS[@]:-}"; do
    [[ -n "$pending" && "$candidate" == "$pending" ]] && return 0
  done
  return 1
}

# --- 4d (Liste + Vergleich, Aufruf unten in Abschnitt 4d) -----------------------------------
# A-13b-S M1 (Review #330): 20261110_006 nimmt public.group_completions, public.bracket_notices und public.clarifications
# in supabase_realtime auf (DO-Block am Ende der Migration) -- die Liste nennt deshalb 7 Tabellen, gleich mit
# scripts/local-db-apply.sh. Solange eine Migration in PENDING-LIVE.txt steht, fehlen ihre Tabellen live noch
# (pending_publication_tables_for, oben); erwartet wird dann die Liste ohne sie (vor dem Fenster G1: die 4 bisherigen).
REALTIME_PUBLICATION_TABLES=(
  "public.bracket_notices"
  "public.clarifications"
  "public.group_completions"
  "public.match_events"
  "public.matches"
  "public.monitor_heartbeats"
  "public.teams"
)
expected_realtime_publication_tables() {
  local t p skip
  for t in "${REALTIME_PUBLICATION_TABLES[@]}"; do
    skip=""
    for p in "${PENDING_PUBLICATION_TABLES[@]:-}"; do
      [[ -n "$p" && "$t" == "$p" ]] && skip=1
    done
    [[ -z "$skip" ]] && echo "$t"
  done
  return 0
}
# $1 = Datei mit `schema.tabelle` je Zeile (live gelesen). Exit 0 = gleich, 1 = Abweichung (Diff auf stderr).
check_realtime_publication() {
  local actual expected row_count
  actual="$(grep -v '^[[:space:]]*$' "$1" | sort || true)"
  expected="$(expected_realtime_publication_tables | sort)"
  if [[ "$actual" == "$expected" ]]; then
    row_count="$(echo "$expected" | grep -c . || true)"
    echo "Realtime-Publikation grün: supabase_realtime enthält genau die erwarteten $row_count Tabellen."
    return 0
  fi
  echo "::error::supabase_realtime weicht von der erwarteten Tabellenliste ab:" >&2
  echo "### Diff (links: erwartet, rechts: live)" >&2
  diff <(echo "$expected") <(echo "$actual") >&2 || true
  return 1
}

if [[ -n "$PUBLICATION_ONLY_FILE" ]]; then
  echo "Testmodus --realtime-publication-from: nur Abschnitt 4d gegen $PUBLICATION_ONLY_FILE."
  check_realtime_publication "$PUBLICATION_ONLY_FILE"
  exit $?
fi

if [[ ${#PENDING_NAMES[@]} -gt 0 && ${#NEWER_MIGRATIONS[@]} -gt 0 ]]; then
  KEPT_MIGRATIONS=()
  for f in "${NEWER_MIGRATIONS[@]}"; do
    if is_pending "$(basename "$f")"; then
      continue
    fi
    KEPT_MIGRATIONS+=("$f")
  done
  NEWER_MIGRATIONS=("${KEPT_MIGRATIONS[@]:-}")
  [[ -z "${NEWER_MIGRATIONS[0]:-}" ]] && NEWER_MIGRATIONS=()
fi

echo "Baseline enthält bereits bis einschließlich: $(grep -m1 -- '--   baseline-includes-through:' "$BASELINE_FILE" | sed -E 's/^--   baseline-includes-through:[[:space:]]*//')"
if [[ ${#NEWER_MIGRATIONS[@]} -eq 0 ]]; then
  echo "Keine neueren Migrationsdateien nachzuspielen."
else
  echo "Neuere Migrationsdateien (${#NEWER_MIGRATIONS[@]}), werden nach der Baseline angewendet:"
  printf '  %s\n' "${NEWER_MIGRATIONS[@]##*/}"
fi

# --- 2. Vergleichs-Container starten (exakt die Live-Postgres-Version) --------------------
bash "$REPO_ROOT/scripts/lib/docker-abbild.sh" "$POSTGRES_IMAGE" || exit 1
docker run -d --name "$CONTAINER_NAME" \
  -e POSTGRES_PASSWORD=postgres \
  -p 5432 \
  "$POSTGRES_IMAGE" >/dev/null
# Hinweis: bewusst NICHT an 127.0.0.1 gebunden (`-p 127.0.0.1::5432`). Die Supabase-CLI führt
# `db dump --db-url` intern über einen eigenen Docker-Hilfscontainer aus und erreicht den
# Zielport über `host.docker.internal`. Ein auf das Host-Loopback beschränkter Port ist von
# diesem Hilfscontainer aus nicht erreichbar ("Connection refused") — ausprobiert und bestätigt.

HOST_PORT="$(docker inspect -f '{{ (index (index .NetworkSettings.Ports "5432/tcp") 0).HostPort }}' "$CONTAINER_NAME")"

# Das offizielle Postgres-Entrypoint-Verhalten (das dieses Image erbt) startet den Server
# ZWEIMAL: einmal temporär, um die Init-Skripte laufen zu lassen (Rollen, Erweiterungen wie
# pg_graphql, interne Supabase-Schemas), dann Shutdown, dann der endgültige Start. `pg_isready`
# wird schon beim ERSTEN (temporären) Start grün — wer in diesem Fenster verbindet, trifft
# entweder ein halb angelegtes Erweiterungsobjekt ("could not open relation ... graphql.seq_schema_version")
# oder den Moment des Shutdowns selbst ("the database system is shutting down"). Beides beobachtet
# und reproduziert. Zuverlässiges Signal ist deshalb die ZWEITE Log-Zeile
# "database system is ready to accept connections" (siehe docker-entrypoint.sh der Postgres-Images).
READY=0
for _ in $(seq 1 90); do
  READY_COUNT="$(docker logs "$CONTAINER_NAME" 2>&1 | grep -c "database system is ready to accept connections" || true)"
  if [[ "$READY_COUNT" -ge 2 ]]; then
    READY=1
    break
  fi
  sleep 1
done
if [[ "$READY" -ne 1 ]]; then
  echo "::error::Vergleichs-Container wurde nach 90s nicht vollständig bereit." >&2
  docker logs "$CONTAINER_NAME" 2>&1 | tail -30 >&2
  exit 1
fi
# Sicherheitsabstand: der endgültige Server ist laut Log bereit, aber `pg_isready` kann in der
# allerersten Sekunde danach noch kurz hinterherhinken.
for _ in $(seq 1 30); do
  docker exec "$CONTAINER_NAME" pg_isready -U postgres >/dev/null 2>&1 && break
  sleep 1
done

docker exec -i "$CONTAINER_NAME" psql -U postgres -v ON_ERROR_STOP=1 -q < "$BASELINE_FILE"

# R5b-Fixrunde 1 (M2): Der frühere Nachbau der Rolle ci_schema_reader hier ist ENTFALLEN --
# 20260924_002_central_role_permissions.sql legt sie jetzt selbst bedingt an (Abschnitt 0 der
# Migration, NOLOGIN, DO-Block mit pg_roles-Abfrage) -- dieser interne Vergleichs-Container
# verbindet sich ohnehin nie ALS ci_schema_reader (das passiert nur bei einer externen
# SUPABASE_DB_READONLY_URL, siehe unten), er braucht die Rolle nur, damit die Migration
# GRANT/CREATE POLICY ... TO "ci_schema_reader" einspielen kann.

for f in "${NEWER_MIGRATIONS[@]:-}"; do
  [[ -z "$f" ]] && continue
  docker exec -i "$CONTAINER_NAME" psql -U postgres -v ON_ERROR_STOP=1 -q < "$f"
done

# --- 2b. Waechter: jede neue Relation braucht ein Leserecht fuer ci_schema_reader ------------------------------------------
# Warum: pg_dump --schema-only sperrt jede Relation mit LOCK TABLE ... IN ACCESS SHARE MODE, das braucht SELECT. Die Drift-Check-Rolle
# ci_schema_reader bekommt ihr Recht bewusst je Tabelle (kein ALTER DEFAULT PRIVILEGES, Datenbank-Programm 21.09.). Zweimal ging eine
# neue Tabelle live, ohne dass die Migration das Recht vergab (20261110_003 -> _007, 20261124_003 -> _004); der Drift-Check brach erst
# GEGEN LIVE ab ("permission denied for table ..."). Dieser Waechter faengt das schon im Container ab, ohne Live-Zugang.
# Geprueft: alle Relationen (r, p, v, m, f) in public und match_engine, auf die ci_schema_reader kein SELECT hat.
# Ausnahmen: die Baseline-Tabellen, denen das Recht im Repo-Stand bewusst fehlt (Baseline traegt keine GRANT-Zeilen; Kopfkommentar von
# 20261110_007_ci_schema_reader_grants.sql, Freigabe-Unterlage ci-grants-sql-freigabe.md). Die Liste ist EINGEFROREN: sie wird nie
# erweitert, um einen Fehler zu beruhigen -- jede neue Tabelle bekommt in ihrer Migration ein GRANT SELECT ... TO ci_schema_reader.
# Live haben diese Tabellen das Recht (Datenbank-Programm 21.09.); nur der aus dem Repo gebaute Stand hat es nicht.
# Die Liste wurde im Container ermittelt (Stand 15.11.2026: 12 Baseline-Tabellen; keine View, keine Tabelle aus einer Migration).
# Bekannte Luecke: die Ausnahmen gelten per NAME. Wird eine Baseline-Tabelle geloescht und unter gleichem Namen neu angelegt, rutscht sie
# durch (ein Vergleich per oid waere der spaetere Ausbau).
CI_READER_EXEMPT=(
  "public.match_events"
  "public.matches"
  "public.monitor_heartbeats"
  "public.monitors"
  "public.profiles"
  "public.sponsors"
  "public.sync_queue"
  "public.team_players"
  "public.teams"
  "public.tournament_collaborators"
  "public.tournament_templates"
  "public.tournaments"
)
check_ci_reader_select() {
  local raw rel missing=()
  raw="$(docker exec -i "$CONTAINER_NAME" psql -U postgres -X -q -tA -v ON_ERROR_STOP=1 <<'SQL'
SELECT n.nspname || '.' || c.relname
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname IN ('public', 'match_engine')
   AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
   AND NOT has_table_privilege('ci_schema_reader', c.oid, 'SELECT')
 ORDER BY 1;
SQL
)" || { echo "::error::Waechter ci_schema_reader konnte die Relationen nicht lesen." >&2; return 1; }
  while IFS= read -r rel; do
    [[ -z "$rel" ]] && continue
    local ex skip=""
    for ex in "${CI_READER_EXEMPT[@]}"; do [[ "$ex" == "$rel" ]] && skip=1; done
    [[ -z "$skip" ]] && missing+=("$rel")
  done <<< "$raw"
  if [[ ${#missing[@]} -gt 0 ]]; then
    for rel in "${missing[@]}"; do
      echo "::error::Waechter: ${rel} hat kein SELECT fuer ci_schema_reader. Die Migration, die ${rel} anlegt, braucht ein 'GRANT SELECT ON TABLE ${rel} TO ci_schema_reader;' -- sonst bricht pg_dump im Drift-Check gegen Live mit 'permission denied for table' ab (Vorbilder: 20261110_007, 20261124_004; bewusst kein ALTER DEFAULT PRIVILEGES)." >&2
    done
    return 1
  fi
  echo "Waechter gruen: jede Relation in public und match_engine hat SELECT fuer ci_schema_reader (ausser den ${#CI_READER_EXEMPT[@]} eingefrorenen Baseline-Tabellen)."
  return 0
}
check_ci_reader_select || exit 1
if [[ -n "$GUARD_ONLY" ]]; then
  exit 0
fi

# --- 3. Rekonstruierten Dump über dieselbe CLI-Pipeline ziehen ----------------------------
# `supabase db dump --db-url` startet intern einen eigenen Docker-Hilfscontainer, der den
# Zielport erreichen muss. `127.0.0.1` in der Connection-URL zeigt aus SEINER Netzwerk-Sicht auf
# sich selbst, nicht auf den Host — das schlägt zuverlässig mit "Connection refused" fehl
# (ausprobiert, reproduzierbar). `host.docker.internal` ist die von Docker (Desktop wie auch in
# GitHub-Actions-Runnern mit neueren Docker-Versionen) bereitgestellte Adresse, unter der ein
# Container den Host erreicht — darüber ist der auf allen Interfaces (`-p 5432`, kein
# `127.0.0.1::`-Präfix) veröffentlichte Port erreichbar.
RECON_RAW="$WORKDIR/reconstructed_raw.sql"
DUMP_OK=0
for attempt in 1 2 3 4 5; do
  if docker exec -e PGPASSWORD=postgres "$CONTAINER_NAME" \
    pg_dump -U postgres -h 127.0.0.1 -d postgres \
    --schema=public --schema=match_engine --schema-only --no-owner --no-privileges \
    > "$RECON_RAW" 2>"$WORKDIR/recon_dump.log"; then
    DUMP_OK=1
    break
  fi
  sleep 2
done
if [[ "$DUMP_OK" -ne 1 ]]; then
  echo "::error::Konnte rekonstruiertes Schema nicht dumpen (nach ${attempt} Versuchen):" >&2
  cat "$WORKDIR/recon_dump.log" >&2
  exit 1
fi

# --- 4. Live-Dump beschaffen ---------------------------------------------------------------
LIVE_RAW="$WORKDIR/live_raw.sql"
if [[ -n "$LIVE_DUMP_OVERRIDE" ]]; then
  echo "Testmodus: verwende $LIVE_DUMP_OVERRIDE anstelle eines echten Live-Dumps."
  cp "$LIVE_DUMP_OVERRIDE" "$LIVE_RAW"
elif [[ -n "${SUPABASE_DB_READONLY_URL:-}" ]]; then
  # Bevorzugter Weg: Direktverbindung als nur-lesende Rolle `ci_schema_reader`.
  #
  # Warum nicht --linked: Dieser Weg laesst die CLI ueber die Management-API eine temporaere
  # Anmelderolle anlegen. Mit einem eingeschraenkten Personal Access Token scheitert das an
  # "403: your account does not have the necessary privileges" — belegt am 2026-09-21. Einen
  # Token so weit aufzumachen, dass er das darf, waere mehr Recht als der Zweck verlangt.
  #
  # Die Rolle kann das Schema vollstaendig dumpen, aber keine Daten lesen: Auf allen Tabellen
  # ist RLS aktiv, und sie ist weder `anon` noch `authenticated` noch Eigentuemerin, also greift
  # keine Policy fuer sie. Im Container gegengeprueft — Schema-Dump byte-identisch zum
  # Superuser-Dump, sichtbare Datenzeilen: null.
  echo "Live-Schema ueber die nur-lesende Rolle (SUPABASE_DB_READONLY_URL)."
  docker exec "$CONTAINER_NAME" \
    pg_dump --dbname="$SUPABASE_DB_READONLY_URL" \
    --schema=public --schema=match_engine --schema-only --no-owner --no-privileges \
    > "$LIVE_RAW" 2>"$WORKDIR/live_dump.log" \
    || { echo "::error::Konnte Live-Schema nicht dumpen (nur-lesende Rolle):" >&2
         echo "::error::Faellt hier 'permission denied for table X' auf, ist X neu und die Rolle" >&2
         echo "::error::hat noch kein Leserecht darauf. Das ist Absicht (kein ALTER DEFAULT" >&2
         echo "::error::PRIVILEGES) — ein GRANT SELECT nachziehen, bewusst." >&2
         cat "$WORKDIR/live_dump.log" >&2; exit 1; }
else
  if [[ -z "${SUPABASE_ACCESS_TOKEN:-}" ]]; then
    echo "::error::Weder SUPABASE_DB_READONLY_URL noch SUPABASE_ACCESS_TOKEN ist gesetzt —" >&2
    echo "::error::der Drift-Check kann das Live-Schema nicht laden. Das ist eine offene Aktion" >&2
    echo "::error::des Repo-Inhabers (Settings → Secrets → Actions), KEIN Fehler dieses Skripts." >&2
    echo "::error::Ein uebersprungener Check darf niemals als gruen gelten — deshalb Abbruch." >&2
    exit 1
  fi
  echo "Hinweis: SUPABASE_DB_READONLY_URL nicht gesetzt, weiche auf --linked aus."
  echo "Hinweis: Das braucht einen Token mit weitergehenden Rechten als der Zweck verlangt."
  (cd "$REPO_ROOT" && supabase db dump --schema public --schema match_engine --linked -f "$LIVE_RAW") \
    >"$WORKDIR/live_dump.log" 2>&1 \
    || { echo "::error::Konnte Live-Schema nicht dumpen:" >&2; cat "$WORKDIR/live_dump.log" >&2; exit 1; }
fi

# --- 4b. Live-Rechte-Assertion (R6) -------------------------------------------------------
# GRANT/REVOKE-Anweisungen sind fuer den Textdiff und die Katalogzaehlung unten unsichtbar
# (beide Dumps laufen mit --no-privileges, siehe Kopfkommentar). Ein Live-GRANT SELECT ON
# profiles TO anon (die Lücke, die 20260924_001_restrict_profiles.sql schliesst) würde vom
# Rest dieses Skripts NIE bemerkt. scripts/db_privilege_assertions.sql prüft deshalb live,
# über has_column_privilege()/has_function_privilege(), eine feste Liste von Spalten- und
# Funktionsrechten (Details und Positivkontrollen im Kopfkommentar dieser Datei).
#
# Nur mit SUPABASE_DB_READONLY_URL moeglich (derselbe Verbindungsweg wie Schritt 4 oben) — die
# rein CLI-basierte --linked-Alternative liefert keine Connection-URL, gegen die sich beliebiges
# SQL ausfuehren liesse. Kein Ausführen ohne diese Variable heisst NICHT automatisch grün: das
# Skript macht die Lücke im Log sichtbar, statt sie stillschweigend zu überspringen, faellt aber
# (anders als der Rest des Skripts) nicht deswegen mit Exit 1 — das waere ein Rueckschritt fuer
# den bestehenden --linked-Fallback-Pfad, der diese Variable nie gesetzt hat.
# Fixrunde 1 (task-R6-review.md, L2, Befund 1): Der reine "keine Zeile endet auf |f"-Check
# unten wäre vakuum-grün für eine geleerte oder auf Kommentare gekürzte
# db_privilege_assertions.sql (0 Zeilen Ausgabe, kein "|f" zu finden). Diese feste Namensliste
# erzwingt zusätzlich, dass GENAU diese Prüfungen (nicht mehr, nicht weniger) tatsächlich
# gelaufen sind — jede fehlende oder unerwartete Zeile ist ein eigener Fehler, unabhängig vom
# "|f"-Check. Muss 1:1 zu den Zeilen in scripts/db_privilege_assertions.sql passen.
PRIVILEGE_ASSERTION_NAMES=(
  "anon-no-insert-profiles"
  "authenticated-no-insert-profiles"
  "anon-no-delete-profiles"
  "authenticated-no-delete-profiles"
  "anon-no-truncate-profiles"
  "authenticated-no-truncate-profiles"
  "anon-no-maintain-profiles"
  "authenticated-no-maintain-profiles"
  "anon-no-select-profiles-email"
  "authenticated-no-select-profiles-email"
  "anon-no-select-profiles-auth-provider"
  "authenticated-no-select-profiles-auth-provider"
  "anon-no-select-profiles-preferences"
  "authenticated-no-select-profiles-preferences"
  "anon-no-select-profiles-display-name"
  "authenticated-no-update-profiles-role"
  "authenticated-no-update-profiles-email"
  "authenticated-no-update-profiles-auth-provider"
  "anon-no-execute-merge-user-data"
  "authenticated-no-execute-merge-user-data"
  "anon-no-select-role-permissions"
  "authenticated-no-insert-role-permissions"
  "authenticated-no-update-role-permissions"
  "authenticated-no-delete-role-permissions"
  "positive-authenticated-select-display-name"
  "positive-anon-execute-auth-provider-for-email"
  "positive-authenticated-select-role-permissions"
  "positive-ci-schema-reader-select-role-permissions"
  "positive-anon-execute-is-active-tournament-member"
  "positive-anon-execute-has-tournament-permission"
  "anon-no-select-match-event-authors"
  "authenticated-no-insert-match-event-authors"
  "authenticated-no-update-match-event-authors"
  "authenticated-no-delete-match-event-authors"
  "authenticated-no-insert-match-transitions"
  "authenticated-no-update-match-transitions"
  "authenticated-no-delete-match-transitions"
  "authenticated-no-insert-app-config"
  "authenticated-no-update-app-config"
  "authenticated-no-delete-app-config"
  "positive-authenticated-select-match-event-authors"
  "positive-ci-schema-reader-select-match-event-authors"
  "positive-anon-select-match-transitions"
  "positive-ci-schema-reader-select-match-transitions"
  "positive-anon-select-app-config"
  "positive-ci-schema-reader-select-app-config"
  "compute-match-state-security-invoker"
  "compute-match-state-stable"
  "match-apply-event-immutable"
  "match-engine-function-count-52"
  "match-engine-immutable-count-51"
  "match-engine-no-security-definer"
  "match-engine-search-path-all-52"
  "match-engine-functions-no-public-execute"
  "match-engine-schema-no-public-usage"
  "no-match-helpers-in-public"
  "positive-anon-execute-compute-match-state"
  "positive-authenticated-execute-compute-match-state"
  "positive-authenticated-execute-match-apply-event"
  "positive-anon-usage-match-engine"
  "positive-anon-execute-match-engine-payload-valid"
  "append-match-events-security-definer"
  "append-match-events-search-path"
  "append-match-events-no-public-execute"
  "anon-no-execute-append-match-events"
  "server-time-stable"
  "b3b-helpers-no-execute-anon-authenticated-service-role"
  "service-role-no-execute-append-match-events"
  "positive-authenticated-execute-append-match-events"
  "positive-anon-execute-server-time"
  "positive-authenticated-execute-server-time"
  "no-enter-decision-without-at"
  "match-engine-non-b3b-executable-anon-authenticated"
  "positive-anon-execute-match-engine-apply-amend"
  "matches-guard-engine-columns-trigger-active"
  "matches-guard-engine-columns-invoker-search-path"
  "matches-guard-engine-columns-no-public-execute"
  "match-has-engine-events-definer-search-path"
  "match-has-engine-events-execute-only-anon-authenticated"
  "matches-keep-origin-trigger-active"
  "matches-keep-origin-no-public-execute"
  # A-30a (20261028_004, @W3-028/@SL-137): getragene Farben schreibt nur der Anpfiff-Trigger (HF003).
  "match-events-kit-from-match-start-trigger-active"
  "matches-guard-kit-columns-trigger-active"
  "matches-kit-from-match-start-definer-no-client-execute"
  "matches-guard-kit-columns-invoker-no-client-execute"
  # R8 (20261118_001, @ZP-016/@ZP-057/@ZP-084): Server-Pruefung beim Verschieben, Zaehlung um original_start.
  "matches-guard-schedule-times-trigger-active"
  "matches-guard-schedule-times-invoker-no-client-execute"
  "matches-bump-change-revision-counts-original-start"
  # A-08h (20261028_002, @FU-084/@FU-085): Client-Schreibrechte auf match_events entzogen, nur SELECT.
  "anon-no-insert-match-events"
  "anon-no-update-match-events"
  "anon-no-delete-match-events"
  "authenticated-no-insert-match-events"
  "authenticated-no-update-match-events"
  "authenticated-no-delete-match-events"
  "authenticated-select-match-events"
  "match-events-only-select-policy"
  # A-10 (20261028_005, @EK-060/@FU-090/@TM-027): Spalten-Schutz fuer alle Spiele, reset_match_results, change_revision.
  "matches-guard-engine-columns-insert-and-update"
  "matches-guard-engine-columns-unconditional"
  "reset-match-results-definer-search-path"
  "reset-match-results-execute-only-authenticated"
  "matches-bump-change-revision-trigger-active"
  "matches-bump-change-revision-definer-no-client-execute"
  "tournaments-guard-change-revision-trigger-active"
  "tournaments-guard-change-revision-invoker-no-client-execute"
  # UR (20261028_006, @FU-080/@FU-082/@FU-065): Lesefunktion fuer die Namen der Urheber von Spiel-Eintraegen.
  "match-event-author-names-definer-search-path"
  "match-event-author-names-execute-only-authenticated"
  # SW (20261028_007, @EK-062): cache_columns bleibt IMMUTABLE, definer-only (Regressionswache).
  "cache-columns-immutable-no-client-execute"
  # A-11 (20261110_001, @ZP-041, @ZM-019): MVP-Rechte im CHECK, matches-UPDATE nur manageSchedule, monitors ueber manageScreens.
  "role-permissions-check-mvp-rights"
  "matches-update-only-manage-schedule"
  "monitors-writes-manage-screens"
  # A-27 (20261110_002, @HE-082/@AN-045/@AN-006/@HE-062): Geraete-Rollen, anonym nur mit Geraete-Rolle, anon schreibt nie.
  "role-checks-device-roles"
  "has-permission-device-roles-for-anonymous"
  "tournaments-insert-real-account-only"
  "anon-no-write-public-tables"
  "device-roles-guard-trigger"
  "hook-before-user-created-auth-admin-only"
  # A-27 Fixrunde 1 (Review K1): anonyme Sitzung wird nie zum Konto.
  "auth-users-block-anonymous-upgrade"
  # A-34 (20261110_003_field_control.sql): Steuer je Feld.
  "field-control-no-client-access"
  "field-control-rpcs-execute-only-authenticated"
  "append-match-events-checks-field-control"
  # CA-2 (20261110_004_coadmin_einsatz.sql): Co-Admin teilt online und liest die Lebenszeichen der Monitore.
  "share-rpcs-permission-based"
  "make-public-keeps-existing-code"
  "heartbeats-select-manage-screens"
  "positive-ci-schema-reader-select-field-control"
  "positive-ci-schema-reader-select-match-corrections"
  # A-25b (20261110_005_result_entry_forfeit.sql): Nichtantritt -- forfeit_absent geschuetzt und vom Schreibweg (mit
  # Feldsteuerung) geschrieben.
  "matches-guard-engine-columns-forfeit-absent"
  "append-match-events-writes-forfeit-absent"
  "append-match-events-end-by-lead-without-claim"
  # A-13b-S (20261110_006_group_completion.sql): Gruppe abschliessen am Server -- Tabellen ohne Client-Schreibrecht,
  # RPCs nur authenticated, Hilfen ohne EXECUTE, Sperrreihenfolge Spiele vor Turnier, Trigger.
  "group-completion-tables-no-client-writes"
  "group-completion-rpcs-definer-authenticated-only"
  "group-completion-helpers-no-client-execute"
  "complete-group-locks-matches-before-tournament"
  "group-completion-triggers"
  # A-13b-S: Leserolle des Drift-Checks liest die vier neuen Tabellen (Daniel 21.10.).
  "ci-schema-reader-select-group-completion"
  # A-16 (20261110_008_helper_join.sql): Helfer-Beitritt per QR ohne Konto.
  "helper-join-tables-no-client-access"
  "helper-join-ci-schema-reader-select"
  "helper-join-ci-schema-reader-no-bypassrls"
  "helper-join-rpcs-definer-owner-search-path"
  "helper-join-rpcs-execute-authenticated-only"
  "helper-join-internal-no-client-execute"
  "helper-join-definer-writers-tournament-collaborators"
  "helper-join-collaborators-delete-no-device-rows"
  "helper-join-protect-collaborator-row-a16"
  "helper-join-decide-checks-check-number"
  "helper-join-device-role-guard-trigger"
  "helper-join-names-without-hidden-chars"
  # A-21a-S (20261113_003_tournament_lifecycle.sql): Lebenszyklus, Abschluss-Sperre, Endstand, spaete Eintraege.
  "lifecycle-columns-check"
  "lifecycle-tables-rls-no-client-writes"
  "lifecycle-select-policies"
  "lifecycle-ci-schema-reader-select"
  "lifecycle-rpcs-definer-authenticated-only"
  "lifecycle-public-reads"
  "lifecycle-helpers-no-client-execute"
  "lifecycle-append-closed-intake-before-field-control"
  "lifecycle-guard-triggers-complete"
  "lifecycle-guard-triggers-shape"
  "lifecycle-tournaments-triggers"
  "lifecycle-switch-outside-client-roles"
  "lifecycle-finish-locks-matches-before-tournament"
  "lifecycle-closed-for-helpers-single-source"
  "lifecycle-late-entries-unique-event"
  "lifecycle-log-request-id-unique"
  # B-14 (20261117_104_public_payload.sql, E-A2): oeffentliche Daten nur ueber die Positivliste.
  "public-read-functions-definer-execute-anon"
  "public-read-no-anon-select-policies"
  "public-read-view-schema-no-client-access"
  "public-read-reading-member-execute-only-authenticated"
  "public-read-default-privileges-no-anon"
  "public-read-reshare-keeps-code"
  "public-read-core-unchanged"
  # B-48b (20261113_101_monitor_heartbeat_wake_lock.sql): Lebenszeichen mit Kennung als Text, Pruefung gegen config.monitors.
  "monitor-heartbeat-rpc-checks-config-monitors"
  "monitor-heartbeat-key-per-tournament-wake-lock"
  # A-35 (20261117_005_klaerungsliste.sql): Klaerungsliste am Server.
  "klaerungsliste-tables-rls-no-client-writes"
  "klaerungsliste-select-policy"
  "klaerungsliste-helpers-no-client-execute"
  "klaerungsliste-rpc-definer-authenticated-only"
  "klaerungsliste-append-routes-reviews"
  # W-M (20261118_004_abschluss_nachzug.sql): Klaerungsliste haelt den Abschluss auf, Kindermodus im Endstand, spaete Eintraege.
  "abschluss-nachzug-open-items-review-open"
  "abschluss-nachzug-payload-kids-mode"
  "abschluss-nachzug-late-entries-rpc"
  # R5 PR 1 (20261118_006, @ZM-084/@FU-001): Aenderungssignal fuer Monitore (Trigger je Anweisung, Funktion ohne Client-EXECUTE).
  "monitor-signal-triggers-statement-active"
  "monitor-signal-definer-no-client-execute"
  # Monitor-Endstand (20261118_008, @ZM-121 Z. 1/2): Endstand ueber den Monitor-Link, auch nach dem Wiederoeffnen.
  "monitor-endstand-display-link"
  "monitor-endstand-public-reopen"
  # C-REOPEN-NACH-ABPFIFF-SPAET (20261118_009, @SL-147 Z. 2, @ZM-180): spaetes Fortsetzen des Helfers -> Klaerungsliste.
  "fortsetzen-spaet-append-reopen-review"
  # C-REOPEN-NACH-FOLGESPIEL (20261204_001, @ZM-180 Z. 3, @SL-258): Fortsetzen nach dem Anpfiff des Folgespiels -> Klaerungsliste.
  "folgespiel-append-reopen-review"
  # A1 Veranstaltung (20261119_001_gatherings.sql, @VA-011, @VA-021): Schreiben nur ueber Server-Funktionen.
  "gatherings-tables-rls-no-client-writes"
  "gatherings-select-policy"
  "gatherings-rpcs-definer-authenticated-only"
  "gatherings-public-read"
  "gatherings-guards"
  # Hallenton (20261121_001_hallenton.sql, eigener Block am Ende von db_privilege_assertions.sql)
  "hallenton-tables-rls-no-client-access"
  "hallenton-rpcs-definer-authenticated-only"
  "hallenton-rpcs-check-permission"
  "hallenton-internal-no-client-execute"
  "hallenton-heartbeat-fixed-reasons-no-user-agent"
  "hallenton-closed-tournament-blocks-changes"
  "hallenton-storage-helper-authenticated-only"
  "hallenton-storage-policies-present"
  "hallenton-storage-no-open-policy"
  # A1b Monitore der Veranstaltung (20261122_001_gathering_screens.sql, @VA-034 bis @VA-043): Bildschirme nur ueber Server-Funktionen.
  "gathering-screens-table-no-client-rights"
  "gathering-screens-rpcs"
  "gathering-screens-guards"
  # Hallenton Torhymne (20261123_001_hallenton_torhymne.sql, @HT-024, @HT-046): eigener Block am Ende von db_privilege_assertions.sql
  "hallenton-goal-anthems-rpc-authenticated-only"
  "hallenton-goal-anthems-column-checked"
  "hallenton-heartbeat-closed-tournament"
  # Leibchen Schritt 2a (20261124_002_leibchen_schritt2.sql, @SL-150, @SL-201 bis @SL-236): eigener Block am Ende von db_privilege_assertions.sql
  "leibchen-kit-set-rpc-authenticated-only"
  "leibchen-kit-set-shape"
  # Zuschauer-Zaehlung (20261124_003_zuschauer_zaehlung.sql, @RZ-024 bis @RZ-030): eigener Block am Ende von db_privilege_assertions.sql
  "zuschauer-zaehlung-table-no-client-access"
  "zuschauer-zaehlung-rpc-definer-anon"
  # Zuschauer-Zaehlung, Leserecht der Drift-Check-Rolle (20261124_004_zuschauer_zaehlung_ci_leser.sql): gleicher Block in db_privilege_assertions.sql
  "zuschauer-zaehlung-ci-schema-reader-select"
  # Hallenton Zustaende des Ausgangs und Abmelden (20261125_001_hallenton_ausgang_zustaende.sql, @HT-053 bis @HT-055, @HT-057): eigener Block am Ende von db_privilege_assertions.sql
  "hallenton-output-states-heartbeat"
  "hallenton-speaker-unassign-rpc-authenticated-only"
  # Zuschauer-Zaehlung Stufe 1b (20261126_001_zuschauer_zaehlung_os_browser.sql, @RZ-031, @RZ-032): gleicher Block am Ende von db_privilege_assertions.sql
  "zuschauer-zaehlung-os-browser-columns"
  "zuschauer-zaehlung-os-browser-derive-function"
  # Zuschauer-Zaehlung Stufe 1c (20261127_001_zuschauer_zaehlung_netzstoerung.sql, @RZ-033 bis @RZ-036): gleicher Block am Ende von db_privilege_assertions.sql
  "zuschauer-zaehlung-netzstoerung-columns"
  # K.-o.-Weiterrueck am Server (20261130_001_ko_weiterrueck_server.sql, @TM-017, @TM-052, @TM-061, @TM-070, @TM-155): gleicher Block am Ende von db_privilege_assertions.sql
  "ko-weiterrueck-functions-no-client-execute"
  # Speichern in einem Schritt (20261207_001_speichern_in_einem_schritt.sql, @FU-140): gleicher Block am Ende von db_privilege_assertions.sql
  "speichern-eins-save-tournament-invoker-authenticated-only"
  # Fortsetzen PR-5 (20261210_001_fortsetzen_frist_handabpfiff.sql, @SL-147, @AP-015): gleicher Block am Ende von db_privilege_assertions.sql
  "fortsetzen-frist-handabpfiff-engine"
  # Golden Goal fortsetzen (20261212_001_golden_goal_fortsetzen.sql, @SL-279): gleicher Block am Ende von db_privilege_assertions.sql
  "golden-goal-fortsetzen-engine"
  # Fortsetzen PR-9 Teil A (20261213_001_fortsetzen_weichen.sql, @SL-266, @SL-267): gleicher Block am Ende von db_privilege_assertions.sql
  "fortsetzen-weichen-append"
  # Konto loeschen (20261219_001_konto_loeschen.sql, @RE-009, @RE-010, @RE-011): gleicher Block am Ende von db_privilege_assertions.sql
  "konto-loeschen-fk-rules"
  "konto-loeschen-check-function-service-role-only"
  "korrektur-strafstoss-engine"
  # A7-1 (20261225_001_ko_fortsetzen_zurueckdrehen.sql, @AP-015, @SL-266): gleicher Block am Ende von db_privilege_assertions.sql
  "ko-fortsetzen-zurueckdrehen"
  # M1 (20261226_001_runde_und_achtelfinale.sql, @TM-217 bis @TM-221): gleicher Block am Ende von db_privilege_assertions.sql
  "nachruecken-runde-achtelfinale"
  # hf-gi8h (20261227_001_klaerung_ruecknahme_ende.sql, @FU-147 bis @FU-151): gleicher Block am Ende von db_privilege_assertions.sql
  "klaerung-ruecknahme-ende"
  # hf-q518 (20261228_001_sieger_nach_schiessen.sql, @EK-071): gleicher Block am Ende von db_privilege_assertions.sql
  "sieger-nach-schiessen-engine"
  # hf-pt8f (20261229_001_weiterkommen_festlegen.sql): eigener Block am Ende von db_privilege_assertions.sql
  "weiterkommen-festlegen-rpc"
  "weiterkommen-festlegen-schutz"
)

if [[ -n "${SUPABASE_DB_READONLY_URL:-}" ]]; then
  echo ""
  echo "--- Rechte-Assertion (R6, live über SUPABASE_DB_READONLY_URL) ---"
  PRIV_OUT="$WORKDIR/privilege_assertions.out"
  if ! { cat "$REPO_ROOT/scripts/db_privilege_assertions.sql"; } \
    | docker exec -i "$CONTAINER_NAME" psql --dbname="$SUPABASE_DB_READONLY_URL" -X -v ON_ERROR_STOP=1 \
    > "$PRIV_OUT" 2>&1; then
    echo "::error::Rechte-Assertion konnte nicht ausgeführt werden (siehe Ausgabe):" >&2
    cat "$PRIV_OUT" >&2
    exit 1
  fi
  cat "$PRIV_OUT"

  # PENDING-LIVE (b): Zeilen der noch nicht eingespielten Migrationen sichtbar auslassen.
  CHECKED_ASSERTION_NAMES=()
  for expected_name in "${PRIVILEGE_ASSERTION_NAMES[@]}"; do
    if is_pending_assertion "$expected_name"; then
      echo "PENDING-LIVE: Rechte-Assertion ausgelassen: $(grep -E "^${expected_name}\|" "$PRIV_OUT" || echo "${expected_name}|(keine Zeile)")"
      continue
    fi
    CHECKED_ASSERTION_NAMES+=("$expected_name")
  done
  if [[ ${#PENDING_ASSERTIONS[@]} -gt 0 ]]; then
    PENDING_PATTERN="^($(IFS='|'; echo "${PENDING_ASSERTIONS[*]}"))\|"
    grep -vE "$PENDING_PATTERN" "$PRIV_OUT" > "$PRIV_OUT.checked" || true
    mv "$PRIV_OUT.checked" "$PRIV_OUT"
  fi
  PRIVILEGE_ASSERTION_NAMES=("${CHECKED_ASSERTION_NAMES[@]}")

  PRIV_ASSERTION_FAILED=0

  # 1. Namensliste: jeder erwartete Name muss GENAU EINMAL vorkommen.
  for expected_name in "${PRIVILEGE_ASSERTION_NAMES[@]}"; do
    occurrences="$(grep -cE "^${expected_name}\|" "$PRIV_OUT" || true)"
    if [[ "$occurrences" -ne 1 ]]; then
      echo "::error::Rechte-Assertion unvollständig — '$expected_name' kommt ${occurrences}x vor (erwartet: 1). Datei geleert/gekürzt?" >&2
      PRIV_ASSERTION_FAILED=1
    fi
  done

  # 2. Keine unerwarteten Zeilen (z.B. Tippfehler, der eine Prüfung verdoppelt statt zu ersetzen).
  actual_line_count="$(grep -cE '^[a-z0-9-]+\|[tf]$' "$PRIV_OUT" || true)"
  expected_line_count="${#PRIVILEGE_ASSERTION_NAMES[@]}"
  if [[ "$actual_line_count" -ne "$expected_line_count" ]]; then
    echo "::error::Rechte-Assertion hat $actual_line_count Zeile(n), erwartet genau $expected_line_count." >&2
    PRIV_ASSERTION_FAILED=1
  fi

  # 3. Jede Zeile muss 't' sein.
  if grep -qE '\|f$' "$PRIV_OUT"; then
    echo "::error::Rechte-Assertion fehlgeschlagen — mindestens eine Zeile ist 'f':" >&2
    grep -E '\|f$' "$PRIV_OUT" | while IFS='|' read -r failed_name _; do
      echo "::error::  $failed_name" >&2
    done
    PRIV_ASSERTION_FAILED=1
  fi

  if [[ "$PRIV_ASSERTION_FAILED" -ne 0 ]]; then
    exit 1
  fi
  echo "Rechte-Assertion grün: alle $expected_line_count erwarteten Zeilen vorhanden und wie erwartet."
else
  echo ""
  echo "Rechte-Assertion (R6) übersprungen: SUPABASE_DB_READONLY_URL nicht gesetzt." >&2
fi

# --- 4c. R5b (task-R5b-brief.md, Abschnitt 4): role_permissions-Inhalt vs. rolePermissions.json --
# Textdiff und Katalogzählung unten laufen mit --no-privileges UND vergleichen nur die SCHEMA-
# Definition (Spalten, Constraints) der Tabelle role_permissions, NIE ihren Zeileninhalt (kein
# Dump-Werkzeug hier zieht Daten). Eine live geänderte Zeile in role_permissions (z.B. per
# Hand im SQL-Editor, an rolePermissions.json vorbei) würde von beiden Beinen NIE bemerkt. Dieser
# Abschnitt vergleicht deshalb den tatsächlichen INHALT der Tabelle -- über dieselbe nur-lesende
# Rolle wie die Rechte-Assertion oben (ci_schema_reader braucht dafür die eigene Policy
# "role_permissions_select_ci_schema_reader", siehe Migrationskommentar; die Positivkontrolle
# "positive-ci-schema-reader-select-role-permissions" oben belegt nur den GRANT, RLS könnte den
# Zeileninhalt trotzdem auf 0 filtern -- das würde hier als "0 Zeilen" sichtbar UND als Diff
# gegen die JSON rot, nicht stillschweigend als Erfolg gewertet).
if [[ -n "${SUPABASE_DB_READONLY_URL:-}" ]]; then
  echo ""
  echo "--- Gleichlauf role_permissions (DB, live) vs. rolePermissions.json ---"
  DB_ROLE_PERMISSIONS_LIVE="$(docker exec -i "$CONTAINER_NAME" psql --dbname="$SUPABASE_DB_READONLY_URL" -X -q -tA -v ON_ERROR_STOP=1 \
    -c "SELECT role || '|' || permission FROM public.role_permissions ORDER BY role, permission;" \
    2>"$WORKDIR/role_permissions_live.log" | sort)" \
    || { echo "::error::Konnte public.role_permissions nicht live lesen (ci_schema_reader):" >&2
         cat "$WORKDIR/role_permissions_live.log" >&2; exit 1; }
  JSON_SOURCE_FILE="$REPO_ROOT/$JSON_REL_PATH"
  if [[ -n "$PENDING_JSON_COMMIT" ]]; then
    # PENDING-LIVE (c): live steht noch der Stand VOR der Migration -- Vergleich gegen die JSON aus diesem Commit.
    if ! git -C "$REPO_ROOT" cat-file -e "$PENDING_JSON_COMMIT^{commit}" 2>/dev/null; then
      git -C "$REPO_ROOT" fetch --quiet --no-tags --depth=1 origin "$PENDING_JSON_COMMIT" >/dev/null 2>&1 || true
    fi
    JSON_SOURCE_FILE="$WORKDIR/rolePermissions.pending-base.json"
    if ! git -C "$REPO_ROOT" show "$PENDING_JSON_COMMIT:$JSON_REL_PATH" > "$JSON_SOURCE_FILE" 2>"$WORKDIR/git_show.log"; then
      echo "::error::PENDING-LIVE: $JSON_REL_PATH aus Commit $PENDING_JSON_COMMIT nicht lesbar:" >&2
      cat "$WORKDIR/git_show.log" >&2
      exit 1
    fi
    echo "PENDING-LIVE: Vergleichsstand $JSON_REL_PATH aus Commit $PENDING_JSON_COMMIT"
  fi
  JSON_ROLE_PERMISSIONS="$(jq -r '.roles | to_entries[] | .key as $role | .value[] | $role + "|" + .' \
    "$JSON_SOURCE_FILE" | sort)"
  if [[ "$DB_ROLE_PERMISSIONS_LIVE" == "$JSON_ROLE_PERMISSIONS" ]]; then
    ROW_COUNT="$(wc -l <<<"$JSON_ROLE_PERMISSIONS" | tr -d ' ')"
    echo "Gleichlauf grün: role_permissions (live) und rolePermissions.json stimmen überein ($ROW_COUNT Zeilen)."
  else
    echo "::error::role_permissions (live) weicht von rolePermissions.json ab:" >&2
    echo "### Diff (links: rolePermissions.json, rechts: DB live)" >&2
    diff <(echo "$JSON_ROLE_PERMISSIONS") <(echo "$DB_ROLE_PERMISSIONS_LIVE") >&2 || true
    exit 1
  fi
else
  echo ""
  echo "Gleichlauf role_permissions vs. rolePermissions.json übersprungen: SUPABASE_DB_READONLY_URL nicht gesetzt." >&2
fi

# --- 4c2. B2 (task-B2-brief.md, Abschnitt 2): match_transitions-Inhalt vs.
# src/core/match/matchTransitions.json -- analog zu 4c (role_permissions), gleiches Muster:
# Textdiff/Katalogzählung sehen nur die Schema-Definition der Tabelle, nie ihren Zeileninhalt.
# ci_schema_reader braucht dafür die eigene Policy "match_transitions_select_ci_schema_reader"
# (supabase/migrations/20260928_001_match_event_log.sql).
if [[ -n "${SUPABASE_DB_READONLY_URL:-}" ]]; then
  echo ""
  echo "--- Gleichlauf match_transitions (DB, live) vs. matchTransitions.json ---"
  DB_MATCH_TRANSITIONS_LIVE="$(docker exec -i "$CONTAINER_NAME" psql --dbname="$SUPABASE_DB_READONLY_URL" -X -q -tA -v ON_ERROR_STOP=1 \
    -c "SELECT from_status || '|' || event_type || '|' || actor || '|' || to_status FROM public.match_transitions ORDER BY 1;" \
    2>"$WORKDIR/match_transitions_live.log" | sort)" \
    || { echo "::error::Konnte public.match_transitions nicht live lesen (ci_schema_reader):" >&2
         cat "$WORKDIR/match_transitions_live.log" >&2; exit 1; }
  TRANSITIONS_REL_PATH="src/core/match/matchTransitions.json"
  TRANSITIONS_SOURCE_FILE="$REPO_ROOT/$TRANSITIONS_REL_PATH"
  if [[ -n "$PENDING_JSON_COMMIT" ]]; then
    # PENDING-LIVE (c2), wie (c): live stehen noch die Uebergaenge VOR der Migration -- Vergleich gegen die JSON aus
    # <commit-vorher> (z. B. 20261117_005 bringt REVIEW_ACCEPT/REVIEW_DISCARD erst beim Einspielen).
    if ! git -C "$REPO_ROOT" cat-file -e "$PENDING_JSON_COMMIT^{commit}" 2>/dev/null; then
      git -C "$REPO_ROOT" fetch --quiet --no-tags --depth=1 origin "$PENDING_JSON_COMMIT" >/dev/null 2>&1 || true
    fi
    TRANSITIONS_SOURCE_FILE="$WORKDIR/matchTransitions.pending-base.json"
    if ! git -C "$REPO_ROOT" show "$PENDING_JSON_COMMIT:$TRANSITIONS_REL_PATH" > "$TRANSITIONS_SOURCE_FILE" 2>"$WORKDIR/git_show_transitions.log"; then
      echo "::error::PENDING-LIVE: $TRANSITIONS_REL_PATH aus Commit $PENDING_JSON_COMMIT nicht lesbar:" >&2
      cat "$WORKDIR/git_show_transitions.log" >&2
      exit 1
    fi
    echo "PENDING-LIVE: Vergleichsstand $TRANSITIONS_REL_PATH aus Commit $PENDING_JSON_COMMIT"
  fi
  JSON_MATCH_TRANSITIONS="$(jq -r '.transitions[] | [.from,.type,.actor,.to] | join("|")' \
    "$TRANSITIONS_SOURCE_FILE" | sort)"
  if [[ "$DB_MATCH_TRANSITIONS_LIVE" == "$JSON_MATCH_TRANSITIONS" ]]; then
    ROW_COUNT="$(wc -l <<<"$JSON_MATCH_TRANSITIONS" | tr -d ' ')"
    echo "Gleichlauf grün: match_transitions (live) und matchTransitions.json stimmen überein ($ROW_COUNT Zeilen)."
  else
    echo "::error::match_transitions (live) weicht von matchTransitions.json ab:" >&2
    echo "### Diff (links: matchTransitions.json, rechts: DB live)" >&2
    diff <(echo "$JSON_MATCH_TRANSITIONS") <(echo "$DB_MATCH_TRANSITIONS_LIVE") >&2 || true
    exit 1
  fi
else
  echo ""
  echo "Gleichlauf match_transitions vs. matchTransitions.json übersprungen: SUPABASE_DB_READONLY_URL nicht gesetzt." >&2
fi

# --- 4d. Realtime-Publikation (Ruling W, .superpowers/sdd/2026-09-24-testumgebung/
# task-T4-review.md Fixrunde 1) ------------------------------------------------------------
# `supabase_realtime` ist eine Publication, kein Schema-Objekt in `public` -- Textdiff und
# Katalogzählung unten (beide --schema=public/match_engine, aber keine Publication-Katalogobjekte) sehen sie nie, ein fehlender oder zusätzlicher
# Tabelleneintrag wäre für den Rest dieses Skripts unsichtbar. Erwartete Liste ist die vom
# Auftraggeber gelieferte Live-Abfrage (2026-09-25, NICHT von diesem Skript selbst erhoben --
# Ruling W verbietet eine neue Live-Abfrage durch die Automatisierung): Produktion enthält
# GENAU public.match_events, public.matches, public.monitor_heartbeats, public.teams; mit 20261110_006 (A-13b-S M1)
# kommen public.group_completions, public.bracket_notices, public.clarifications dazu (Liste und Vergleich:
# REALTIME_PUBLICATION_TABLES/check_realtime_publication oben, PENDING-LIVE-gekoppelt).
# scripts/local-db-apply.sh setzt denselben Satz lokal (idempotent), dieser Abschnitt prüft,
# dass Produktion nicht abgewichen ist.
#
# Fixrunde 2 (N10): Liste UND Abfrage jetzt schema-QUALIFIZIERT (`schema.tabelle`), OHNE
# `WHERE schemaname = 'public'`-Filter -- Ruling W verlangt wörtlich "Publikation = genau diese
# vier Tabellen". Der vorherige Filter blendete jede Tabelle aus einem ANDEREN Schema (z.B.
# `auth.users`), die zusätzlich zur Publikation hinzugefügt worden wäre, VOR dem Vergleich aus --
# genau so eine Abweichung wäre unsichtbar geblieben, nicht "grün, weil geprüft", sondern
# "grün, weil nie hingeschaut".
if [[ -n "${SUPABASE_DB_READONLY_URL:-}" ]]; then
  echo ""
  echo "--- Realtime-Publikation supabase_realtime (live) ---"
  PUB_OUT="$WORKDIR/realtime_publication.out"
  docker exec "$CONTAINER_NAME" \
    psql --dbname="$SUPABASE_DB_READONLY_URL" -X -q -tA -v ON_ERROR_STOP=1 \
    -c "SELECT schemaname || '.' || tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime' ORDER BY 1;" \
    > "$PUB_OUT" 2>"$WORKDIR/realtime_publication.log" \
    || { echo "::error::Konnte supabase_realtime nicht live lesen:" >&2
         cat "$WORKDIR/realtime_publication.log" >&2; exit 1; }
  check_realtime_publication "$PUB_OUT" || exit 1
else
  echo ""
  echo "Realtime-Publikation (supabase_realtime) übersprungen: SUPABASE_DB_READONLY_URL nicht gesetzt." >&2
fi

# --- 5. Beide Dumps normalisieren (Plattform-Boilerplate entfernen) -----------------------
normalize() {
  # Neben der Plattform-Boilerplate (GRANT/REVOKE/OWNER TO/DEFAULT PRIVILEGES) faellt hier
  # auch das pg_dump-eigene Rauschen weg:
  #   \restrict / \unrestrict tragen bei jedem Lauf ein frisches Zufallstoken,
  #   die '--'-Kommentarzeilen enthalten Dump-Zeitpunkt und TOC-Eintraege.
  # Beide wuerden den Vergleich dauerhaft rot faerben, ohne je echten Drift zu zeigen.
  grep -Ev '^(GRANT |REVOKE )' "$1" \
    | grep -Ev 'OWNER TO' \
    | grep -Ev '^ALTER DEFAULT PRIVILEGES' \
    | grep -Ev '^\\(restrict|unrestrict)' \
    | grep -Ev '^--' \
    | grep -Ev '^[[:space:]]*$'
}

LIVE_FILTERED="$WORKDIR/live_filtered.sql"
RECON_FILTERED="$WORKDIR/reconstructed_filtered.sql"
normalize "$LIVE_RAW" > "$LIVE_FILTERED"
normalize "$RECON_RAW" > "$RECON_FILTERED"

# --- 6. Textdiff -----------------------------------------------------------------------
TEXT_OK=1
if ! diff -u "$LIVE_FILTERED" "$RECON_FILTERED" > "$WORKDIR/text.diff"; then
  TEXT_OK=0
fi

# --- 7. Katalogzählung (dynamisch, nicht fest verdrahtet) --------------------------------
LIVE_COUNTS="$WORKDIR/live_counts.json"
RECON_COUNTS="$WORKDIR/reconstructed_counts.json"
python3 "$REPO_ROOT/scripts/db_catalog_counts.py" "$LIVE_FILTERED" > "$LIVE_COUNTS"
python3 "$REPO_ROOT/scripts/db_catalog_counts.py" "$RECON_FILTERED" > "$RECON_COUNTS"

COUNTS_OK=1
if ! diff -u "$LIVE_COUNTS" "$RECON_COUNTS" > "$WORKDIR/counts.diff"; then
  COUNTS_OK=0
fi

echo ""
echo "--- Katalogzählung: live ---"
cat "$LIVE_COUNTS"
echo "--- Katalogzählung: rekonstruiert (Baseline + neuere Migrationen) ---"
cat "$RECON_COUNTS"
echo ""

if [[ "$TEXT_OK" -eq 1 && "$COUNTS_OK" -eq 1 ]]; then
  echo "Kein Schema-Drift: Live-Schema stimmt mit Baseline + neueren Migrationen überein (Text und Katalogzählung)."
  exit 0
fi

echo "::error::Schema-Drift erkannt — Live-Schema weicht von Baseline + neueren Migrationen ab." >&2
if [[ "$TEXT_OK" -eq 0 ]]; then
  echo ""
  echo "### Textdiff (live vs. rekonstruiert)"
  cat "$WORKDIR/text.diff"
fi
if [[ "$COUNTS_OK" -eq 0 ]]; then
  echo ""
  echo "### Katalogzählung weicht ab (live vs. rekonstruiert)"
  cat "$WORKDIR/counts.diff"
fi
exit 1
