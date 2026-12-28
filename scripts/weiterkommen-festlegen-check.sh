#!/usr/bin/env bash
#
# weiterkommen-festlegen-check.sh — Container-Beweis fuer supabase/migrations/20261229_001_weiterkommen_festlegen.sql
# ("Weiterkommen festlegen", wenn in der Finalrunde beide Teams nicht antreten; hf-pt8f).
# Muster und Hilfen: scripts/ko-fortsetzen-check.sh (scripts/lib/{group-completion,ko-weiterrueck}-harness.sql), dazu
# tournament-lifecycle-harness.sql (Abschluss), speichern-eins-harness.sql (save_tournament) und
# weiterkommen-festlegen-harness.sql.
#
# Proben aus dem Gherkin (docs/anforderungen): @TM-062, @TM-079, @TM-081, @TM-083, @TM-112, @TM-113, @TM-158, @TM-159,
# @TM-231 bis @TM-234, @TM-236, @TM-237, @ET-004, @ET-006, @LZ-015, @LZ-103 bis @LZ-105.
# Gruppen: ZW Gleichlauf mit der App (src/core/generators/__fixtures__/knockout-advance.json, TS-Seite:
# knockoutAdvance.fixture.test.ts), WK Weiterkommen, PL Plaetze, AB Abschluss, AE Aendern, VF Verfall, HI Hinweise, EI Eingaben,
# RE Rechte, OE Oeffentlich, GL Gleichzeitig, ST Stoerung, W Einspielen, X Rueckweg, F Vorpruefung.
#
# Aufruf:
#   bash scripts/weiterkommen-festlegen-check.sh                  normaler Lauf, Exit 0 nur ohne Abweichung
#   bash scripts/weiterkommen-festlegen-check.sh --ohne-migration alle Proben ohne Migration (Rot-Beleg), Exit 1
#   bash scripts/weiterkommen-festlegen-check.sh --gegenprobe     ohne Migration und je Mutation M1-M8; Exit 0 nur, wenn
#                                                                 jede die genannte Gruppe rot macht
#
# Eigene Wegwerf-Container ohne veroeffentlichten Port (nur docker exec), per trap entfernt. Nichts an Produktion/lokalem Stack.
set -euo pipefail

MODE="normal"
case "${1:-}" in
  "") ;;
  --gegenprobe) MODE="gegenprobe" ;;
  --ohne-migration) MODE="ohne" ;;
  *) echo "::error::Unbekannte Option: $1 (erlaubt: --gegenprobe, --ohne-migration)" >&2; exit 2 ;;
esac

POSTGRES_IMAGE="supabase/postgres:17.6.1.063" # wie ko-weiterrueck-check.sh
DOCKER_PLATFORM="${DOCKER_PLATFORM:-}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="$REPO_ROOT/supabase/migrations"
BASELINE_FILE="$MIGRATIONS_DIR/00000000000000_baseline_live_schema.sql"
TARGET_NAME="20261229_001_weiterkommen_festlegen.sql"
TARGET_FILE="$MIGRATIONS_DIR/$TARGET_NAME"
ROLLBACK_FILE="$REPO_ROOT/supabase/rollbacks/20261229_001_weiterkommen_festlegen_rollback.sql"
FIX_DIR="$REPO_ROOT/src/core/standings/__fixtures__"
ADVANCE_FIX="$REPO_ROOT/src/core/generators/__fixtures__/knockout-advance.json"
CONTAINER_PREFIX="wk-festlegen-check-$$"
CURRENT_CONTAINER=""
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/wk-festlegen-check.XXXXXX")"
TDATE="$(python3 -c 'import datetime; print(datetime.date.today() + datetime.timedelta(days=1))')"

command -v jq >/dev/null 2>&1 || { echo "::error::jq wird benoetigt." >&2; exit 1; }
[[ -f "$ADVANCE_FIX" ]] || { echo "::error::$ADVANCE_FIX fehlt." >&2; exit 1; }
[[ -f "$TARGET_FILE" && -f "$ROLLBACK_FILE" ]] || { echo "::error::Migration oder Rueckweg fehlt." >&2; exit 1; }

source "$REPO_ROOT/scripts/lib/migrations-since-baseline.sh"
bash "$REPO_ROOT/scripts/lib/docker-abbild.sh" "$POSTGRES_IMAGE" || exit 1
NEWER_RAW="$(migrations_newer_than_baseline "$MIGRATIONS_DIR" "$BASELINE_FILE")" || exit 1
BEFORE=()
AFTER=()
SEEN_TARGET=0
while IFS= read -r line; do
  [[ -z "$line" ]] && continue
  if [[ "$(basename "$line")" == "$TARGET_NAME" ]]; then SEEN_TARGET=1
  elif [[ "$SEEN_TARGET" -eq 0 ]]; then BEFORE+=("$line")
  else AFTER+=("$line"); fi
done <<< "$NEWER_RAW"
[[ "$SEEN_TARGET" -eq 1 ]] || { echo "::error::$TARGET_NAME nicht in der Liste 'neuer als Baseline'." >&2; exit 1; }

CONTAINERS=()
cleanup() {
  local c
  for c in ${CONTAINERS[@]+"${CONTAINERS[@]}"}; do docker rm -f "$c" >/dev/null 2>&1 || true; done
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

start_container() {
  CURRENT_CONTAINER="$CONTAINER_PREFIX-$1"
  CONTAINERS+=("$CURRENT_CONTAINER")
  docker run -d ${DOCKER_PLATFORM:+--platform "$DOCKER_PLATFORM"} --name "$CURRENT_CONTAINER" -e POSTGRES_PASSWORD=postgres "$POSTGRES_IMAGE" >/dev/null
  local ready=0
  for _ in $(seq 1 480); do
    if [[ "$(docker logs "$CURRENT_CONTAINER" 2>&1 | grep -c "database system is ready to accept connections" || true)" -ge 2 ]]; then
      ready=1; break
    fi
    sleep 1
  done
  if [[ "$ready" -ne 1 ]]; then
    echo "::error::Container wurde nach 480s nicht bereit." >&2
    docker logs "$CURRENT_CONTAINER" 2>&1 | tail -30 >&2
    exit 1
  fi
  for _ in $(seq 1 60); do
    docker exec "$CURRENT_CONTAINER" pg_isready -U postgres >/dev/null 2>&1 && break
    sleep 1
  done
}

psql_stdin() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q; }
psql_value() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q -tA; }
q() { psql_value <<<"$1" 2>&1 || true; }
schema_dump() { docker exec "$CURRENT_CONTAINER" pg_dump -U postgres --schema-only --schema=public --schema=match_engine --schema=public_view postgres | grep -vE '^\\(un)?restrict '; }
apply_target() { psql_stdin < "${1:-$TARGET_FILE}"; }

DEV=0
OKS=0
RED_GROUPS=""
check() { # check <Gruppe> <Name> <erwartet> <erhalten>
  if [[ "$3" == "$4" ]]; then
    OKS=$((OKS + 1)); echo "OK          [$1] $2"
  else
    DEV=$((DEV + 1)); echo "ABWEICHUNG  [$1] $2"; echo "    erwartet: $3"; echo "    erhalten: $4"
    RED_GROUPS="$RED_GROUPS $1"
  fi
}

prepare_container() {
  local f owner
  echo "Baseline + ${#BEFORE[@]} Migration(en) vor $TARGET_NAME einspielen..." >&2
  psql_stdin < "$BASELINE_FILE"
  for f in "${BEFORE[@]}"; do psql_stdin < "$f"; done
  for f in group-completion ko-weiterrueck tournament-lifecycle speichern-eins weiterkommen-festlegen; do
    psql_stdin < "$REPO_ROOT/scripts/lib/$f-harness.sql"
  done
  { printf "INSERT INTO harness.doc VALUES ('group-state', \$J\$"; cat "$FIX_DIR/group-state.json"; printf "\$J\$::jsonb);\n"; } | psql_stdin
  owner="$(jq -r '.owner' "$FIX_DIR/group-state.json")"
  psql_stdin <<SQL
INSERT INTO harness.people VALUES
  ('olli', '$owner', false, NULL, NULL),
  ('maria', md5('wk:maria')::uuid, false, 'co-admin', 'Maria'),
  ('tom', md5('wk:tom')::uuid, true, 'helper', 'Tom'),
  ('vera', md5('wk:vera')::uuid, false, 'viewer', 'Vera'),
  ('fremd', md5('wk:fremd')::uuid, false, NULL, NULL);
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
       CASE WHEN anon THEN NULL ELSE name || '@wk.test' END, 'x', now(),
       '{"provider":"email","providers":["email"]}', '{}', now(), now()
  FROM harness.people;
INSERT INTO public.profiles (id, display_name, email)
SELECT id, 'Leitung-' || name, name || '@wk.test' FROM harness.people WHERE NOT anon
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
SQL
}

# --- Kurzformen -------------------------------------------------------------------------------------------
SEQ_FILE="$WORK_DIR/seq"
echo 0 > "$SEQ_FILE"
newko() { # frisches K.-o.-Turnier: Halbfinale 1 = FC Nord - DJK Berg, Halbfinale 2 = SG Mitte - SV Sued
  local seq out
  seq=$(( $(cat "$SEQ_FILE") + 1 )); echo "$seq" > "$SEQ_FILE"
  out="$(q "SELECT ko.ko('wk-$seq-$1', '$TDATE'::date);")"
  [[ "$out" =~ ^[0-9a-f-]{36}$ ]] || { echo "::error::K.-o.-Turnier $1 nicht angelegt: $out" >&2; exit 1; }
  echo "$out"
}
hf1() { q "SELECT harness.hf('$1', 'A1');"; }
hf2() { q "SELECT harness.hf('$1', 'B1');"; }
fin() { q "SELECT ko.fin('$1', '$2');"; }
team() { q "SELECT harness.team('$1', '$2');"; }
sides() { q "SELECT ko.sides('$1');"; }
fest() { q "SELECT wk.fest('$1');"; }
wlog() { q "SELECT wk.log('$1');"; }
logn() { q "SELECT wk.logcount('$1');"; }
neu() { q "SELECT ko.neu('$1');"; }
opn() { q "SELECT ko.open_notices('$1');"; }
hinw() { q "SELECT ko.hinw('$1');"; }
both() { q "SELECT ko.res('olli', '$1', 'RESULT_ENTRY', 0, 0, '{\"forfeit\":{\"absent\":\"both\"}}');"; }
res() { q "SELECT ko.res('olli', '$1', 'RESULT_ENTRY', $2, $3);"; }
reopen_forfeit() { q "SELECT ko.ev('olli', '$1', 'REOPEN', '{\"reason\":\"Wertung zurueck\"}'::jsonb);"; }
start() { q "SELECT ko.ev('olli', '$1', 'MATCH_START', '{\"rules\":{\"sections\":1,\"sectionSeconds\":600,\"breakSeconds\":60,\"knockout\":true,\"tiebreak\":\"shootout\",\"overtimeSeconds\":300,\"shootersPerTeam\":5,\"suddenDeathAfter\":5,\"penaltySeconds\":120}}'::jsonb, harness.u('device:olli'), NULL, ko.nowms());"; }
adv() { # adv <Person> <Spiel> <Team-Uuid|NULL> <Grund> [erwartetes Team] [geteilt] [erwartet geteilt]
  local t="NULL" e="NULL"
  [[ "$3" != "NULL" && -n "$3" ]] && t="'$3'"
  [[ -n "${5:-}" && "${5:-}" != "NULL" ]] && e="'$5'"
  q "SELECT wk.adv('$1', '$2', $t, \$g\$$4\$g\$, $e, ${6:-false}, ${7:-false});"
}
share() { adv "$1" "$2" NULL "$3" "${4:-NULL}" true "${5:-false}"; }  # share <Person> <Spiel> <Grund> [erw. Team] [erw. geteilt]
reset() { q "SELECT harness.rpc(harness.p('olli'), false, format('SELECT public.reset_match_results(%L::uuid, ARRAY[%L]::uuid[])', '$1', '$2'));"; }
items() { q "SELECT wk.items('$1');"; }
finish() { q "SELECT wk.finish('olli', '$1', '$2', ARRAY[$3]);"; }
must() { local r; r="$(q "$1")"; if grep -q 'ERROR' <<<"$r"; then echo "::error::Vorbereitung: $r" >&2; fi; }
ok() { local r; r="$("$@")"; [[ "$r" == "accepted" || "$r" == "ok" ]] || echo "::error::Vorbereitung '$*' nicht angenommen ($r)" >&2; }

F_OPEN="F=-|mr/-|mr P3=-|mr/-|mr"
F_NORD="F=FC Nord|mr/-|mr P3=DJK Berg|mr/-|mr"
F_BERG="F=DJK Berg|mr/-|mr P3=FC Nord|mr/-|mr"

# Vollstaendige Finalrunde: Halbfinale 1/2, Finale, Platz 3, 5 (West-Ufer) und 7 (Ost-Tal); keine Gruppenspiele.
# newfull <tag> <Spiel ohne Ergebnis: hf1|final|p3|p5|p7|-> : alle anderen Spiele sind entschieden (Heimseite gewinnt 2:0/2:1)
newfull() {
  local t p5 p7 skip="$2"
  t="$(newko "$1")"
  must "DELETE FROM public.matches WHERE tournament_id = '$t' AND NOT coalesce(is_final, false);"
  p5="$(q "SELECT wk.extra('$t', 'fifthSixth', 'TSV West', 'VfB Ufer', 17);")"
  p7="$(q "SELECT wk.extra('$t', 'seventhEighth', 'SC Ost', 'TuS Tal', 18);")"
  [[ "$skip" == hf1 ]] || ok res "$(hf1 "$t")" 2 1
  ok res "$(hf2 "$t")" 2 0
  if [[ "$skip" != hf1 ]]; then
    [[ "$skip" == final ]] || ok res "$(fin "$t" final)" 2 0
    [[ "$skip" == p3 ]] || ok res "$(fin "$t" thirdPlace)" 2 0
  fi
  [[ "$skip" == p5 ]] || ok res "$p5" 2 0
  [[ "$skip" == p7 ]] || ok res "$p7" 2 0
  echo "$t"
}
p5id() { q "SELECT harness.u('wk:17:$1');"; }
p7id() { q "SELECT harness.u('wk:18:$1');"; }
# Endstand-Reihenfolge bei Heimsiegen: 1 Nord, 2 Mitte, 3 Berg, 4 Sued, 5 West, 6 Ufer, 7 Ost, 8 Tal
ORDER="FC Nord,SG Mitte,DJK Berg,SV Süd,TSV West,VfB Ufer,SC Ost,TuS Tal"
P18="1,2,3,4,5,6,7,8"

# --- Z: Gleichlauf mit der App ------------------------------------------------------------------------------
p_gleichlauf() {
  local i n name row want t m ziel wahl order places
  n="$(jq '.rows | length' "$ADVANCE_FIX")"
  for ((i = 0; i < n; i++)); do
    name="$(jq -r ".rows[$i].name" "$ADVANCE_FIX")"
    row="$(jq -c ".rows[$i].row" "$ADVANCE_FIX")"
    want="$(jq -r ".rows[$i].expect.winner // \"-\"" "$ADVANCE_FIX")"
    check ZW "Sieger: $name" "$want" \
      "$(q "SELECT coalesce(match_engine.knockout_winner_side(jsonb_populate_record(NULL::public.matches, \$r\$$row\$r\$::jsonb)), '-');")"
  done
  # Endstand: dieselbe Lage wie in der App, der Abschluss nimmt die erwarteten Plaetze an
  n="$(jq '.standings | length' "$ADVANCE_FIX")"
  for ((i = 0; i < n; i++)); do
    name="$(jq -r ".standings[$i].name" "$ADVANCE_FIX")"
    ziel="$(jq -r ".standings[$i].game" "$ADVANCE_FIX")"
    wahl="$(jq -r ".standings[$i].choice" "$ADVANCE_FIX")"
    order="$(jq -r ".standings[$i].order | join(\",\")" "$ADVANCE_FIX")"
    places="$(jq -r ".standings[$i].places | join(\",\")" "$ADVANCE_FIX")"
    case "$ziel" in
      final) t="$(newfull "zw$i" final)" ;;
      thirdPlace) t="$(newfull "zw$i" p3)" ;;
      *) echo "::error::Unbekanntes Spiel in der Fixture: $ziel" >&2; exit 1 ;;
    esac
    m="$(fin "$t" "$ziel")"; ok both "$m"
    if [[ "$wahl" == shared ]]; then ok share olli "$m" Los; else ok adv olli "$m" "$(team "$t" "$wahl")" Los; fi
    check ZW "Endstand: $name" "ok" "$(finish "$t" "$order" "$places")"
  done
}

# --- P: Weiterkommen ----------------------------------------------------------------------------------------
p_weiterkommen() {
  local t m1 m2 nord berg mitte sued f v s
  t="$(newko wk1)"; m1="$(hf1 "$t")"; nord="$(team "$t" 'FC Nord')"; berg="$(team "$t" 'DJK Berg')"
  check WK "Vorbereitung: Halbfinale 1 beide nicht angetreten" "accepted" "$(both "$m1")"
  local ver0; ver0="$(q "SELECT version FROM public.matches WHERE id = '$m1';")"
  check WK "@TM-062 ohne Festlegung rueckt niemand weiter: Finale und Platz 3 zeigen die Herkunft" "$F_OPEN|0" "$(sides "$t")|$(logn "$t")"
  check WK "@TM-231 Olli legt DJK Berg fest: Berg ins Finale, FC Nord ins Spiel um Platz 3" "ok|$F_BERG|DJK Berg|false" \
    "$(adv olli "$m1" "$berg" Los)|$(sides "$t")|$(fest "$m1")"
  check WK "@TM-231 Halbfinale 1 bleibt „beide nicht angetreten“, ohne Stand fuer einen Sieger" "finished|both|0:0" \
    "$(q "SELECT match_status || '|' || forfeit_absent || '|' || score_a || ':' || score_b FROM public.matches WHERE id = '$m1';")"
  check WK "@TM-231 Verlauf: Team, Fall, Grund und Person" "DJK Berg|both_absent|false|Los|olli" "$(wlog "$t")"
  check WK "@TM-231 die Festlegung zaehlt die Spielversion genau einmal hoch" "$((ver0 + 1))" \
    "$(q "SELECT version FROM public.matches WHERE id = '$m1';")"

  # beide Halbfinals
  t="$(newko wk2)"; m1="$(hf1 "$t")"; m2="$(hf2 "$t")"; nord="$(team "$t" 'FC Nord')"; mitte="$(team "$t" 'SG Mitte')"
  ok both "$m1"; ok both "$m2"
  check WK "beide Halbfinals festgelegt: Finale und Platz 3 voll besetzt" \
    "ok|ok|F=FC Nord|mr/SG Mitte|mr P3=DJK Berg|mr/SV Süd|mr" \
    "$(adv olli "$m1" "$nord" Los)|$(adv olli "$m2" "$mitte" Los)|$(sides "$t")"

  # Viertelfinale -> Halbfinale
  t="$(newko wk3)"
  v="$(q "SELECT wk.extra('$t', NULL, 'TuS Tal', 'VfB Ufer', 90, 'quarterfinal');")"
  s="$(q "SELECT wk.follow('$t', '$v', 'SC Ost', 91);")"
  ok both "$v"
  check WK "Viertelfinale: ohne Festlegung bleibt das Halbfinale offen, mit Festlegung steht das Team dort" \
    "-|mr|ok|TuS Tal|mr|SC Ost|hand" \
    "$(q "SELECT harness.side('$s', 'A');")|$(adv olli "$v" "$(team "$t" 'TuS Tal')" Los)|$(q "SELECT harness.side('$s', 'A') || '|' || harness.side('$s', 'B');")"

  # Folgespiel danach einseitig gewertet (@TM-232)
  t="$(newfull wk4 hf1)"; m1="$(hf1 "$t")"; berg="$(team "$t" 'DJK Berg')"; f="$(fin "$t" final)"
  ok both "$m1"
  check WK "@TM-232 Vorbedingung: DJK Berg festgelegt, Finale Berg gegen SG Mitte" "ok|F=DJK Berg|mr/SG Mitte|mr P3=FC Nord|mr/SV Süd|mr" \
    "$(adv olli "$m1" "$berg" Los)|$(sides "$t")"
  check WK "@TM-232 DJK Berg tritt im Finale nicht an: Finale 0:2 gewertet, SG Mitte gewinnt" "accepted|0:2|A|forfeit|B" \
    "$(q "SELECT ko.res('olli', '$f', 'RESULT_ENTRY', 0, 2, '{\"forfeit\":{\"absent\":\"A\"}}');")|$(q "SELECT score_a || ':' || score_b || '|' || forfeit_absent || '|' || decided_by || '|' || match_engine.match_winner(m) FROM public.matches m WHERE id = '$f';")"
  ok res "$(fin "$t" thirdPlace)" 2 0
  check WK "@TM-232 Endstand 1. SG Mitte, 2. DJK Berg, und der Abschluss nimmt ihn an" "ok" \
    "$(finish "$t" "SG Mitte,DJK Berg,FC Nord,SV Süd,TSV West,VfB Ufer,SC Ost,TuS Tal" "$P18")"
}

# --- P: Plaetze ---------------------------------------------------------------------------------------------
p_plaetze() {
  local t m v n
  t="$(newfull pl1 final)"; m="$(fin "$t" final)"
  ok both "$m"
  n="$(logn "$t")"
  check PL "@ET-006 Finale: „Platz teilen“ wird abgelehnt, nichts gespeichert" "rejected:SHARE_NOT_ALLOWED|-|false|$n" \
    "$(share olli "$m" 'beide weg')|$(fest "$m")|$(logn "$t")"
  check PL "@ET-006 Finale: Reihenfolge mit Grund" "ok|SG Mitte|false" "$(adv olli "$m" "$(team "$t" 'SG Mitte')" 'beide weg')|$(fest "$m")"

  t="$(newfull pl2 p3)"; m="$(fin "$t" thirdPlace)"
  ok both "$m"
  check PL "@ET-004 Platz 3: Reihenfolge" "ok|SV Süd|false" "$(adv olli "$m" "$(team "$t" 'SV Süd')" 'beide abgereist')|$(fest "$m")"
  check PL "@ET-004 Platz 3: geteilt" "ok|-|true" "$(share olli "$m" 'beide abgereist' "$(team "$t" 'SV Süd')")|$(fest "$m")"

  t="$(newfull pl3 p5)"; m="$(p5id "$t")"; ok both "$m"
  check PL "@ET-004 Platz 5: geteilt" "ok|-|true" "$(share olli "$m" 'beide abgereist')|$(fest "$m")"
  t="$(newfull pl4 p7)"; m="$(p7id "$t")"; ok both "$m"
  check PL "@ET-004 Platz 7: geteilt" "ok|-|true" "$(share olli "$m" 'beide abgereist')|$(fest "$m")"

  t="$(newko pl5)"; m="$(hf1 "$t")"; ok both "$m"
  check PL "@ET-006 Halbfinale: „geteilt“ wird abgelehnt, nichts gespeichert, Folgeseiten offen" \
    "rejected:SHARE_NOT_ALLOWED|-|false|0|$F_OPEN" "$(share olli "$m" 'Los')|$(fest "$m")|$(logn "$t")|$(sides "$t")"
  t="$(newko pl6)"; v="$(q "SELECT wk.extra('$t', NULL, 'TuS Tal', 'VfB Ufer', 90, 'quarterfinal');")"; ok both "$v"
  check PL "Viertelfinale: „geteilt“ wird abgelehnt" "rejected:SHARE_NOT_ALLOWED|-|false" "$(share olli "$v" 'Los')|$(fest "$v")"
}

# --- P: Abschluss -------------------------------------------------------------------------------------------
p_abschluss() {
  local t m v sued berg
  t="$(newfull ab1 p3)"; m="$(fin "$t" thirdPlace)"; ok both "$m"
  check AB "@LZ-015 @LZ-103 Platz 3 ohne Festlegung: genau ein Eintrag „kein Sieger“ zu diesem Spiel" "match_undecided:15" "$(items "$t")"
  check AB "@LZ-015 Abschluss wird abgelehnt, Turnier bleibt offen" "rejected:OPEN_ITEMS|running" \
    "$(finish "$t" "$ORDER" "$P18")|$(q "SELECT public.tournament_lifecycle('$t');")"
  t="$(newfull ab2 final)"; m="$(fin "$t" final)"; ok both "$m"
  check AB "@LZ-105 Finale ohne Festlegung: genau dieses Spiel" "match_undecided:16" "$(items "$t")"
  t="$(newfull ab3 hf1)"; m="$(hf1 "$t")"; ok both "$m"
  check AB "@LZ-105 Halbfinale ohne Festlegung: das Halbfinale steht in der Liste (vor seinen offenen Folgespielen)" \
    "match_undecided:13,match_undecided:15,match_undecided:16" "$(items "$t")"
  t="$(newko ab4)"
  must "DELETE FROM public.matches WHERE tournament_id = '$t';"
  v="$(q "SELECT wk.extra('$t', NULL, 'TuS Tal', 'VfB Ufer', 90, 'quarterfinal');")"; ok both "$v"
  check AB "@LZ-105 Viertelfinale ohne Festlegung: Eintrag zu diesem Spiel" "match_undecided:90" "$(items "$t")"
  check AB "Viertelfinale festgelegt: Liste leer" "ok|" "$(adv olli "$v" "$(team "$t" 'TuS Tal')" Los)|$(items "$t")"

  # einseitig gewertet: kein Eintrag (@LZ-104)
  t="$(newfull ab5 p3)"; m="$(fin "$t" thirdPlace)"
  must "SELECT ko.res('olli', '$m', 'RESULT_ENTRY', 0, 2, '{\"forfeit\":{\"absent\":\"A\"}}');"
  check AB "@LZ-104 einseitig gewertet: kein Eintrag, Abschluss gelingt (SV Süd vor DJK Berg)" "|ok" \
    "$(items "$t")|$(finish "$t" "FC Nord,SG Mitte,SV Süd,DJK Berg,TSV West,VfB Ufer,SC Ost,TuS Tal" "$P18")"

  # geteilt
  t="$(newfull ab6 p3)"; m="$(fin "$t" thirdPlace)"; ok both "$m"; ok share olli "$m" 'beide abgereist'
  check AB "@ET-004 geteilt: kein offener Eintrag" "" "$(items "$t")"
  check AB "@ET-004 geteilt: Endstand 1,2,3,4,5 wird abgelehnt" "rejected:INVALID_STANDINGS:PLACEMENT_GAME" \
    "$(finish "$t" "$ORDER" "$P18")"
  check AB "@ET-004 geteilt: Endstand 1,2,3,3,5 wird angenommen, Turnier abgeschlossen" "ok|finished" \
    "$(finish "$t" "$ORDER" "1,2,3,3,5,6,7,8")|$(q "SELECT public.tournament_lifecycle('$t');")"

  # Reihenfolge
  t="$(newfull ab7 p3)"; m="$(fin "$t" thirdPlace)"; ok both "$m"; sued="$(team "$t" 'SV Süd')"
  ok adv olli "$m" "$sued" 'beide abgereist'
  check AB "@ET-004 Reihenfolge: vertauschte Plaetze abgelehnt" "rejected:INVALID_STANDINGS:PLACEMENT_GAME" \
    "$(finish "$t" "$ORDER" "$P18")"
  check AB "@ET-004 Reihenfolge: 3 und 3 abgelehnt" "rejected:INVALID_STANDINGS:PLACEMENT_GAME" \
    "$(finish "$t" "FC Nord,SG Mitte,SV Süd,DJK Berg,TSV West,VfB Ufer,SC Ost,TuS Tal" "1,2,3,3,5,6,7,8")"
  check AB "@ET-004 Reihenfolge: SV Süd 3., DJK Berg 4. angenommen" "ok" \
    "$(finish "$t" "FC Nord,SG Mitte,SV Süd,DJK Berg,TSV West,VfB Ufer,SC Ost,TuS Tal" "$P18")"
}

# --- P: Aendern (@TM-233) -----------------------------------------------------------------------------------
p_aendern() {
  local t m m2 nord berg f p3 n
  t="$(newko ae1)"; m="$(hf1 "$t")"; nord="$(team "$t" 'FC Nord')"; berg="$(team "$t" 'DJK Berg')"
  ok both "$m"; ok adv olli "$m" "$berg" Los
  check AE "@TM-233 anderes Team mit neuem Grund: Folgespiele neu besetzt, zwei Zeilen im Verlauf" \
    "ok|$F_NORD|2|DJK Berg|both_absent|false|Los|olli,FC Nord|both_absent|false|Verwechslung|olli" \
    "$(adv olli "$m" "$nord" Verwechslung "$berg")|$(sides "$t")|$(neu "$t")|$(wlog "$t")"
  check AE "@TM-233 ohne neuen Grund keine Aenderung" "rejected:REASON_REQUIRED|FC Nord|false" \
    "$(adv olli "$m" "$berg" '' "$nord")|$(fest "$m")"
  check AE "gleiche Wahl noch einmal: ALREADY_APPLIED, kein dritter Verlaufseintrag" "ok:ALREADY_APPLIED|2" \
    "$(adv olli "$m" "$nord" egal "$nord")|$(q "SELECT count(*) FROM public.bracket_log WHERE tournament_id = '$t' AND kind = 'set_advancement';")"

  t="$(newfull ae2 p3)"; p3="$(fin "$t" thirdPlace)"; ok both "$p3"; berg="$(team "$t" 'DJK Berg')"
  ok adv olli "$p3" "$berg" Los
  check AE "Reihenfolge -> geteilt und zurueck, je eine Verlaufszeile" "ok|-|true|ok|DJK Berg|false|3" \
    "$(share olli "$p3" 'doch teilen' "$berg")|$(fest "$p3")|$(adv olli "$p3" "$berg" 'doch nicht' NULL false true)|$(fest "$p3")|$(q "SELECT count(*) FROM public.bracket_log WHERE tournament_id = '$t' AND kind = 'set_advancement';")"

  # Folgespiel laeuft / beendet / gewertet -> FOLLOW_UP_STARTED
  local variante
  for variante in laeuft beendet gewertet; do
    t="$(newko "ae3$variante")"; m="$(hf1 "$t")"; m2="$(hf2 "$t")"; f="$(fin "$t" final)"
    nord="$(team "$t" 'FC Nord')"; berg="$(team "$t" 'DJK Berg')"
    ok both "$m"; ok res "$m2" 2 0; ok adv olli "$m" "$berg" Los
    case "$variante" in
      laeuft) ok start "$f" ;;
      beendet) ok res "$f" 1 0 ;;
      gewertet) ok both "$f" ;;
    esac
    check AE "@TM-079 @TM-233 Finale $variante: Aendern abgelehnt und das Finale genannt, nichts geaendert" \
      "rejected:FOLLOW_UP_STARTED|ja|DJK Berg|false" \
      "$(adv olli "$m" "$nord" neu "$berg")|$(q "SELECT CASE WHEN (harness.last() ->> 'matchId')::uuid = '$f' THEN 'ja' ELSE coalesce(harness.last() ->> 'matchId', '-') END;")|$(fest "$m")"
  done
}

# --- P: Verfall (@TM-234) -----------------------------------------------------------------------------------
p_verfall() {
  local t m nord berg
  t="$(newko vf1)"; m="$(hf1 "$t")"; berg="$(team "$t" 'DJK Berg')"; ok both "$m"; ok adv olli "$m" "$berg" Los
  check VF "@TM-234 @TM-158 Wertung zuruecknehmen: Festlegung weg, Folgeseiten offen" "accepted|-|false|$F_OPEN" \
    "$(reopen_forfeit "$m")|$(fest "$m")|$(sides "$t")"
  check VF "@TM-234 erneut „beide“: Festlegung wird neu verlangt, nichts wieder besetzt" "accepted|-|false|$F_OPEN|match_undecided:13" \
    "$(both "$m")|$(fest "$m")|$(sides "$t")|$(items "$t" | tr ',' '\n' | grep ':13$' || true)"
  check VF "und neu festlegbar" "ok|DJK Berg|false" "$(adv olli "$m" "$berg" Los)|$(fest "$m")"

  t="$(newko vf2)"; m="$(hf1 "$t")"; berg="$(team "$t" 'DJK Berg')"; ok both "$m"; ok adv olli "$m" "$berg" Los
  check VF "@TM-234 Korrektur auf ein Ergebnis: Festlegung verfaellt, das Ergebnis bestimmt den Sieger" \
    "accepted|-|false|$F_NORD" "$(q "SELECT ko.res('olli', '$m', 'CORRECTION', 3, 1);")|$(fest "$m")|$(sides "$t")"

  t="$(newko vf3)"; m="$(hf1 "$t")"; berg="$(team "$t" 'DJK Berg')"; ok both "$m"; ok adv olli "$m" "$berg" Los
  check VF "@TM-234 Teamwechsel am Spiel: Festlegung weg" "ok:1|-|false" \
    "$(q "SELECT harness.exec(harness.p('olli'), false, 'UPDATE public.matches SET team_a_id = harness.team(''$t'', ''TSV West'') WHERE id = ''$m''');")|$(fest "$m")"

  # „Turnier zuruecksetzen“ (reset_match_results) setzt nur Spiele OHNE Eintraege zurueck (@FU-090); eine Wertung traegt
  # immer Eintraege. Die Zeile ohne Eintraege (von Hand angelegt) belegt nur, dass mit dem Zuruecksetzen die Spalten leeren.
  t="$(newko vf4)"; m="$(hf1 "$t")"; berg="$(team "$t" 'DJK Berg')"; ok both "$m"; ok adv olli "$m" "$berg" Los
  check VF "@FU-090 „Turnier zuruecksetzen“ fasst ein gewertetes Spiel nicht an: Festlegung und Finale bleiben" \
    "rejected:HAS_ENTRIES|DJK Berg|false|$F_BERG" "$(reset "$t" "$m")|$(fest "$m")|$(sides "$t")"
  t="$(newko vf4b)"; m="$(hf1 "$t")"; berg="$(team "$t" 'DJK Berg')"
  must "UPDATE public.matches SET match_status = 'finished', score_a = 0, score_b = 0, decided_by = 'forfeit', forfeit_absent = 'both' WHERE id = '$m';"
  ok adv olli "$m" "$berg" Los
  check VF "@TM-234 Zuruecksetzen einer Zeile ohne Eintraege: beide Felder leer" "ok|-|false" "$(reset "$t" "$m")|$(fest "$m")"

  t="$(newfull vf5 p3)"; m="$(fin "$t" thirdPlace)"; ok both "$m"; ok share olli "$m" 'Los'
  check VF "@TM-234 geteilt: Wertung zurueck -> nicht mehr geteilt" "accepted|-|false" "$(reopen_forfeit "$m")|$(fest "$m")"

  t="$(newko vf6)"; m="$(hf1 "$t")"; berg="$(team "$t" 'DJK Berg')"; ok both "$m"; ok adv olli "$m" "$berg" Los
  must "UPDATE public.matches SET field = 2, scheduled_start = coalesce(scheduled_start, '10:00'::time) + interval '10 minutes' WHERE id = '$m';"
  check VF "nur Zeit oder Feld geaendert: Festlegung bleibt" "DJK Berg|false|2|$F_BERG" \
    "$(fest "$m")|$(q "SELECT field FROM public.matches WHERE id = '$m';")|$(sides "$t")"
}

# --- P: Folgen-Hinweise (@TM-112, @TM-159) ------------------------------------------------------------------
p_hinweise() {
  local t m m2 f nord mitte p3
  t="$(newko hi1)"; m="$(hf1 "$t")"; m2="$(hf2 "$t")"; f="$(fin "$t" final)"
  nord="$(team "$t" 'FC Nord')"; mitte="$(team "$t" 'SG Mitte')"
  ok both "$m"; ok res "$m2" 2 0; ok adv olli "$m" "$nord" Los; ok start "$f"
  check HI "@TM-159 Finale laeuft, Wertung zurueck: Finale behaelt FC Nord, Folgen-Hinweis zum Finale" \
    "accepted|FC Nord|mr|started_follow_up:A:-/FC Nord" \
    "$(reopen_forfeit "$m")|$(q "SELECT harness.side('$f', 'A');")|$(q "SELECT ko.hinw('$t', '$f');")"
  ok both "$m"
  check HI "@TM-159 dasselbe Team wieder festgelegt: Hinweis erledigt, Abschluss-Liste ohne Hinweis" "ok|0|started_follow_up:A:-/FC Nord:erledigt" \
    "$(adv olli "$m" "$nord" nochmal)|$(opn "$t")|$(q "SELECT ko.hinw('$t', '$f');")"

  t="$(newko hi2)"; m="$(hf1 "$t")"; m2="$(hf2 "$t")"; f="$(fin "$t" final)"
  nord="$(team "$t" 'FC Nord')"
  ok both "$m"; ok res "$m2" 2 0; ok adv olli "$m" "$nord" Los; ok start "$f"
  ok reopen_forfeit "$m"; ok both "$m"
  must "SELECT ko.res('olli', '$m2', 'CORRECTION', 0, 2);"
  check HI "Vorbedingung: am Finale je ein offener Hinweis zu Halbfinale 1 (Seite A) und Halbfinale 2 (Seite B)" "A,B" \
    "$(q "SELECT string_agg(side, ',' ORDER BY side) FROM public.bracket_notices WHERE match_id = '$f' AND resolved_at IS NULL;")"
  check HI "@TM-112 Festlegung erledigt nur den gegenstandslosen Hinweis, der andere bleibt offen" "ok|1|B" \
    "$(adv olli "$m" "$nord" nochmal)|$(opn "$t")|$(q "SELECT string_agg(side, ',') FROM public.bracket_notices WHERE tournament_id = '$t' AND resolved_at IS NULL;")"
}

# --- P: Eingaben --------------------------------------------------------------------------------------------
p_eingaben() {
  local t m nord berg fremd g lang
  t="$(newko ei1)"; m="$(hf1 "$t")"; nord="$(team "$t" 'FC Nord')"; berg="$(team "$t" 'DJK Berg')"; fremd="$(team "$t" 'SV Süd')"
  ok both "$m"
  lang="$(printf 'x%.0s' $(seq 1 501))"
  check EI "@TM-081 ohne Grund, nur Leerzeichen, 501 Zeichen -> REASON_REQUIRED" \
    "rejected:REASON_REQUIRED|rejected:REASON_REQUIRED|rejected:REASON_REQUIRED" \
    "$(adv olli "$m" "$nord" '')|$(adv olli "$m" "$nord" '   ')|$(adv olli "$m" "$nord" "$lang")"
  check EI "Team und geteilt zugleich, keines von beiden -> INVALID_INPUT" "rejected:INVALID_INPUT|rejected:INVALID_INPUT" \
    "$(adv olli "$m" "$nord" Los NULL true)|$(adv olli "$m" NULL Los)"
  check EI "fremdes Team -> TEAM_NOT_IN_MATCH; danach nichts gespeichert" "rejected:TEAM_NOT_IN_MATCH|-|false|0" \
    "$(adv olli "$m" "$fremd" Los)|$(fest "$m")|$(logn "$t")"
  g="$(q "SELECT harness.gm('$t', 'TSV West', 'SC Ost');")"; ok both "$g"
  check EI "Gruppenspiel -> NOT_APPLICABLE" "rejected:NOT_APPLICABLE" "$(adv olli "$g" "$(team "$t" 'TSV West')" Los)"
  t="$(newko ei2)"; m="$(hf1 "$t")"
  must "SELECT ko.res('olli', '$m', 'RESULT_ENTRY', 0, 2, '{\"forfeit\":{\"absent\":\"A\"}}');"
  check EI "einseitige Wertung -> NOT_APPLICABLE" "rejected:NOT_APPLICABLE" "$(adv olli "$m" "$(team "$t" 'DJK Berg')" Los)"
  t="$(newko ei3)"; m="$(hf1 "$t")"; ok res "$m" 2 1
  check EI "2:1 beendet -> NOT_APPLICABLE" "rejected:NOT_APPLICABLE" "$(adv olli "$m" "$(team "$t" 'FC Nord')" Los)"
  t="$(newko ei4)"; m="$(hf1 "$t")"; ok both "$m"
  must "UPDATE public.teams SET is_removed = true WHERE id = '$(team "$t" 'FC Nord')';"
  check EI "@TM-237 FC Nord entfernt, FC Nord gewaehlt -> TEAM_REMOVED mit Team" "rejected:TEAM_REMOVED|FC Nord" \
    "$(adv olli "$m" "$(team "$t" 'FC Nord')" Los)|$(q "SELECT wk.lastteam('teamId');")"
  check EI "@TM-237 auch das nicht gewaehlte entfernte Team sperrt" "rejected:TEAM_REMOVED|-|false" \
    "$(adv olli "$m" "$(team "$t" 'DJK Berg')" Los)|$(fest "$m")"
  t="$(newko ei5)"; m="$(hf1 "$t")"; ok both "$m"; must "SELECT ko.close('$t');"
  check EI "abgeschlossenes Turnier -> TOURNAMENT_FINISHED" "rejected:TOURNAMENT_FINISHED|-|false" \
    "$(adv olli "$m" "$(team "$t" 'DJK Berg')" Los)|$(fest "$m")"
}

# --- R: Rechte ----------------------------------------------------------------------------------------------
p_rechte() {
  local t m nord berg wer r unbekannt
  t="$(newko re1)"; m="$(hf1 "$t")"; nord="$(team "$t" 'FC Nord')"; berg="$(team "$t" 'DJK Berg')"; ok both "$m"
  check RE "@TM-083 Helfer, Betrachter, fremdes Konto -> kein Recht" "error:42501|error:42501|error:42501" \
    "$(adv tom "$m" "$nord" Los)|$(adv vera "$m" "$nord" Los)|$(adv fremd "$m" "$nord" Los)"
  check RE "@TM-083 ohne Anmeldung (anon) -> kein Ausfuehrungsrecht" "error:42501" \
    "$(q "SELECT harness.rpc(NULL, false, format('SELECT public.set_advancement(%L::uuid, %L::uuid, %L)', '$m', '$nord', 'Los'), 'anon');")"
  unbekannt="$(adv olli 00000000-0000-4000-8000-0000000000ff "$nord" Los)|$(q "SELECT harness.last() ->> 'message';")"
  r="$(adv tom "$m" "$nord" Los)|$(q "SELECT harness.last() ->> 'message';")"
  check RE "unbekanntes Spiel: dieselbe Antwort wie fehlendes Recht" "$r" "$unbekannt"
  check RE "abgelehnte Versuche speichern nichts" "-|false|0" "$(fest "$m")|$(logn "$t")"
  check RE "@TM-083 Co-Admin darf" "ok|FC Nord|false" "$(adv maria "$m" "$nord" Los)|$(fest "$m")"
  check RE "@TM-083 Inhaber darf aendern" "ok|DJK Berg|false" "$(adv olli "$m" "$berg" neu "$nord")|$(fest "$m")"

  for wer in "advance_team_id = ''$nord''" "advance_shared = true"; do
    check RE "direktes Schreiben als Leitung abgelehnt: ${wer%% =*}" "error:42501|DJK Berg|false" \
      "$(q "SELECT harness.exec(harness.p('olli'), false, 'UPDATE public.matches SET $wer WHERE id = ''$m''');")|$(fest "$m")"
  done
  check RE "direktes INSERT setzt beide Spalten leer" "ok:1|-|false|ok:1|-|false" \
    "$(q "SELECT harness.exec(harness.p('olli'), false, 'INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, is_final, advance_shared) VALUES (harness.u(''ins1$t''), ''$t'', 9, 9, ''$nord'', ''$berg'', 80, true, true)');")|$(fest "$(q "SELECT harness.u('ins1$t');")")|$(q "SELECT harness.exec(harness.p('olli'), false, 'INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, is_final, advance_team_id) VALUES (harness.u(''ins2$t''), ''$t'', 9, 9, ''$nord'', ''$berg'', 81, true, ''$nord'')');")|$(fest "$(q "SELECT harness.u('ins2$t');")")"
  must "DELETE FROM public.matches WHERE id IN (harness.u('ins1$t'), harness.u('ins2$t'));"
  local ver
  ver="$(q "SELECT version FROM public.tournaments WHERE id = '$t';")"
  check RE "save_tournament (Zeiten verschieben) laesst die Festlegung stehen" "ok:$((ver + 1))|DJK Berg|false" \
    "$(q "SELECT sv.save('olli', '$t', $ver, 'fp-wk', jsonb_build_object('matches_sched', sv.patch(sv.sched('$t'), '$m', '{\"field\":3}'::jsonb)));")|$(fest "$m")"
}

# --- O: Oeffentlich (@TM-113) -------------------------------------------------------------------------------
p_oeffentlich() {
  local t m m2 p3 nord berg who all
  t="$(newfull oe1 p3)"; m="$(fin "$t" thirdPlace)"; m2="$(hf1 "$t")"; berg="$(team "$t" 'DJK Berg')"
  ok both "$m"
  must "UPDATE public.tournaments SET is_public = true, share_code = upper(substr(md5('$t'), 1, 6)),
          config = coalesce(config, '{}'::jsonb) || '{\"monitors\":[{\"id\":\"m1\",\"name\":\"Halle\"}]}'::jsonb WHERE id = '$t';"
  ok adv olli "$m" "$berg" 'GRUND-geheim-4711'
  for who in zuschauer monitor; do
    check OE "@TM-113 $who sieht advance_team_id" "DJK Berg|fehlt" "$(q "SELECT wk.pub('$t', '$who', '$m');")"
  done
  must "UPDATE public.tournaments SET config = config || '{\"publicScorers\":true}'::jsonb WHERE id = '$t';"
  all="$(q "SELECT wk.payload('$t', 'zuschauer')::text || wk.payload('$t', 'monitor')::text;")"
  check OE "@TM-113 Grund und Person kommen in der ganzen Antwort nicht vor" "ja|nein|nein" \
    "$(grep -q '"state": "full"' <<<"$all" && echo ja || echo nein)|$(grep -q 'GRUND-geheim' <<<"$all" && echo ja || echo nein)|$(grep -qE 'Leitung-olli|olli@wk' <<<"$all" && echo ja || echo nein)"
  ok share olli "$m" 'GRUND-geheim-4711' "$berg"
  for who in zuschauer monitor; do
    check OE "@ET-004 $who sieht advance_shared" "-|true" "$(q "SELECT wk.pub('$t', '$who', '$m');")"
  done
  must "UPDATE public.tournaments SET config = config || '{\"hideScoresForPublic\":true}'::jsonb WHERE id = '$t';"
  for who in zuschauer monitor; do
    check OE "Kindermodus: $who sieht keines der beiden Felder" "-|fehlt|0" \
      "$(q "SELECT wk.pub('$t', '$who', '$m');")|$(q "SELECT count(*) FROM jsonb_array_elements(wk.payload('$t', '$who') -> 'matches') x WHERE x ? 'advance_team_id' OR x ? 'advance_shared';")"
  done
}

# --- G: Gleichzeitig (@TM-236) ------------------------------------------------------------------------------
# halte <SQL>: Sitzung A in einer Transaktion, haelt die Sperren, bis pg_sleep endet; Antwort in $WORK_DIR/a.out
halte() {
  printf 'BEGIN;\nSELECT harness.claims(harness.p(%s), false, %s);\n%s\nSELECT pg_sleep(2.5);\nCOMMIT;\n' "'olli'" "'authenticated'" "$1" \
    | psql_value > "$WORK_DIR/a.out" 2>&1 &
  HALTE_PID=$!
  for _ in $(seq 1 100); do
    [[ "$(q "SELECT count(*) FROM pg_stat_activity WHERE wait_event = 'PgSleep';")" == "1" ]] && return 0
    sleep 0.05
  done
  echo "::error::Sitzung A haelt nicht" >&2
}
a_status() { grep -oE '"(status|code)": ?"[A-Za-z_]+"' "$WORK_DIR/a.out" | sed -E 's/.*: ?"//; s/"$//' | paste -sd: - ; }

p_gleichzeitig() {
  local t m p3 nord berg b r
  t="$(newko gl1)"; m="$(hf1 "$t")"; nord="$(team "$t" 'FC Nord')"; berg="$(team "$t" 'DJK Berg')"; ok both "$m"
  halte "SELECT public.set_advancement('$m'::uuid, '$nord'::uuid, 'Maria zuerst');"
  b="$(adv olli "$m" "$berg" 'Olli danach')"; wait "$HALTE_PID" || true
  check GL "@TM-236 verschiedene Wahl: zweite wird abgelehnt und nennt den neuen Stand, erste bleibt" \
    "ok|rejected:DECIDED_ELSEWHERE|FC Nord|FC Nord|false|$F_NORD" \
    "$(a_status)|$b|$(q "SELECT wk.lastteam('teamId');")|$(fest "$m")|$(sides "$t")"

  t="$(newko gl2)"; m="$(hf1 "$t")"; nord="$(team "$t" 'FC Nord')"; ok both "$m"
  halte "SELECT public.set_advancement('$m'::uuid, '$nord'::uuid, 'Los');"
  b="$(adv olli "$m" "$nord" 'Los')"; wait "$HALTE_PID" || true
  check GL "gleiche Wahl: zweite meldet ALREADY_APPLIED, ein Verlaufseintrag" "ok|ok:ALREADY_APPLIED|1" \
    "$(a_status)|$b|$(q "SELECT count(*) FROM public.bracket_log WHERE tournament_id = '$t' AND kind = 'set_advancement';")"

  t="$(newfull gl3 p3)"; p3="$(fin "$t" thirdPlace)"; berg="$(team "$t" 'DJK Berg')"; ok both "$p3"
  halte "SELECT public.set_advancement('$p3'::uuid, '$berg'::uuid, 'Los');"
  b="$(share olli "$p3" 'teilen')"; wait "$HALTE_PID" || true
  check GL "Team gegen geteilt: zweite wird abgelehnt, erste bleibt" "ok|rejected:DECIDED_ELSEWHERE|DJK Berg|false" \
    "$(a_status)|$b|$(fest "$p3")"

  # Festlegen gegen Abschliessen, beide Reihenfolgen: kein halber Stand
  local i st life snap
  for i in erst-festlegen erst-abschliessen; do
    t="$(newfull "gl4$i" p3)"; p3="$(fin "$t" thirdPlace)"; berg="$(team "$t" 'DJK Berg')"; ok both "$p3"
    ok adv olli "$p3" "$(team "$t" 'SV Süd')" Los
    snap="$(q "SELECT lc.snap('$t', 'FC Nord,SG Mitte,SV Süd,DJK Berg,TSV West,VfB Ufer,SC Ost,TuS Tal', ARRAY[$P18])::text;")"
    st="$(q "SELECT match_engine.tournament_state('$t')::text;")"
    if [[ "$i" == erst-festlegen ]]; then
      halte "SELECT public.set_advancement('$p3'::uuid, '$berg'::uuid, 'Wechsel', (SELECT advance_team_id FROM public.matches WHERE id = '$p3'));"
      b="$(q "SELECT harness.rpc(harness.p('olli'), false, format('SELECT public.finish_tournament(%L::uuid, %L::jsonb, %L::jsonb, gen_random_uuid())', '$t', \$S\$$st\$S\$, \$P\$$snap\$P\$));")"
      wait "$HALTE_PID" || true
      r="$(a_status)|$([[ "$b" == "rejected:INVALID_STANDINGS" || "$b" == error:40P01 || "$b" == error:55P03 ]] && echo abgelehnt || echo "$b")|$(q "SELECT public.tournament_lifecycle('$t');")|$(fest "$p3")"
      check GL "Festlegen waehrend Abschluss wartet: Abschluss mit altem Endstand scheitert, Festlegung gilt, Turnier offen" \
        "ok|abgelehnt|running|DJK Berg|false" "$r"
    else
      halte "SELECT public.finish_tournament('$t'::uuid, \$S\$$st\$S\$::jsonb, \$P\$$snap\$P\$::jsonb, gen_random_uuid());"
      b="$(adv olli "$p3" "$berg" 'zu spaet' "$(team "$t" 'SV Süd')")"; wait "$HALTE_PID" || true
      r="$(a_status)|$([[ "$b" == "rejected:TOURNAMENT_FINISHED" || "$b" == error:40P01 || "$b" == error:55P03 ]] && echo abgelehnt || echo "$b")|$(q "SELECT public.tournament_lifecycle('$t');")|$(fest "$p3")"
      check GL "Abschluss waehrend Festlegen wartet: Festlegung wird abgelehnt, Endstand passt zum Stand" \
        "ok|abgelehnt|finished|SV Süd|false" "$r"
    fi
  done
}

# --- S: Stoerung --------------------------------------------------------------------------------------------
p_stoerung() {
  local t m berg before
  t="$(newko st1)"; m="$(hf1 "$t")"; berg="$(team "$t" 'DJK Berg')"; ok both "$m"
  must "CREATE OR REPLACE FUNCTION wk.stoer() RETURNS trigger LANGUAGE plpgsql AS \$x\$ BEGIN RAISE EXCEPTION 'Weiterruecken gestoert'; END \$x\$;
        CREATE TRIGGER zz_wk_stoer BEFORE UPDATE ON public.matches FOR EACH ROW
          WHEN (NEW.final_type = 'final' AND NEW.team_a_id IS DISTINCT FROM OLD.team_a_id AND NEW.tournament_id = '$t') EXECUTE FUNCTION wk.stoer();"
  before="$(sides "$t")|$(logn "$t")"
  check ST "Weiterruecken kuenstlich gestoert: der Aufruf scheitert, Spalte, Besetzung und Verlauf unveraendert" \
    "error:P0001|-|false|$before" "$(adv olli "$m" "$berg" Los | tail -n 1)|$(fest "$m")|$(sides "$t")|$(logn "$t")"
  must "DROP TRIGGER zz_wk_stoer ON public.matches; DROP FUNCTION wk.stoer();"
  check ST "nach der Stoerung geht es" "ok|$F_BERG" "$(adv olli "$m" "$berg" Los)|$(sides "$t")"
}

alle_proben() {
  p_gleichlauf; p_weiterkommen; p_plaetze; p_abschluss; p_aendern; p_verfall; p_hinweise; p_eingaben; p_rechte
  p_oeffentlich; p_gleichzeitig; p_stoerung
}

# --- Gegenprobe ---------------------------------------------------------------------------------------------
mutate() { # mutate <M1..M8> <Ausgabedatei>
  python3 - "$TARGET_FILE" "$1" "$2" <<'PY'
import sys
src, which, out = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(src, encoding='utf-8').read()
rules = {
  'M1': [("NEW.decided_by, NEW.forfeit_absent, NEW.advance_team_id)", "NEW.decided_by, NEW.forfeit_absent)"),
         ("OLD.decided_by, OLD.forfeit_absent, OLD.advance_team_id))", "OLD.decided_by, OLD.forfeit_absent))"),
         ("  PERFORM match_engine.advance_knockout(v_m.id, v_uid, false);\n", "")],
  'M2': [("    NEW.advance_team_id := NULL;\n    NEW.advance_shared := false;\n  END IF;\n  RETURN NEW;", "    NULL;\n  END IF;\n  RETURN NEW;")],
  'M3': [("  IF p_shared AND NOT coalesce(v_m.final_type IN ('thirdPlace', 'fifthSixth', 'seventhEighth'), false) THEN", "  IF false THEN")],
  'M4': [("    IF m.advance_shared\n", "    IF false AND m.advance_shared\n")],
  'M5': [("ELSIF (NEW.advance_team_id, NEW.advance_shared) IS DISTINCT FROM (OLD.advance_team_id, OLD.advance_shared) THEN", "ELSIF false THEN"),
         ("      NEW.advance_team_id := NULL;   -- 20261229_001\n      NEW.advance_shared := false;   -- 20261229_001\n", "")],
  'M6': [("AND match_engine.match_winner(m) IS NULL AND NOT m.advance_shared))", "AND match_engine.match_winner(m) IS NULL))")],
  'M7': [("     OR NOT public.has_tournament_permission(v_tournament, 'manageLifecycle') THEN", "     THEN")],
  'M8': [("CASE p_match.advance_team_id WHEN p_match.team_a_id THEN 'A' WHEN p_match.team_b_id THEN 'B' END", "NULL")],
}
for a, b in rules[which]:
    assert s.count(a) == 1, (which, a)
    s = s.replace(a, b)
open(out, 'w', encoding='utf-8').write(s)
PY
}

if [[ "$MODE" == "gegenprobe" ]]; then
  start_container gegen
  prepare_container
  # Zwischen den Varianten zurueck auf den Stand davor: Rueckweg ohne seine Fassungs-Sperre (eine Mutante hat eine fremde Fassung)
  sed '/^DO \$pre\$/,/^\$pre\$;/d' "$ROLLBACK_FILE" > "$WORK_DIR/zurueck.sql"
  RED=0
  for variant in OHNE M1 M2 M3 M4 M5 M6 M7 M8; do
    case "$variant" in
      OHNE) want="ZW WK PL AB AE VF HI EI" ;;
      M1) want="WK" ;;
      M2) want="VF" ;;
      M3) want="PL" ;;
      M4) want="AB" ;;
      M5) want="RE" ;;
      M6) want="AB" ;;
      M7) want="RE" ;;
      M8) want="ZW" ;;
    esac
    psql_stdin < "$WORK_DIR/zurueck.sql"
    if [[ "$variant" != "OHNE" ]]; then mutate "$variant" "$WORK_DIR/$variant.sql"; apply_target "$WORK_DIR/$variant.sql"; fi
    DEV=0; OKS=0; RED_GROUPS=""
    echo "--- GEGENPROBE $variant ---"
    alle_proben
    fehlt=""
    for g in $want; do [[ " $RED_GROUPS " == *" $g "* ]] || fehlt="$fehlt $g"; done
    if [[ -z "$fehlt" ]]; then
      echo "GEGENPROBE $variant: rot ($DEV Abweichung(en)), Gruppe(n) $want rot"; RED=$((RED + 1))
    else
      echo "::error::GEGENPROBE $variant: Gruppe(n)$fehlt blieben gruen"
    fi
  done
  echo
  echo "Gegenprobe: $RED von 9 Varianten an der erwarteten Gruppe rot."
  [[ "$RED" -eq 9 ]]
  exit $?
fi

start_container normal
prepare_container

if [[ "$MODE" == "ohne" ]]; then
  alle_proben
  echo; echo "Ergebnis ohne Migration: $OKS OK, $DEV Abweichung(en). Rote Gruppen: $(tr ' ' '\n' <<<"$RED_GROUPS" | sort -u | tr '\n' ' ')"
  [[ "$DEV" -eq 0 ]]
  exit $?
fi

# --- F: Vorpruefung -----------------------------------------------------------------------------------------
FNS=("match_engine.match_winner(public.matches)" "match_engine.finish_open_items(uuid)"
     "match_engine.final_standings_consistent(uuid,jsonb)" "public.matches_guard_ga4_columns()"
     "public_view.public_payload(uuid,bigint,text,text)")
fremd_probe() { # fremd_probe <Datei> <Bezeichnung>
  local fn orig b4 out ec
  for fn in "${FNS[@]}"; do
    orig="$(q "SELECT wk.fremd('$fn');")"
    b4="$(schema_dump)"
    set +e; out="$(psql_stdin < "$1" 2>&1)"; ec=$?; set -e
    check F "F $2 bricht bei fremder Fassung von ${fn%%(*} ab (mit Kommentar 20261229_001) und aendert nichts" "3|ja|identisch" \
      "$ec|$(grep -q 'Fassung' <<<"$out" && echo ja || echo "nein: $out")|$([[ "$(schema_dump)" == "$b4" ]] && echo identisch || echo verschieden)"
    must "$orig"
  done
}
q "ALTER FUNCTION public.tournament_is_closed(uuid) RENAME TO tournament_is_closed_weg;" >/dev/null
B4="$(schema_dump)"
set +e; OUT="$(apply_target 2>&1)"; EC=$?; set -e
check F "F ohne Voraussetzung bricht die Migration ab und aendert nichts" "3|ja|identisch" \
  "$EC|$(grep -q 'Voraussetzungen fehlen' <<<"$OUT" && echo ja || echo "nein: $OUT")|$([[ "$(schema_dump)" == "$B4" ]] && echo identisch || echo verschieden)"
q "ALTER FUNCTION public.tournament_is_closed_weg(uuid) RENAME TO tournament_is_closed;" >/dev/null
fremd_probe "$TARGET_FILE" "Migration (vor dem Einspielen)"

# --- W: Einspielen auf vorhandene Daten ---------------------------------------------------------------------
T_W="$(newfull bestand p3)"; P3_W="$(fin "$T_W" thirdPlace)"; ok both "$P3_W"
T_H="$(newko bestand-hf)"; ok both "$(hf1 "$T_H")"
DATA0="$(q "SELECT wk.rows_hash();")"
DUMP_BEFORE="$(schema_dump)"
apply_target
DUMP_AFTER="$(schema_dump)"
check W "W Einspielen auf vorhandene Daten mit „beide“ aendert keine Datenzeile, neue Spalten leer" "gleich|0" \
  "$([[ "$(q "SELECT wk.rows_hash();")" == "$DATA0" ]] && echo gleich || echo verschieden)|$(q "SELECT count(*) FROM public.matches WHERE advance_team_id IS NOT NULL OR advance_shared;")"
check W "W altes „beide“ gilt nach dem Einspielen als offen und ist festlegbar" "match_undecided:15|ok|$F_BERG" \
  "$(items "$T_W")|$(adv olli "$(hf1 "$T_H")" "$(team "$T_H" 'DJK Berg')" Los)|$(sides "$T_H")"
DATA1="$(q "SELECT wk.rows_hash() || '/' || (SELECT count(*) FROM public.matches WHERE advance_team_id IS NOT NULL);")"
set +e; apply_target >/dev/null 2>&1; EC=$?; set -e
check W "W zweites Einspielen laeuft (Exit 0) und aendert weder Zeilen noch Schema" "0|gleich|identisch" \
  "$EC|$([[ "$(q "SELECT wk.rows_hash() || '/' || (SELECT count(*) FROM public.matches WHERE advance_team_id IS NOT NULL);")" == "$DATA1" ]] && echo gleich || echo verschieden)|$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"
check W "W je Funktion die neue md5 laut Migration" \
  "5dcff591a5513e2c76f93525104930b1|6972208b3c50bb68c1fa8aa9ff592f38|85b5eacfd625f1cad6ff2583a2120d50|f0ab51407accbb4f48ac3580d34df353|bb88289d0001e171f423348acd7496ed" \
  "$(q "SELECT string_agg(md5(p.prosrc), '|' ORDER BY x.o) FROM (VALUES (1,'${FNS[0]}'),(2,'${FNS[1]}'),(3,'${FNS[2]}'),(4,'${FNS[3]}'),(5,'${FNS[4]}')) x(o,f) JOIN pg_proc p ON p.oid = to_regprocedure(x.f);")"

fremd_probe "$TARGET_FILE" "Migration (nach dem Einspielen)"
fremd_probe "$ROLLBACK_FILE" "Rueckweg"

alle_proben

# --- X: Rueckweg --------------------------------------------------------------------------------------------
T_X="$(newko rueckweg)"; ok both "$(hf1 "$T_X")"; ok adv olli "$(hf1 "$T_X")" "$(team "$T_X" 'DJK Berg')" Los
LOG_X="$(logn "$T_X")"
set +e; X_OUT="$(psql_stdin < "$ROLLBACK_FILE" 2>&1)"; EC=$?; set -e
check X "X Rueckweg nach Festlegungen laeuft (Exit 0)" "0" "$EC$([[ -n "$X_OUT" && "$EC" != 0 ]] && echo " $X_OUT")"
set +e; X_OUT="$(psql_stdin < "$ROLLBACK_FILE" 2>&1)"; EC=$?; set -e
check X "X Rueckweg ist zweimal ausfuehrbar" "0" "$EC$([[ -n "$X_OUT" && "$EC" != 0 ]] && echo " $X_OUT")"
check X "X nach dem Rueckweg: Schema public + match_engine + public_view wie vor der Migration (pg_dump identisch)" "identisch" \
  "$([[ "$(schema_dump)" == "$DUMP_BEFORE" ]] && echo identisch || echo verschieden)"
check X "X schon besetzte Folgespiele und Verlauf bleiben" "$F_BERG|$LOG_X" "$(sides "$T_X")|$(logn "$T_X")"
apply_target
check X "X danach erneut einspielbar (Schema = erstes Einspielen)" "identisch" "$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"

A_EXIT=0
for f in ${AFTER[@]+"${AFTER[@]}"}; do
  set +e; psql_stdin < "$f" >/dev/null 2>&1; ec=$?; set -e
  [[ "$ec" -eq 0 ]] || { A_EXIT=$ec; echo "    spaetere Migration scheitert: $(basename "$f")"; }
done
check X "X spaetere Migrationen nach der Ziel-Migration (Zahl: ${#AFTER[@]}) laufen durch" "0" "$A_EXIT"

echo; echo "Ergebnis: $OKS OK, $DEV Abweichung(en)."
[[ "$DEV" -eq 0 ]]
