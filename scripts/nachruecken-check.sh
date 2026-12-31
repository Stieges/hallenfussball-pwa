#!/usr/bin/env bash
#
# nachruecken-check.sh — Container-Beweis fuer supabase/migrations/20261226_001_runde_und_achtelfinale.sql (M1, Plan
# Finalrunde Aufgabe B1.3a). Muster und Hilfen: scripts/ko-fortsetzen-check.sh, scripts/lib/group-completion-harness.sql.
#
# Proben aus dem Gherkin (Record Turniermodi): @TM-217 bis @TM-221, @TM-016, @TM-099, @TM-145, @TM-187 (Datenbank-Teil).
# Kategorien:
#   G  Gleichlauf: jede Zeile aus src/core/services/__tests__/fixtures/nachruecken.json durch match_engine.plan_group_sides
#      (Geraete-Seite: nachruecken.vorlage.test.ts)
#   P  Faelle ueber complete_group am echt erzeugten „Hallencup Nord“
#   H  Hinweise: hoechstens einer je Seite, schliessen und ersetzen
#   A  Alt gegen neu: eine und zwei Gruppen, kein Spiel angepfiffen -> gleiche Besetzung, Verlauf, Hinweise, Antwort
#   T  Verklemmungs-Probe in zwei Sitzungen
#   S  Rechte, Signatur, Phase Achtelfinale
#   W  zweites Einspielen; X Rueckweg; F Fail-fast
#
# Aufruf:
#   bash scripts/nachruecken-check.sh                  normaler Lauf, Exit 0 nur ohne Abweichung
#   bash scripts/nachruecken-check.sh --ohne-migration Faelle P und H ohne Migration (Rot-Beleg), Exit 1 bei Abweichungen
#   bash scripts/nachruecken-check.sh --gegenprobe     je Mutation M1-M3; Exit 0 nur, wenn jede die erwartete Pruefung rot faerbt
#   RACE_RUNS=10 bash scripts/nachruecken-check.sh     weniger Wiederholungen der Verklemmungs-Probe
#
# Eigener Wegwerf-Container ohne veroeffentlichten Port (nur docker exec), per trap entfernt. Nichts an Produktion/lokalem Stack.
set -euo pipefail

MODE="normal"
case "${1:-}" in
  "") ;;
  --gegenprobe) MODE="gegenprobe" ;;
  --ohne-migration) MODE="ohne" ;;
  *) echo "::error::Unbekannte Option: $1 (erlaubt: --gegenprobe, --ohne-migration)" >&2; exit 2 ;;
esac

POSTGRES_IMAGE="supabase/postgres:17.6.1.063" # wie ko-fortsetzen-check.sh
DOCKER_PLATFORM="${DOCKER_PLATFORM:-}"
RACE_RUNS="${RACE_RUNS:-30}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="$REPO_ROOT/supabase/migrations"
BASELINE_FILE="$MIGRATIONS_DIR/00000000000000_baseline_live_schema.sql"
TARGET_NAME="20261226_001_runde_und_achtelfinale.sql"
TARGET_FILE="$MIGRATIONS_DIR/$TARGET_NAME"
ROLLBACK_FILE="$REPO_ROOT/supabase/rollbacks/20261226_001_runde_und_achtelfinale_rollback.sql"
FIX_DIR="$REPO_ROOT/src/core/standings/__fixtures__"
CASES="$REPO_ROOT/src/core/services/__tests__/fixtures/nachruecken.json"
C="nachruecken-check-$$"
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/nachruecken-check.XXXXXX")"

command -v jq >/dev/null 2>&1 || { echo "::error::jq wird benoetigt." >&2; exit 1; }
[[ -f "$TARGET_FILE" && -f "$ROLLBACK_FILE" && -f "$CASES" ]] || { echo "::error::Migration, Rueckweg oder Prueffaelle fehlen." >&2; exit 1; }

source "$REPO_ROOT/scripts/lib/migrations-since-baseline.sh"
bash "$REPO_ROOT/scripts/lib/docker-abbild.sh" "$POSTGRES_IMAGE" || exit 1
NEWER_RAW="$(migrations_newer_than_baseline "$MIGRATIONS_DIR" "$BASELINE_FILE")" || exit 1
BEFORE=()
SEEN_TARGET=0
while IFS= read -r line; do
  [[ -z "$line" ]] && continue
  if [[ "$(basename "$line")" == "$TARGET_NAME" ]]; then SEEN_TARGET=1
  elif [[ "$SEEN_TARGET" -eq 0 ]]; then BEFORE+=("$line"); fi
done <<< "$NEWER_RAW"
[[ "$SEEN_TARGET" -eq 1 ]] || { echo "::error::$TARGET_NAME nicht in der Liste 'neuer als Baseline'." >&2; exit 1; }

cleanup() { local rc=$?; docker rm -f "$C" >/dev/null 2>&1 || true; if [[ -n "${KEEP_DIR:-}" ]]; then mkdir -p "$KEEP_DIR"; cp "$WORK_DIR"/*.txt "$KEEP_DIR"/ 2>/dev/null || true; fi; rm -rf "$WORK_DIR"; exit "$rc"; }
trap cleanup EXIT

psql_stdin() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$C" psql -U postgres -X -v ON_ERROR_STOP=1 -q; }
psql_value() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$C" psql -U postgres -X -v ON_ERROR_STOP=1 -q -tA; }
q() { psql_value <<<"$1" 2>&1 || true; }
schema_dump() { docker exec "$C" pg_dump -U postgres --schema-only --schema=public --schema=match_engine postgres | grep -vE '^\\(un)?restrict '; }

DEV=0
OKS=0
FAILED=""
check() { # check <Kategorie> <Name> <erwartet> <erhalten>
  if [[ "$3" == "$4" ]]; then
    OKS=$((OKS + 1)); echo "OK          [$1] $2"
  else
    DEV=$((DEV + 1)); echo "ABWEICHUNG  [$1] $2"; echo "    erwartet: $3"; echo "    erhalten: $4"
    FAILED="$FAILED"$'\n'"$2"
  fi
}

start_container() {
  docker run -d ${DOCKER_PLATFORM:+--platform "$DOCKER_PLATFORM"} --name "$C" -e POSTGRES_PASSWORD=postgres "$POSTGRES_IMAGE" >/dev/null
  local ready=0
  for _ in $(seq 1 480); do
    if [[ "$(docker logs "$C" 2>&1 | grep -c "database system is ready to accept connections" || true)" -ge 2 ]]; then ready=1; break; fi
    sleep 1
  done
  if [[ "$ready" -ne 1 ]]; then
    echo "::error::Container wurde nach 480s nicht bereit." >&2
    docker logs "$C" 2>&1 | tail -30 >&2
    exit 1
  fi
  for _ in $(seq 1 60); do docker exec "$C" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
}

# ---------------------------------------------------------------------------------------------------------
# Daten: „Hallencup Nord“ (Gruppen A/B, Halbfinale 1 = 1A gegen 2B, Halbfinale 2 = 1B gegen 2A), alle Gruppenspiele beendet
# ---------------------------------------------------------------------------------------------------------
A_SPIELE="FC Nord|SV Süd|2|1;FC Nord|TSV West|2|1;FC Nord|SC Ost|0|0;SV Süd|TSV West|2|1;SV Süd|SC Ost|2|0;TSV West|SC Ost|2|0"
B_SPIELE="DJK Berg|VfB Ufer|2|1;DJK Berg|SG Mitte|2|1;DJK Berg|TuS Tal|2|0;VfB Ufer|SG Mitte|2|1;VfB Ufer|TuS Tal|2|0;SG Mitte|TuS Tal|2|0"
A_NAMEN="FC Nord,SV Süd,TSV West,SC Ost"
B_NAMEN="DJK Berg,VfB Ufer,SG Mitte,TuS Tal"

entries() { # entries <tid> "A|B|x|y;..."
  local tid="$1" a b x y out sql=""
  while IFS='|' read -r a b x y; do
    [[ -z "$a" ]] && continue
    sql="$sql SELECT harness.entry('olli', '$tid', '$a', '$b', $x, $y);"
  done <<< "$(tr ';' '\n' <<<"$2")"
  out="$(q "$sql")"
  if grep -qv '^accepted$' <<<"$out"; then echo "::error::Vorbereitung: Ergebnis nicht angenommen ($out)" >&2; exit 1; fi
}

prepare_container() {
  local f owner
  start_container
  echo "Baseline + ${#BEFORE[@]} Migration(en) vor $TARGET_NAME einspielen..." >&2
  psql_stdin < "$BASELINE_FILE"
  for f in "${BEFORE[@]}"; do psql_stdin < "$f"; done
  psql_stdin < "$REPO_ROOT/scripts/lib/group-completion-harness.sql"
  { printf "INSERT INTO harness.doc VALUES ('group-state', \$J\$"; cat "$FIX_DIR/group-state.json"; printf "\$J\$::jsonb);\n"; } | psql_stdin
  owner="$(jq -r '.owner' "$FIX_DIR/group-state.json")"
  psql_stdin <<SQL
INSERT INTO harness.people VALUES ('olli', '$owner', false, NULL, NULL);
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', name || '@m1.test', 'x', now(),
       '{"provider":"email","providers":["email"]}', '{}', now(), now()
  FROM harness.people;
INSERT INTO public.profiles (id, display_name, email)
SELECT id, initcap(name), name || '@m1.test' FROM harness.people
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
SQL
  # Platzierungsspiele 5 und 7 (3A-3B, 4A-4B) bzw. Halbfinale der Ein-Gruppen-Lage (1-4, 2-3) als zusaetzliche Zeilen
  psql_stdin <<'SQL'
CREATE SCHEMA m1;
CREATE FUNCTION m1.spiel(p_tid uuid, p_tag text, p_a text, p_b text, p_final_type text) RETURNS uuid LANGUAGE plpgsql AS $fn$
DECLARE
  id uuid := harness.u('m1:' || p_tid || p_tag);
  oa jsonb := jsonb_build_object('kind', 'groupRank', 'group', split_part(p_a, ':', 1), 'rank', split_part(p_a, ':', 2)::int);
  ob jsonb := jsonb_build_object('kind', 'groupRank', 'group', split_part(p_b, ':', 1), 'rank', split_part(p_b, ':', 2)::int);
BEGIN
  PERFORM harness.ins('matches', jsonb_build_object('id', id, 'tournament_id', p_tid, 'round', 90, 'field', 1, 'is_final', true,
    'phase', 'final', 'final_type', p_final_type, 'label', p_tag, 'match_status', 'scheduled',
    'origin_a', oa, 'origin_b', ob, 'slot_a_source', oa, 'slot_b_source', ob));
  RETURN id;
END;
$fn$;
-- Besetzung, Hinweise und Verlauf ohne IDs und Zeiten (fuer den Vergleich alt gegen neu). Geordnet nach Spielname und Seite:
-- die Spiel-IDs (und damit die Schreibreihenfolge) sind je Kopie andere.
CREATE FUNCTION m1.bild(p_tid uuid) RETURNS text LANGUAGE sql STABLE AS $fn$
  SELECT coalesce((SELECT string_agg(m.label || ':' || harness.side(m.id, 'A') || ':' || harness.side(m.id, 'B') || ':' ||
                                     (m.reassigned_at IS NOT NULL)::text, ';' ORDER BY m.label)
                     FROM public.matches m WHERE m.tournament_id = p_tid AND m.is_final), '')
      || ' # ' || coalesce((SELECT string_agg(k, ',' ORDER BY k)
                              FROM (SELECT x.label || ':' || n.side || ':' || n.kind || ':' || harness.tname(n.origin_team_id) || '/' ||
                                           harness.tname(n.current_team_id) || CASE WHEN n.resolved_at IS NULL THEN '' ELSE ':erledigt' END AS k
                                      FROM public.bracket_notices n JOIN public.matches x ON x.id = n.match_id
                                     WHERE n.tournament_id = p_tid) y), '')
      || ' # ' || coalesce((SELECT string_agg(l.kind || coalesce('(' || coalesce(l.detail ->> 'side', '') || ',' ||
                                     harness.tname((l.detail ->> 'from')::uuid) || '>' || harness.tname((l.detail ->> 'to')::uuid) || ')', ''),
                                     ',' ORDER BY l.created_at, x.label, l.detail ->> 'side')
                              FROM public.bracket_log l LEFT JOIN public.matches x ON x.id = l.match_id WHERE l.tournament_id = p_tid AND l.kind <> 'complete_group'), '')
$fn$;
SQL
}

FAELLE=0
vorlage() { # vorlage <Name> -> TPL (Hallencup, beide Gruppen beendet, nichts abgeschlossen)
  local t
  t="$(q "SELECT harness.instantiate('hallencup', '$1');")"
  [[ "$t" =~ ^[0-9a-f-]{36}$ ]] || { echo "::error::Vorlage: $t" >&2; exit 1; }
  entries "$t" "$A_SPIELE"
  entries "$t" "$B_SPIELE"
  echo "$t"
}
clone() {
  local out
  FAELLE=$((FAELLE + 1))
  out="$(q "SELECT harness.clone('$1', 'probe-' || md5(random()::text || clock_timestamp()::text));")"
  [[ "$out" =~ ^[0-9a-f-]{36}$ ]] || { echo "::error::Kopie gescheitert: $out" >&2; exit 1; }
  echo "$out"
}
# abschluss <tid> <Gruppe> <Rangfolge> [offene Plaetze] – wie die App nach einer Korrektur (ein vorhandener Abschluss gilt als veraltet)
abschluss() {
  local open="${4:-}"
  [[ -n "$open" ]] || open='{}'
  q "UPDATE public.group_completions SET stale = true WHERE tournament_id = '$1' AND group_id = '$2';" >/dev/null
  q "SELECT harness.complete('olli', '$1', '$2', '$3', '$open', '[]', '{}', harness.state('$1', '$2'), false);"
}
offen_hinweise() { q "SELECT coalesce(string_agg(n.kind || ':' || harness.tname(n.origin_team_id) || '/' || harness.tname(n.current_team_id) || '@' || coalesce(m.label, '') || ':' || n.side, ' ; ' ORDER BY m.label, n.side, n.id), '') FROM public.bracket_notices n JOIN public.matches m ON m.id = n.match_id WHERE n.tournament_id = '$1' AND n.resolved_at IS NULL;"; }
paarung() { q "SELECT harness.tname(team_a_id) || ' – ' || harness.tname(team_b_id) FROM public.matches WHERE id = harness.hf('$1', '$2');"; }
beide() { echo "$(paarung "$1" A1) | $(paarung "$1" B1)"; }
anpfiff() { q "UPDATE public.matches SET match_status = 'running' WHERE id = harness.hf('$1', '$2');" >/dev/null; }
lauf() { # lauf <Vorlage> -> frisches Turnier, beide Gruppen mit der Ausgangsfolge abgeschlossen
  local t; t="$(clone "$1")"
  local a b
  a="$(abschluss "$t" A "$A_NAMEN")"; b="$(abschluss "$t" B "$B_NAMEN")"
  [[ "$a" == "ok" && "$b" == "ok" ]] || { echo "::error::Ausgangslage gescheitert: A=$a B=$b" >&2; exit 1; }
  echo "$t"
}

# ---------------------------------------------------------------------------------------------------------
# G: Gleichlauf
# ---------------------------------------------------------------------------------------------------------
run_gleichlauf() {
  local n i row got
  n="$(jq '.cases | length' "$CASES")"
  for ((i = 0; i < n; i++)); do
    row="$(jq -c ".cases[$i]" "$CASES")"
    got="$(q "WITH c AS (SELECT \$J\$$row\$J\$::jsonb AS j)
      SELECT CASE WHEN p = j -> 'expected' THEN 'gleich' ELSE p::text END FROM c,
      LATERAL (SELECT match_engine.plan_group_sides(j -> 'sides', j ->> 'groupId',
        ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(j -> 'ranking') x),
        ARRAY(SELECT x::integer FROM jsonb_array_elements_text(j -> 'openRanks') x)) AS p) r;")"
    check G "$(jq -r '.name' <<<"$row")" "gleich" "$got"
  done
}

# ---------------------------------------------------------------------------------------------------------
# P/H: Faelle ueber complete_group
# ---------------------------------------------------------------------------------------------------------
B_NEU="VfB Ufer,DJK Berg,SG Mitte,TuS Tal"   # VfB Ufer Erster, DJK Berg Zweiter
run_faelle() {
  local tpl t p7 p5
  tpl="$(vorlage "vorlage-m1-$RANDOM")"
  t="$(lauf "$tpl")"
  check P "@TM-016 Ausgang: Halbfinale 1 Nord – Ufer, Halbfinale 2 Berg – Süd" "FC Nord – VfB Ufer | DJK Berg – SV Süd" "$(beide "$t")"

  t="$(lauf "$tpl")"; anpfiff "$t" A1; abschluss "$t" B "$B_NEU" >/dev/null
  check P "@TM-217 Zeile 1: Halbfinale 1 laeuft – beide bleiben, DJK Berg rueckt nicht heraus" "FC Nord – VfB Ufer | DJK Berg – SV Süd" "$(beide "$t")"
  check P "@TM-217 Zeile 1: Folgen-Hinweise an Halbfinale 1 Gast und Halbfinale 2 Heim" \
    "started_follow_up:DJK Berg/VfB Ufer@1. Halbfinale:B ; started_follow_up:VfB Ufer/DJK Berg@2. Halbfinale:A" "$(offen_hinweise "$t")"

  t="$(lauf "$tpl")"; anpfiff "$t" B1; abschluss "$t" B "$B_NEU" >/dev/null
  check P "@TM-217 Zeile 2: Halbfinale 2 laeuft – beide bleiben" "FC Nord – VfB Ufer | DJK Berg – SV Süd" "$(beide "$t")"
  check P "@TM-217 Zeile 2: Folgen-Hinweise" \
    "started_follow_up:DJK Berg/VfB Ufer@1. Halbfinale:B ; started_follow_up:VfB Ufer/DJK Berg@2. Halbfinale:A" "$(offen_hinweise "$t")"

  t="$(lauf "$tpl")"; abschluss "$t" B "$B_NEU" >/dev/null
  check P "@TM-217 Zeile 3: nichts angepfiffen – Nord – Berg und Ufer – Süd" "FC Nord – DJK Berg | VfB Ufer – SV Süd" "$(beide "$t")"
  check P "@TM-217 Zeile 3: keine Hinweise" "" "$(offen_hinweise "$t")"

  t="$(lauf "$tpl")"; anpfiff "$t" A1; abschluss "$t" A "FC Nord,TSV West,SV Süd,SC Ost" >/dev/null
  check P "@TM-218 Halbfinale 1 laeuft, West neuer Zweiter A – Halbfinale 2 Berg – West" "FC Nord – VfB Ufer | DJK Berg – TSV West" "$(beide "$t")"

  t="$(lauf "$tpl")"; anpfiff "$t" A1; abschluss "$t" B "$B_NAMEN" "{1,2}" >/dev/null
  check P "@TM-219 Berg und Ufer gleich: Halbfinale 2 Heim offen" "FC Nord – VfB Ufer | - – SV Süd" "$(beide "$t")"
  abschluss "$t" B "$B_NEU" >/dev/null
  check P "@TM-219 Ufer gewinnt das Strafstossschiessen: Halbfinale 2 wieder Berg – Süd" "FC Nord – VfB Ufer | DJK Berg – SV Süd" "$(beide "$t")"
  check H "@TM-219 Hinweise nach der Entscheidung, je Seite einer (der „Platz offen“-Hinweis ist erledigt)" \
    "started_follow_up:DJK Berg/VfB Ufer@1. Halbfinale:B ; started_follow_up:VfB Ufer/DJK Berg@2. Halbfinale:A" "$(offen_hinweise "$t")"

  t="$(lauf "$tpl")"
  q "UPDATE public.matches SET team_b_id = harness.team('$t', 'SC Ost'), slot_b_source = NULL WHERE id = harness.hf('$t', 'B1');" >/dev/null
  abschluss "$t" A "TSV West,FC Nord,SV Süd,SC Ost" >/dev/null
  check P "@TM-220 @TM-099 Halbfinale 2 Gast von Hand: West ins Halbfinale 1, Hand-Seite bleibt" "TSV West – VfB Ufer | DJK Berg – SC Ost" "$(beide "$t")"
  check P "@TM-099 Hinweis nennt Herkunft und Handteam" "manual_kept:FC Nord/SC Ost@2. Halbfinale:B" "$(offen_hinweise "$t")"

  t="$(clone "$tpl")"
  p5="$(q "SELECT m1.spiel('$t', 'Spiel um Platz 5', 'A:3', 'B:3', 'fifthSixth');")"
  p7="$(q "SELECT m1.spiel('$t', 'Spiel um Platz 7', 'A:4', 'B:4', 'seventhEighth');")"
  [[ "$(abschluss "$t" A "$A_NAMEN")" == "ok" && "$(abschluss "$t" B "$B_NAMEN")" == "ok" ]] || { echo "::error::@TM-221 Ausgangslage" >&2; exit 1; }
  q "UPDATE public.matches SET match_status = 'running' WHERE id = '$p7';" >/dev/null
  abschluss "$t" A "FC Nord,SC Ost,SV Süd,TSV West" >/dev/null
  check P "@TM-221 Halbfinale 2 lautet Berg – SC Ost, obwohl das Spiel um Platz 7 mit SC Ost laeuft" "DJK Berg – SC Ost" "$(paarung "$t" B1)"
  check P "@TM-221 Spiel um Platz 7 unveraendert, Platz 5 Heim SV Süd" "SC Ost – TuS Tal|SV Süd – SG Mitte" \
    "$(q "SELECT harness.tname(team_a_id) || ' – ' || harness.tname(team_b_id) FROM public.matches WHERE id = '$p7';")|$(q "SELECT harness.tname(team_a_id) || ' – ' || harness.tname(team_b_id) FROM public.matches WHERE id = '$p5';")"
  check P "@TM-221 Folgen-Hinweis am Spiel um Platz 7" "started_follow_up:TSV West/SC Ost@Spiel um Platz 7:A" "$(offen_hinweise "$t")"

  # Regel 4: schliessen, wenn die Seite wieder stimmt; geaenderter Inhalt ersetzt den alten
  t="$(lauf "$tpl")"; anpfiff "$t" A1; abschluss "$t" B "$B_NEU" >/dev/null
  abschluss "$t" B "SG Mitte,TuS Tal,DJK Berg,VfB Ufer" >/dev/null
  check H "Regel 4: geaenderter Inhalt ersetzt den alten – je Seite ein offener Hinweis mit dem neuen Stand" \
    "started_follow_up:TuS Tal/VfB Ufer@1. Halbfinale:B" "$(offen_hinweise "$t")"
  abschluss "$t" B "$B_NAMEN" >/dev/null
  check H "Regel 4: Seite stimmt wieder – kein offener Hinweis" "" "$(offen_hinweise "$t")"
  check H "Regel 4: nie mehr als ein offener Hinweis je Seite" "0" \
    "$(q "SELECT count(*) FROM (SELECT 1 FROM public.bracket_notices WHERE resolved_at IS NULL GROUP BY match_id, side HAVING count(*) > 1) x;")"

  t="$(lauf "$tpl")"; anpfiff "$t" A1; abschluss "$t" B "$B_NAMEN" "{1,2}" >/dev/null; abschluss "$t" B "$B_NAMEN" "{1,2}" >/dev/null
  check H "@TM-145 zweimal derselbe offene Stand: der Hinweis „Platz offen“ bleibt einmal stehen" \
    "started_follow_up:-/VfB Ufer@1. Halbfinale:B ; released:-/DJK Berg@2. Halbfinale:A" "$(offen_hinweise "$t")"
}

# ---------------------------------------------------------------------------------------------------------
# A: alt gegen neu (eine und zwei Gruppen, kein Spiel angepfiffen, nichts von Hand)
# ---------------------------------------------------------------------------------------------------------
ALT_FOLGEN=40
vergleich_vorlagen() {
  local out
  TPL_ZWEI="$(vorlage 'vergleich-zwei')"
  q "SELECT m1.spiel('$TPL_ZWEI', 'Spiel um Platz 5', 'A:3', 'B:3', 'fifthSixth'); SELECT m1.spiel('$TPL_ZWEI', 'Spiel um Platz 7', 'A:4', 'B:4', 'seventhEighth');" >/dev/null
  # eine Gruppe: derselbe Hallencup, beide Halbfinale aus Gruppe A (1-4 und 2-3)
  TPL_EINE="$(vorlage 'vergleich-eine')"
  # die Herkunft eines Platzes ist unveraenderlich: Finalspiele ersetzen statt umschreiben
  out="$(q "DELETE FROM public.matches WHERE tournament_id = '$TPL_EINE' AND is_final;")"
  [[ -z "$out" ]] || { echo "::error::Vorlage eine Gruppe: $out" >&2; exit 1; }
  out="$(q "SELECT m1.spiel('$TPL_EINE', 'Halbfinale 1', 'A:1', 'A:4', NULL), m1.spiel('$TPL_EINE', 'Halbfinale 2', 'A:2', 'A:3', NULL);")"
  [[ "$out" =~ ^[0-9a-f-]{36}\|[0-9a-f-]{36}$ ]] || { echo "::error::Vorlage eine Gruppe: $out" >&2; exit 1; }
}

# folge <tid> <Gruppen...> -> Bild nach jeder von ALT_FOLGEN Abschluessen (feste Startzahl, Reihenfolge und offene Plaetze zufaellig)
folge() {
  local t="$1" groups="$2" i g namen arr perm open n j tmp out=""
  RANDOM=4711
  for ((i = 0; i < ALT_FOLGEN; i++)); do
    g=A; namen="$A_NAMEN"
    if [[ "$groups" == "zwei" ]] && ((RANDOM % 2)); then g=B; namen="$B_NAMEN"; fi
    IFS=',' read -r -a arr <<<"$namen"
    n=${#arr[@]}
    for ((j = n - 1; j > 0; j--)); do
      perm=$((RANDOM % (j + 1))); tmp="${arr[j]}"; arr[j]="${arr[perm]}"; arr[perm]="$tmp"
    done
    open="{}"
    # offene Plaetze gibt es nur beim erneuten Abschluss
    if ((RANDOM % 4 == 0)) && [[ "$(q "SELECT harness.gc('$t', '$g');")" != "none" ]]; then
      j=$((RANDOM % (n - 1) + 1)); open="{$j,$((j + 1))}"
    fi
    out+="$(abschluss "$t" "$g" "$(IFS=,; echo "${arr[*]}")" "$open")|$(q "SELECT string_agg(k, ',' ORDER BY k) FROM jsonb_object_keys(harness.last()) k;")|$(q "SELECT m1.bild('$t');")"$'\n'
  done
  printf '%s' "$out"
}

vergleich() { # vergleich <Ausgabedatei-Praefix>
  local t
  t="$(q "SELECT harness.clone('$TPL_ZWEI', 'folge-zwei-$1');")"
  folge "$t" zwei > "$WORK_DIR/$1-zwei.txt"
  t="$(q "SELECT harness.clone('$TPL_EINE', 'folge-eine-$1');")"
  folge "$t" eine > "$WORK_DIR/$1-eine.txt"
}

# ---------------------------------------------------------------------------------------------------------
# T: Verklemmungs-Probe
# ---------------------------------------------------------------------------------------------------------
race() { # race <SQL A> <SQL B>
  local fa="$WORK_DIR/race-a.out" fb="$WORK_DIR/race-b.out" pa pb
  psql_value <<<"$1" >"$fa" 2>&1 & pa=$!
  psql_value <<<"$2" >"$fb" 2>&1 & pb=$!
  wait "$pa" || true; wait "$pb" || true
  RACE_A="$(cat "$fa")"; RACE_B="$(cat "$fb")"
}
rnd() { printf '0.%02d' $((RANDOM % 30)); }
run_races() {
  local tpl i t sa sb dead_ab=0 bad_ab="" dead_hf=0 bad_hf="" m
  tpl="$(vorlage 'vorlage-rennen')"
  for ((i = 1; i <= RACE_RUNS; i++)); do
    t="$(clone "$tpl")"; sa="$(q "SELECT harness.state('$t', 'A')::text;")"; sb="$(q "SELECT harness.state('$t', 'B')::text;")"
    race "SELECT pg_sleep($(rnd)); SELECT 'A:' || harness.complete('olli', '$t', 'A', '$A_NAMEN', '{}', '[]', '{}', \$J\$$sa\$J\$::jsonb, false);" \
         "SELECT pg_sleep($(rnd)); SELECT 'B:' || harness.complete('olli', '$t', 'B', '$B_NAMEN', '{}', '[]', '{}', \$J\$$sb\$J\$::jsonb, false);"
    grep -qE '40P01|deadlock detected' <<<"$RACE_A$RACE_B" && dead_ab=$((dead_ab + 1))
    [[ "$(beide "$t")" == "FC Nord – VfB Ufer | DJK Berg – SV Süd" ]] || bad_ab="$bad_ab #$i($(beide "$t"))"
    # Abschluss gegen eine Geraete-Transaktion, die erst ein Halbfinale und dann das Turnier sperrt
    t="$(clone "$tpl")"; sb="$(q "SELECT harness.state('$t', 'B')::text;")"
    m="$(q "SELECT harness.hf('$t', 'A1');")"
    race "SELECT pg_sleep($(rnd)); BEGIN; SELECT 1 FROM public.matches WHERE id = '$m' FOR UPDATE; SELECT pg_sleep(0.3);
            UPDATE public.tournaments SET updated_at = now() WHERE id = '$t'; COMMIT; SELECT 'A:ok';" \
         "SELECT pg_sleep($(rnd)); SELECT 'B:' || harness.complete('olli', '$t', 'B', '$B_NAMEN', '{}', '[]', '{}', \$J\$$sb\$J\$::jsonb, false);"
    grep -qE '40P01|deadlock detected' <<<"$RACE_A$RACE_B" && dead_hf=$((dead_hf + 1))
    grep -q '^B:ok' <<<"$RACE_B" || bad_hf="$bad_hf #$i($RACE_B)"
  done
  check T "Verklemmungs-Probe: Gruppe A und B zugleich abschliessen, $RACE_RUNS Laeufe ohne 40P01" "0" "$dead_ab"
  check T "Gruppe A und B zugleich: jedes Mal dieselbe Besetzung" "" "$bad_ab"
  check T "Verklemmungs-Probe: Abschluss gegen Halbfinale-dann-Turnier, $RACE_RUNS Laeufe ohne 40P01" "0" "$dead_hf"
  check T "dabei geht der Abschluss jedes Mal durch" "" "$bad_hf"
}

# ---------------------------------------------------------------------------------------------------------
# S: Rechte, Signatur, Phase
# ---------------------------------------------------------------------------------------------------------
FN="public.complete_group(uuid,text,uuid[],integer[],jsonb,text[],jsonb,boolean)"
fn_stand() { q "SELECT prosecdef::text || '|' || proconfig::text || '|' || pg_get_function_identity_arguments(oid) || '|' || pg_get_function_result(oid) || '|' || coalesce(proacl::text, '-') FROM pg_proc WHERE oid = to_regprocedure('$FN');"; }
phase_probe() { # phase_probe <tid> <Phase> -> ok | error
  q "DO \$d\$ BEGIN
       BEGIN
         UPDATE public.matches SET phase = '$2' WHERE id = harness.hf('$1', 'A1');
         RAISE EXCEPTION 'probe-ok' USING ERRCODE = 'P0001';
       EXCEPTION WHEN check_violation THEN RAISE WARNING 'abgelehnt';
                 WHEN raise_exception THEN RAISE WARNING 'angenommen';
       END;
     END \$d\$;" | grep -oE 'angenommen|abgelehnt' | head -1
}

# ---------------------------------------------------------------------------------------------------------
# Ablauf
# ---------------------------------------------------------------------------------------------------------
if [[ "$MODE" == "ohne" ]]; then
  prepare_container
  run_faelle
  echo; echo "Ergebnis ohne Migration: $DEV Abweichung(en), $OKS OK."
  [[ "$DEV" -eq 0 ]]
  exit $?
fi

# die alte Fassung von complete_group (20261110_006), fuer Fail-fast und zum Zuruecksetzen zwischen den Mutationen
awk '/^CREATE OR REPLACE FUNCTION public.complete_group\(/{f=1} f{print} f && /^\$\$;$/{exit}' "$MIGRATIONS_DIR/20261110_006_group_completion.sql" > "$WORK_DIR/cg_006.sql"

mutate() { # mutate <M> -- Migration mit genau einer Aenderung (jede Ersetzung muss genau einmal greifen)
  MUT="$1" /usr/bin/python3 -c '
import os, sys
s = sys.stdin.read()
M = {
  # M1: zweiter Durchgang weggelassen
  "M1": ("FOREACH v_placement IN ARRAY ARRAY[false, true] LOOP", "FOREACH v_placement IN ARRAY ARRAY[false] LOOP"),
  # M2: „vergeben“ nicht beachtet
  "M2": ("      ELSIF v_desired = ANY (v_taken) THEN", "      ELSIF false THEN"),
  # M3: Schliessen des alten Hinweises weggelassen
  "M3": ("     WHERE n.match_id = r.id AND n.side = r.side AND n.resolved_at IS NULL\n", "     WHERE false\n"),
}
frm, to = M[os.environ["MUT"]]
if s.count(frm) != 1:
    sys.exit("Gegenprobe: Muster %s nicht genau einmal (%d)" % (os.environ["MUT"], s.count(frm)))
s = s.replace(frm, to)
sys.stdout.write(s)' < "$TARGET_FILE"
}

if [[ "$MODE" == "gegenprobe" ]]; then
  prepare_container
  RED=0
  for v in M1 M2 M3; do
    case "$v" in
      M1) want="@TM-221 Folgen-Hinweis am Spiel um Platz 7" ;;
      M2) want="@TM-217 Zeile 3" ;;
      M3) want="Regel 4: Seite stimmt wieder" ;;
    esac
    # M2 laesst @TM-217 Zeile 1 bzw. 2 doppelt werden
    [[ "$v" == "M2" ]] && want="@TM-217 Zeile 1"
    mutate "$v" > "$WORK_DIR/mutation.sql"
    psql_stdin < "$WORK_DIR/mutation.sql" >/dev/null
    DEV=0; OKS=0; FAILED=""
    echo "--- GEGENPROBE $v ---"
    run_faelle
    if grep -qF -- "$want" <<<"$FAILED"; then
      echo "GEGENPROBE $v: rot ($DEV Abweichung(en)), erwartete Pruefung rot: $want"; RED=$((RED + 1))
    else
      echo "::error::GEGENPROBE $v: erwartete Pruefung blieb gruen ($want); rot waren: $(tr '\n' ';' <<<"$FAILED")"
    fi
    # zurueck auf den Stand davor (der Rueckweg lehnt eine veraenderte complete_group zu Recht ab)
    psql_stdin < "$WORK_DIR/cg_006.sql"
  done
  echo; echo "Gegenprobe: $RED von 3 Varianten an der erwarteten Pruefung rot."
  [[ "$RED" -eq 3 ]]
  exit $?
fi

prepare_container
vergleich_vorlagen
DUMP_BEFORE="$(schema_dump)"
FN_BEFORE="$(fn_stand)"
vergleich alt
TPL_PHASE="$(vorlage 'vorlage-phase')"
check S "@TM-187 Gegenbeispiel vorher: Phase roundOf16 wird abgelehnt" "abgelehnt" "$(phase_probe "$TPL_PHASE" roundOf16 2>&1)"
# F: eine andere complete_group-Fassung -> Abbruch, nichts geaendert
sed 's/  v_uid              uuid := auth.uid();/  v_uid              uuid := auth.uid(); -- fremde Fassung/' "$WORK_DIR/cg_006.sql" | psql_stdin >/dev/null
DUMP_FREMD="$(schema_dump)"
set +e
F_OUT="$(psql_stdin < "$TARGET_FILE" 2>&1)"; F_EXIT=$?
set -e
check F "fremde Fassung von complete_group: Migration bricht mit „Voraussetzungen fehlen“ ab, Schema unveraendert" "3|ja|gleich" \
  "$F_EXIT|$(grep -q 'Voraussetzungen fehlen' <<<"$F_OUT" && echo ja || echo "nein: $F_OUT")|$([[ "$(schema_dump)" == "$DUMP_FREMD" ]] && echo gleich || echo verschieden)"
psql_stdin < "$WORK_DIR/cg_006.sql"

DATA_BEFORE="$(q "SELECT md5(coalesce((SELECT string_agg(to_jsonb(m)::text, ',' ORDER BY id) FROM public.matches m), '') || (SELECT count(*) FROM public.bracket_notices)::text || (SELECT count(*) FROM public.bracket_log)::text);")"
echo "Migration einspielen..." >&2
psql_stdin < "$TARGET_FILE"
check S "Bestand: beim Einspielen aendert sich keine Zeile (Spiele, Hinweise, Verlauf)" "$DATA_BEFORE" \
  "$(q "SELECT md5(coalesce((SELECT string_agg(to_jsonb(m)::text, ',' ORDER BY id) FROM public.matches m), '') || (SELECT count(*) FROM public.bracket_notices)::text || (SELECT count(*) FROM public.bracket_log)::text);")"
DUMP_AFTER="$(schema_dump)"
check S "complete_group: SECURITY DEFINER, search_path, Signatur, Rueckgabetyp und Rechte wie vorher" "$FN_BEFORE" "$(fn_stand)"
check S "Rechnung ohne Recht fuer anon und authenticated" "false|false" \
  "$(q "SELECT has_function_privilege('anon', 'match_engine.plan_group_sides(jsonb,text,uuid[],integer[])', 'EXECUTE')::text || '|' || has_function_privilege('authenticated', 'match_engine.plan_group_sides(jsonb,text,uuid[],integer[])', 'EXECUTE')::text;")"
check S "@TM-187 Phase roundOf16 wird angenommen" "angenommen" "$(phase_probe "$TPL_PHASE" roundOf16 2>&1)"
check S "@TM-187 Gegenbeispiel: unbekannte Phase weiter abgelehnt" "abgelehnt" "$(phase_probe "$TPL_PHASE" roundOf32 2>&1)"
check S "Rechte-Assertion nachruecken-runde-achtelfinale" "nachruecken-runde-achtelfinale|t" \
  "$({ echo "GRANT ci_schema_reader TO postgres; SET ROLE ci_schema_reader;"; cat "$REPO_ROOT/scripts/db_privilege_assertions.sql"; } | psql_value 2>&1 | grep '^nachruecken-' || true)"
# klaerung-ruecknahme-ende (20261227_001) und sieger-nach-schiessen-engine (20261228_001) gehoeren zu spaeteren Migrationen.
# 20261229_001 (Weiterkommen festlegen) aendert public_payload und damit die md5 in public-read-core-unchanged: nur fuer
# diesen Assertion-Lauf einspielen und gleich wieder zurueckbauen.
WK_DA=0
if psql_stdin < "$MIGRATIONS_DIR/20261229_001_weiterkommen_festlegen.sql" >/dev/null 2>&1; then WK_DA=1; fi
# 20261230_001 (Zaehlrichtung) aendert config_for und damit dieselbe md5.
ZR_DA=0
if psql_stdin < "$MIGRATIONS_DIR/20261230_001_monitor_zaehlrichtung.sql" >/dev/null 2>&1; then ZR_DA=1; fi
# 20261231_001 (entfallenes Tor) aendert match_events und damit dieselbe md5.
ET_DA=0
if psql_stdin < "$MIGRATIONS_DIR/20261231_001_korrektur_entfallenes_tor.sql" >/dev/null 2>&1; then ET_DA=1; fi
check S "alle Rechte-Zusicherungen |t (auch die Zaehlungen der match_engine-Funktionen mit der neuen Hilfe)" "" \
  "$({ echo "SET ROLE ci_schema_reader;"; cat "$REPO_ROOT/scripts/db_privilege_assertions.sql"; } | psql_value 2>&1 | grep -v '|t$' | grep -vE '^(klaerung-ruecknahme-ende|sieger-nach-schiessen-engine)\|' | head -8 || true)"
if [[ "$ET_DA" -eq 1 ]]; then psql_stdin < "$REPO_ROOT/supabase/rollbacks/20261231_001_korrektur_entfallenes_tor_rollback.sql" >/dev/null; fi
if [[ "$ZR_DA" -eq 1 ]]; then psql_stdin < "$REPO_ROOT/supabase/rollbacks/20261230_001_monitor_zaehlrichtung_rollback.sql" >/dev/null; fi
if [[ "$WK_DA" -eq 1 ]]; then psql_stdin < "$REPO_ROOT/supabase/rollbacks/20261229_001_weiterkommen_festlegen_rollback.sql" >/dev/null; fi

vergleich neu
for g in zwei eine; do
  check A "Alt gegen neu, $g Gruppe(n), $ALT_FOLGEN Abschluesse ohne Anpfiff: Besetzung, Marke, Hinweise, Verlauf, Antwortform gleich" "gleich" \
    "$(cmp -s "$WORK_DIR/alt-$g.txt" "$WORK_DIR/neu-$g.txt" && echo gleich || { echo verschieden; diff "$WORK_DIR/alt-$g.txt" "$WORK_DIR/neu-$g.txt" | head -6; })"
  check A "Vergleich $g ist nicht leer: alle Abschluesse angenommen, Umbesetzungen dabei" "$ALT_FOLGEN|ja" \
    "$(grep -c '^ok|' "$WORK_DIR/neu-$g.txt")|$(grep -q 'auto_reassign' "$WORK_DIR/neu-$g.txt" && echo ja || echo nein)"
done

run_gleichlauf
run_faelle
run_races

# W
DATA_W="$(q "SELECT md5(coalesce((SELECT string_agg(to_jsonb(m)::text, ',' ORDER BY id) FROM public.matches m), ''));")"
set +e; psql_stdin < "$TARGET_FILE" >/dev/null 2>&1; W_EXIT=$?; set -e
check W "zweites Einspielen: Exit 0, Daten und Schema unveraendert" "0|gleich|identisch" \
  "$W_EXIT|$([[ "$(q "SELECT md5(coalesce((SELECT string_agg(to_jsonb(m)::text, ',' ORDER BY id) FROM public.matches m), ''));")" == "$DATA_W" ]] && echo gleich || echo verschieden)|$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"

# X: Rueckweg – mit einem gespeicherten Achtelfinale bricht er ab, ohne etwas zu aendern
q "UPDATE public.matches SET phase = 'roundOf16' WHERE id = harness.hf('$TPL_PHASE', 'A1');" >/dev/null
set +e; X_OUT="$(psql_stdin < "$ROLLBACK_FILE" 2>&1)"; X_EXIT=$?; set -e
check X "Rueckweg mit Achtelfinal-Zeile: Abbruch, Schema unveraendert" "3|ja|identisch" \
  "$X_EXIT|$(grep -q 'Achtelfinal-Spiele' <<<"$X_OUT" && echo ja || echo "nein: $X_OUT")|$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"
q "UPDATE public.matches SET phase = 'semifinal' WHERE id = harness.hf('$TPL_PHASE', 'A1');" >/dev/null
set +e; psql_stdin < "$ROLLBACK_FILE" >/dev/null 2>&1; X_EXIT=$?; set -e
check X "Rueckweg laeuft: Schema public + match_engine = vor der Migration (pg_dump identisch)" "0|identisch" \
  "$X_EXIT|$([[ "$(schema_dump)" == "$DUMP_BEFORE" ]] && echo identisch || echo verschieden)"
[[ "$(schema_dump)" == "$DUMP_BEFORE" ]] || diff <(echo "$DUMP_BEFORE") <(schema_dump) | head -20 || true
psql_stdin < "$TARGET_FILE"
check X "danach erneut einspielbar" "identisch" "$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"

echo
echo "Ergebnis: $DEV Abweichung(en), $OKS OK."
[[ "$DEV" -eq 0 ]]
