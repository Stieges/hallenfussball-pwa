#!/usr/bin/env bash
#
# fortsetzen-spaet-check.sh -- Container-Beweis fuer zwei Migrationen, die append_match_events nacheinander aendern:
#   20261118_009_fortsetzen_spaet.sql (Vorbedingung, live seit 31.10.; Befund C-REOPEN-NACH-ABPFIFF-SPAET, @SL-147 Z. 2) und
#   20261204_001_fortsetzen_nach_folgespiel.sql (ZIEL dieses Skripts; Befund C-REOPEN-NACH-FOLGESPIEL, @ZM-180 Z. 3, @SL-146 Z. 2,
#   @SL-258). Muster: scripts/klaerungsliste-check.sh (Wegwerf-Container, Baseline + Migrationen seit Baseline, trap,
#   --without-migration, --gegenprobe, --print-rueckweg).
#
# Testwerte aus dem Gherkin @SL-147 (Spiel 11, mit Ablauf von selbst beendet; Tom hat „Spiel fortsetzen“ 20 Sekunden nach dem
# Abpfiff gewaehlt): Ankunft nach 1 Minute -> laeuft weiter; ohne Netz, Ankunft nach 5 Minuten -> bleibt beendet, die
# Turnierleitung findet das Fortsetzen in der Klaerungsliste; angeblich 20 Sekunden (Geraetezeit zurueckgestellt), Ankunft
# nach 15 Minuten -> abgelehnt, bleibt beendet. Dazu @ZM-180 ueber die echte Server-Antwort (append-Antwort, Spielzeile,
# Monitor-Lesefunktion display_tournament, Zuschauer-Seite public_tournament): beendet bleibt beendet, bis die Turnierleitung
# korrigiert. Personen wie im Record: Turnierleitung Olli (Eigentuemer), Helfer Tom (Handy). Stand 2:1 wie @SL-074.
# Die Ankunft „N Minuten nach dem Abpfiff“ entsteht wie in append-match-events-check.sh 9g: der Abpfiff wird mit einer
# Geraetezeit N Minuten in der Vergangenheit gesendet und sein Eintreffen (recorded_at) im Wegwerf-Container um N Minuten
# zurueckgestellt (Schutz-Trigger dafuer kurz aus, eine Transaktion).
#
# Kategorien:
#   P  Positiv-Kontrolle (gilt mit und ohne Migration): @SL-147 Z. 1 (1 Minute) -> laeuft weiter.
#   F  Fail-fast der Ziel-Migration: fremde oder aeltere Fassung von append_match_events, fehlende Voraussetzung -> Abbruch ohne
#      Aenderung.
#   Regel D (Product Owner 06.12.2026, Migration ersetzt): nur ein SPAETER angepfiffenes Spiel sperrt; ein frueher angepfiffenes, noch
#   laufendes oder pausiertes sperrt nicht (@SL-258, @SL-263). Titel der Pruefungen tragen Kennung und Ebene (`[Server]`, GO-1).
#   A  @SL-147 Z. 2 + @ZM-180: spaetes Fortsetzen -> Klaerungsliste, Spiel bleibt beendet (Antwort, Zeile, Monitor),
#      Wiederholung bleibt „review“, die Turnierleitung verwirft bzw. oeffnet selbst; Grenze knapp ueber 2 Minuten. Dazu die
#      Faelle @ZM-180 Z. 3 / @SL-258 / @SL-146 Z. 2 nach dem Anpfiff des Folgespiels (A8, Z3-L, Z3-H2, G19 ff.), alle HART.
#   G  Gegenbeispiele: @SL-147 Z. 3 (15 Minuten -> abgelehnt, kein Klaerungseintrag), Grenzen 1:57 / 11:54 / 12:06,
#      Turnierleitung oeffnet auch spaet (@FU-071), Abpfiff von Hand bleibt NOT_ENDED_BY_CLOCK ohne Klaerung (@SL-146); dazu die
#      Grenzen der Folgespiel-Regel G7 bis G22 (anderes Feld, nur angesetzt, Wertung, Direkteintrag, frueheres Spiel,
#      beendetes Folgespiel, Anpfiff zurueckgenommen, ausserhalb der Reihe, ausgefallen, haengend, Stapel, Ankunftszeit).
#   S  Schema: nur hinzugefuegte Zeilen gegenueber 20261118_009, Katalog unveraendert, Rechte unveraendert, Rechte-Assertion
#      und Drift-Check-Zuordnung (die Liste der noch nicht eingespielten Migrationen prueft fortsetzenFolgespielTwins.test.ts).
#   W  zweites Einspielen (idempotent).   X  Rueckweg -> Schema = vorher (Fassung 20261118_009); Waechter stoppt den zweiten Rueckweg.
#   A8 (Helfer, Ankunft 5 Minuten, Folgespiel laeuft) und die Faelle Z3-L (Turnierleitung) und Z3-H2 (Helfer, Ankunft 60 s) sind
#   harte Pruefungen auf demselben Niveau (Antwort, Stand, Spielzeile, Monitor, Zuschauer-Seite, Folgespiel, Klaerungsliste,
#   Grund und Zusatz). A8 gilt fuer Ankunft ueber 120 s (Zusatz CONTINUE_LATE hat Vorrang), Z3-H2 fuer Ankunft bis 120 s.
#   Ohne die Ziel-Migration (--without-migration) zeigen Z3-L und Z3-H2 den alten Befund (Spiel laeuft wieder) und faerben A rot.
#
# Aufrufoptionen:
#   bash scripts/fortsetzen-spaet-check.sh                      normaler Lauf, Exit 0 nur ohne Abweichung
#   bash scripts/fortsetzen-spaet-check.sh --without-migration  Gegenprobe: ohne die Migration muss A rot und P gruen sein
#   bash scripts/fortsetzen-spaet-check.sh --gegenprobe         je Lauf eine Mutation der Migration (M7-M17); Exit 0 NUR,
#                                                               wenn JEDE Mutation mindestens eine Pruefung rot faerbt
#   bash scripts/fortsetzen-spaet-check.sh --print-rueckweg     gibt den Rueckweg aus, ohne Container
#   bash scripts/fortsetzen-spaet-check.sh --without-golden-goal Gegenprobe @SL-279: ohne 20261212_001 muessen die N-Pruefungen N14 bis N19 (Golden Goal) rot sein
#   bash scripts/fortsetzen-spaet-check.sh --nur-golden-goal    nur die Pruefungen N14 bis N21 (@SL-279) nach allen Migrationen (schneller Lauf beim Bauen)
#   bash scripts/fortsetzen-spaet-check.sh --nur-weichen         nur die Pruefungen der Kategorie V (Weichen, 20261213_001) nach allen Migrationen (schneller Lauf beim Bauen)
#   bash scripts/fortsetzen-spaet-check.sh --without-weichen     Gegenprobe PR-9 Teil A: ohne 20261213_001 muessen die V-Pruefungen rot sein
#   bash scripts/fortsetzen-spaet-check.sh --gegenprobe-weichen  je Lauf eine Mutation von 20261213_001 (W1 bis W6); Exit 0 NUR, wenn JEDE Mutation mindestens eine Pruefung rot faerbt
#   bash scripts/fortsetzen-spaet-check.sh --without-frist      Gegenprobe PR-5: ohne 20261210_001 (Frist 30 s, Abpfiff von Hand) muessen die
#                                                               N-Pruefungen (Server) rot sein; im normalen Lauf laufen sie nach allen
#                                                               spaeteren Migrationen und muessen gruen sein
#
# Aendert NICHTS an der Produktionsdatenbank und nichts am lokalen Supabase-Stack -- eigener Wegwerf-Container
# (supabase/postgres:17.6.1.063, nativ; DOCKER_PLATFORM waehlt die Plattform ausdruecklich), wird am Ende entfernt (trap).
#
set -uo pipefail

MODE="normal"
case "${1:-}" in
  "") ;;
  --without-migration) MODE="without-migration" ;;
  --gegenprobe) MODE="gegenprobe" ;;
  --print-rueckweg) MODE="print-rueckweg" ;;
  --without-frist) MODE="without-frist" ;;
  --without-golden-goal) MODE="without-golden-goal" ;;
  --nur-weichen) MODE="nur-weichen" ;;
  --without-weichen) MODE="without-weichen" ;;
  --gegenprobe-weichen) MODE="gegenprobe-weichen" ;;
  --nur-golden-goal) MODE="nur-golden-goal" ;;
  *) echo "::error::Unbekannte Option: $1 (erlaubt: --without-migration, --gegenprobe, --print-rueckweg, --without-frist, --without-golden-goal, --nur-golden-goal, --nur-weichen, --without-weichen, --gegenprobe-weichen)" >&2; exit 2 ;;
esac

POSTGRES_IMAGE="supabase/postgres:17.6.1.063" # wie klaerungsliste-check.sh
DOCKER_PLATFORM="${DOCKER_PLATFORM:-}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="$REPO_ROOT/supabase/migrations"
BASELINE_FILE="$MIGRATIONS_DIR/00000000000000_baseline_live_schema.sql"
TARGET_NAME="20261204_001_fortsetzen_nach_folgespiel.sql"
TARGET_FILE="$MIGRATIONS_DIR/$TARGET_NAME"
BASE_FILE="$MIGRATIONS_DIR/20261118_009_fortsetzen_spaet.sql"
ROLLBACK_FILE="$REPO_ROOT/supabase/rollbacks/20261204_001_fortsetzen_nach_folgespiel_rollback.sql"
APPEND_HEAD="CREATE OR REPLACE FUNCTION public.append_match_events("
CONTAINER_PREFIX="fortsetzen-folgespiel-check-$$"
CURRENT_CONTAINER=""
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/fortsetzen-folgespiel-check.XXXXXX")"
NEW_ASSERTIONS="folgespiel-append-reopen-review"
MD5_009="a6f3496ea9773be2f0dd33f2b372d446"
MD5_ALT="0e551ddbc872d443590586793503463a" # erste, ersetzte Fassung der Datei (nur lokale Stacks)
MD5_NEU="abd514dc4f21b78f9abd912d880cdd25"
FRIST_NAME="20261210_001_fortsetzen_frist_handabpfiff.sql" # PR-5: laeuft NACH allen anderen Proben, Kategorie N
GG_NAME="20261212_001_golden_goal_fortsetzen.sql" # @SL-279 Golden Goal fortsetzen: Kategorie N (N14 bis N21), Rueckweg Kategorie X
GG_ROLLBACK="$REPO_ROOT/supabase/rollbacks/20261212_001_golden_goal_fortsetzen_rollback.sql"
GG_FILE="$MIGRATIONS_DIR/$GG_NAME"
WEICHEN_NAME="20261213_001_fortsetzen_weichen.sql" # PR-9 Teil A (@SL-266, @SL-267): Kategorie V, laeuft NACH allen anderen Proben (Fail-fast verlangt die Fassung 20261212_001)
WEICHEN_FILE="$MIGRATIONS_DIR/$WEICHEN_NAME"
WEICHEN_ROLLBACK="$REPO_ROOT/supabase/rollbacks/20261213_001_fortsetzen_weichen_rollback.sql"
MD5_GG_APPEND="569491e1c4c7e962c6ec6e5b845cd8b9"
MD5_WEICHEN="19ffbf3f139a2257e8a054b1d6af6ef4"
KORR_NAME="20261223_001_korrektur_strafstoss.sql" # Korrektur-Paket PR C: setzt die Fassung 20261213_001 voraus und wird nach den Weichen-Proben eingespielt
KORR_FILE="$MIGRATIONS_DIR/$KORR_NAME"
SIEGER_NAME="20261228_001_sieger_nach_schiessen.sql" # ersetzt cache_columns auf dem Stand 20261223_001; eigener Beweis: sieger-nach-schiessen-check.sh
MD5_KORR_APPEND="d8ef184b4bddeda19c1bc43b88904784"

# fn_block <Datei> <Funktionsanfang> -- die Funktion woertlich (CREATE OR REPLACE ... bis zur Zeile "$$;").
fn_block() { awk -v pat="$2" 'index($0, pat) == 1 {f = 1} f {print} f && $0 == "$$;" {exit}' "$1"; }

# Rueckweg (Anhang der Freigabe): append_match_events woertlich aus 20261118_009 (letzte Fassung vor dieser Datei). EIN Block,
# Waechter: nur gegen die Fassung dieser Datei (md5 des Funktionstexts). Die Datei im Repo muss dieser Ausgabe gleichen (X).
rueckweg_sql() {
  cat <<SQL
-- supabase/rollbacks/20261204_001_fortsetzen_nach_folgespiel_rollback.sql
-- RUECKWEG zu 20261204_001_fortsetzen_nach_folgespiel.sql: append_match_events wieder woertlich in der Fassung 20261118_009.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO \$rw\$
BEGIN
  IF md5(coalesce((SELECT prosrc FROM pg_proc
                    WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)')), '')) NOT IN ('$MD5_ALT', '$MD5_NEU') THEN
    RAISE EXCEPTION 'Rueckweg 20261204_001: append_match_events nicht in der Fassung 20261204_001 (md5) -- nichts geaendert';
  END IF;
END
\$rw\$;
-- append_match_events woertlich aus 20261118_009_fortsetzen_spaet.sql
SQL
  fn_block "$BASE_FILE" "$APPEND_HEAD"
  echo "COMMIT;"
}
if [[ "$MODE" == "print-rueckweg" ]]; then
  rueckweg_sql
  exit 0
fi

command -v jq >/dev/null 2>&1 || { echo "::error::jq wird benoetigt." >&2; exit 1; }
[[ -f "$TARGET_FILE" ]] || { echo "::error::$TARGET_NAME fehlt." >&2; exit 1; }

source "$REPO_ROOT/scripts/lib/migrations-since-baseline.sh"
bash "$REPO_ROOT/scripts/lib/docker-abbild.sh" "$POSTGRES_IMAGE" || exit 1
NEWER_RAW="$(migrations_newer_than_baseline "$MIGRATIONS_DIR" "$BASELINE_FILE")" || exit 1
BEFORE=()
AFTER=()
SEEN_TARGET=0
while IFS= read -r line; do
  [[ -z "$line" ]] && continue
  if [[ "$(basename "$line")" == "$TARGET_NAME" ]]; then
    SEEN_TARGET=1
  elif [[ "$SEEN_TARGET" -eq 0 ]]; then
    BEFORE+=("$line")
  elif [[ "$(basename "$line")" == "$WEICHEN_NAME" ]]; then
    : # 20261213_001 (Weichen) setzt die Fassung 20261212_001 voraus und wird erst nach allen anderen Proben eingespielt (Kategorie V)
  elif [[ "$(basename "$line")" == "$KORR_NAME" ]]; then
    : # 20261223_001 (Strafstoss bei Korrekturen) setzt die Fassung 20261213_001 voraus und wird erst nach den Weichen-Proben eingespielt
  elif [[ "$(basename "$line")" == "$SIEGER_NAME" ]]; then
    : # 20261228_001 setzt 20261223_001 voraus (Fail-fast)
  elif [[ "$(basename "$line")" == "20261231_001_korrektur_entfallenes_tor.sql" ]]; then
    : # ersetzt public_view.match_events auf der Fassung 20261212_001; hier wird 20261212_001 zurueckgebaut -> scripts/public-payload-check.sh
  else
    AFTER+=("$line")
  fi
done <<< "$NEWER_RAW"
[[ "$SEEN_TARGET" -eq 1 ]] || { echo "::error::$TARGET_NAME nicht in der Liste 'neuer als Baseline'." >&2; exit 1; }

cleanup() {
  [[ -n "$CURRENT_CONTAINER" ]] && docker rm -f "$CURRENT_CONTAINER" >/dev/null 2>&1
  rm -rf "$WORK_DIR"
  return 0
}
trap cleanup EXIT

start_container() {
  CURRENT_CONTAINER="$CONTAINER_PREFIX-$1"
  docker run -d --rm ${DOCKER_PLATFORM:+--platform "$DOCKER_PLATFORM"} --name "$CURRENT_CONTAINER" -e POSTGRES_PASSWORD=postgres "$POSTGRES_IMAGE" >/dev/null
  local ready=0
  for _ in $(seq 1 150); do
    if [[ "$(docker logs "$CURRENT_CONTAINER" 2>&1 | grep -c "database system is ready to accept connections" || true)" -ge 2 ]]; then
      ready=1
      break
    fi
    sleep 1
  done
  if [[ "$ready" -ne 1 ]]; then
    echo "::error::Container wurde nach 150s nicht bereit." >&2
    docker logs "$CURRENT_CONTAINER" 2>&1 | tail -30 >&2
    exit 1
  fi
  for _ in $(seq 1 30); do
    docker exec "$CURRENT_CONTAINER" pg_isready -U postgres >/dev/null 2>&1 && break
    sleep 1
  done
}

psql_stdin() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q; }
psql_value() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q -tA; }
q() { psql_value <<<"$1" 2>&1; }
schema_dump() { docker exec "$CURRENT_CONTAINER" pg_dump -U postgres --schema-only --schema=public --schema=match_engine postgres | grep -vE '^\\(un)?restrict '; }
counts() { python3 "$REPO_ROOT/scripts/db_catalog_counts.py" /dev/stdin <<<"$1"; }
count_of() { python3 -c "import json,sys; print(json.load(sys.stdin)['$2'])" <<<"$1"; }
apply_target() { psql_stdin < "${1:-$TARGET_FILE}"; }

CATS=(P F A G S W X N V)
DEVS=(0 0 0 0 0 0 0 0 0)
OKS=(0 0 0 0 0 0 0 0 0)
FAILED=""
cat_index() {
  local i
  for i in "${!CATS[@]}"; do [[ "${CATS[$i]}" == "$1" ]] && { echo "$i"; return 0; }; done
  echo "::error::Unbekannte Kategorie $1" >&2; exit 2
}
check() { # check <Kategorie> <Name> <erwartet> <erhalten>
  local i
  i="$(cat_index "$1")"
  if [[ "$3" == "$4" ]]; then
    OKS[i]=$((OKS[i] + 1)); echo "OK          [$1] $2"
  else
    DEVS[i]=$((DEVS[i] + 1)); echo "ABWEICHUNG  [$1] $2"; echo "    erwartet: $3"; echo "    erhalten: $4"
    FAILED="$FAILED"$'\n'"[$1] $2"
  fi
}
# Bekannter Befund (wie it.fails): gruen, solange das Soll NICHT erreicht ist; wird das Soll erreicht, faerbt sich die Pruefung rot (dann `check` benutzen).
check_befund() { # check_befund <Kategorie> <Name> <Soll> <erhalten>
  local i
  i="$(cat_index "$1")"
  if [[ "$3" != "$4" ]]; then
    OKS[i]=$((OKS[i] + 1)); echo "OK          [$1] $2 (bekannter Befund, Soll noch nicht erreicht: $4)"
  else
    DEVS[i]=$((DEVS[i] + 1)); echo "ABWEICHUNG  [$1] $2 (Befund behoben? dann in check umwandeln)"
    FAILED="$FAILED"$'\n'"[$1] $2"
  fi
}
total_dev() { local s=0 d; for d in "${DEVS[@]}"; do s=$((s + d)); done; echo "$s"; }
dev_of() { echo "${DEVS[$(cat_index "$1")]}"; }
reset_counts() { DEVS=(0 0 0 0 0 0 0 0 0); OKS=(0 0 0 0 0 0 0 0 0); FAILED=""; }
summary() {
  local i line=""
  for i in "${!CATS[@]}"; do line="$line ${CATS[$i]} ${OKS[$i]}/$((OKS[i] + DEVS[i]))"; done
  echo "Zusammenfassung (OK/gesamt):$line -- Abweichungen: $(total_dev)"
}

uuid_for() {
  local h
  h="$(printf '%s' "fortsetzen-folgespiel-check:$1" | shasum -a 256 | cut -c1-32)"
  echo "${h:0:8}-${h:8:4}-4${h:13:3}-8${h:17:3}-${h:20:12}"
}
U_OLLI="$(uuid_for user:olli)"; U_TOM="$(uuid_for user:tom)"; U_ANNA="$(uuid_for user:anna)"
D_OLLI="$(uuid_for device:olli-tablet)"; D_TOM="$(uuid_for device:tom-handy)"; D_ANNA="$(uuid_for device:anna-handy)"
T_CUP="$(uuid_for tournament:live-cup)"
TN="$(uuid_for team:fc-nord)"; TS="$(uuid_for team:sv-sued)"
T_ZWEI="$(uuid_for tournament:zweites-turnier)"
MONITOR_ID="halle-feld-1"
SHARE_CODE="LIVE11"
E() { uuid_for "event:$1"; }
M() { uuid_for "match:$1"; }

setup_data() {
  psql_stdin <<SQL
CREATE SCHEMA harness;
GRANT USAGE ON SCHEMA harness TO anon, authenticated, service_role;
CREATE FUNCTION harness.call(p_user uuid, p_match uuid, p_events jsonb, p_device uuid) RETURNS jsonb
LANGUAGE plpgsql AS \$fn\$
DECLARE v jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false)::text, true);
  PERFORM set_config('role', 'authenticated', true);
  BEGIN
    v := public.append_match_events(p_match, p_events, 1, p_device);
  EXCEPTION WHEN OTHERS THEN
    v := jsonb_build_object('exception', SQLSTATE, 'message', SQLERRM);
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN v;
END;
\$fn\$;
CREATE FUNCTION harness.list(p_user uuid) RETURNS jsonb LANGUAGE plpgsql AS \$fn\$
DECLARE v jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false)::text, true);
  PERFORM set_config('role', 'authenticated', true);
  v := public.list_match_reviews('$T_CUP');
  PERFORM set_config('role', 'postgres', true);
  RETURN v;
END;
\$fn\$;
-- Monitor-Link wie die App ihn liest (anon, display_tournament) -- Status und Stand eines Spiels
CREATE FUNCTION harness.monitor(p_match uuid) RETURNS text LANGUAGE plpgsql AS \$fn\$
DECLARE v jsonb; m jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('role', 'anon', true);
  v := public.display_tournament('$T_CUP', '$MONITOR_ID', NULL);
  PERFORM set_config('role', 'postgres', true);
  SELECT x INTO m FROM jsonb_array_elements(v -> 'matches') x WHERE x ->> 'id' = p_match::text;
  RETURN coalesce(m ->> 'match_status', m ->> 'status', '-') || '|' || coalesce(m ->> 'score_a', '-') || ':' || coalesce(m ->> 'score_b', '-');
END;
\$fn\$;
-- Zuschauer-Seite wie die App sie liest (anon, public_tournament mit Teilen-Code) -- Status und Stand eines Spiels (@ZM-180)
CREATE FUNCTION harness.viewer(p_match uuid) RETURNS text LANGUAGE plpgsql AS \$fn\$
DECLARE v jsonb; m jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('role', 'anon', true);
  v := public.public_tournament('$SHARE_CODE', NULL);
  PERFORM set_config('role', 'postgres', true);
  SELECT x INTO m FROM jsonb_array_elements(v -> 'matches') x WHERE x ->> 'id' = p_match::text;
  RETURN coalesce(m ->> 'match_status', m ->> 'status', '-') || '|' || coalesce(m ->> 'score_a', '-') || ':' || coalesce(m ->> 'score_b', '-');
END;
\$fn\$;
-- Oeffentliche Ereignisse und Torschuetzen eines Spiels ueber die echte Server-Antwort (@ZM-180 Z. 2): Zuschauer-Seite (public_tournament) oder Monitor (display_tournament, anon).
-- Ergebnis: <Anzahl Tore in der Ereignisliste>|<Summe der Torschuetzen-Tore des Turniers>
CREATE FUNCTION harness.oeffentlich(p_match uuid, p_weg text) RETURNS text LANGUAGE plpgsql AS \$fn\$
DECLARE v jsonb; m jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('role', 'anon', true);
  IF p_weg = 'monitor' THEN v := public.display_tournament('$T_CUP', '$MONITOR_ID', NULL);
  ELSE v := public.public_tournament('$SHARE_CODE', NULL); END IF;
  PERFORM set_config('role', 'postgres', true);
  SELECT x INTO m FROM jsonb_array_elements(v -> 'matches') x WHERE x ->> 'id' = p_match::text;
  RETURN (SELECT count(*) FROM jsonb_array_elements(coalesce(m -> 'events', '[]'::jsonb)) e WHERE e ->> 'type' IN ('GOAL', 'OWN_GOAL'))::text
         || '|' || coalesce((SELECT sum((s ->> 'goals')::int) FROM jsonb_array_elements(coalesce(v -> 'scorers', '[]'::jsonb)) s), 0)::text;
END;
\$fn\$;
-- Feldsteuerung uebernehmen (echter Weg take_field_control, wie „Spielleitung uebernehmen“ der Turnierleitung)
CREATE FUNCTION harness.take(p_user uuid, p_field integer, p_device uuid) RETURNS text LANGUAGE plpgsql AS \$fn\$
DECLARE v jsonb; v_epoch integer;
BEGIN
  SELECT epoch INTO v_epoch FROM public.field_control WHERE tournament_id = '$T_CUP' AND field = p_field;
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false)::text, true);
  PERFORM set_config('role', 'authenticated', true);
  v := public.take_field_control('$T_CUP', p_field, p_device, NULL, coalesce(v_epoch, 0));
  PERFORM set_config('role', 'postgres', true);
  RETURN coalesce(v ->> 'status', '-');
END;
\$fn\$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA harness TO anon, authenticated, service_role;

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, 'x', now(),
       '{"provider":"email","providers":["email"]}', '{}', now(), now()
FROM (VALUES ('$U_OLLI'::uuid, 'olli@fs.test'), ('$U_TOM'::uuid, 'tom@fs.test'), ('$U_ANNA'::uuid, 'anna@fs.test')) AS u(id, email);
INSERT INTO public.profiles (id, display_name, email) VALUES ('$U_OLLI', 'Olli', 'olli@fs.test'), ('$U_TOM', 'Tom', 'tom@fs.test'), ('$U_ANNA', 'Anna', 'anna@fs.test')
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name, email = EXCLUDED.email;
INSERT INTO public.tournaments (id, owner_id, title, date, number_of_teams, group_phase_duration, is_public, share_code, config)
VALUES ('$T_CUP', '$U_OLLI', 'Live-Cup', '2026-11-28', 2, 10, true, '$SHARE_CODE', '{"publishedAt": "2026-10-01T00:00:00.000Z", "monitors": [{"id": "$MONITOR_ID", "name": "Halle"}]}'::jsonb);
INSERT INTO public.tournament_collaborators (tournament_id, user_id, role, accepted_at, label)
VALUES ('$T_CUP', '$U_TOM', 'collaborator', now(), 'Tom'), ('$T_CUP', '$U_ANNA', 'collaborator', now(), 'Anna');
INSERT INTO public.teams (id, tournament_id, name) VALUES ('$TN', '$T_CUP', 'FC Nord'), ('$TS', '$T_CUP', 'SV Süd');
SQL
}

# Spiel <name> auf eigenem Feld <n> (Spielnummer 11 wie im Gherkin; je Fall ein eigenes Spiel).
add_match() { # add_match <name> <feld> [Spielnummer, Vorgabe 11]
  q "INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, scheduled_start, group_letter)
     VALUES ('$(M "$1")', '$T_CUP', 1, $2, '$TN', '$TS', ${3:-11}, '14:00', 'A');" >/dev/null
}
# Folgespiel desselben Felds anpfeifen (Spielnummer 12): Tom pfeift an, das Spiel laeuft.
start_next() { # start_next <name> <feld> [Spielnummer, Vorgabe 12]
  add_match "$1" "$2" "${3:-12}"
  send "$U_TOM" "$D_TOM" "$(M "$1")" "$(evj MATCH_START "$(E "$1-start")" "$(now_ms)" null)"
}
now_ms() { q "SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint;"; }
# Ereignis als JSON (ohne verschachtelte Anfuehrungszeichen -- bash 3.2 zerlegt sie in $(...) als Klammer-Erweiterung).
evj() { # evj <Typ> <ID> <at> <clockMs|null> [teamId] [targetId] [section|null]
  jq -cn --arg type "$1" --arg id "$2" --argjson at "$3" --argjson clock "$4" --arg team "${5:-}" --arg target "${6:-}" \
    --argjson section "${7:-1}" \
    '{id: $id, type: $type, at: $at, section: $section, clockMs: $clock, teamId: (if $team == "" then null else $team end),
      targetId: (if $target == "" then null else $target end), payload: {}}'
}
# evp <Typ> <ID> <at> <clockMs|null> <Payload-JSON> -- Ereignis mit Nutzlast (Direkteintrag, Wertung)
evp() {
  evj "$1" "$2" "$3" "$4" | jq -c --argjson p "$5" '.payload = $p'
}
send() { # send <Nutzer> <Geraet> <Spiel> <Ereignis-JSON>...
  local user="$1" dev="$2" match="$3" events
  shift 3
  events="$(printf '%s\n' "$@" | jq -cs '.')"
  q "SELECT harness.call('$user'::uuid, '$match'::uuid, \$J\$$events\$J\$::jsonb, '$dev'::uuid);"
}
results() { jq -r '[.results[]? | .status + (if .code then ":" + .code else "" end) + (if .detail.reason then ":" + .detail.reason else "" end)] | join(",")' <<<"$1" 2>/dev/null || echo "keine-json:$1"; }
state_of() { jq -r --arg a "$TN" --arg b "$TS" '(.state.status // "-") + "|" + ((.state.effectiveScores[$a] // "-") | tostring) + ":" + ((.state.effectiveScores[$b] // "-") | tostring)' <<<"$1" 2>/dev/null || echo "keine-json"; }
row() { q "SELECT coalesce(score_a::text, '-') || ':' || coalesce(score_b::text, '-') || '|' || coalesce(match_status, '-') FROM public.matches WHERE id = '$1';"; }
reviews_of() { # Klaerungseintraege eines Spiels: Grund:Typ:why
  q "SELECT coalesce(string_agg(r.reason || ':' || e.type || ':' || coalesce(r.detail ->> 'why', '-'), ',' ORDER BY r.created_at), '')
       FROM public.match_reviews r JOIN public.match_events e ON e.id = r.event_id
      WHERE r.match_id = '$1' AND r.kind = 'review';"
}
list_for() { # Klaerungsliste der Turnierleitung (list_match_reviews) fuer ein Ereignis: kind:reason:Typ:Autor:Entscheidung
  jq -r --arg ev "$2" '[.[]? | select(.eventId == $ev) | .kind + ":" + .reason + ":" + .entry.type + ":" + (.author // "-") + ":" + (if .decision then .decision.type else "offen" end)] | join(",")' \
    <<<"$(q "SELECT harness.list('$1'::uuid);")" 2>/dev/null
}

# Spiel 11: Tom pfeift an, 2:1, das Spiel endet von selbst (Ablauf, Spielzeit 10:00) -- Geraetezeit des Abpfiffs <sek>
# Sekunden in der Vergangenheit; danach wird das Eintreffen des Abpfiffs (recorded_at) um <sek> Sekunden zurueckgestellt.
# Mit "hand" endet es von Hand bei 3:00 (kein Ende durch Ablauf). Gibt die Geraetezeit des Abpfiffs aus.
end_match() { # end_match <name> <feld> <sek> [hand]
  local name="$1" now end_at start_at clock=600000 out
  add_match "$name" "$2"
  now="$(now_ms)"
  end_at=$(( now - $3 * 1000 ))
  start_at=$(( end_at - 600000 ))
  [[ "${4:-}" == "hand" ]] && { clock=180000; start_at=$(( end_at - 180000 )); }
  out="$(send "$U_TOM" "$D_TOM" "$(M "$name")" \
    "$(evj MATCH_START "$(E "$name-start")" "$start_at" null)" \
    "$(evj GOAL "$(E "$name-tor1")" "$(( start_at + 60000 ))" 60000 "$TN")" \
    "$(evj GOAL "$(E "$name-tor2")" "$(( start_at + 90000 ))" 90000 "$TS")" \
    "$(evj GOAL "$(E "$name-tor3")" "$(( start_at + 120000 ))" 120000 "$TN")" \
    "$(evj MATCH_END "$(E "$name-ende")" "$end_at" "$clock")")"
  if [[ "$(results "$out")" != "accepted,accepted,accepted,accepted,accepted" ]]; then
    echo "::error::Vorbereitung $name: $(results "$out") $out" >&2
  fi
  psql_stdin <<<"BEGIN; ALTER TABLE public.match_events DISABLE TRIGGER match_events_guard_engine_rows;
UPDATE public.match_events SET recorded_at = clock_timestamp() - interval '$3 seconds' WHERE id = '$(E "$name-ende")';
ALTER TABLE public.match_events ENABLE TRIGGER match_events_guard_engine_rows; COMMIT;"
  echo "$end_at"
}
# „Spiel fortsetzen“ (REOPEN) mit Geraetezeit <Abpfiff + 20 s>, Restzeit 0:40 (Spielzeit 9:20).
reopen() { # reopen <Nutzer> <Geraet> <name> <Abpfiff-Geraetezeit> [ID-Zusatz]
  send "$1" "$2" "$(M "$3")" "$(evj REOPEN "$(E "$3-fortsetzen${5:-}")" "$(( $4 + 20000 ))" 560000)"
}

# z3_checks <Fall> <Spiel> <Folgespiel> <Anzeigename> <Antwort> <Zusatz> -- Soll Tabelle 4.1 des Plans (Niveau A8): Antwort und Stand,
# Spielzeile + Monitor + Zuschauer-Seite + Folgespiel, Klaerungsliste der Turnierleitung, Grund und Zusatz.
z3_checks() {
  local fall="$1" m="$2" f="$3" nm="$4" out="$5" why="$6"
  check A "$fall Antwort und Server-Stand: review AFTER_END, Spiel bleibt beendet 2:1" "review:AFTER_END|finished|2:1" "$(results "$out")|$(state_of "$out")"
  check A "$fall Spielzeile, Monitor und Zuschauer-Seite zeigen weiter „beendet“ 2:1; das Folgespiel laeuft" \
    "2:1|finished|finished|2:1|finished|2:1|running" \
    "$(row "$(M "$m")")|$(q "SELECT harness.monitor('$(M "$m")');")|$(q "SELECT harness.viewer('$(M "$m")');")|$(q "SELECT match_status FROM public.matches WHERE id = '$(M "$f")';")"
  check A "$fall die Turnierleitung findet das Fortsetzen von $nm in der Klaerungsliste, offen" "review:AFTER_END:REOPEN:$nm:offen" \
    "$(list_for "$U_OLLI" "$(E "$m-fortsetzen")")"
  check A "$fall Grund und Zusatz des Klaerungseintrags" "AFTER_END:REOPEN:$why" "$(reviews_of "$(M "$m")")"
}

# ---------------------------------------------------------------------------------------------------------
# F: Fail-fast (Block 0 der Datei unter Test, zurueckgerollt)
# ---------------------------------------------------------------------------------------------------------
run_failfast() { # run_failfast <Datei> -- der Pruefblock am Anfang der Datei (erstes DO $$ ... $$;), zurueckgerollt
  local file="$1" ff
  ff="$(awk '/^DO \$\$/{f=1} f{print} f && /^\$\$;/{exit}' "$file")"
  check F "F1 fremde Fassung von append_match_events (ein Leerzeichen anders als 20261118_009) -> Abbruch 'unbekannte Fassung'" "1" \
    "$(q "BEGIN; $(fn_block "$BASE_FILE" "$APPEND_HEAD" | sed 's/^  v_now := clock_timestamp();/  v_now :=  clock_timestamp();/')
$ff
ROLLBACK;" | grep -c 'append_match_events hat eine unbekannte Fassung')"
  check F "F2 ohne match_engine.review_store (20261117_005 fehlt) -> Abbruch 'Voraussetzungen fehlen'" "1" \
    "$(q "BEGIN; DROP FUNCTION match_engine.review_store(public.matches, jsonb, uuid, uuid, text, jsonb, bigint) CASCADE;
$ff
ROLLBACK;" | grep -c 'Voraussetzungen fehlen')"
  check F "F3 aeltere Fassung 20261117_005 (vor 20261118_009) -> Abbruch 'unbekannte Fassung', nichts geaendert" "1" \
    "$(q "BEGIN; $(fn_block "$MIGRATIONS_DIR/20261117_005_klaerungsliste.sql" "$APPEND_HEAD")
$ff
ROLLBACK;" | grep -c 'append_match_events hat eine unbekannte Fassung')"
}

# ---------------------------------------------------------------------------------------------------------
# P, A, G: Proben (Erwartungen aus dem Gherkin, nie aus dem Code abgelesen)
# ---------------------------------------------------------------------------------------------------------
run_probes() {
  local end out e take

  # --- P @SL-147 Z. 1: 20 s nach dem Abpfiff gewaehlt, nach 1 Minute angekommen -> Spiel 11 laeuft weiter --------------
  end="$(end_match p1 1 60)"
  out="$(reopen "$U_TOM" "$D_TOM" p1 "$end")"
  check P "P1 @SL-147 Z. 1 / @ZM-180 Z. 2 Ankunft nach 1 Minute: Fortsetzen angenommen, Server-Antwort „laeuft“ 2:1" "accepted|running|2:1" \
    "$(results "$out")|$(state_of "$out")"
  check P "P1 Spielzeile laeuft, Stand 2:1; Monitor (display_tournament) zeigt das Spiel wieder laufend" "2:1|running|running|2:1" \
    "$(row "$(M p1)")|$(q "SELECT harness.monitor('$(M p1)');")"
  check P "P1 Zuschauer-Seite (public_tournament, anon) zeigt das Spiel wieder laufend 2:1" "running|2:1" "$(q "SELECT harness.viewer('$(M p1)');")"
  check P "P1 kein Klaerungseintrag" "" "$(reviews_of "$(M p1)")"

  # --- A @SL-147 Z. 2 + @ZM-180: ohne Netz, nach 5 Minuten angekommen -> bleibt beendet, Klaerungsliste -------------------
  end="$(end_match a1 2 300)"
  out="$(reopen "$U_TOM" "$D_TOM" a1 "$end")"
  check A "A1 @SL-147 Z. 2 Ankunft nach 5 Minuten: Antwort review AFTER_END, Server-Stand bleibt „beendet“ 2:1" "review:AFTER_END|finished|2:1" \
    "$(results "$out")|$(state_of "$out")"
  check A "A1 @ZM-180 Spielzeile bleibt beendet 2:1; Monitor (display_tournament, anon) zeigt weiter „beendet“ 2:1" "2:1|finished|finished|2:1" \
    "$(row "$(M a1)")|$(q "SELECT harness.monitor('$(M a1)');")"
  check A "A1 @ZM-180 Zuschauer-Seite (public_tournament, anon) zeigt weiter „beendet“ 2:1" "finished|2:1" "$(q "SELECT harness.viewer('$(M a1)');")"
  check A "A1 das Fortsetzen liegt zur Klaerung (AFTER_END, REOPEN, CONTINUE_LATE), zaehlt nicht (review_state pending)" "AFTER_END:REOPEN:CONTINUE_LATE|pending" \
    "$(reviews_of "$(M a1)")|$(q "SELECT coalesce(review_state, 'NULL') FROM public.match_events WHERE id = '$(E a1-fortsetzen)';")"
  check A "A1 @SL-147 Z. 2 die Turnierleitung (Olli) findet das Fortsetzen von Tom in der Klaerungsliste, offen" "review:AFTER_END:REOPEN:Tom:offen" \
    "$(list_for "$U_OLLI" "$(E a1-fortsetzen)")"
  check A "A1 Abstand Abpfiff -> Ankunft steht im Eintrag (arrivedAfterMs ueber 2 Minuten, unter 6 Minuten)" "t" \
    "$(q "SELECT (detail ->> 'arrivedAfterMs')::bigint BETWEEN 120001 AND 360000 FROM public.match_reviews WHERE event_id = '$(E a1-fortsetzen)';")"
  out="$(reopen "$U_TOM" "$D_TOM" a1 "$end")"
  check A "A2 Toms Geraet sendet das Fortsetzen erneut (Warteschlange): wieder review AFTER_END, Spiel bleibt beendet, kein zweiter Eintrag" \
    "review:AFTER_END|finished|1" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(q "SELECT count(*) FROM public.match_reviews WHERE match_id = '$(M a1)';")"
  check A "A2 @ZM-180 nach der Wiederholung: Monitor und Zuschauer-Seite weiter „beendet“ 2:1" "finished|2:1|finished|2:1" \
    "$(q "SELECT harness.monitor('$(M a1)');")|$(q "SELECT harness.viewer('$(M a1)');")"
  out="$(send "$U_TOM" "$D_TOM" "$(M a1)" \
    "$(evj REOPEN "$(E a1-fortsetzen-b)" "$(( end + 25000 ))" 560000)" \
    "$(evj GOAL "$(E a1-tor-danach)" "$(( end + 40000 ))" 575000 "$TS")")"
  check A "A3 Fortsetzen und danach ein Tor im selben Aufruf (5 Minuten zu spaet): beides zur Klaerung, Stand bleibt 2:1 beendet" \
    "review:AFTER_END,review:AFTER_END|2:1|finished" "$(results "$out")|$(row "$(M a1)")"
  check A "A3 @ZM-180 danach: Monitor und Zuschauer-Seite weiter „beendet“ 2:1 (das Tor zaehlt nicht)" "finished|2:1|finished|2:1" \
    "$(q "SELECT harness.monitor('$(M a1)');")|$(q "SELECT harness.viewer('$(M a1)');")"
  out="$(send "$U_OLLI" "$D_OLLI" "$(M a1)" "$(evj REVIEW_DISCARD "$(E a1-verwerfen)" "$(now_ms)" null "" "$(E a1-fortsetzen)" null)")"
  check A "A4 Olli verwirft den Eintrag: angenommen, Spiel bleibt beendet 2:1" "accepted|2:1|finished" "$(results "$out")|$(row "$(M a1)")"
  take="$(q "SELECT harness.take('$U_OLLI', 2, '$D_OLLI');")"
  out="$(send "$U_OLLI" "$D_OLLI" "$(M a1)" "$(evj REOPEN "$(E a1-olli-oeffnet)" "$(now_ms)" 560000)")"
  check A "A5 @FU-071 wieder oeffnen kann Spiel 11 die Turnierleitung (uebernimmt das Feld, oeffnet): angenommen, Spiel laeuft" "taken|accepted|running" \
    "$take|$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
  end="$(end_match a6 3 123)"
  out="$(reopen "$U_TOM" "$D_TOM" a6 "$end")"
  check A "A6 Grenze: Ankunft 2:03 nach dem Abpfiff -> review AFTER_END, bleibt beendet" "review:AFTER_END|finished" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
  end="$(end_match a7 4 714)"
  out="$(reopen "$U_TOM" "$D_TOM" a7 "$end")"
  check A "A7 Grenze: Ankunft 11:54 (noch im Nachsende-Spielraum) -> review AFTER_END, bleibt beendet" "review:AFTER_END|finished" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"

  # --- G Gegenbeispiele ---------------------------------------------------------------------------------------------
  end="$(end_match g1 5 900)"
  out="$(reopen "$U_TOM" "$D_TOM" g1 "$end")"
  check G "G1 @SL-147 Z. 3 Geraetezeit zurueckgestellt, Ankunft nach 15 Minuten: abgelehnt (CONTINUE_WINDOW_EXPIRED), bleibt beendet 2:1" \
    "rejected:FORBIDDEN_ACTOR:CONTINUE_WINDOW_EXPIRED|finished|2:1|2:1|finished" "$(results "$out")|$(state_of "$out")|$(row "$(M g1)")"
  check G "G1 kein Klaerungseintrag bei der Ablehnung" "" "$(reviews_of "$(M g1)")"
  end="$(end_match g2 6 117)"
  out="$(reopen "$U_TOM" "$D_TOM" g2 "$end")"
  check G "G2 @ZM-180 Z. 2 Grenze: Ankunft 1:57 nach dem Abpfiff -> angenommen, laeuft weiter" "accepted|running" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
  end="$(end_match g3 7 726)"
  out="$(reopen "$U_TOM" "$D_TOM" g3 "$end")"
  check G "G3 Grenze: Ankunft 12:06 -> abgelehnt, kein Klaerungseintrag" "rejected:FORBIDDEN_ACTOR:CONTINUE_WINDOW_EXPIRED|" \
    "$(results "$out")|$(reviews_of "$(M g3)")"
  end="$(end_match g4 8 300)"
  take="$(q "SELECT harness.take('$U_OLLI', 8, '$D_OLLI');")"
  out="$(reopen "$U_OLLI" "$D_OLLI" g4 "$end")"
  check G "G4 @FU-071 Turnierleitung (uebernimmt das Feld) oeffnet 5 Minuten nach dem Abpfiff: angenommen, laeuft, keine Klaerung" "taken|accepted|running|" \
    "$take|$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g4)")"
  end="$(end_match g5 9 300 hand)"
  out="$(reopen "$U_TOM" "$D_TOM" g5 "$end")"
  check G "G5 @SL-146 Abpfiff von Hand bei 3:00, Fortsetzen nach 5 Minuten: abgelehnt NOT_ENDED_BY_CLOCK, keine Klaerung" \
    "rejected:FORBIDDEN_ACTOR:NOT_ENDED_BY_CLOCK|finished|" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g5)")"
  e="$(end_match g6 10 300)"
  out="$(send "$U_TOM" "$D_TOM" "$(M g6)" "$(evj REOPEN "$(E g6-fortsetzen)" "$(( e + 150000 ))" 560000)")"
  check G "G6 @SL-075 Fortsetzen 2:30 nach dem Abpfiff gewaehlt (Geraetefrist vorbei), Ankunft nach 5 Minuten: abgelehnt, keine Klaerung" \
    "rejected:FORBIDDEN_ACTOR:CONTINUE_WINDOW_EXPIRED|" "$(results "$out")|$(reviews_of "$(M g6)")"

  # --- Zeile 3 von @ZM-180 / @SL-258 / @SL-146 Z. 2: Fortsetzen kommt an, nachdem auf demselben Feld ein anderes Spiel angepfiffen wurde ---
  # Alle Faelle HART (A8, Z3-L, Z3-H2: gleiches Niveau, Soll Tabelle 4.1 des Plans). Zusatz: Vorrang CONTINUE_LATE bei Ankunft ueber 120 s.
  # A8: Helfer, Ankunft nach 5 Minuten, das Folgespiel desselben Felds laeuft.
  end="$(end_match z3h 12 300)"
  start_next z3h-folge 12 >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" z3h "$end")"
  z3_checks "A8 [Server] @SL-258-Zusatz @ZM-180 Z. 3 (Helfer, Ankunft 5 Minuten, Folgespiel laeuft)" z3h z3h-folge Tom "$out" CONTINUE_LATE
  # Z3-L: Turnierleitung (Olli, hat das Feld uebernommen), Folgespiel laeuft, keine Frist fuer die Leitung (@SL-258 B4, @SL-075 Z. 1).
  end="$(end_match z3l 13 300)"
  start_next z3l-folge 13 >/dev/null
  take="$(q "SELECT harness.take('$U_OLLI', 13, '$D_OLLI');")"
  out="$(reopen "$U_OLLI" "$D_OLLI" z3l "$end")"
  check A "Z4 [Server] @SL-258 Zeile 4 Feldsteuerung fuer die Turnierleitung uebernommen" "taken" "$take"
  z3_checks "Z4 [Server] @SL-258 Zeile 4 (Z3-L: Spiel 12 laeuft, die Turnierleitung; @SL-075 Z. 1)" z3l z3l-folge Olli "$out" FOLLOW_MATCH_STARTED
  # Z3-H2: Helfer, das Fortsetzen kommt schon 60 Sekunden nach dem Abpfiff an (innerhalb der 120 s), Folgespiel laeuft (@SL-258 B1, @SL-146 Z. 2).
  end="$(end_match z3h2 14 60)"
  start_next z3h2-folge 14 >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" z3h2 "$end")"
  z3_checks "Z3-H2 [Server] @SL-258-Zusatz (Verweis @SL-263 Zeile 3: Spiel 12 laeuft; Helfer, Ankunft 60 s; @SL-146 Z. 2)" z3h2 z3h2-folge Tom "$out" FOLLOW_MATCH_STARTED

  # --- G7 bis G24: Grenzen der Folgespiel-Regel (Plan 6.1) ------------------------------------------------------------------------
  # G7 @AP-015 / @SL-258: das Folgespiel laeuft auf einem ANDEREN Feld -> das Fortsetzen wird angewendet (Helfer und Turnierleitung).
  end="$(end_match g7 21 60)"; start_next g7-folge 22 >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" g7 "$end")"
  check G "G7 @AP-015 Folgespiel auf anderem Feld (Helfer): angenommen, Spiel laeuft, keine Klaerung" "accepted|running|" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g7)")"
  end="$(end_match g7l 23 300)"; start_next g7l-folge 24 >/dev/null
  take="$(q "SELECT harness.take('$U_OLLI', 23, '$D_OLLI');")"
  out="$(reopen "$U_OLLI" "$D_OLLI" g7l "$end")"
  check G "G7L @AP-015 Folgespiel auf anderem Feld (Turnierleitung): angenommen, Spiel laeuft, keine Klaerung" "taken|accepted|running|" \
    "$take|$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g7l)")"
  # G8 @FU-133 Z. 1 / @SL-075 Z. 1: das Folgespiel ist nur angesetzt, nicht angepfiffen -> Helfer (60 s) und Turnierleitung duerfen oeffnen.
  end="$(end_match g8 25 60)"; add_match g8-folge 25 12
  out="$(reopen "$U_TOM" "$D_TOM" g8 "$end")"
  check G "G8 @FU-133 Z. 1 Folgespiel nur angesetzt (Helfer, Ankunft 60 s): angenommen, Spiel laeuft, keine Klaerung" "accepted|running|" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g8)")"
  end="$(end_match g8l 26 300)"; add_match g8l-folge 26 12
  take="$(q "SELECT harness.take('$U_OLLI', 26, '$D_OLLI');")"
  out="$(reopen "$U_OLLI" "$D_OLLI" g8l "$end")"
  check G "G8L @FU-133 Z. 1 / @SL-075 Folgespiel nur angesetzt (Turnierleitung, 5 Minuten): angenommen, Spiel laeuft, keine Klaerung" "taken|accepted|running|" \
    "$take|$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g8l)")"
  # G9 / G10: ein spaeter angesetztes Spiel desselben Felds wurde nur per Nichtantritt gewertet (G9) bzw. direkt eingetragen (G10): kein Anpfiff -> sperrt nicht.
  end="$(end_match g9 27 60)"; add_match g9-spaeter 27 12
  out="$(send "$U_OLLI" "$D_OLLI" "$(M g9-spaeter)" "$(evp RESULT_ENTRY "$(E g9-wertung)" "$(now_ms)" null "$(jq -cn --arg a "$TN" --arg b "$TS" '{scores: {($a): 0, ($b): 2}, forfeit: {absent: "A"}}')")")"
  check G "G9 spaeteres Spiel per Nichtantritt gewertet: Wertung angenommen, beendet, ohne actual_start" "accepted|finished|t" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(q "SELECT actual_start IS NULL FROM public.matches WHERE id = '$(M g9-spaeter)';")"
  out="$(reopen "$U_TOM" "$D_TOM" g9 "$end")"
  check G "G9 @ZM-180 Fortsetzen von Spiel 11 angenommen (die Wertung sperrt nicht), keine Klaerung" "accepted|running|" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g9)")"
  end="$(end_match g10 28 60)"; add_match g10-spaeter 28 12
  out="$(send "$U_OLLI" "$D_OLLI" "$(M g10-spaeter)" "$(evp RESULT_ENTRY "$(E g10-direkt)" "$(now_ms)" null "$(jq -cn --arg a "$TN" --arg b "$TS" '{scores: {($a): 3, ($b): 1}}')")")"
  check G "G10 spaeteres Spiel direkt eingetragen (ohne Anpfiff): Eintrag angenommen, beendet, ohne actual_start" "accepted|finished|t" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(q "SELECT actual_start IS NULL FROM public.matches WHERE id = '$(M g10-spaeter)';")"
  out="$(reopen "$U_TOM" "$D_TOM" g10 "$end")"
  check G "G10 @ZM-180 Fortsetzen von Spiel 11 angenommen (der Direkteintrag sperrt nicht), keine Klaerung" "accepted|running|" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g10)")"
  # G11: ein FRUEHER angepfiffenes, beendetes Spiel desselben Felds sperrt nicht.
  end_match g11-frueher 29 300 >/dev/null
  end="$(end_match g11 29 60)"
  out="$(reopen "$U_TOM" "$D_TOM" g11 "$end")"
  check G "G11 frueher angepfiffenes, beendetes Spiel desselben Felds: Fortsetzen angenommen, keine Klaerung" "accepted|running|" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g11)")"
  # G12 @SL-258 B3 / B5 / @ZM-180 Z. 3 (F3): das Folgespiel ist nach diesem Spiel angepfiffen UND schon beendet -> Klaerung, Spiel bleibt beendet.
  # (Toms Geraet und ein Helfer-Geraet sind fuer den Server dieselbe Akteursklasse 'helper'; ein zweites Helfer-Geraet ist hier nicht gebaut.)
  end="$(end_match g12 31 60)"
  end_match g12-folge 31 20 >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" g12 "$end")"
  check G "G12 [Server] @SL-258 Zeile 3 (Verweis @SL-263 Zeile 4) Folgespiel angepfiffen und schon beendet: review AFTER_END, Spiel bleibt beendet 2:1" "review:AFTER_END|finished|2:1" \
    "$(results "$out")|$(state_of "$out")"
  check G "G12 [Server] @SL-258 Zeile 3 @ZM-180 Spielzeile, Monitor, Zuschauer-Seite beendet 2:1; das Folgespiel ist beendet" "2:1|finished|finished|2:1|finished|2:1|finished" \
    "$(row "$(M g12)")|$(q "SELECT harness.monitor('$(M g12)');")|$(q "SELECT harness.viewer('$(M g12)');")|$(q "SELECT match_status FROM public.matches WHERE id = '$(M g12-folge)';")"
  check G "G12 [Server] @SL-258 Zeile 3 Grund und Zusatz AFTER_END:REOPEN:FOLLOW_MATCH_STARTED; Klaerungsliste der Turnierleitung offen" "AFTER_END:REOPEN:FOLLOW_MATCH_STARTED|review:AFTER_END:REOPEN:Tom:offen" \
    "$(reviews_of "$(M g12)")|$(list_for "$U_OLLI" "$(E g12-fortsetzen)")"
  # G13: „Wertung zuruecknehmen“ bei laufendem Folgespiel bleibt unberuehrt (Spiel wird wieder 'scheduled', startet nicht).
  add_match g13 32 11
  send "$U_OLLI" "$D_OLLI" "$(M g13)" "$(evp RESULT_ENTRY "$(E g13-wertung)" "$(now_ms)" null "$(jq -cn --arg a "$TN" --arg b "$TS" '{scores: {($a): 0, ($b): 2}, forfeit: {absent: "A"}}')")" >/dev/null
  start_next g13-folge 32 >/dev/null
  out="$(send "$U_OLLI" "$D_OLLI" "$(M g13)" "$(evj REOPEN "$(E g13-zurueck)" "$(now_ms)" null)")"
  check G "G13 Wertung zuruecknehmen bei laufendem Folgespiel: angenommen, Spiel wird wieder angesetzt, keine Klaerung" "accepted|scheduled|" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g13)")"
  # G14: dieselbe Meldung wiederholt (Warteschlange) -> bleibt „review“, keine zweite Zeile.
  end="$(end_match g14 33 60)"; start_next g14-folge 33 >/dev/null
  reopen "$U_TOM" "$D_TOM" g14 "$end" >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" g14 "$end")"
  check G "G14 dieselbe Meldung wiederholt: wieder review AFTER_END, Spiel bleibt beendet, genau eine Zeile in der Klaerung" "review:AFTER_END|finished|1" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(q "SELECT count(*) FROM public.match_reviews WHERE match_id = '$(M g14)';")"
  # G15: der Anpfiff des Folgespiels wird zurueckgenommen (actual_start wieder leer) -> das Fortsetzen wird angewendet.
  end="$(end_match g15 34 60)"; start_next g15-folge 34 >/dev/null
  out="$(send "$U_TOM" "$D_TOM" "$(M g15-folge)" "$(evj RETRACT "$(E g15-zurueck)" "$(now_ms)" null "" "$(E g15-folge-start)")")"
  check G "G15 Anpfiff des Folgespiels zurueckgenommen: angenommen, Folgespiel wieder angesetzt ohne actual_start" "accepted|scheduled|t" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(q "SELECT actual_start IS NULL FROM public.matches WHERE id = '$(M g15-folge)';")"
  out="$(reopen "$U_TOM" "$D_TOM" g15 "$end")"
  check G "G15 danach Fortsetzen angenommen, Spiel laeuft, keine Klaerung" "accepted|running|" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g15)")"
  # G16: ein Spiel mit KLEINERER Nummer wird nach diesem angepfiffen (ausser der Reihe) -> sperrt (es zaehlt der Anpfiff, nicht die Nummer).
  end="$(end_match g16 35 60)"; start_next g16-folge 35 9 >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" g16 "$end")"
  check G "G16 [Server] @SL-258-Zusatz (@SL-074) Spiel mit kleinerer Nummer nach diesem angepfiffen: review AFTER_END, Spiel bleibt beendet" "review:AFTER_END|finished|AFTER_END:REOPEN:FOLLOW_MATCH_STARTED" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g16)")"
  # G17 @AE-059 (Gegenstueck Server): ein ausgefallenes Spiel desselben Felds zaehlt nicht. a) ausgefallen ohne Anpfiff; b) ausgefallen MIT spaeterem
  # actual_start (im Wegwerf-Container gebaut: ein echter Weg, ein angepfiffenes Spiel auf 'skipped' zu setzen, existiert nicht).
  end="$(end_match g17a 36 60)"; add_match g17a-ausgefallen 36 12
  send "$U_OLLI" "$D_OLLI" "$(M g17a-ausgefallen)" "$(evj SKIP "$(E g17a-skip)" "$(now_ms)" null)" >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" g17a "$end")"
  check G "G17a @AE-059 ausgefallenes Spiel desselben Felds (ohne Anpfiff): Fortsetzen angenommen, keine Klaerung" "skipped|accepted|running|" \
    "$(row "$(M g17a-ausgefallen)" | cut -d'|' -f2)|$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g17a)")"
  end="$(end_match g17b 37 60)"; start_next g17b-folge 37 >/dev/null
  q "SET session_replication_role = replica; UPDATE public.matches SET match_status = 'skipped' WHERE id = '$(M g17b-folge)'; SET session_replication_role = origin;" >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" g17b "$end")"
  check G "G17b @AE-059 ausgefallenes Spiel mit spaeterem actual_start (gebaut): Fortsetzen angenommen, keine Klaerung" "accepted|running|" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g17b)")"
  # G18 = Variante Ende durch Ablauf zu @SL-263 Zeile 2, ohne Zeilenkennung (Hauptfall: N12 mit Abpfiff von Hand) (Regel D, 06.12.2026; vorher: sperrte): ein FRUEHER angepfiffenes Spiel desselben Felds, dessen Abpfiff vergessen wurde
  # (laeuft noch), sperrt das Fortsetzen NICHT. Person laut Record: Olli (Turnierleitung, hat das Feld uebernommen); Spiel 11 endet durch Ablauf
  # (das Hand-Abpfiff-Gegenstueck ist N11/N12 unten, nach der Migration 20261210_001; vor ihr lehnt der Server es ab).
  start_next g18-haengt 38 9 >/dev/null
  end="$(end_match g18 38 40)"
  take="$(q "SELECT harness.take('$U_OLLI', 38, '$D_OLLI');")"
  out="$(reopen "$U_OLLI" "$D_OLLI" g18 "$end")"
  check G "G18 [Server] Variante Ende durch Ablauf (Hauptfall N12, ohne Zeilenkennung) frueher angepfiffenes Spiel 9 laeuft noch (Abpfiff vergessen), Olli: Fortsetzen angenommen, Spiel 11 laeuft, Spiel 9 unveraendert, keine Klaerung" \
    "taken|accepted|running|running|" \
    "$take|$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(q "SELECT match_status FROM public.matches WHERE id = '$(M g18-haengt)';")|$(reviews_of "$(M g18)")"
  # G19 = REGRESSIONSSCHUTZ, kein Beweis der neuen Regel: ein REOPEN mit aelterer Steuer-Epoche wird von match_engine.review_route
  # (20261117_005) VOR der Rechenfunktion zur Klaerung gelegt (REOPEN ist kein Aufzeichnungstyp -> review, CONTROL_LOST,
  # why STATUS_EVENT, nie auto). Der neue Zweig 20261204_001 wird auf diesem Weg gar nicht durchlaufen; der Fall waere auch OHNE die
  # Migration gruen und faerbt keine Mutation der Gegenprobe. Er haelt nur fest: der Uebernahme-Weg bleibt beendet (@ZM-180 Z. 3).
  # G19: Uebernahme-Weg: Tom tippt das Fortsetzen mit Steuer-Epoche 1, Olli uebernimmt das Feld und pfeift das Folgespiel an, danach kommt Toms Meldung an.
  # Erwartung aus dem Gherkin: Spiel bleibt beendet, die Meldung liegt zur Klaerung. Der genaue Grund (CONTROL_LOST oder AFTER_END) wird nur angezeigt.
  end="$(end_match g19 39 60)"
  take="$(q "SELECT harness.take('$U_OLLI', 39, '$D_OLLI');")"
  add_match g19-folge 39 12
  send "$U_OLLI" "$D_OLLI" "$(M g19-folge)" "$(evj MATCH_START "$(E g19-folge-start)" "$(now_ms)" null)" >/dev/null
  out="$(send "$U_TOM" "$D_TOM" "$(M g19)" "$(evj REOPEN "$(E g19-fortsetzen)" "$(( end + 20000 ))" 560000 | jq -c '.controlEpoch = 1')")"
  check G "G19 Regressionsschutz (laeuft ueber CONTROL_LOST, nicht ueber den neuen Zweig) @ZM-180 Z. 3 Uebernahme-Weg: Meldung kommt nach dem Anpfiff durch die Leitung an: Stand bleibt beendet, Folgespiel laeuft, kein Hinweis (notice)" "taken|review|finished|running|0" \
    "$take|$(results "$out" | cut -d: -f1)|$(state_of "$out" | cut -d'|' -f1)|$(q "SELECT match_status FROM public.matches WHERE id = '$(M g19-folge)';")|$(q "SELECT count(*) FROM public.match_reviews WHERE match_id = '$(M g19)' AND kind = 'notice';")"
  check G "G19 die Turnierleitung findet die Meldung in der Klaerungsliste, offen (Grund laut Server: $(results "$out"); Eintrag: $(reviews_of "$(M g19)"))" "review" \
    "$(list_for "$U_OLLI" "$(E g19-fortsetzen)" | cut -d: -f1)"
  # G20: Stapel REOPEN + Tor + Abpfiff in einem Aufruf (Spiel beendet, Folgespiel laeuft): REOPEN und Tor zur Klaerung, der Abpfiff ist ein noop (kein Fehler, keine Kaskade).
  end="$(end_match g20 40 60)"; start_next g20-folge 40 >/dev/null
  out="$(send "$U_TOM" "$D_TOM" "$(M g20)" "$(evj REOPEN "$(E g20-fortsetzen)" "$(( end + 20000 ))" 560000)" \
    "$(evj GOAL "$(E g20-tor)" "$(( end + 30000 ))" 570000 "$TS")" "$(evj MATCH_END "$(E g20-ende2)" "$(( end + 40000 ))" 600000)")"
  check G "G20 Stapel Fortsetzen + Tor + Abpfiff: REOPEN und Tor review AFTER_END, Abpfiff noop; Stand bleibt beendet 2:1" "review:AFTER_END,review:AFTER_END,noop|2:1|finished" \
    "$(results "$out")|$(row "$(M g20)")"
  # G21 @ZM-180 Z. 3 „auch wenn rechtzeitig getippt“ / @SL-258 B1: die Tippzeit (Geraetezeit) liegt VOR dem Anpfiff des Folgespiels, die Meldung kommt danach an.
  end="$(end_match g21 41 60)"; start_next g21-folge 41 >/dev/null
  out="$(send "$U_TOM" "$D_TOM" "$(M g21)" "$(evj REOPEN "$(E g21-fortsetzen)" "$(( end + 10000 ))" 560000)")"
  check G "G21 [Server] @SL-258 Zeile 1 (Spiel 12 laeuft, Tom, auch vor dem Anpfiff getippt) rechtzeitig getippt (Tippzeit vor dem Anpfiff des Folgespiels), danach angekommen: review AFTER_END, bleibt beendet" "t|review:AFTER_END|finished" \
    "$(q "SELECT (SELECT client_time FROM public.match_events WHERE id = '$(E g21-folge-start)') > to_timestamp($(( end + 10000 )) / 1000.0);")|$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
  # G24 (ohne Kennung, Grenzfall Turniergrenze -- keine Beispielzeile von @SL-258/@ZM-180 traegt ihn): ein Spiel mit GLEICHER Feldnummer in einem
  # ANDEREN Turnier laeuft -> das Fortsetzen wird angewendet (Feldnummern gelten je Turnier). Das laufende Fremdspiel ist gebaut
  # (Wegwerf-Container, direkter Eintrag; die Regel liest nur matches).
  end="$(end_match g24 44 60)"
  q "SET session_replication_role = replica;
     INSERT INTO public.tournaments (id, owner_id, title, date, number_of_teams, group_phase_duration)
       VALUES ('$T_ZWEI', '$U_OLLI', 'Zweites Turnier', '2026-11-28', 2, 10) ON CONFLICT (id) DO NOTHING;
     INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, scheduled_start, group_letter, match_status, actual_start)
       VALUES ('$(M g24-fremd)', '$T_ZWEI', 1, 44, '$TN', '$TS', 12, '14:00', 'A', 'running', now());
     SET session_replication_role = origin;" >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" g24 "$end")"
  check G "G24 Grenzfall Turniergrenze (ohne Kennung): gleiche Feldnummer in anderem Turnier laeuft: Fortsetzen angenommen, keine Klaerung" \
    "running|accepted|running|" "$(q "SELECT match_status FROM public.matches WHERE id = '$(M g24-fremd)';")|$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M g24)")"
  # G22 (Grenze R2-1, kein Gherkin): Anpfiff und Fortsetzen DESSELBEN Spiels in einem Aufruf, ein anderes Spiel des Felds ist schon beendet: actual_start
  # dieses Spiels ist am Aufrufbeginn noch leer, es zaehlt nur „laeuft/pausiert“ -> angenommen. Bekannte Grenze, dokumentiert.
  end_match g22-b 43 300 >/dev/null
  add_match g22 43
  e="$(( $(now_ms) - 20000 ))"; st="$(( e - 600000 ))"
  out="$(send "$U_TOM" "$D_TOM" "$(M g22)" "$(evj MATCH_START "$(E g22-start)" "$st" null)" \
    "$(evj GOAL "$(E g22-t1)" "$(( st + 60000 ))" 60000 "$TN")" "$(evj GOAL "$(E g22-t2)" "$(( st + 90000 ))" 90000 "$TS")" \
    "$(evj GOAL "$(E g22-t3)" "$(( st + 120000 ))" 120000 "$TN")" "$(evj MATCH_END "$(E g22-ende)" "$e" 600000)" \
    "$(evj REOPEN "$(E g22-fortsetzen)" "$(( e + 5000 ))" 560000)")"
  check G "G22 R2-1 Anpfiff und Fortsetzen im selben Aufruf, anderes Spiel beendet: alles angenommen, Spiel laeuft (bekannte Grenze)" \
    "accepted,accepted,accepted,accepted,accepted,accepted|running" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
  # G23 @SL-258 B2 / @ZM-180 Z. 3: das Folgespiel ist PAUSIERT -> Klaerung, Spiel bleibt beendet.
  end="$(end_match g23 42 60)"; start_next g23-folge 42 >/dev/null
  out="$(send "$U_TOM" "$D_TOM" "$(M g23-folge)" "$(evj PAUSE "$(E g23-pause)" "$(now_ms)" 30000)")"
  check G "G23 Folgespiel pausiert (Vorbedingung): Pause angenommen, Spielzeile 'paused'" "accepted|paused" \
    "$(results "$out")|$(q "SELECT match_status FROM public.matches WHERE id = '$(M g23-folge)';")"
  out="$(reopen "$U_TOM" "$D_TOM" g23 "$end")"
  check G "G23 [Server] @SL-258 Zeile 2 Folgespiel pausiert: review AFTER_END, Spiel bleibt beendet 2:1" "review:AFTER_END|finished|2:1|AFTER_END:REOPEN:FOLLOW_MATCH_STARTED" \
    "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M g23)")"
  check G "G23 [Server] @ZM-180 Z. 3 Folgespiel pausiert: Spielzeile, Monitor und Zuschauer-Seite zeigen weiter „beendet“ 2:1" "2:1|finished|finished|2:1|finished|2:1" \
    "$(row "$(M g23)")|$(q "SELECT harness.monitor('$(M g23)');")|$(q "SELECT harness.viewer('$(M g23)');")"
  # --- Regel D (Entscheidung des Product Owners 06.12.2026, @SL-258, @SL-263): nur ein SPAETER angepfiffenes Spiel sperrt --------------
  # Ebene [Server]. Die Spiele enden hier durch Ablauf (Abpfiff von Hand: PR-5, vor dessen Migration lehnt der Server NOT_ENDED_BY_CLOCK ab).
  # Z5 @SL-258 Zeile 5: Spiel 12 ist nach Spiel 11 angepfiffen und schon beendet, ein Helfer-Geraet (fuer den Server dieselbe Akteursklasse wie Toms Geraet).
  end="$(end_match z5 45 60)"
  end_match z5-folge 45 20 >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" z5 "$end")"
  check A "Z5a [Server] @SL-258 Zeile 5 (Teilbeleg: das steuernde Geraet Tom, Weg ueber den neuen Zweig) Spiel 12 nach Spiel 11 angepfiffen und beendet, Helfer-Geraet: review AFTER_END (FOLLOW_MATCH_STARTED), bleibt beendet 2:1; Klaerungsliste offen" \
    "review:AFTER_END|finished|2:1|AFTER_END:REOPEN:FOLLOW_MATCH_STARTED|review:AFTER_END:REOPEN:Tom:offen" \
    "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M z5)")|$(list_for "$U_OLLI" "$(E z5-fortsetzen)")"
  # Z5b @SL-258 Zeile 5 mit einem ZWEITEN Helfer-Geraet OHNE Steuerrecht (Anna, eigenes Geraet; Tom steuert das Feld): die Steuerpruefung greift VOR dem
  # neuen Zweig (@SL-146 Z. 3: ohne Steuerrecht lehnt die Datenbank ab); das Spiel bleibt beendet, nichts liegt in der Klaerung. Das ist KEIN Beleg
  # der Zeile 5 (sie verlangt die Klaerungsliste fuer das steuernde Helfer-Geraet = Z5a), sondern grenzt den Weg ab.
  end="$(end_match z5b 53 60)"
  end_match z5b-folge 53 20 >/dev/null
  out="$(reopen "$U_ANNA" "$D_ANNA" z5b "$end")"
  check G "Z5b [Server] Variante Ende durch Ablauf (Hauptfall N7, ohne Zeilenkennung; Abgrenzung zu @SL-258 Zeile 5) zweites Helfer-Geraet ohne Steuerrecht (Anna): abgelehnt, bleibt beendet 2:1, kein Klaerungseintrag" \
    "rejected|finished|2:1|" \
    "$(results "$out" | cut -d: -f1)|$(state_of "$out")|$(reviews_of "$(M z5b)")"
  # EQ (K1, Grenzfall ohne Beispielzeile): gleicher Anpfiff beider Spiele -> der Vergleich ist streng (>), das andere Spiel sperrt nicht (praktisch durch die Feldsperre ausgeschlossen).
  end="$(end_match eq 52 60)"; start_next eq-y 52 >/dev/null
  q "SET session_replication_role = replica; UPDATE public.matches SET actual_start = (SELECT actual_start FROM public.matches WHERE id = '$(M eq-y)') WHERE id = '$(M eq)'; SET session_replication_role = origin;" >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" eq "$end")"
  check G "EQ [Server] @SL-258-Zusatz gleicher Anpfiff beider Spiele (Spiel 12 laeuft): Fortsetzen angenommen, keine Klaerung (Vergleich ist streng)" \
    "accepted|running|" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M eq)")"
  # @SL-263 Zeile 1 (Zusatz, Ende durch Ablauf): Spiel 9 wurde vor Spiel 11 angepfiffen, seine Uhr wurde angehalten, beendet nie.
  start_next z263a-frueher 46 9 >/dev/null
  send "$U_TOM" "$D_TOM" "$(M z263a-frueher)" "$(evj PAUSE "$(E z263a-pause)" "$(now_ms)" 30000)" >/dev/null
  end="$(end_match z263a 46 60)"
  out="$(reopen "$U_TOM" "$D_TOM" z263a "$end")"
  check G "Z263-1 [Server] Variante Ende durch Ablauf (Hauptfall N11, ohne Zeilenkennung) frueher angepfiffenes Spiel 9 pausiert, nie beendet, Tom: Fortsetzen angenommen, Spiel 11 laeuft, Spiel 9 bleibt pausiert, keine Klaerung" \
    "accepted|running|paused|" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(q "SELECT match_status FROM public.matches WHERE id = '$(M z263a-frueher)';")|$(reviews_of "$(M z263a)")"
  # @SL-263 Zeile 3 (Spiel 12 laeuft nach Spiel 11, Tom) = Z3-H2/A8 oben; @SL-263 Zeile 4 (Spiel 12 beendet) = G12 oben.
  # Rueckfall bei unbekanntem Anpfiff (beidseitig gleich; gilt nach Vorschlag, Plan 3.2): nur ein laufendes oder pausiertes anderes Spiel sperrt.
  end="$(end_match rfx 47 60)"; start_next rfx-y 47 >/dev/null
  q "SET session_replication_role = replica; UPDATE public.matches SET actual_start = NULL WHERE id = '$(M rfx)'; SET session_replication_role = origin;" >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" rfx "$end")"
  check A "RF-X [Server] @SL-258-Zusatz Rueckfall: Anpfiff von Spiel 11 unbekannt, Spiel 12 laeuft: review AFTER_END (FOLLOW_MATCH_STARTED), bleibt beendet" \
    "review:AFTER_END|finished|AFTER_END:REOPEN:FOLLOW_MATCH_STARTED" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M rfx)")"
  end="$(end_match rfy 48 60)"; start_next rfy-y 48 >/dev/null
  q "SET session_replication_role = replica; UPDATE public.matches SET actual_start = NULL WHERE id = '$(M rfy-y)'; SET session_replication_role = origin;" >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" rfy "$end")"
  check A "RF-Y [Server] @SL-258-Zusatz Rueckfall: Anpfiff von Spiel 12 unbekannt, Spiel 12 laeuft: review AFTER_END (FOLLOW_MATCH_STARTED), bleibt beendet" \
    "review:AFTER_END|finished|AFTER_END:REOPEN:FOLLOW_MATCH_STARTED" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M rfy)")"
  end="$(end_match rfz 49 60)"; end_match rfz-y 49 20 >/dev/null
  q "SET session_replication_role = replica; UPDATE public.matches SET actual_start = NULL WHERE id = '$(M rfz)'; SET session_replication_role = origin;" >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" rfz "$end")"
  check G "RF-Z [Server] @SL-258-Zusatz Rueckfall: Anpfiff von Spiel 11 unbekannt, Spiel 12 beendet: Fortsetzen angenommen (der Rueckfall sperrt nur laufende/pausierte), keine Klaerung" \
    "accepted|running|" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M rfz)")"
  # Mehrere spaeter angepfiffene Spiele: die Meldung nennt das ERSTE (Spiel 12, nicht 13) -- der Satz der Klaerungsliste heisst „... schon Spiel 12 angepfiffen“.
  end="$(end_match ord 50 60)"; start_next ord-12 50 12 >/dev/null; start_next ord-13 50 13 >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" ord "$end")"
  check A "ORD [Server] @SL-258-Zusatz Spiel 12 und 13 nach Spiel 11 angepfiffen: review AFTER_END, die Meldung (followMatchId) nennt Spiel 12" \
    "review:AFTER_END|$(M ord-12)" \
    "$(results "$out")|$(q "SELECT detail ->> 'followMatchId' FROM public.match_reviews WHERE match_id = '$(M ord)';")"
}

# PR-5 (Plan 3.5, N3): Server-Faelle nach 20261210_001 -- Frist 30 s ab Abpfiff (Tippzeit), auch nach Abpfiff von Hand, ohne Grenze "nur einmal".
# Die Fassung davor (Ende durch Ablauf, 120 s, einmal) macht diese Pruefungen rot (--without-frist).
# Hand-Abpfiff: Tom pfeift bei 3:00 ab (clockMs 180000); Fortsetzen mit Geraetezeit <Abpfiff + x> und clockMs 180000.
reopen_hand() { # reopen_hand <Nutzer> <Geraet> <name> <Abpfiff-Geraetezeit> <Abstand-ms> <ID-Zusatz>
  send "$1" "$2" "$(M "$3")" "$(evj REOPEN "$(E "$3-fortsetzen$6")" "$(( $4 + $5 ))" 180000)"
}
run_frist_probes() {
  local end out e2
  # @AP-015 Z. 4 (Helfer-Geraet mit Steuerrecht): Abpfiff von Hand, Tom setzt 20 s spaeter fort -> laeuft (@AP-015 Z. 1 = Olli, siehe N13)
  end="$(end_match n1 61 60 hand)"
  out="$(reopen_hand "$U_TOM" "$D_TOM" n1 "$end" 20000 "")"
  check N "N1 [Server] @AP-015 Z. 4 Abpfiff von Hand, Helfer-Geraet Tom, Fortsetzen 20 s spaeter (Ankunft nach 1 Minute): angenommen, laeuft 2:1" "accepted|running|2:1" \
    "$(results "$out")|$(state_of "$out")"
  check N "N1 Spielzeile, Monitor und Zuschauer-Seite zeigen das Spiel laufend 2:1; kein Klaerungseintrag" "2:1|running|running|2:1|running|2:1|" \
    "$(row "$(M n1)")|$(q "SELECT harness.monitor('$(M n1)');")|$(q "SELECT harness.viewer('$(M n1)');")|$(reviews_of "$(M n1)")"
  # @SL-074 Zusatz: ein zweites Mal von Hand beendet und wieder fortgesetzt -> keine Grenze "nur einmal"
  e2="$(( end + 50000 ))"
  out="$(send "$U_TOM" "$D_TOM" "$(M n1)" "$(evj MATCH_END "$(E n1-ende2)" "$e2" 210000)")"
  check N "N2 [Server] @SL-074 Zusatz zweiter Abpfiff von Hand: angenommen, beendet" "accepted|finished" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
  out="$(reopen_hand "$U_TOM" "$D_TOM" n1 "$e2" 20000 "-b")"
  check N "N2 [Server] @SL-074 Zusatz auch ein zweites Mal 20 s nach dem Abpfiff fortgesetzt: angenommen, laeuft (keine Grenze 'nur einmal')" \
    "accepted|running|2:1" "$(results "$out")|$(state_of "$out")"
  # Grenzen der Tippzeit (nach Abpfiff von Hand): 29,9 s angenommen, 30,1 s abgelehnt, kein Klaerungseintrag
  end="$(end_match n3 62 60 hand)"
  out="$(reopen_hand "$U_TOM" "$D_TOM" n3 "$end" 29900 "")"
  check N "N3 [Server] Grenzfall (ohne Beispielzeile, @SL-147) 29,9 s nach dem Abpfiff von Hand: angenommen, laeuft" "accepted|running" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
  end="$(end_match n4 63 60 hand)"
  out="$(reopen_hand "$U_TOM" "$D_TOM" n4 "$end" 30100 "")"
  check N "N4 [Server] @SL-146 Z. 1 Tippzeit-Grenzfall 30,1 s: abgelehnt (CONTINUE_WINDOW_EXPIRED), bleibt beendet 2:1, kein Klaerungseintrag" \
    "rejected:FORBIDDEN_ACTOR:CONTINUE_WINDOW_EXPIRED|finished|2:1|" "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M n4)")"
  # Ende durch Ablauf bleibt wie bisher: 20 s angenommen; 31 s abgelehnt
  end="$(end_match n5 64 60)"
  out="$(reopen "$U_TOM" "$D_TOM" n5 "$end")"
  check N "N5 [Server] @SL-074 Ende durch Ablauf, 20 s spaeter: angenommen, laeuft (unveraendert)" "accepted|running" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
  end="$(end_match n6 65 60)"
  out="$(send "$U_TOM" "$D_TOM" "$(M n6)" "$(evj REOPEN "$(E n6-fortsetzen)" "$(( end + 31000 ))" 560000)")"
  check N "N6 [Server] Grenzfall (ohne Beispielzeile) Ende durch Ablauf, 31 s: abgelehnt (CONTINUE_WINDOW_EXPIRED), bleibt beendet" \
    "rejected:FORBIDDEN_ACTOR:CONTINUE_WINDOW_EXPIRED|finished" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
  # @SL-146 Z. 3: zweites Helfer-Geraet ohne Steuerrecht (Anna) nach Abpfiff von Hand: abgelehnt, bleibt beendet
  end="$(end_match n7 66 60 hand)"
  out="$(reopen_hand "$U_ANNA" "$D_ANNA" n7 "$end" 20000 "")"
  check N "N7 [Server] @SL-146 Z. 3 Helfer-Geraet ohne Steuerrecht (Anna) nach Abpfiff von Hand: abgelehnt, bleibt beendet 2:1, kein Klaerungseintrag" \
    "rejected:NOT_CONTROLLER:OTHER_DEVICE|finished|2:1|" "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M n7)")"
  # H2 "Bestätigen bei 29,9 s mit 400 ms Kette": Tippzeit 29,9 s, Meldung kommt rund 1 s spaeter an (Abpfiff vor 31 s); 30,1 s Tippzeit wird abgelehnt
  end="$(end_match n9 68 31 hand)"
  out="$(reopen_hand "$U_TOM" "$D_TOM" n9 "$end" 29900 "")"
  check N "N9 [Server] H2 Tippzeit 29,9 s, Meldung ca. 1 s spaeter (400-ms-Kette liegt darin): angenommen, laeuft" "accepted|running" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
  end="$(end_match n10 69 31 hand)"
  out="$(reopen_hand "$U_TOM" "$D_TOM" n10 "$end" 30100 "")"
  check N "N10 [Server] H2 Tippzeit 30,1 s, Meldung ca. 1 s spaeter: abgelehnt (CONTINUE_WINDOW_EXPIRED), bleibt beendet" "rejected:FORBIDDEN_ACTOR:CONTINUE_WINDOW_EXPIRED|finished" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
  # @SL-263 Z. 1 (Hand-Abpfiff-Gegenstueck zu Z263-1): Spiel 9 desselben Felds wurde FRUEHER angepfiffen, seine Uhr angehalten (Tom), nie beendet;
  # Spiel 11 wird von Hand abgepfiffen, Tom setzt 10 s spaeter fort -> angenommen, Spiel 11 laeuft, Spiel 9 bleibt pausiert, keine Klaerung.
  start_next n11-frueher 70 9 >/dev/null
  send "$U_TOM" "$D_TOM" "$(M n11-frueher)" "$(evj PAUSE "$(E n11-pause)" "$(now_ms)" 30000)" >/dev/null
  end="$(end_match n11 70 60 hand)"
  out="$(reopen_hand "$U_TOM" "$D_TOM" n11 "$end" 10000 "")"
  check N "N11 [Server] @SL-263 Z. 1 Abpfiff von Hand, frueher angepfiffenes Spiel 9 pausiert, Tom: Fortsetzen angenommen, Spiel 11 laeuft 2:1, Spiel 9 bleibt pausiert, keine Klaerung" \
    "accepted|running|2:1|paused|" \
    "$(results "$out")|$(state_of "$out")|$(q "SELECT match_status FROM public.matches WHERE id = '$(M n11-frueher)';")|$(reviews_of "$(M n11)")"
  # @SL-263 Z. 2 (Hand-Abpfiff-Gegenstueck zu G18; auch ohne die Migration gruen: die Leitung hat keine Frist, der Fall bewacht Regel D auf dem Weg der
  # Turnierleitung, nicht die Frist): Spiel 9 laeuft noch (Abpfiff vergessen); Olli hat das Feld uebernommen, Spiel 11 von Hand abgepfiffen,
  # Olli setzt 10 s spaeter fort -> angenommen, Spiel 11 laeuft 2:1, Spiel 9 unveraendert (laeuft), keine Klaerung.
  start_next n12-haengt 71 9 >/dev/null
  end="$(end_match n12 71 60 hand)"
  take="$(q "SELECT harness.take('$U_OLLI', 71, '$D_OLLI');")"
  out="$(reopen_hand "$U_OLLI" "$D_OLLI" n12 "$end" 10000 "")"
  check N "N12 [Server] @SL-263 Z. 2 Abpfiff von Hand, frueher angepfiffenes Spiel 9 laeuft noch, Olli (hat das Feld): Fortsetzen angenommen, Spiel 11 laeuft 2:1, Spiel 9 unveraendert, keine Klaerung" \
    "taken|accepted|running|2:1|running|" \
    "$take|$(results "$out")|$(state_of "$out")|$(q "SELECT match_status FROM public.matches WHERE id = '$(M n12-haengt)';")|$(reviews_of "$(M n12)")"
  # @AP-015 Z. 1 (Olli = Turnierleitung; auch ohne die Migration gruen, die Leitung hat keine Frist): Abpfiff von Hand, Olli uebernimmt das Feld, 20 s spaeter fortgesetzt.
  end="$(end_match n13 72 60 hand)"
  take="$(q "SELECT harness.take('$U_OLLI', 72, '$D_OLLI');")"
  out="$(reopen_hand "$U_OLLI" "$D_OLLI" n13 "$end" 20000 "")"
  check N "N13 [Server] @AP-015 Z. 1 Abpfiff von Hand, Olli (Turnierleitung hat das Feld), 20 s spaeter: angenommen, Spiel laeuft 2:1, keine Klaerung" \
    "taken|accepted|running|2:1|" "$take|$(results "$out")|$(state_of "$out")|$(reviews_of "$(M n13)")"
  # Folgespiel auf dem Feld angepfiffen (Weg 20261204_001 bleibt): Fortsetzen nach Abpfiff von Hand kommt zur Klaerung, Spiel bleibt beendet
  end="$(end_match n8 67 60 hand)"
  start_next n8-folge 67 >/dev/null
  out="$(reopen_hand "$U_TOM" "$D_TOM" n8 "$end" 20000 "")"
  check N "N8 [Server] Folgespiel auf dem Feld angepfiffen: Fortsetzen nach Abpfiff von Hand wird nicht angewendet (review AFTER_END), Spiel bleibt beendet 2:1" \
    "review:AFTER_END|finished|2:1" "$(results "$out")|$(state_of "$out")"
}

# @SL-279 (Golden Goal fortsetzen, 20261212_001): Halbfinale mit Golden Goal, Spiel <name> auf Feld <feld>. Das Golden-Goal-Tor (Tom, Team FC Nord) faellt in der
# Verlaengerung; sein Eintreffen bei der Datenbank liegt <sek> Sekunden zurueck, das Ende der regulaeren Zeit trifft 10 Minuten VOR dem Tor ein (so zeigt sich, dass
# die Frist am Tor haengt und nicht am Abpfiff der regulaeren Zeit). Gibt die Geraetezeit des Tors aus; <ankunft-minuten> ueberschreibt die Eintreffzeit des Tors.
gg_match() { # gg_match <name> <feld> [Spielnummer]
  q "INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, scheduled_start, phase, is_final)
     VALUES ('$(M "$1")', '$T_CUP', 1, $2, '$TN', '$TS', ${3:-11}, '14:00', 'semifinal', true);" >/dev/null
}
gg_end() { # gg_end <name> <feld> <sek-seit-Ankunft-des-Tors> [Spielnummer] [sek-seit-Geraetezeit-des-Tors, Vorgabe wie die Ankunft] [sek-seit-Ankunft-des-regulaeren-Endes, Vorgabe Ankunft des Tors + 600]
  local name="$1" now goal_at sec_at end_at start_at out dev="${5:-$3}" endalter="${6:-$(( $3 + 600 ))}"
  gg_match "$name" "$2" "${4:-11}"
  now="$(now_ms)"
  goal_at=$(( now - dev * 1000 ))
  sec_at=$(( goal_at - 170000 ))
  end_at=$(( sec_at - 10000 ))
  start_at=$(( end_at - 600000 ))
  out="$(send "$U_TOM" "$D_TOM" "$(M "$name")" \
    "$(evj MATCH_START "$(E "$name-start")" "$start_at" null)" \
    "$(evj MATCH_END "$(E "$name-ende")" "$end_at" 600000)" \
    "$(evj SECTION_START "$(E "$name-verl")" "$sec_at" 600000 "" "" 2)" \
    "$(evp GOAL "$(E "$name-tor")" "$goal_at" 770000 '{"playerNumber": 7}' | jq -c --arg t "$TN" '.teamId = $t | .section = 2')")"
  if [[ "$(results "$out")" != "accepted,accepted,accepted,accepted" ]] || [[ "$(state_of "$out")" != "finished|1:0" ]]; then
    echo "::error::Vorbereitung $name (Golden Goal): $(results "$out") $(state_of "$out") $out" >&2
  fi
  psql_stdin <<<"BEGIN; ALTER TABLE public.match_events DISABLE TRIGGER match_events_guard_engine_rows;
UPDATE public.match_events SET recorded_at = clock_timestamp() - interval '$endalter seconds' WHERE id = '$(E "$name-ende")';
UPDATE public.match_events SET recorded_at = clock_timestamp() - interval '$3 seconds' WHERE id = '$(E "$name-tor")';
ALTER TABLE public.match_events ENABLE TRIGGER match_events_guard_engine_rows; COMMIT;"
  echo "$goal_at"
}
reopen_gg() { # reopen_gg <Nutzer> <Geraet> <name> <Tor-Geraetezeit> <Tippzeit-ms-nach-dem-Tor> [ID-Zusatz]
  send "$1" "$2" "$(M "$3")" "$(evj REOPEN "$(E "$3-fortsetzen${6:-}")" "$(( $4 + $5 ))" 770000 "" "" 2)"
}
uhr_of() { jq -r '(.state.clock.running | tostring) + "|" + (.state.clock.elapsedMs | tostring)' <<<"$1" 2>/dev/null || echo "keine-json"; }
run_gg_probes() {
  local goal out take
  q "UPDATE public.tournaments SET finals_config = '{\"tiebreaker\": \"goldenGoal\", \"tiebreakerDuration\": 5}'::jsonb WHERE id = '$T_CUP';
     UPDATE public.tournaments SET config = config || '{\"publicScorers\": true}'::jsonb WHERE id = '$T_CUP';" >/dev/null
  # Z. 1 und Z. 2 (Hauptfall): Tom setzt 10 Sekunden nach dem Golden Goal fort, das Tor kam vor 5 Sekunden an: Tor zurueckgenommen, 0:0, Uhr laeuft ab 12:50 (Restzeit 2:10)
  goal="$(gg_end n14 81 5)"
  check N "N14 vorab: das beendete Spiel zeigt das Golden-Goal-Tor auf Zuschauer-Seite und Monitor (1 Tor in der Ereignisliste, 1 Tor in der Torschuetzenliste)" "1|1|1|1" \
    "$(q "SELECT harness.oeffentlich('$(M n14)', 'zuschauer');")|$(q "SELECT harness.oeffentlich('$(M n14)', 'monitor');")"
  out="$(reopen_gg "$U_TOM" "$D_TOM" n14 "$goal" 10000)"
  check N "N14 [Server] @SL-279 Z. 1 Golden Goal, Fortsetzen 10 s nach dem Tor (Tor vor 5 s eingetroffen, regulaeres Ende vor ueber 10 Minuten): angenommen, das Tor ist zurueckgenommen, 0:0, laeuft" \
    "accepted|running|0:0" "$(results "$out")|$(state_of "$out")"
  check N "N14 [Server] @SL-279 Z. 2 die Verlaengerung laeuft mit der Restzeit von vorher weiter (Uhr laeuft, Stand der Spielzeit 12:50 = 770000 ms, Restzeit 2:10)" \
    "true|770000" "$(uhr_of "$out")"
  check N "N14 Spielzeile, Monitor und Zuschauer-Seite zeigen das Spiel laufend 0:0; kein Klaerungseintrag" "0:0|running|running|0:0|running|0:0|" \
    "$(row "$(M n14)")|$(q "SELECT harness.monitor('$(M n14)');")|$(q "SELECT harness.viewer('$(M n14)');")|$(reviews_of "$(M n14)")"
  check N "N14 [Server] @ZM-180 Z. 2 nach dem Fortsetzen zeigen Zuschauer-Seite und Monitor das zurueckgenommene Tor nicht mehr (0 Tore in der Ereignisliste, 0 in der Torschuetzenliste)" "0|0|0|0" \
    "$(q "SELECT harness.oeffentlich('$(M n14)', 'zuschauer');")|$(q "SELECT harness.oeffentlich('$(M n14)', 'monitor');")"
  # Ankunftsfrist wie nach einem Abpfiff (@SL-147: 120 s angenommen, danach bis 12 Minuten Klaerungsliste, danach abgelehnt), gemessen ab der Ankunft des Tors bei der Datenbank; die Geraetezeit des Fortsetzens liegt jeweils 10 s nach dem Tor.
  goal="$(gg_end n15 82 60)"
  out="$(reopen_gg "$U_TOM" "$D_TOM" n15 "$goal" 10000)"
  check N "N15 [Server] @SL-279 Zusatz (ohne Beispielzeile) Tor vor 1 Minute eingetroffen (wie @SL-147 Z. 1: 1 Minute Netzverzug), Geraetezeit 10 s nach dem Tor: angenommen, 0:0, laeuft" \
    "accepted|running|0:0" "$(results "$out")|$(state_of "$out")"
  goal="$(gg_end n15b 89 115)"
  out="$(reopen_gg "$U_TOM" "$D_TOM" n15b "$goal" 10000)"
  check N "N15b [Server] @SL-279 Zusatz Grenzfall (ohne Beispielzeile) Tor vor 115 s eingetroffen (knapp unter 2 Minuten, Ankunft 115 s): angenommen, 0:0, laeuft" \
    "accepted|running|0:0" "$(results "$out")|$(state_of "$out")"
  goal="$(gg_end n16b 90 125)"
  out="$(reopen_gg "$U_TOM" "$D_TOM" n16b "$goal" 10000)"
  check N "N16b [Server] @SL-279 Zusatz Grenzfall (ohne Beispielzeile) Tor vor 125 s eingetroffen (knapp ueber 2 Minuten, Ankunft 125 s): Klaerung (AFTER_END), Spiel bleibt beendet 1:0" \
    "review:AFTER_END|finished|1:0" "$(results "$out")|$(state_of "$out")"
  goal="$(gg_end n16 83 300)"
  out="$(reopen_gg "$U_TOM" "$D_TOM" n16 "$goal" 10000)"
  check N "N16 [Server] @SL-279 Z. 3 Tor vor 5 Minuten eingetroffen, Geraetezeit (zurueckgestellt) sagt 10 s nach dem Tor: die Datenbank misst ab Ankunft des Tors, das Fortsetzen kommt zur Klaerung (AFTER_END), Spiel bleibt beendet 1:0" \
    "review:AFTER_END|finished|1:0|AFTER_END:REOPEN:CONTINUE_LATE" "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M n16)")"
  goal="$(gg_end n17 84 900)"
  out="$(reopen_gg "$U_TOM" "$D_TOM" n17 "$goal" 10000)"
  check N "N17 [Server] @SL-279 Zusatz (ohne Beispielzeile) Tor vor 15 Minuten eingetroffen (ueber 2 Minuten + 10 Minuten Spielraum, wie @SL-147 Z. 3): abgelehnt (CONTINUE_WINDOW_EXPIRED), Spiel bleibt beendet 1:0, kein Klaerungseintrag" \
    "rejected:FORBIDDEN_ACTOR:CONTINUE_WINDOW_EXPIRED|finished|1:0|" "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M n17)")"
  # Z. 4 Tippzeit 30,1 s ab dem Tor (Rechenfunktion), Ankunft rechtzeitig: abgelehnt, kein Klaerungseintrag; 29,9 s angenommen
  goal="$(gg_end n18 85 5 11 40)"
  out="$(reopen_gg "$U_TOM" "$D_TOM" n18 "$goal" 30100)"
  check N "N18 [Server] @SL-279 Z. 4 Tippzeit 30,1 s nach dem Golden Goal: abgelehnt (CONTINUE_WINDOW_EXPIRED), bleibt beendet 1:0, kein Klaerungseintrag" \
    "rejected:FORBIDDEN_ACTOR:CONTINUE_WINDOW_EXPIRED|finished|1:0|" "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M n18)")"
  goal="$(gg_end n18b 86 5 11 40)"
  out="$(reopen_gg "$U_TOM" "$D_TOM" n18b "$goal" 29900)"
  check N "N18b [Server] @SL-279 Zusatz Grenzfall (ohne Beispielzeile) Tippzeit 29,9 s nach dem Golden Goal: angenommen, 0:0, laeuft" \
    "accepted|running|0:0" "$(results "$out")|$(state_of "$out")"
  # Zusatz: die Turnierleitung (Olli, hat das Feld) oeffnet auch spaet (Tor vor 11:40 eingetroffen) wieder; das Tor ist zurueckgenommen
  goal="$(gg_end n19 87 700)"
  take="$(q "SELECT harness.take('$U_OLLI', 87, '$D_OLLI');")"
  out="$(reopen_gg "$U_OLLI" "$D_OLLI" n19 "$goal" 300000)"
  check N "N19 [Server] @SL-279 Z. 5 Turnierleitung (Olli) oeffnet das Golden-Goal-Spiel 5 Minuten nach dem Tor wieder: angenommen, das Tor ist zurueckgenommen, 0:0, laeuft" \
    "taken|accepted|running|0:0" "$take|$(results "$out")|$(state_of "$out")"
  # N21 Zusatz (ohne Szenario-Kennung, Nachreview NK3): Tor in einem laufenden Spiel, Direkteintrag der Turnierleitung (RESULT_ENTRY beendet das Spiel, baseDecidedBy bleibt leer),
  # danach Fortsetzen der Turnierleitung: die Engine nimmt KEIN Tor zurueck (kein Golden Goal), also zeigen Zuschauer-Seite und Monitor das Tor weiter (1 Tor, 1 Torschuetze).
  add_match n21 91 21
  now21="$(now_ms)"
  take="$(q "SELECT harness.take('$U_OLLI', 91, '$D_OLLI');")"
  out="$(send "$U_OLLI" "$D_OLLI" "$(M n21)" "$(evj MATCH_START "$(E n21-start)" "$(( now21 - 120000 ))" null)" \
    "$(evp GOAL "$(E n21-tor)" "$(( now21 - 60000 ))" 60000 '{"playerNumber": 7}' | jq -c --arg t "$TN" '.teamId = $t')")"
  out="$(send "$U_OLLI" "$D_OLLI" "$(M n21)" "$(evp RESULT_ENTRY "$(E n21-wertung)" "$(( now21 - 30000 ))" null "$(jq -cn --arg a "$TN" --arg b "$TS" --arg g "$(E n21-tor)" '{scores: {($a): 1, ($b): 0}, reason: "Direkteintrag", basedOn: $g}')")")"
  out2="$(send "$U_OLLI" "$D_OLLI" "$(M n21)" "$(evj REOPEN "$(E n21-fortsetzen)" "$(( now21 - 20000 ))" 60000 "" "" 1)")"
  check N "N21 Zusatz (ohne Kennung, Nachreview NK3): Tor, Direkteintrag der Leitung (RESULT_ENTRY), dann Fortsetzen der Leitung: Zuschauer-Seite und Monitor zeigen das Tor weiter in der Ereignisliste (wie die Engine, kein Tor zurueckgenommen)" \
    "accepted|1|1" "$(results "$out2")|$(q "SELECT harness.oeffentlich('$(M n21)', 'zuschauer');" | cut -d'|' -f1)|$(q "SELECT harness.oeffentlich('$(M n21)', 'monitor');" | cut -d'|' -f1)"
  # 20261225_001 (C-WEITERRUECKEN-BEIM-FORTSETZEN behoben): beim Fortsetzen wird das Weiterruecken zurueckgedreht
  # (Beweis mit allen Faellen: scripts/ko-fortsetzen-check.sh). Der Zaehler zaehlt die Verlaufszeilen zu diesem Spiel.
  # Finale: Seite A = Sieger, Seite B = Verlierer des Halbfinales (n20); beide Seiten sind vorher offen (Herkunft matchResult).
  q "INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, scheduled_start, phase, is_final, slot_a_source, slot_b_source)
     VALUES ('$(M n20-finale)', '$T_CUP', 2, 88, NULL, NULL, 99, '16:00', 'final', true,
             jsonb_build_object('kind', 'matchResult', 'matchId', '$(M n20)', 'role', 'winner'),
             jsonb_build_object('kind', 'matchResult', 'matchId', '$(M n20)', 'role', 'loser'));" | grep -i "error" >&2
  finale() { q "SELECT coalesce(team_a_id::text, '-') || '|' || coalesce(team_b_id::text, '-') || '|' || (SELECT count(*) FROM public.bracket_log WHERE tournament_id = '$T_CUP' AND detail ->> 'matchId' = '$(M n20)') FROM public.matches WHERE id = '$(M n20-finale)';" \
    | sed "s/$TN/FCNord/g; s/$TS/SVSued/g"; }
  goal="$(gg_end n20 88 5 11)"
  check N "N20 vorab: das Golden Goal von FC Nord rueckt FC Nord als Sieger und SV Sued als Verlierer ins Finale (Weiterruecken, 20261130_001)" "FCNord|SVSued|2" "$(finale)"
  out="$(reopen_gg "$U_TOM" "$D_TOM" n20 "$goal" 10000)"
  check N "N20 @AP-015 @TM-160 nach dem Fortsetzen bei schon weitergerueckten Teams: angenommen, 0:0, laeuft; beide Finalseiten sind wieder offen (zwei Leerungen im Verlauf)" \
    "accepted|running|0:0|-|-|4" "$(results "$out")|$(state_of "$out")|$(finale)"
  out="$(send "$U_TOM" "$D_TOM" "$(M n20)" "$(evj GOAL "$(E n20-tor2)" "$(( goal + 20000 ))" 790000 "$TS" "" 2)")"
  check N "N20 @TM-103 das Spiel endet erneut durch ein Golden Goal (SV Sued): beendet 0:1, das Finale wird neu besetzt (SV Sued Sieger, FC Nord Verlierer), je Seite genau eine weitere Besetzung" \
    "accepted|finished|0:1|SVSued|FCNord|6" "$(results "$out")|$(state_of "$out")|$(finale)"
}

# F5/F6: Fail-fast von 20261213_001 (erstes DO $$ ... $$; der Datei), zurueckgerollt
run_weichen_failfast() { # run_weichen_failfast <Datei>
  local ff
  ff="$(awk '/^DO \$\$/{f=1} f{print} f && /^\$\$;/{exit}' "$1")"
  check F "F5 20261213_001: fremde Fassung von append_match_events (ein Leerzeichen anders als 20261212_001) -> Abbruch 'unbekannte Fassung'" "1" \
    "$(q "BEGIN; $(fn_block "$GG_FILE" "$APPEND_HEAD" | sed 's/^  v_now := clock_timestamp();/  v_now :=  clock_timestamp();/')
$ff
ROLLBACK;" | grep -c 'append_match_events hat eine unbekannte Fassung')"
  check F "F6 20261213_001: ohne match_engine.review_store -> Abbruch 'Voraussetzungen fehlen'" "1" \
    "$(q "BEGIN; DROP FUNCTION match_engine.review_store(public.matches, jsonb, uuid, uuid, text, jsonb, bigint) CASCADE;
$ff
ROLLBACK;" | grep -c 'Voraussetzungen fehlen')"
}

# ---------------------------------------------------------------------------------------------------------
# V: Weichen beim Fortsetzen (20261213_001, PR-9 Teil A): @SL-266, @AP-015 Z. 12, @SL-267 Z. 1 bis 3 (Z. 4 = bekannter Befund, V12), @SL-266 Z. 1 bis 6
# ---------------------------------------------------------------------------------------------------------
# Halbfinale <name> (Spiel 11, mit Ablauf beendet 2:1, Abpfiff vor 20 s) auf <feld>; dazu das Finale <name>-fin (Spiel 15) auf Feld <feld>+100 mit beiden Teams und der
# Herkunft „Sieger/Verlierer von <name>“ (origin_a/origin_b, matchResult). Gibt die Geraetezeit des Abpfiffs aus.
ko_semi() { # ko_semi <name> <feld>
  local end
  end="$(end_match "$1" "$2" 20)"
  q "INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, scheduled_start, phase, is_final, origin_a, origin_b)
     VALUES ('$(M "$1-fin")', '$T_CUP', 2, $(( $2 + 100 )), '$TN', '$TS', 15, '16:00', 'final', true,
             jsonb_build_object('kind', 'matchResult', 'matchId', '$(M "$1")', 'role', 'winner'),
             jsonb_build_object('kind', 'matchResult', 'matchId', '$(M "$1")', 'role', 'loser'));" | grep -i "error" >&2
  echo "$end"
}
# Finale <name>-fin anpfeifen (Tom); der Anpfiff trifft vor 60 Sekunden bei der Datenbank ein.
fin_start() { # fin_start <name>
  send "$U_TOM" "$D_TOM" "$(M "$1-fin")" "$(evj MATCH_START "$(E "$1-fin-start")" "$(now_ms)" null)" >/dev/null
  q "UPDATE public.matches SET actual_start = clock_timestamp() - interval '60 seconds' WHERE id = '$(M "$1-fin")';" >/dev/null
}
# Finale <name>-fin anpfeifen und von selbst beenden lassen (Ablauf).
fin_start_end() { # fin_start_end <name>
  local now
  now="$(now_ms)"
  send "$U_TOM" "$D_TOM" "$(M "$1-fin")" "$(evj MATCH_START "$(E "$1-fin-start")" "$(( now - 700000 ))" null)" \
    "$(evj GOAL "$(E "$1-fin-tor")" "$(( now - 640000 ))" 60000 "$TN")" \
    "$(evj MATCH_END "$(E "$1-fin-ende")" "$(( now - 100000 ))" 600000)" >/dev/null
}
# Korrektur der Turnierleitung (Olli) auf <tore-a>:<tore-b> fuer Spiel <name> (Stand zuletzt durch das dritte Tor von end_match, @SL-267 Z. 3)
correct() { # correct <name> <tore-a> <tore-b> [ID-Zusatz]
  local payload
  payload="$(jq -cn --arg a "$TN" --arg b "$TS" --arg base "$(E "$1-tor3")" --argjson sa "$2" --argjson sb "$3" '{scores: {($a): $sa, ($b): $sb}, reason: "Torwart", basedOn: $base}')"
  send "$U_OLLI" "$D_OLLI" "$(M "$1")" "$(evp CORRECTION "$(E "$1-korrektur${4:-}")" "$(now_ms)" null "$payload")"
}
olli_reopen() { # olli_reopen <name> <Feld> -- Olli uebernimmt das Feld und oeffnet (Turnierleitung, ohne Frist)
  local take
  take="$(q "SELECT harness.take('$U_OLLI', $2, '$D_OLLI');")"
  echo "$take|$(results "$(send "$U_OLLI" "$D_OLLI" "$(M "$1")" "$(evj REOPEN "$(E "$1-olli-oeffnet")" "$(now_ms)" 560000)")")"
}
run_weichen_probes() {
  local end out r
  # --- @SL-266 Z. 1: Halbfinale 11, Folgespiel 15 des Siegers laeuft seit 1 Minute auf einem anderen Feld ------------------------
  end="$(ko_semi v1 201)"
  fin_start v1
  out="$(reopen "$U_TOM" "$D_TOM" v1 "$end")"
  check V "V1 [Server] @SL-266 Z. 1 Folgespiel 15 laeuft auf Feld 2: das Fortsetzen oeffnet nicht (Antwort review AFTER_END), Spiel 11 bleibt beendet 2:1" "review:AFTER_END|finished|2:1" \
    "$(results "$out")|$(state_of "$out")"
  check V "V1 [Server] @ZM-180 Spielzeile, Monitor und Zuschauer-Seite zeigen Spiel 11 weiter „beendet“ 2:1; Finale 15 laeuft" "2:1|finished|finished|2:1|finished|2:1|running" \
    "$(row "$(M v1)")|$(q "SELECT harness.monitor('$(M v1)');")|$(q "SELECT harness.viewer('$(M v1)');")|$(q "SELECT match_status FROM public.matches WHERE id = '$(M v1-fin)';")"
  check V "V1 [Server] @SL-266 Z. 1 Grund und Zusatz: AFTER_END, REOPEN, FOLLOW_UP_STARTED; das Folgespiel und sein Feld stehen im Eintrag" "AFTER_END:REOPEN:FOLLOW_UP_STARTED|t" \
    "$(reviews_of "$(M v1)")|$(q "SELECT (detail ->> 'followMatchId') = '$(M v1-fin)' AND (detail ->> 'followField')::integer = 301 FROM public.match_reviews WHERE event_id = '$(E v1-fortsetzen)';")"
  check V "V1 [Server] @SL-266 Z. 1 die Turnierleitung (Olli) findet das Fortsetzen von Tom in der Klaerungsliste, offen" "review:AFTER_END:REOPEN:Tom:offen" "$(list_for "$U_OLLI" "$(E v1-fortsetzen)")"
  out="$(correct v1 2 2)"
  check V "V1 [Server] @SL-266 Z. 1 „Korrigieren“ bleibt erreichbar: Olli korrigiert Spiel 11 auf 2:2, angenommen, beendet" "accepted|finished|2:2" "$(results "$out")|$(state_of "$out")"

  # --- @SL-266 Z. 2: Folgespiel 15 ist angepfiffen und schon beendet ------------------------------------------------------------
  end="$(ko_semi v2 202)"
  fin_start_end v2
  out="$(reopen "$U_TOM" "$D_TOM" v2 "$end")"
  check V "V2 [Server] @SL-266 Z. 2 Folgespiel 15 angepfiffen und beendet: das Fortsetzen oeffnet nicht (review AFTER_END, FOLLOW_UP_STARTED), Spiel 11 bleibt beendet 2:1" \
    "review:AFTER_END|finished|2:1|AFTER_END:REOPEN:FOLLOW_UP_STARTED|finished" \
    "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M v2)")|$(q "SELECT match_status FROM public.matches WHERE id = '$(M v2-fin)';")"
  out="$(correct v2 2 2)"
  check V "V2 [Server] @SL-266 Z. 2 „Korrigieren“ bleibt erreichbar (angenommen, 2:2)" "accepted|finished|2:2" "$(results "$out")|$(state_of "$out")"

  # --- @SL-266 Z. 3 („Weiterruecken zurueckgedreht“: scripts/ko-fortsetzen-check.sh): Folgespiel 15 noch nicht angepfiffen -------------------
  end="$(ko_semi v3 203)"
  out="$(reopen "$U_TOM" "$D_TOM" v3 "$end")"
  check V "V3 [Server] @SL-266 Z. 3 (nur „Fortsetzen wird angeboten“) Folgespiel 15 noch nicht angepfiffen: das Fortsetzen oeffnet, Spiel 11 laeuft 2:1, kein Klaerungseintrag" "accepted|running|2:1|" \
    "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M v3)")"

  # --- @SL-266 Z. 6: Gruppenspiel, auf Feld 2 laeuft ein anderes Spiel 14 ----------------------------------------------------------
  end="$(end_match v4 204 20)"
  start_next v4-andere 304 14 >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" v4 "$end")"
  check V "V4 [Server] @SL-266 Z. 6 Gruppenspiel 11, auf Feld 2 laeuft Spiel 14: das Fortsetzen oeffnet (nur ein Folgespiel dieses Spiels sperrt), Spiel 11 laeuft 2:1" "accepted|running|2:1|" \
    "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M v4)")"

  # --- @AP-015 Z. 12: Halbfinale, Folgespiel des Siegers auf anderem Feld angepfiffen, Olli -----------------------------------------
  ko_semi v5 205 >/dev/null
  fin_start v5
  r="$(olli_reopen v5 205)"
  check V "V5 [Server] @AP-015 Z. 12 K.-o.-Halbfinale, Folgespiel auf anderem Feld angepfiffen, Olli (Turnierleitung) will fortsetzen: oeffnet nicht (review AFTER_END, FOLLOW_UP_STARTED), beendet 2:1" \
    "taken|review:AFTER_END|2:1|finished|AFTER_END:REOPEN:FOLLOW_UP_STARTED|review:AFTER_END:REOPEN:Olli:offen" \
    "$r|$(row "$(M v5)")|$(reviews_of "$(M v5)")|$(list_for "$U_OLLI" "$(E v5-olli-oeffnet)")"

  # --- @SL-266 Z. 4: Spiel um Platz 3 (Folgespiel des Verlierers, verweist nur ueber origin_b auf das Spiel) laeuft: kein Fortsetzen, „Korrigieren“ bleibt --
  end_match v6 206 20 >/dev/null
  end="$(end_match v6b 216 20)"
  q "INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, scheduled_start, phase, is_final, origin_a, origin_b)
     VALUES ('$(M v6-platz3)', '$T_CUP', 2, 316, '$TN', '$TS', 14, '15:30', 'thirdPlace', true,
             jsonb_build_object('kind', 'matchResult', 'matchId', '$(M v6)', 'role', 'loser'),
             jsonb_build_object('kind', 'matchResult', 'matchId', '$(M v6b)', 'role', 'loser'));" | grep -i "error" >&2
  send "$U_TOM" "$D_TOM" "$(M v6-platz3)" "$(evj MATCH_START "$(E v6-platz3-start)" "$(now_ms)" null)" >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" v6b "$end")"
  check V "V6 [Server] @SL-266 Z. 4 Spiel 14 (Platz 3, Verlierer, Herkunft nur ueber origin_b) laeuft: das Fortsetzen oeffnet nicht (review AFTER_END, FOLLOW_UP_STARTED), Spiel 11 bleibt beendet" "review:AFTER_END|AFTER_END:REOPEN:FOLLOW_UP_STARTED|finished" \
    "$(results "$out")|$(reviews_of "$(M v6b)")|$(q "SELECT match_status FROM public.matches WHERE id = '$(M v6b)';")"
  out="$(correct v6b 2 2)"
  check V "V6 [Server] @SL-266 Z. 4 „Korrigieren“ bleibt erreichbar: Olli korrigiert Spiel 11 auf 2:2, angenommen, beendet" "accepted|finished|2:2" "$(results "$out")|$(state_of "$out")"

  # --- @SL-266 Z. 5: Spiel um Platz 3 noch nicht angepfiffen: das Fortsetzen geht („Weiterruecken des Verlierers zurueckgedreht“: scripts/ko-fortsetzen-check.sh) --
  end="$(end_match v15 220 20)"
  q "INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, scheduled_start, phase, is_final, origin_a, origin_b)
     VALUES ('$(M v15-platz3)', '$T_CUP', 2, 320, '$TN', '$TS', 14, '15:30', 'thirdPlace', true,
             jsonb_build_object('kind', 'matchResult', 'matchId', '$(M v15)', 'role', 'loser'), NULL);" | grep -i "error" >&2
  out="$(reopen "$U_TOM" "$D_TOM" v15 "$end")"
  check V "V15 [Server] @SL-266 Z. 5 (nur „Fortsetzen wird angeboten“; Zurueckdrehen: scripts/ko-fortsetzen-check.sh) Spiel 14 um Platz 3 noch nicht angepfiffen: das Fortsetzen oeffnet, Spiel 11 laeuft 2:1, kein Klaerungseintrag" "accepted|running|2:1|" \
    "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M v15)")"

  # --- @SL-267 Z. 1: Toms Fortsetzen kommt zuerst, Ollis danach ------------------------------------------------------------------
  end="$(end_match s1 211 20)"
  out="$(reopen "$U_TOM" "$D_TOM" s1 "$end")"
  r="$(send "$U_OLLI" "$D_OLLI" "$(M s1)" "$(evj REOPEN "$(E s1-olli)" "$(now_ms)" 560000)")"
  check V "V7 [Server] @SL-267 Z. 1 Toms Fortsetzen zuerst, Ollis innerhalb einer Sekunde danach: Spiel 11 laeuft einmal weiter, Ollis Geraet bekommt „schon fortgesetzt“ (INVALID_TRANSITION, ALREADY_CONTINUED), aendert nichts" \
    "accepted|rejected:INVALID_TRANSITION:ALREADY_CONTINUED|running|1|2:1" \
    "$(results "$out")|$(results "$r")|$(state_of "$r" | cut -d'|' -f1)|$(q "SELECT count(*) FROM public.match_events WHERE match_id = '$(M s1)' AND type = 'REOPEN';")|$(state_of "$r" | cut -d'|' -f2)"

  # --- @SL-267 Z. 2: Ollis Fortsetzen kommt zuerst, Toms danach ------------------------------------------------------------------
  end="$(end_match s2 212 20)"
  r="$(olli_reopen s2 212)"
  out="$(reopen "$U_TOM" "$D_TOM" s2 "$end")"
  check V "V8 [Server] @SL-267 Z. 2 (Variante ohne Epoche, nicht maßgeblich) Ollis Fortsetzen zuerst, Toms danach: Spiel 11 laeuft einmal weiter, Toms Geraet bekommt „schon fortgesetzt“ (nicht „anderes Geraet steuert“) und aendert nichts" \
    "taken|accepted|rejected:INVALID_TRANSITION:ALREADY_CONTINUED|1" \
    "$r|$(results "$out")|$(q "SELECT count(*) FROM public.match_events WHERE match_id = '$(M s2)' AND type = 'REOPEN';")"

  # --- @SL-267 Z. 2 auf dem echten Weg (K1): Toms Geraet stempelt seine Steuer-Epoche, die Uebernahme durch Olli hat sie inzwischen erhoeht ------------------
  # (G19: Tom stempelt Epoche 1, Olli uebernimmt). Ohne die Vorrangregel kaeme Toms Fortsetzen als CONTROL_LOST in die Klaerungsliste statt „schon fortgesetzt“.
  end="$(end_match s2b 218 20)"
  r="$(olli_reopen s2b 218)"
  out="$(send "$U_TOM" "$D_TOM" "$(M s2b)" "$(evj REOPEN "$(E s2b-fortsetzen)" "$(( end + 20000 ))" 560000 | jq -c '.controlEpoch = 1')")"
  check V "V8b [Server] @SL-267 Z. 2 (maßgeblich) Ollis Fortsetzen zuerst (Uebernahme, Epoche 2), Toms danach mit seiner Epoche 1: „schon fortgesetzt“ (nicht CONTROL_LOST), keine Klaerungszeile, genau ein Fortsetzen im Log" \
    "taken|accepted|rejected:INVALID_TRANSITION:ALREADY_CONTINUED||1" \
    "$r|$(results "$out")|$(reviews_of "$(M s2b)")|$(q "SELECT count(*) FROM public.match_events WHERE match_id = '$(M s2b)' AND type = 'REOPEN';")"

  # --- @SL-267 Z. 3: die Korrektur (Olli, 2:2) kommt zuerst, Toms Fortsetzen danach -----------------------------------------------
  end="$(end_match s3 213 20)"
  correct s3 2 2 >/dev/null
  out="$(reopen "$U_TOM" "$D_TOM" s3 "$end")"
  check V "V9 [Server] @SL-267 Z. 3 Korrektur auf 2:2 zuerst, Toms Fortsetzen danach: das Fortsetzen oeffnet nicht (review AFTER_END), Spiel 11 bleibt beendet mit 2:2" "review:AFTER_END|finished|2:2" \
    "$(results "$out")|$(state_of "$out")"
  check V "V9 [Server] @SL-267 Z. 3 @ZM-180 Spielzeile, Monitor und Zuschauer-Seite zeigen weiter „beendet“ 2:2" "2:2|finished|finished|2:2|finished|2:2" \
    "$(row "$(M s3)")|$(q "SELECT harness.monitor('$(M s3)');")|$(q "SELECT harness.viewer('$(M s3)');")"
  check V "V9 [Server] @SL-267 Z. 3 die Turnierleitung findet „Spiel fortsetzen“ in der Klaerungsliste (AFTER_END, CORRECTED_AFTER_END, offen, von Tom)" "AFTER_END:REOPEN:CORRECTED_AFTER_END|review:AFTER_END:REOPEN:Tom:offen" \
    "$(reviews_of "$(M s3)")|$(list_for "$U_OLLI" "$(E s3-fortsetzen)")"

  # --- Gegenbeispiele zu Z. 3 ---------------------------------------------------------------------------------------------------------
  end="$(end_match s3g 214 20)"
  correct s3g 2 2 >/dev/null
  r="$(olli_reopen s3g 214)"
  check V "V10 [Server] Gegenbeispiel zu @SL-267 Z. 3: die Turnierleitung selbst oeffnet nach ihrer Korrektur weiter ohne Frist (Wieder oeffnen ist ihre bewusste Entscheidung): angenommen, laeuft" "taken|accepted" "$r"
  end="$(end_match s3h 215 20)"
  correct s3h 2 2 >/dev/null
  olli_reopen s3h 215 >/dev/null
  out="$(send "$U_OLLI" "$D_OLLI" "$(M s3h)" "$(evj MATCH_END "$(E s3h-ende2)" "$(now_ms)" 600000)")"
  q "SELECT harness.take('$U_TOM', 215, '$D_TOM');" >/dev/null
  r="$(send "$U_TOM" "$D_TOM" "$(M s3h)" "$(evj REOPEN "$(E s3h-fortsetzen)" "$(( $(now_ms) + 5000 ))" 560000)")"
  check V "V11 [Server] Gegenbeispiel zu @SL-267 Z. 3: nach der Korrektur wurde das Spiel von der Turnierleitung wieder geoeffnet und erneut beendet; ein spaeteres Fortsetzen von Tom (frische Frist) gilt nicht als „nach der Korrektur“" \
    "accepted|finished|accepted|running" "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(results "$r")|$(state_of "$r" | cut -d'|' -f1)"

  # --- Zusatz (ohne Kennung, „alle Wege zum selben Zustand“): Golden Goal beendet das K.-o.-Halbfinale, das Folgespiel ist angepfiffen -> auch dann kein Fortsetzen ----
  q "UPDATE public.tournaments SET finals_config = '{\"tiebreaker\": \"goldenGoal\", \"tiebreakerDuration\": 5}'::jsonb WHERE id = '$T_CUP';" >/dev/null
  end="$(gg_end v13 207 5 11)"
  q "INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, scheduled_start, phase, is_final, origin_a, origin_b)
     VALUES ('$(M v13-fin)', '$T_CUP', 2, 307, '$TN', '$TS', 15, '16:00', 'final', true,
             jsonb_build_object('kind', 'matchResult', 'matchId', '$(M v13)', 'role', 'winner'),
             jsonb_build_object('kind', 'matchResult', 'matchId', '$(M v13)', 'role', 'loser'));" | grep -i "error" >&2
  fin_start v13
  out="$(reopen_gg "$U_TOM" "$D_TOM" v13 "$end" 10000)"
  check V "V13 [Server] Zusatz (ohne Kennung): das Halbfinale endete durch ein Golden Goal, das Folgespiel ist angepfiffen: das Fortsetzen oeffnet nicht (review AFTER_END, FOLLOW_UP_STARTED), 1:0 bleibt beendet, das Tor bleibt stehen" \
    "review:AFTER_END|finished|1:0|AFTER_END:REOPEN:FOLLOW_UP_STARTED" "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M v13)")"

  # --- Ausnahme „Wertung zuruecknehmen“ (Plan, Alle Wege): Nichtantritt-Wertung eines K.-o.-Halbfinals, Folgespiel schon angepfiffen: das Zuruecknehmen bleibt moeglich ----
  add_match v14 219
  q "INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, scheduled_start, phase, is_final, origin_a, origin_b)
     VALUES ('$(M v14-fin)', '$T_CUP', 2, 319, '$TN', '$TS', 15, '16:00', 'final', true,
             jsonb_build_object('kind', 'matchResult', 'matchId', '$(M v14)', 'role', 'winner'),
             jsonb_build_object('kind', 'matchResult', 'matchId', '$(M v14)', 'role', 'loser'));" | grep -i "error" >&2
  send "$U_OLLI" "$D_OLLI" "$(M v14)" "$(evp RESULT_ENTRY "$(E v14-wertung)" "$(now_ms)" null "$(jq -cn --arg a "$TN" --arg b "$TS" '{scores: {($a): 0, ($b): 2}, forfeit: {absent: "A"}}')")" >/dev/null
  fin_start v14
  out="$(send "$U_OLLI" "$D_OLLI" "$(M v14)" "$(evj REOPEN "$(E v14-zurueck)" "$(now_ms)" null)")"
  check V "V14 [Server] Ausnahme (ohne Kennung): „Wertung zuruecknehmen“ bei angepfiffenem Folgespiel (Finale laeuft) wird angenommen, das Halbfinale wird wieder angesetzt, keine Klaerung" "accepted|scheduled||running" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)|$(reviews_of "$(M v14)")|$(q "SELECT match_status FROM public.matches WHERE id = '$(M v14-fin)';")"

  # --- @SL-267 Z. 4: das Fortsetzen kam zuerst, die Korrektur danach -- BEKANNTER BEFUND (nicht Teil von 20261213_001) ------------------
  end="$(end_match s4 217 20)"
  reopen "$U_TOM" "$D_TOM" s4 "$end" >/dev/null
  out="$(correct s4 2 2)"
  check_befund V "V12 [Server] @SL-267 Z. 4 Fortsetzen zuerst, Korrektur auf 2:2 danach: Soll (Weg a) = Spiel bleibt beendet mit 2:2 und das Fortsetzen liegt in der Klaerungsliste; Ist = die Korrektur wird abgelehnt, das Spiel laeuft weiter" \
    "accepted|finished|2:2|AFTER_END:REOPEN:CORRECTED_AFTER_END" "$(results "$out")|$(state_of "$out")|$(reviews_of "$(M s4)")"
}

# Rechte-Assertions als ci_schema_reader; neue Namen; Namensliste = db-drift-check.sh; Zuordnung.
after_assertions() {
  awk -v pat="    $1)" '$0 == pat {f = 1; next} f && /echo "/ {sub(/^[^"]*"/, ""); sub(/".*$/, ""); print; exit} f && /;;/ {exit}' \
    "$REPO_ROOT/scripts/db-drift-check.sh"
}
run_assertions() {
  local priv names_sql names_sh a later="" f
  priv="$( { echo "GRANT ci_schema_reader TO postgres; SET ROLE ci_schema_reader;"; cat "$REPO_ROOT/scripts/db_privilege_assertions.sql"; } | psql_value 2>&1)" || priv="nicht ausfuehrbar: $priv"
  for f in ${AFTER[@]+"${AFTER[@]}"}; do later="$later $(after_assertions "$(basename "$f")")"; done
  later="$later $(after_assertions "$WEICHEN_NAME") $(after_assertions "$KORR_NAME") $(after_assertions "$SIEGER_NAME")"
  check S "Rechte-Assertion: keine Zeile |f" "" "$(grep -v '|t$' <<<"$priv" | { if [[ -n "${later// /}" ]]; then grep -vE "^($(echo $later | tr ' ' '|'))\\|"; else cat; fi; } || true)"
  for a in $NEW_ASSERTIONS; do
    check S "Rechte-Assertion: $a vorhanden und |t" "$a|t" "$(grep -E "^$a\|" <<<"$priv" || true)"
  done
  names_sql="$(grep -E '^[a-z0-9-]+\|[tf]$' <<<"$priv" | cut -d'|' -f1 | sort)"
  names_sh="$(awk '/^PRIVILEGE_ASSERTION_NAMES=\(/{f=1; next} f && /^\)/{exit} f' "$REPO_ROOT/scripts/db-drift-check.sh" | grep -oE '^  "[a-z0-9-]+"' | tr -d ' "' | sort)"
  check S "Namensliste PRIVILEGE_ASSERTION_NAMES = Namen der SQL-Datei (diff leer)" "" "$(diff <(echo "$names_sh") <(echo "$names_sql") || true)"
  check S "Drift-Check-Zuordnung: pending_assertions_for nennt fuer $TARGET_NAME genau die neuen Namen" "$NEW_ASSERTIONS" "$(after_assertions "$TARGET_NAME")"
}

# ---------------------------------------------------------------------------------------------------------
start_container "$MODE"
echo "Baseline + ${#BEFORE[@]} Migration(en) vor $TARGET_NAME einspielen..." >&2
psql_stdin < "$BASELINE_FILE" >/dev/null || { echo "::error::Baseline scheitert" >&2; exit 1; }
for f in "${BEFORE[@]}"; do psql_stdin < "$f" >/dev/null || { echo "::error::Migration scheitert: $f" >&2; exit 1; }; done
setup_data

if [[ "$MODE" == "without-frist" ]]; then
  # Gegenprobe PR-5: alle Migrationen ausser 20261210_001 -- die N-Pruefungen muessen rot sein.
  apply_target >/dev/null || { echo "::error::Zieldatei scheitert" >&2; exit 1; }
  for f in ${AFTER[@]+"${AFTER[@]}"}; do
    [[ "$(basename "$f")" == "$FRIST_NAME" ]] && continue
    psql_stdin < "$f" >/dev/null || { echo "::error::Migration scheitert: $f" >&2; exit 1; }
  done
  run_frist_probes
  summary
  if [[ "$(dev_of N)" -gt 0 ]]; then
    echo "Ohne $FRIST_NAME: N rot ($(dev_of N) Abweichung(en)) -- Gegenprobe wie verlangt."
    exit 0
  fi
  echo "::error::Ohne $FRIST_NAME muessen die N-Pruefungen rot sein, sind es aber nicht."
  exit 1
fi

# --- PR-9 Teil A: Weichen (Kategorie V) -----------------------------------------------------------------------------
weichen_vorbereiten() { # Ziel-Datei und alle anderen spaeteren Migrationen (ohne die Weichen) einspielen
  apply_target >/dev/null || { echo "::error::Zieldatei scheitert" >&2; exit 1; }
  for f in ${AFTER[@]+"${AFTER[@]}"}; do
    psql_stdin < "$f" >/dev/null || { echo "::error::Migration scheitert: $f" >&2; exit 1; }
  done
}
if [[ "$MODE" == "nur-weichen" ]]; then
  weichen_vorbereiten
  psql_stdin < "$WEICHEN_FILE" >/dev/null || { echo "::error::$WEICHEN_NAME scheitert" >&2; exit 1; }
  run_weichen_probes
  summary
  [[ "$(total_dev)" -eq 0 ]] && exit 0
  echo "::error::$(total_dev) Abweichung(en):$FAILED"
  exit 1
fi

if [[ "$MODE" == "without-weichen" ]]; then
  # Gegenprobe PR-9 Teil A: alle Migrationen ausser 20261213_001 -- die V-Pruefungen muessen rot sein.
  weichen_vorbereiten
  run_weichen_probes
  summary
  wfehlt=""
  for vn in V1 V2 V5 V6 V7 V8 V8b V9 V13; do
    grep -qF "[V] $vn [Server]" <<<"$FAILED" || wfehlt="$wfehlt $vn"
  done
  if [[ "$(dev_of V)" -gt 0 && -z "$wfehlt" ]]; then
    echo "Ohne $WEICHEN_NAME: V rot ($(dev_of V) Abweichung(en), V1 V2 V5 V6 V7 V8 V8b V9 V13 namentlich) -- Gegenprobe wie verlangt."
    exit 0
  fi
  [[ -n "$wfehlt" ]] && echo "::error::Ohne $WEICHEN_NAME nicht rot:$wfehlt"
  echo "::error::Ohne $WEICHEN_NAME muessen die V-Pruefungen rot sein, sind es aber nicht."
  exit 1
fi

if [[ "$MODE" == "gegenprobe-weichen" ]]; then
  WMUT=(
    "W1|das Folgespiel zaehlt auch ohne Anpfiff|AND (m3.actual_start IS NOT NULL OR m3.match_status IN ('running', 'paused'))|AND true"
    "W2|zweites Fortsetzen wird nicht erkannt (ALREADY_CONTINUED entfaellt)|        IF v_event ->> 'type' = 'REOPEN' AND NOT v_forfeit_reopen AND v_state ->> 'status' = ANY (c_live_states)|        IF false AND v_event ->> 'type' = 'REOPEN' AND NOT v_forfeit_reopen AND v_state ->> 'status' = ANY (c_live_states)"
    "W3|die Antwort der Feldsteuerung bleibt vorn (NOT_CONTROLLER statt ALREADY_CONTINUED)|          v_control_reject := NULL;\\n          v_claim_pending := false;\\n          v_server_reject := v_already_reject;|          v_claim_pending := false;\\n          v_server_reject := v_already_reject;"
    "W4|Zweig CORRECTED_AFTER_END entfernt|        IF v_result ->> 'status' = 'accepted' AND v_reopen_corrected THEN|        IF false AND v_result ->> 'status' = 'accepted' AND v_reopen_corrected THEN"
    "W5|auch die Turnierleitung wird nach ihrer Korrektur gesperrt|IF v_event ->> 'type' = 'REOPEN' AND v_actor = 'helper' AND NOT v_forfeit_reopen|IF v_event ->> 'type' = 'REOPEN' AND NOT v_forfeit_reopen"
    "W6|eine fruehere Korrektur sperrt auch nach erneutem Oeffnen und Beenden|            SELECT c.seq > coalesce(|            SELECT true OR c.seq > coalesce("
    "W7|Zweig FOLLOW_UP_STARTED entfernt|        IF v_result ->> 'status' = 'accepted' AND v_reopen_ko_follow_id IS NOT NULL THEN|        IF false AND v_result ->> 'status' = 'accepted' AND v_reopen_ko_follow_id IS NOT NULL THEN"
    "W8|origin_b wird nicht beachtet|                  OR (m3.origin_b ->> 'kind' = 'matchResult' AND m3.origin_b ->> 'matchId' = v_match.id::text))|                  OR false)"
    "W9|Fail-fast laesst fremde Fassung durch|  IF md5(v_append) NOT IN |  IF false AND md5(v_append) NOT IN "
    "W10|ein zweites Fortsetzen mit verlorenem Steuer (alte Epoche) kommt als CONTROL_LOST in die Klaerung|        IF v_already_reject IS NOT NULL THEN\n          v_route := NULL;\n        END IF;|"
    "W11|Wertung zuruecknehmen sperrt bei angepfiffenem Folgespiel mit|        IF v_event ->> 'type' = 'REOPEN' AND NOT v_forfeit_reopen THEN\n          SELECT m3.id|        IF v_event ->> 'type' = 'REOPEN' THEN\n          SELECT m3.id"
  )
  weichen_vorbereiten
  wnot=()
  for mut in "${WMUT[@]}"; do
    IFS='|' read -r mid mtext mfrom mto <<<"$mut"
    mutated="$WORK_DIR/$mid.sql"
    if ! python3 - "$WEICHEN_FILE" "$mutated" "$mfrom" "$mto" <<'PY'
import sys
src, dst = sys.argv[1], sys.argv[2]
frm = sys.argv[3].replace('\\n', '\n')
to = sys.argv[4].replace('\\n', '\n')
text = open(src, encoding='utf-8').read()
if text.count(frm) != 1:
    sys.exit(f"Mutation: Stelle nicht genau einmal gefunden: {frm!r} ({text.count(frm)}x)")
open(dst, 'w', encoding='utf-8').write(text.replace(frm, to))
PY
    then
      echo "::error::Mutation $mid nicht anwendbar"; exit 1
    fi
    reset_counts
    echo "=== $mid: $mtext" >&2
    # frischer Stand: die Fassung 20261212_001 direkt einspielen, dann die Mutante
    { echo "BEGIN;"; fn_block "$GG_FILE" "$APPEND_HEAD"; echo "COMMIT;"; } | psql_stdin >/dev/null 2>&1
    if ! psql_stdin < "$mutated" >"$WORK_DIR/$mid.apply" 2>&1; then
      echo "ROT   $mid $mtext (Einspielen scheitert: $(head -c 160 "$WORK_DIR/$mid.apply"))"
      continue
    fi
    { run_weichen_failfast "$mutated"; run_weichen_probes; } > "$WORK_DIR/$mid.log" 2>&1
    q "SET session_replication_role = replica;
       DELETE FROM public.match_reviews; DELETE FROM public.match_event_authors; DELETE FROM public.match_events;
       DELETE FROM public.matches; DELETE FROM public.field_control_log; DELETE FROM public.field_control;
       SET session_replication_role = origin;" >/dev/null
    if [[ "$(total_dev)" -gt 0 ]]; then
      echo "ROT   $mid $mtext ($(total_dev) Abweichung(en): $(grep '^ABWEICHUNG' "$WORK_DIR/$mid.log" | cut -c13-22 | sed 's/ *$//' | paste -sd',' -))"
    else
      echo "GRUEN $mid $mtext -- Mutation nicht erkannt"
      wnot+=("$mid")
    fi
  done
  if [[ ${#wnot[@]} -eq 0 ]]; then
    echo "Gegenprobe Weichen: ${#WMUT[@]} von ${#WMUT[@]} Mutationen rot."
    exit 0
  fi
  echo "::error::Gegenprobe Weichen: nicht erkannt: ${wnot[*]}"
  exit 1
fi

if [[ "$MODE" == "nur-golden-goal" ]]; then
  apply_target >/dev/null || { echo "::error::Zieldatei scheitert" >&2; exit 1; }
  for f in ${AFTER[@]+"${AFTER[@]}"}; do
    psql_stdin < "$f" >/dev/null || { echo "::error::Migration scheitert: $f" >&2; exit 1; }
  done
  run_gg_probes
  summary
  [[ "$(total_dev)" -eq 0 ]] && exit 0
  echo "::error::$(total_dev) Abweichung(en):$FAILED"
  exit 1
fi

if [[ "$MODE" == "without-golden-goal" ]]; then
  # Gegenprobe @SL-279: alle Migrationen ausser 20261212_001 -- die Pruefungen N14 bis N21 muessen rot sein.
  apply_target >/dev/null || { echo "::error::Zieldatei scheitert" >&2; exit 1; }
  for f in ${AFTER[@]+"${AFTER[@]}"}; do
    [[ "$(basename "$f")" == "$GG_NAME" ]] && continue
    psql_stdin < "$f" >/dev/null || { echo "::error::Migration scheitert: $f" >&2; exit 1; }
  done
  run_gg_probes
  summary
  if [[ "$(dev_of N)" -gt 0 ]]; then
    echo "Ohne $GG_NAME: N rot ($(dev_of N) Abweichung(en)) -- Gegenprobe wie verlangt."
    exit 0
  fi
  echo "::error::Ohne $GG_NAME muessen die N-Pruefungen (Golden Goal) rot sein, sind es aber nicht."
  exit 1
fi

if [[ "$MODE" == "without-migration" ]]; then
  run_probes
  summary
  if [[ "$(dev_of A)" -gt 0 && "$(dev_of P)" -eq 0 ]]; then
    echo "Ohne Migration: A rot, P gruen -- Gegenprobe wie verlangt."
    exit 0
  fi
  echo "::error::Ohne Migration nicht wie verlangt (A=$(dev_of A) muss > 0 sein, P=$(dev_of P) muss 0 sein)."
  exit 1
fi

if [[ "$MODE" == "gegenprobe" ]]; then
  MUTATIONS=(
    "M7|Zweig entfernt: das Fortsetzen wird nie zur Klaerung gelegt|        IF v_result ->> 'status' = 'accepted' AND v_reopen_follow_id IS NOT NULL THEN|        IF false AND v_result ->> 'status' = 'accepted' AND v_reopen_follow_id IS NOT NULL THEN"
    "M8|Rueckfall bei unbekanntem Anpfiff entfernt|                  OR (m2.match_status IN ('running', 'paused')\n                      AND (m2.actual_start IS NULL OR v_match.actual_start IS NULL)))|                  OR false)"
    "M9|beendetes spaeteres Spiel zaehlt nicht (nur laeuft/pausiert, F3)|(m2.actual_start IS NOT NULL AND v_match.actual_start IS NOT NULL\n                      AND m2.actual_start > v_match.actual_start)|(m2.actual_start IS NOT NULL AND v_match.actual_start IS NOT NULL\n                      AND m2.actual_start > v_match.actual_start AND m2.match_status IN ('running', 'paused'))"
    "M10|ausgefallene Spiele zaehlen mit|             AND m2.match_status IS DISTINCT FROM 'skipped'\n|"
    "M11|das Feld wird nicht beachtet (jedes Spiel des Turniers)|AND m2.field = v_match.field AND m2.id <> v_match.id|AND m2.id <> v_match.id"
    "M12|Wertung zuruecknehmen wird mitgesperrt|IF v_event ->> 'type' = 'REOPEN' AND NOT v_forfeit_reopen THEN\n          SELECT m2.id|IF v_event ->> 'type' = 'REOPEN' THEN\n          SELECT m2.id"
    "M13|falscher Grund (CONTROL_LOST statt AFTER_END)|                                                v_uid, p_device_id, 'AFTER_END',\n                                                jsonb_build_object('why', 'FOLLOW_MATCH_STARTED'|                                                v_uid, p_device_id, 'CONTROL_LOST',\n                                                jsonb_build_object('why', 'FOLLOW_MATCH_STARTED'"
    "M15|das Turnier wird nicht beachtet (gleiche Feldnummer in anderem Turnier)|WHERE m2.tournament_id = v_match.tournament_id AND m2.field = v_match.field|WHERE m2.field = v_match.field"
    "M14|Fail-fast laesst fremde Fassung durch|  IF md5(v_append) NOT IN |  IF false AND md5(v_append) NOT IN "
    "M16|aelteres laufendes oder pausiertes Spiel sperrt wieder (Regel D gekippt)|             AND (   (m2.actual_start IS NOT NULL AND v_match.actual_start IS NOT NULL|             AND (   (m2.match_status IN ('running', 'paused'))\n                  OR (m2.actual_start IS NOT NULL AND v_match.actual_start IS NOT NULL"
    "M17|Meldung nennt das LETZTE statt das erste spaeter angepfiffene Spiel|ORDER BY m2.actual_start ASC NULLS LAST, m2.id|ORDER BY m2.actual_start DESC NULLS LAST, m2.id"
  )
  not_killed=()
  for mut in "${MUTATIONS[@]}"; do
    IFS='|' read -r mid mtext mfrom mto <<<"$mut"
    mutated="$WORK_DIR/$mid.sql"
    if ! python3 - "$TARGET_FILE" "$mutated" "$mfrom" "$mto" <<'PY'
import sys
src, dst = sys.argv[1], sys.argv[2]
frm = sys.argv[3].replace('\\n', '\n')
to = sys.argv[4].replace('\\n', '\n')
text = open(src, encoding='utf-8').read()
if text.count(frm) != 1:
    sys.exit(f"Mutation: Stelle nicht genau einmal gefunden: {frm!r} ({text.count(frm)}x)")
open(dst, 'w', encoding='utf-8').write(text.replace(frm, to))
PY
    then
      echo "::error::Mutation $mid nicht anwendbar"; exit 1
    fi
    reset_counts
    echo "=== $mid: $mtext" >&2
    # je Mutation ein frischer Stand: zuruecksetzen auf die Fassung 20261118_009 (Rueckweg) und die Mutante einspielen
    if [[ "$(q "SELECT position('20261204_001' IN prosrc) > 0 FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');")" == "t" ]]; then
      # die Mutante hat eine andere Pruefsumme als der Rueckweg-Waechter erwartet: die Fassung 20261118_009 direkt einspielen
      { echo "BEGIN;"; fn_block "$BASE_FILE" "$APPEND_HEAD"; echo "COMMIT;"; } | psql_stdin >/dev/null 2>&1
    fi
    if ! apply_target "$mutated" >"$WORK_DIR/$mid.apply" 2>&1; then
      echo "ROT   $mid $mtext (Einspielen scheitert: $(head -c 160 "$WORK_DIR/$mid.apply"))"
      continue
    fi
    { run_failfast "$mutated"; run_probes; } > "$WORK_DIR/$mid.log" 2>&1
    # Wegwerf-Container: Spiele und Eintraege der Proben entfernen (Schutz-Trigger fuer diesen Schritt aus), naechste Mutante
    q "SET session_replication_role = replica;
       DELETE FROM public.match_reviews; DELETE FROM public.match_event_authors; DELETE FROM public.match_events;
       DELETE FROM public.matches; DELETE FROM public.field_control_log; DELETE FROM public.field_control;
       SET session_replication_role = origin;" >/dev/null
    if [[ "$(total_dev)" -gt 0 ]]; then
      echo "ROT   $mid $mtext ($(total_dev) Abweichung(en): $(grep '^ABWEICHUNG' "$WORK_DIR/$mid.log" | cut -c13-22 | sed 's/ *$//' | paste -sd',' -))"
    else
      echo "GRUEN $mid $mtext -- Mutation nicht erkannt"
      not_killed+=("$mid")
    fi
  done
  if [[ ${#not_killed[@]} -eq 0 ]]; then
    echo "Gegenprobe: ${#MUTATIONS[@]} von ${#MUTATIONS[@]} Mutationen rot."
    exit 0
  fi
  echo "::error::Gegenprobe: nicht erkannt: ${not_killed[*]}"
  exit 1
fi

# --- normaler Lauf ------------------------------------------------------------------------------------------------
run_failfast "$TARGET_FILE"
q "ALTER FUNCTION match_engine.review_store(public.matches, jsonb, uuid, uuid, text, jsonb, bigint) RENAME TO review_store_fs_probe;" >/dev/null
F_DUMP="$(schema_dump)"
F_APPLY="$(apply_target 2>&1)"
F_EXIT=$?
check F "F4 ganze Datei ohne match_engine.review_store: Abbruch 'Voraussetzungen fehlen', append_match_events unveraendert (Schema identisch)" \
  "abbruch|1|identisch" \
  "$([[ "$F_EXIT" -ne 0 ]] && echo abbruch || echo "exit $F_EXIT")|$(grep -c 'Voraussetzungen fehlen' <<<"$F_APPLY")|$([[ "$(schema_dump)" == "$F_DUMP" ]] && echo identisch || echo verschieden)"
q "ALTER FUNCTION match_engine.review_store_fs_probe(public.matches, jsonb, uuid, uuid, text, jsonb, bigint) RENAME TO review_store;" >/dev/null

DUMP_BEFORE="$(schema_dump)"
COUNTS_BEFORE="$(counts "$DUMP_BEFORE")"
MD5_BEFORE="$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');")"
check S "md5 vorher = Fassung 20261118_009 (Soll der lesenden Vorpruefung live)" "$MD5_009" "$MD5_BEFORE"
echo "Migration einspielen..." >&2
apply_target >/dev/null || { echo "::error::$TARGET_NAME scheitert" >&2; exit 1; }
DUMP_AFTER="$(schema_dump)"
COUNTS_AFTER="$(counts "$DUMP_AFTER")"
for dim in tables columns functions triggers policies indexes rls_tables; do
  check S "Katalogzaehlung $dim: Zuwachs 0" "0" $(( $(count_of "$COUNTS_AFTER" "$dim") - $(count_of "$COUNTS_BEFORE" "$dim") ))
done
check S "Diff-Waechter: append_match_events = 20261118_009 + nur hinzugefuegte Zeilen (entfernt 0, hinzugefuegt > 0)" "0|ja" \
  "$(diff <(fn_block "$BASE_FILE" "$APPEND_HEAD") <(fn_block "$TARGET_FILE" "$APPEND_HEAD") | grep -c '^<' || true)|$([[ "$(diff <(fn_block "$BASE_FILE" "$APPEND_HEAD") <(fn_block "$TARGET_FILE" "$APPEND_HEAD") | grep -c '^>' || true)" -gt 0 ]] && echo ja || echo nein)"
check S "Rechte von append_match_events unveraendert (authenticated ja, anon nein), SECURITY DEFINER, search_path fest" 'true|false|true|{"search_path=public, pg_temp"}' \
  "$(q "SELECT has_function_privilege('authenticated', p.oid, 'EXECUTE') || '|' || has_function_privilege('anon', p.oid, 'EXECUTE') || '|' || p.prosecdef || '|' || p.proconfig::text FROM pg_proc p WHERE p.oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');")"
check S "md5(prosrc) nachher = Wert des Plans (Soll fuer Produktion, lokal aus dem Dateitext berechnet)" "$MD5_NEU" \
  "$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');")"
echo "md5(prosrc) nachher (Soll fuer Produktion):"
q "SELECT '    public.append_match_events ' || md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');"

run_probes
run_assertions

# --- W: idempotent -----------------------------------------------------------------------------------------------
STATE_SQL="SELECT (SELECT count(*) FROM public.match_events) || '|' || (SELECT count(*) FROM public.match_reviews) || '|' || (SELECT string_agg(coalesce(match_status, '-'), ',' ORDER BY id) FROM public.matches);"
STATE_W="$(q "$STATE_SQL")"
apply_target >/dev/null 2>&1
check W "zweites Einspielen laeuft (Exit 0)" "0" "$?"
check W "danach Daten und Schema unveraendert" "$STATE_W|identisch" "$(q "$STATE_SQL")|$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"

# --- X: Rueckweg --------------------------------------------------------------------------------------------------
check X "Rueckweg-Datei im Repo = Ausgabe von --print-rueckweg" "identisch" \
  "$(diff -q <(rueckweg_sql) "$ROLLBACK_FILE" >/dev/null 2>&1 && echo identisch || echo verschieden)"
rueckweg_sql | psql_stdin >/dev/null 2>"$WORK_DIR/rueckweg.err"
check X "Rueckweg laeuft (Exit 0)" "0|" "$?|$(head -c 200 "$WORK_DIR/rueckweg.err")"
check X "nach dem Rueckweg: Schema public + match_engine = vor der Migration (pg_dump identisch), md5 = 20261118_009" "identisch|$MD5_BEFORE" \
  "$([[ "$(schema_dump)" == "$DUMP_BEFORE" ]] && echo identisch || { diff <(echo "$DUMP_BEFORE") <(schema_dump) | head -20 >&2; echo verschieden; })|$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');")"
check X "nach dem Rueckweg: Daten unveraendert (Klaerungseintraege bleiben)" "$STATE_W" "$(q "$STATE_SQL")"
check X "Rueckweg ein zweites Mal -> Abbruch durch den Waechter, nichts geaendert" "1|identisch" \
  "$(rueckweg_sql | psql_value 2>&1 | grep -c 'nicht in der Fassung 20261204_001')|$([[ "$(schema_dump)" == "$DUMP_BEFORE" ]] && echo identisch || echo verschieden)"
end="$(end_match x1 30 300)"
start_next x1-folge 30 >/dev/null
take="$(q "SELECT harness.take('$U_OLLI', 30, '$D_OLLI');")"
out="$(reopen "$U_OLLI" "$D_OLLI" x1 "$end")"
check X "nach dem Rueckweg gilt wieder der Stand 20261118_009: Fortsetzen der Turnierleitung neben laufendem Folgespiel wird angewendet (alter Befund)" "taken|accepted|running" \
  "$take|$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
apply_target >/dev/null 2>&1
check X "danach erneut einspielbar (Exit 0, Schema = erstes Einspielen)" "0|identisch" "$?|$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"

for f in ${AFTER[@]+"${AFTER[@]}"}; do
  psql_stdin < "$f" >/dev/null || { check S "spaetere Migration laeuft: $(basename "$f")" "0" "1"; continue; }
  echo "OK    spaetere Migration laeuft: $(basename "$f")" >&2
done
[[ -f "$MIGRATIONS_DIR/$FRIST_NAME" ]] && run_frist_probes

# @SL-279: Golden Goal fortsetzen (20261212_001) -- nach allen Migrationen; danach der Rueckweg dieser Datei (X)
if [[ -f "$MIGRATIONS_DIR/$GG_NAME" ]]; then
  run_gg_probes
  GG_MD5="$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('match_engine.apply_effect(jsonb,jsonb,jsonb)');")|$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');")|$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public_view.match_events(uuid,boolean,boolean,boolean,boolean)');")"
  check S "20261212_001: md5(prosrc) von apply_effect, append_match_events und public_view.match_events nach dem Einspielen = Wert in der Datei (Fail-fast der Datei)"     "229034daed4e3a5ae2bb17276feee136|569491e1c4c7e962c6ec6e5b845cd8b9|5a3f3e4f4d0b6e5fe0b19e7b64fea070" "$GG_MD5"
  GG_DUMP="$(schema_dump)"
  psql_stdin < "$GG_ROLLBACK" >/dev/null 2>"$WORK_DIR/gg-rueckweg.err"
  check X "20261212_001: Rueckweg laeuft (Exit 0)" "0|" "$?|$(head -c 200 "$WORK_DIR/gg-rueckweg.err")"
  check X "20261212_001: nach dem Rueckweg gelten wieder die Fassungen 20261210_001 (apply_effect), 20261204_001 (append_match_events) und 20261124_001 (public_view.match_events)"     "113039b045921971854a449998d354ad|abd514dc4f21b78f9abd912d880cdd25|c697a68d6126b0ffb045551d3d39be51"     "$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('match_engine.apply_effect(jsonb,jsonb,jsonb)');")|$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');")|$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public_view.match_events(uuid,boolean,boolean,boolean,boolean)');")"
  goal="$(gg_end x20 89 5 11 5 100)"
  out="$(reopen_gg "$U_TOM" "$D_TOM" x20 "$goal" 10000)"
  check X "20261212_001: nach dem Rueckweg (alter Stand) nimmt der Server das Fortsetzen an, das beendende Tor bleibt stehen, 1:0 laeuft (Ist-Stand des alten Servers; deshalb bleibt die App-Taste nach Golden Goal bis zum Einspielen gesperrt, Teil B)" "accepted|running|1:0" "$(results "$out")|$(state_of "$out")"
  psql_stdin < "$MIGRATIONS_DIR/$GG_NAME" >/dev/null 2>&1
  check X "20261212_001: danach erneut einspielbar (Exit 0, Schema wie nach dem ersten Einspielen)" "0|identisch" "$?|$([[ "$(schema_dump)" == "$GG_DUMP" ]] && echo identisch || echo verschieden)"
  psql_stdin < "$MIGRATIONS_DIR/$GG_NAME" >/dev/null 2>&1
  check W "20261212_001: zweites Einspielen laeuft (Exit 0, idempotent)" "0" "$?"
fi

# PR-9 Teil A: Weichen beim Fortsetzen (20261213_001) -- nach allen anderen Migrationen; danach Schema, zweites Einspielen, Rueckweg (X)
if [[ -f "$WEICHEN_FILE" ]]; then
  run_weichen_failfast "$WEICHEN_FILE"
  WA_DUMP_BEFORE="$(schema_dump)"
  WA_COUNTS_BEFORE="$(counts "$WA_DUMP_BEFORE")"
  check S "20261213_001: md5 vorher = Fassung 20261212_001" "$MD5_GG_APPEND" \
    "$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');")"
  psql_stdin < "$WEICHEN_FILE" >/dev/null || { echo "::error::$WEICHEN_NAME scheitert" >&2; exit 1; }
  WA_DUMP_AFTER="$(schema_dump)"
  WA_COUNTS_AFTER="$(counts "$WA_DUMP_AFTER")"
  for dim in tables columns functions triggers policies indexes rls_tables; do
    check S "20261213_001: Katalogzaehlung $dim: Zuwachs 0" "0" $(( $(count_of "$WA_COUNTS_AFTER" "$dim") - $(count_of "$WA_COUNTS_BEFORE" "$dim") ))
  done
  check S "20261213_001: Diff-Waechter: append_match_events = 20261212_001 + nur hinzugefuegte Zeilen (entfernt 0, hinzugefuegt > 0)" "0|ja" \
    "$(diff <(fn_block "$GG_FILE" "$APPEND_HEAD") <(fn_block "$WEICHEN_FILE" "$APPEND_HEAD") | grep -c '^<' || true)|$([[ "$(diff <(fn_block "$GG_FILE" "$APPEND_HEAD") <(fn_block "$WEICHEN_FILE" "$APPEND_HEAD") | grep -c '^>' || true)" -gt 0 ]] && echo ja || echo nein)"
  check S "20261213_001: Rechte von append_match_events unveraendert (authenticated ja, anon nein), SECURITY DEFINER, search_path fest" 'true|false|true|{"search_path=public, pg_temp"}' \
    "$(q "SELECT has_function_privilege('authenticated', p.oid, 'EXECUTE') || '|' || has_function_privilege('anon', p.oid, 'EXECUTE') || '|' || p.prosecdef || '|' || p.proconfig::text FROM pg_proc p WHERE p.oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');")"
  check S "20261213_001: md5(prosrc) nachher = Wert in der Datei (Fail-fast, Soll fuer Produktion)" "$MD5_WEICHEN" \
    "$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');")"
  echo "md5(prosrc) nachher (Soll fuer Produktion):"
  q "SELECT '    public.append_match_events ' || md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');"
  WA_PRIV="$( { echo "GRANT ci_schema_reader TO postgres; SET ROLE ci_schema_reader;"; cat "$REPO_ROOT/scripts/db_privilege_assertions.sql"; } | psql_value 2>&1)" || WA_PRIV="nicht ausfuehrbar: $WA_PRIV"
  check S "20261213_001: Rechte-Assertion fortsetzen-weichen-append vorhanden und |t, Drift-Check-Zuordnung nennt sie" "fortsetzen-weichen-append|t|fortsetzen-weichen-append" \
    "$(grep -E '^fortsetzen-weichen-append\|' <<<"$WA_PRIV" || true)|$(after_assertions "$WEICHEN_NAME")"
  run_weichen_probes
  WA_STATE="$(q "$STATE_SQL")"
  psql_stdin < "$WEICHEN_FILE" >/dev/null 2>&1
  check W "20261213_001: zweites Einspielen laeuft (Exit 0), danach Daten und Schema unveraendert" "0|$WA_STATE|identisch" \
    "$?|$(q "$STATE_SQL")|$([[ "$(schema_dump)" == "$WA_DUMP_AFTER" ]] && echo identisch || echo verschieden)"
  check X "20261213_001: Rueckweg-Datei = die Funktion woertlich aus 20261212_001 (Diff leer)" "" \
    "$(diff <(fn_block "$GG_FILE" "$APPEND_HEAD") <(fn_block "$WEICHEN_ROLLBACK" "$APPEND_HEAD") || true)"
  psql_stdin < "$WEICHEN_ROLLBACK" >/dev/null 2>"$WORK_DIR/wa-rueckweg.err"
  check X "20261213_001: Rueckweg laeuft (Exit 0)" "0|" "$?|$(head -c 200 "$WORK_DIR/wa-rueckweg.err")"
  check X "20261213_001: nach dem Rueckweg: Schema = vorher (pg_dump identisch), md5 = Fassung 20261212_001" "identisch|$MD5_GG_APPEND" \
    "$([[ "$(schema_dump)" == "$WA_DUMP_BEFORE" ]] && echo identisch || echo verschieden)|$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');")"
  check X "20261213_001: nach dem Rueckweg: Daten unveraendert (Klaerungseintraege bleiben)" "$WA_STATE" "$(q "$STATE_SQL")"
  check X "20261213_001: Rueckweg ein zweites Mal -> Abbruch durch den Waechter, nichts geaendert" "1|identisch" \
    "$(psql_stdin < "$WEICHEN_ROLLBACK" 2>&1 | grep -c 'nicht in der Fassung 20261213_001')|$([[ "$(schema_dump)" == "$WA_DUMP_BEFORE" ]] && echo identisch || echo verschieden)"
  end="$(ko_semi x40 240)"
  fin_start x40
  out="$(reopen "$U_TOM" "$D_TOM" x40 "$end")"
  check X "20261213_001: nach dem Rueckweg gilt der alte Stand: das Fortsetzen oeffnet trotz angepfiffenem Folgespiel (Ist-Stand des alten Servers; deshalb kommt die App-Regel erst nach dem Einspielen, Teil B)" "accepted|running" \
    "$(results "$out")|$(state_of "$out" | cut -d'|' -f1)"
  psql_stdin < "$WEICHEN_FILE" >/dev/null 2>&1
  check X "20261213_001: danach erneut einspielbar (Exit 0, Schema wie nach dem ersten Einspielen)" "0|identisch" \
    "$?|$([[ "$(schema_dump)" == "$WA_DUMP_AFTER" ]] && echo identisch || echo verschieden)"
fi

# Korrektur-Paket PR C (20261223_001): nach den Weichen-Proben; Verhalten in scripts/korrektur-strafstoss-check.sh.
if [[ -f "$KORR_FILE" ]]; then
  psql_stdin < "$KORR_FILE" >/dev/null 2>"$WORK_DIR/korr.err"
  check S "20261223_001: spielt auf dem Stand nach 20261213_001 ein (Exit 0), md5(prosrc) von append_match_events = Wert in der Datei" "0||$MD5_KORR_APPEND" \
    "$?|$(head -c 200 "$WORK_DIR/korr.err")|$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('public.append_match_events(uuid,jsonb,integer,uuid)');")"
fi

echo
summary
if [[ "$(total_dev)" -gt 0 ]]; then
  echo "::error::$(total_dev) Abweichung(en):$FAILED"
  exit 1
fi
echo "Alle Pruefungen ohne Abweichung."
exit 0
