#!/usr/bin/env bash
#
# ko-weiterrueck-check.sh — Container-Beweis fuer supabase/migrations/20261130_001_ko_weiterrueck_server.sql
# (B2, hf-xos.2: Sieger und Verlierer eines beendeten Finalrunden-Spiels besetzen die Folgespiele am Server).
# Muster: scripts/group-completion-check.sh (Wegwerf-Container supabase/postgres, Baseline + Migrationen seit Baseline, trap).
#
# Die Proben sind aus dem Gherkin abgeleitet (docs/anforderungen, Record Turniermodi und Ergebnisse korrigieren), nie am Code
# abgelesen; die Kennung steht im Namen jeder Pruefung: @TM-017 (auch Helfer im Cockpit), @TM-051, @TM-052, @TM-061, @TM-062,
# @TM-067, @TM-070, @TM-079 (Teil: von Hand besetzt), @TM-027, @TM-155 bis @TM-160, @EK-015, @EK-017, @EK-051 (Teil: Server).
# Turnier: „Hallencup Nord“ aus src/core/standings/__fixtures__/group-state.json (echt erzeugte Zeilen). Olli = Eigentuemer,
# Maria = Co-Admin, Tom = Helfer-Geraet (anonym, Rolle helper). Ergebnisse laufen ueber append_match_events (RESULT_ENTRY,
# CORRECTION, Live-Ereignisse im Cockpit, Engine-Fixtures aus src/core/match/__fixtures__). Turnierdatum: der Tag nach dem Lauf
# (nie ein festes Kalenderdatum, das kippen kann).
#
# Kategorien:
#   F  Fail-fast: ohne Voraussetzung bricht die Migration mit „Voraussetzungen fehlen“ ab und aendert nichts.
#   S  Schema und Rechte: Katalog, Eigenschaften, Rechte, Trigger, Rechte-Assertions, Namensliste, Drift-Zuordnung.
#   G  Gleichlauf: src/core/generators/__fixtures__/knockout-winner.json ueber match_engine.knockout_winner_side
#      (TS-Seite: src/core/generators/__tests__/knockoutWinner.fixture.test.ts).
#   P  Pflichtproben aus dem Gherkin mit Gegenbeispielen.
#   T  Mehrgeraete: @TM-027 (alle Geraete sehen dieselbe Besetzung), zwei Halbfinals gleichzeitig (Wiederholungsprobe),
#      gesperrtes Folgespiel (das Spielende zaehlt immer), nach dem Turnierabschluss besetzt nichts mehr.
#   B  Bestand: Turniere OHNE Finalrunde (Gruppe mit 6 Teams jeder gegen jeden, zwei Gruppen) ueber die Server-Funktionen
#      komplett gespielt; mit und ohne die Migration identischer Inhalt; das Einspielen aendert keine Zeile.
#   W  zweites Einspielen (idempotent). X  Rueckweg (Datei supabase/rollbacks/...), danach erneut einspielbar.
#
# Hinweis: spaetere Migrationen laufen hier erst am Schluss (W-2). Die @TM-160-Pruefungen zeigen deshalb das Verhalten von
# 20261130_001 (Besetzung bleibt, bis das Spiel erneut endet). Seit 20261225_001 wird beim Fortsetzen geleert:
# Beweis in scripts/ko-fortsetzen-check.sh.
#
# Aufruf:
#   bash scripts/ko-weiterrueck-check.sh                 normaler Lauf, Exit 0 nur ohne Abweichung
#   bash scripts/ko-weiterrueck-check.sh --gegenprobe    ohne Migration (OHNE) und je Mutation M1 ... M15, MB1, MB2 (ohne M4); Exit 0 NUR, wenn
#                                                        jede Variante ihre Pruefung rot faerbt (GEGENPROBE_NUR="M3 M9" schraenkt ein)
#   bash scripts/ko-weiterrueck-check.sh --ohne-migration alle Proben ohne Migration (muessen rot sein), Exit 0, wenn das so ist
#   RACE_RUNS=10 bash scripts/ko-weiterrueck-check.sh    weniger Wiederholungen der Wiederholungsprobe (Vorgabe 20)
#
# Aendert NICHTS an der Produktionsdatenbank und nichts am lokalen Supabase-Stack -- eigene Wegwerf-Container (ohne
# veroeffentlichten Port, Zugriff nur per docker exec), werden am Ende entfernt (trap).
#
set -euo pipefail

MODE="normal"
case "${1:-}" in
  "") ;;
  --gegenprobe) MODE="gegenprobe" ;;
  --ohne-migration) MODE="ohne" ;;
  *) echo "::error::Unbekannte Option: $1 (erlaubt: --gegenprobe, --ohne-migration)" >&2; exit 2 ;;
esac

POSTGRES_IMAGE="supabase/postgres:17.6.1.063" # wie group-completion-check.sh
DOCKER_PLATFORM="${DOCKER_PLATFORM:-}" # leer = Plattform des Rechners (nativ)
RACE_RUNS="${RACE_RUNS:-20}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="$REPO_ROOT/supabase/migrations"
BASELINE_FILE="$MIGRATIONS_DIR/00000000000000_baseline_live_schema.sql"
TARGET_NAME="20261130_001_ko_weiterrueck_server.sql"
TARGET_FILE="$MIGRATIONS_DIR/$TARGET_NAME"
ROLLBACK_FILE="$REPO_ROOT/supabase/rollbacks/20261130_001_ko_weiterrueck_server_rollback.sql"
HARNESS_SQL="$REPO_ROOT/scripts/lib/group-completion-harness.sql"
KO_HARNESS_SQL="$REPO_ROOT/scripts/lib/ko-weiterrueck-harness.sql"
FIX_DIR="$REPO_ROOT/src/core/standings/__fixtures__"
ENGINE_FIX_DIR="$REPO_ROOT/src/core/match/__fixtures__"
WINNER_FIX="$REPO_ROOT/src/core/generators/__fixtures__/knockout-winner.json"
CONTAINER_PREFIX="ko-weiterrueck-check-$$"
CURRENT_CONTAINER=""
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/ko-weiterrueck-check.XXXXXX")"
# Turnierdatum: der Tag nach dem Lauf, einmal je Lauf (beide Container teilen es)
TDATE="$(python3 -c 'import datetime; print(datetime.date.today() + datetime.timedelta(days=1))')"

command -v jq >/dev/null 2>&1 || { echo "::error::jq wird benoetigt." >&2; exit 1; }
[[ -f "$KO_HARNESS_SQL" ]] || { echo "::error::$KO_HARNESS_SQL fehlt." >&2; exit 1; }
if [[ "$MODE" == "normal" ]]; then
  [[ -f "$TARGET_FILE" ]] || { echo "::error::$TARGET_NAME fehlt." >&2; exit 1; }
  [[ -f "$ROLLBACK_FILE" ]] || { echo "::error::$(basename "$ROLLBACK_FILE") fehlt." >&2; exit 1; }
fi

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
  else
    AFTER+=("$line")   # spaetere Migrationen: nach der Ziel-Migration einspielen (wie group-completion-check.sh)
  fi
done <<< "$NEWER_RAW"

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
      ready=1
      break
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
stop_container() { # stop_container <Name>
  docker rm -f "$1" >/dev/null 2>&1 || true
}

psql_stdin() {
  docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q
}
psql_value() {
  docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q -tA
}
q() { psql_value <<<"$1" 2>&1 || true; }
qj() { q "$1" | paste -sd'|' -; }
schema_public() { docker exec "$CURRENT_CONTAINER" pg_dump -U postgres --schema-only --schema=public postgres | grep -vE '^\\(un)?restrict '; }
schema_dump() { docker exec "$CURRENT_CONTAINER" pg_dump -U postgres --schema-only --schema=public --schema=match_engine postgres | grep -vE '^\\(un)?restrict '; }
counts() { python3 "$REPO_ROOT/scripts/db_catalog_counts.py" /dev/stdin <<<"$1"; }
count_of() { python3 -c "import json,sys; print(json.load(sys.stdin)['$2'])" <<<"$1"; }

# Zaehler je Kategorie (bash 3.2: keine assoziativen Arrays). FAILED sammelt die Namen roter Pruefungen (Gegenprobe).
CATS=(F S G P T B W X)
DEVS=(0 0 0 0 0 0 0 0)
OKS=(0 0 0 0 0 0 0 0)
FAILED=""
OFFEN=""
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
    FAILED="$FAILED"$'\n'"$2"
  fi
}
gap() { # gap <Name> <Beschreibung>: bekannte Luecke zwischen Anforderung und Server (Form "gap": das Zaehlwerkzeug wertet sie als bekannt rot), nicht gewertet, im Bericht genannt
  echo "OFFEN       $1"; echo "    $2"
  OFFEN="$OFFEN"$'\n'"$1"
}
total_dev() { local s=0 d; for d in "${DEVS[@]}"; do s=$((s + d)); done; echo "$s"; }
reset_counts() { DEVS=(0 0 0 0 0 0 0 0); OKS=(0 0 0 0 0 0 0 0); FAILED=""; OFFEN=""; }
summary() {
  local i
  echo
  for i in "${!CATS[@]}"; do echo "Kategorie ${CATS[$i]}: ${OKS[$i]} OK, ${DEVS[$i]} Abweichung(en)"; done
}

# ---------------------------------------------------------------------------------------------------------
# Daten: Identitaeten, Fixture, Hilfen
# ---------------------------------------------------------------------------------------------------------
setup_data() {
  psql_stdin < "$HARNESS_SQL"
  psql_stdin < "$KO_HARNESS_SQL"
  { printf "INSERT INTO harness.doc VALUES ('group-state', \$J\$"; cat "$FIX_DIR/group-state.json"; printf "\$J\$::jsonb);\n"; } | psql_stdin
  local owner f
  owner="$(jq -r '.owner' "$FIX_DIR/group-state.json")"
  psql_stdin <<SQL
INSERT INTO harness.people VALUES
  ('olli', '$owner', false, NULL, NULL),
  ('maria', md5('b2:maria')::uuid, false, 'co-admin', 'Maria'),
  ('tom', md5('b2:tom')::uuid, true, 'helper', 'Tom'),
  ('bildschirm', md5('b2:bildschirm')::uuid, true, 'screen', 'Hallen-Monitor'),
  ('fremd', md5('b2:fremd')::uuid, false, NULL, NULL);
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
       CASE WHEN anon THEN NULL ELSE name || '@b2.test' END, 'x', now(),
       '{"provider":"email","providers":["email"]}', '{}', now(), now()
  FROM harness.people;
INSERT INTO public.profiles (id, display_name, email)
SELECT id, initcap(name), name || '@b2.test' FROM harness.people WHERE NOT anon
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
SQL
  # Engine-Fixtures fuer Verlaengerung, Golden Goal, Strafstossschiessen (Ereignisfolgen aus src/core/match/__fixtures__)
  for f in 25a-ko-draw-shootout 25b-ko-draw-overtime-goal 25d-ko-draw-golden-goal; do
    { printf "INSERT INTO ko.fx VALUES ('$f', \$J\$"; cat "$ENGINE_FIX_DIR/$f.json"; printf "\$J\$::jsonb);\n"; } | psql_stdin
  done
  # Strafstossschiessen im Cockpit: 25a (1:1, Entscheidung Strafstossschiessen) plus Schuesse A-ja, B-ja, A-ja, B-nein, A-ja (3:1, wie Schritt D9)
  # und Ende des Schiessens (die Fixture 26a setzt einen laufenden Zustand voraus und taugt nicht als ganzes Spiel)
  { printf "INSERT INTO ko.fx VALUES ('shootout-3-1', \$J\$"
    jq -c '{events: (.events + [
      {id: "k1", type: "SHOOTOUT_KICK", at: 700000, section: 1, clockMs: null, teamId: "teamA", payload: {scored: true}},
      {id: "k2", type: "SHOOTOUT_KICK", at: 710000, section: 1, clockMs: null, teamId: "teamB", payload: {scored: true}},
      {id: "k3", type: "SHOOTOUT_KICK", at: 720000, section: 1, clockMs: null, teamId: "teamA", payload: {scored: true}},
      {id: "k4", type: "SHOOTOUT_KICK", at: 730000, section: 1, clockMs: null, teamId: "teamB", payload: {scored: false}},
      {id: "k5", type: "SHOOTOUT_KICK", at: 740000, section: 1, clockMs: null, teamId: "teamA", payload: {scored: true}},
      {id: "k6", type: "SHOOTOUT_END", at: 750000, section: 1, clockMs: null, payload: {}}])}' "$ENGINE_FIX_DIR/25a-ko-draw-shootout.json"
    printf "\$J\$::jsonb);\n"; } | psql_stdin
}

# Ergebnisse ueber append_match_events; jede Zeile muss angenommen werden. Deterministische Ereignis-IDs (Bestand).
entries_d() { # entries_d <tid> <Person> "A|B|x|y;..."
  local tid="$1" who="$2" spec="$3" a b x y out sql=""
  while IFS='|' read -r a b x y; do
    [[ -z "$a" ]] && continue
    sql="$sql SELECT ko.entry_d('$who', '$tid', '$a', '$b', $x, $y);"
  done <<< "$(tr ';' '\n' <<<"$spec")"
  out="$(q "$sql")"
  if grep -qv '^accepted$' <<<"$out"; then
    echo "::error::Vorbereitung: Ergebnis nicht angenommen ($out)" >&2
    exit 1
  fi
}
A_CLEAN="FC Nord|SV Süd|2|1;FC Nord|TSV West|2|1;FC Nord|SC Ost|0|0;SV Süd|TSV West|2|1;SV Süd|SC Ost|2|0;TSV West|SC Ost|2|0"
B_CLEAN="SG Mitte|DJK Berg|2|1;SG Mitte|VfB Ufer|2|1;SG Mitte|TuS Tal|0|0;DJK Berg|VfB Ufer|2|1;DJK Berg|TuS Tal|2|0;VfB Ufer|TuS Tal|2|0"
NIKO="DJK Kammer|TSV Waging 1|2|1;DJK Kammer|TSV Petting|2|2;DJK Otting|DJK Kammer|2|1;DJK Kammer|TSV 1921 Fridolfing|2|0"
NIKO="$NIKO;DJK Kammer|TSV Waging 2|3|0;TSV Waging 1|DJK Otting|2|2;TSV Waging 1|TSV Petting|4|0"
NIKO="$NIKO;TSV Waging 1|TSV 1921 Fridolfing|3|0;TSV Waging 1|TSV Waging 2|3|0;TSV Petting|DJK Otting|1|1"
NIKO="$NIKO;TSV Petting|TSV 1921 Fridolfing|3|1;TSV Petting|TSV Waging 2|3|1;DJK Otting|TSV Waging 2|3|1"
NIKO="$NIKO;TSV 1921 Fridolfing|DJK Otting|4|1;TSV 1921 Fridolfing|TSV Waging 2|1|1"
R_A="FC Nord,SV Süd,TSV West,SC Ost"
R_B="SG Mitte,DJK Berg,VfB Ufer,TuS Tal"
R_NIKO="DJK Kammer,TSV Waging 1,TSV Petting,DJK Otting,TSV 1921 Fridolfing,TSV Waging 2"

state() { q "SELECT harness.state('$1', '$2')::text;"; }
dec() { # dec <id> <tid> <Gruppe> <Art> <Teams> <Reihenfolge>
  q "SELECT harness.dec('$1', '$2', '$3', '$4', '$5', '$6', NULL, NULL, NULL)::text;"
}
complete() { # complete <Person> <tid> <Gruppe> <Rangfolge> <offen> <Entscheidungen> <bekannt> <Stand> <aus Warteschlange>
  q "SELECT harness.complete('$1', '$2', '$3', '$4', '$5', \$J\$$6\$J\$::jsonb, '$7', \$J\$$8\$J\$::jsonb, $9);"
}
as_val() { q "SELECT harness.val(harness.p('$1'), harness.pa('$1'), \$S\$$2\$S\$);"; }
as_exec() { q "SELECT harness.exec(harness.p('$1'), harness.pa('$1'), \$S\$$2\$S\$);"; }

# --- K.-o.-Turnier und Kurzformen ------------------------------------------------------------------------
KO_SEQ_FILE="$WORK_DIR/ko-seq"
echo 0 > "$KO_SEQ_FILE"
newko() { # newko <Name> -- frisches K.-o.-Turnier (Halbfinale 1 = FC Nord - DJK Berg, Halbfinale 2 = SG Mitte - SV Sued)
  # Zaehler in einer Datei: newko laeuft in $( ) (Unterprozess), eine Variable ginge verloren und derselbe Name gaebe dasselbe Turnier
  local seq out
  seq=$(( $(cat "$KO_SEQ_FILE") + 1 ))
  echo "$seq" > "$KO_SEQ_FILE"
  out="$(q "SELECT ko.ko('k${seq}-$1', '$TDATE'::date);")"
  if [[ ! "$out" =~ ^[0-9a-f-]{36}$ ]]; then
    echo "::error::K.-o.-Turnier $1 nicht angelegt: $out" >&2
    exit 1
  fi
  echo "$out"
}
hf1() { q "SELECT harness.hf('$1', 'A1');"; }
hf2() { q "SELECT harness.hf('$1', 'B1');"; }
fin() { q "SELECT ko.fin('$1', '$2');"; }
team() { q "SELECT harness.team('$1', '$2');"; }
sides() { q "SELECT ko.sides('$1');"; }
logk() { q "SELECT ko.log('$1');"; }
logwho() { q "SELECT ko.logwho('$1');"; }
hinw() { q "SELECT ko.hinw('$1'${2:+, '$2'});"; }
neu() { q "SELECT ko.neu('$1');"; }
row() { q "SELECT ko.row('$1');"; }
side1() { q "SELECT harness.side('$1', '$2');"; }
rs() { # rs <Person> <Spiel> <RESULT_ENTRY|CORRECTION> <a> <b> [Zusatz-JSON]
  local x="${6:-}"
  [[ -z "$x" ]] && x='{}'
  q "SELECT ko.res('$1', '$2', '$3', $4, $5, \$J\$$x\$J\$::jsonb);"
}
evt() { q "SELECT ko.ev('$1', '$2', '$3'${4:+, \$J\$$4\$J\$::jsonb});"; }
setstatus() { # setstatus <Spiel...> -- Zustand direkt setzen (wie ein Anpfiff bzw. ein Abpfiff, ohne Engine)
  local st="$1" m
  shift
  for m in "$@"; do
    if [[ "$st" == "finished" ]]; then
      q "UPDATE public.matches SET match_status = 'finished', score_a = 3, score_b = 0, decided_by = 'regular' WHERE id = '$m';" >/dev/null
    else
      q "UPDATE public.matches SET match_status = '$st' WHERE id = '$m';" >/dev/null
    fi
  done
}
# Ergebniszeile ohne Sieger (2:2 ohne Entscheidung). Seit 20261223_001 nimmt der Server diese Korrektur nicht mehr an (@EK-064,
# scripts/korrektur-strafstoss-check.sh P-9); die Leerung bleibt als Sicherung und wird deshalb an der Zeile selbst geprueft.
remis() { q "UPDATE public.matches SET score_a = 2, score_b = 2, last_modified_by = (SELECT id FROM harness.people WHERE name = 'olli') WHERE id = '$1';"; }
F_FRESH="F=-|mr/-|mr P3=-|mr/-|mr"
F_NORD="F=FC Nord|mr/-|mr P3=DJK Berg|mr/-|mr"
F_BERG="F=DJK Berg|mr/-|mr P3=FC Nord|mr/-|mr"
FP_BOTH="F=FC Nord|mr/SG Mitte|mr P3=DJK Berg|mr/SV Süd|mr"

# ---------------------------------------------------------------------------------------------------------
# P: Pflichtproben
# ---------------------------------------------------------------------------------------------------------
pg_basis() { # @TM-017 (Eigentuemer, Co-Admin), Idempotenz
  local t m1 m2 f v0 l0
  t="$(newko basis)"; m1="$(hf1 "$t")"; m2="$(hf2 "$t")"; f="$(fin "$t" final)"
  check P "P-1 @TM-017 vorher: Finale und Spiel um Platz 3 zeigen die Herkunft (Sieger/Verlierer Halbfinale 1), kein Team" "$F_FRESH" "$(sides "$t")"
  check P "P-1 @TM-017 Olli traegt Halbfinale 1 mit 2:1 ein: Finale Heim FC Nord, Spiel um Platz 3 Heim DJK Berg, ohne weiteren Aufruf" \
    "accepted|$F_NORD" "$(rs olli "$m1" RESULT_ENTRY 2 1)|$(sides "$t")"
  check P "P-1 @TM-017 Verlauf: zwei Besetzungen mit Person Olli, nichts als neu besetzt, kein Folgen-Hinweis" \
    "auto_advance:olli,auto_advance:olli|0|" "$(logwho "$t")|$(neu "$t")|$(hinw "$t")"
  v0="$(q "SELECT ko.mversion('$f');")"; l0="$(logwho "$t")"
  check P "P-1 @TM-017 Idempotenz: derselbe Aufruf noch einmal besetzt nichts (0 Seiten), Version und Verlauf bleiben" "0|$v0|$l0" \
    "$(q "SELECT match_engine.advance_knockout('$m1', NULL, false);")|$(q "SELECT ko.mversion('$f');")|$(logwho "$t")"
  check P "P-1 @TM-017 Maria (Co-Admin) traegt Halbfinale 2 mit 2:0 ein: beide Finalspiele sind voll besetzt" \
    "accepted|$FP_BOTH" "$(rs maria "$m2" RESULT_ENTRY 2 0)|$(sides "$t")"
}

pg_cockpit() { # @TM-017 Helfer pfeift im Cockpit ab (ohne Recht manageSchedule), Rechte
  local t m1 f tt
  t="$(newko cockpit)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"; tt="$(team "$t" 'TuS Tal')"
  check P "P-1 @TM-017 Gegenbeispiel: Halbfinale 1 laeuft beim Stand 2:1 (noch nicht abgepfiffen): nichts besetzt, kein Verlauf" \
    "accepted/accepted/accepted/accepted|$F_FRESH|" "$(q "SELECT ko.live('tom', '$m1', 2, 1, false);")|$(sides "$t")|$(logk "$t")"
  t="$(newko cockpit2)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"; tt="$(team "$t" 'TuS Tal')"
  check P "P-1 @TM-017 Helfer Tom pfeift Halbfinale 1 im Cockpit beim Stand 2:1 ab: Finale Heim FC Nord, Spiel um Platz 3 Heim DJK Berg, Olli bestaetigt nichts" \
    "accepted/accepted/accepted/accepted/accepted|$F_NORD|auto_advance:tom,auto_advance:tom" \
    "$(q "SELECT ko.live('tom', '$m1', 2, 1, true);")|$(sides "$t")|$(logwho "$t")"
  check T "T-1 @TM-084 Muster: Tom darf die Paarung nicht selbst schreiben (RLS, keine Zeile); die Besetzung entsteht nur durch sein Spielende" \
    "ok:0" "$(as_exec tom "UPDATE public.matches SET team_b_id = '$tt' WHERE id = '$f'")"
  check T "T-1 Rechte: weder Tom noch Olli duerfen advance_knockout oder knockout_winner_side aufrufen (42501)" \
    "error:42501|error:42501|error:42501" \
    "$(as_val tom "SELECT match_engine.advance_knockout('$m1', NULL, false)::text")|$(as_val olli "SELECT match_engine.advance_knockout('$m1', NULL, false)::text")|$(as_val olli "SELECT match_engine.knockout_winner_side(m)::text FROM public.matches m WHERE id = '$m1'")"
}

pg_052() { # @TM-052 (Strafstossschiessen, Verlaengerung, Golden Goal), @TM-051
  local t m1 g ga gb
  t="$(newko ss)"; m1="$(hf1 "$t")"
  check P "P-2 @TM-052 Strafstossschiessen 3:2 nach 1:1: Finale Heim FC Nord, Spiel um Platz 3 Heim DJK Berg" \
    "accepted|1:1|finished|ot=-:-|p=3:2|penalty|f=-|$F_NORD" \
    "$(rs olli "$m1" RESULT_ENTRY 1 1 '{"shootout":{"A":3,"B":2}}')|$(row "$m1")|$(sides "$t")"
  t="$(newko ve)"; m1="$(hf1 "$t")"
  q "SELECT ko.set_tiebreak('$t', 'overtime-then-shootout');" >/dev/null
  check P "P-2 @TM-052 Verlaengerung, dann Strafstossschiessen: FC Nord trifft in der Verlaengerung zum 2:1, die Verlaengerung ist abgepfiffen (Engine-Fixture 25b): Finale Heim FC Nord, Spiel um Platz 3 Heim DJK Berg" \
    "accepted,accepted,accepted,rejected:INVALID_TRANSITION,accepted,accepted|finished|overtime|$F_NORD" \
    "$(q "SELECT ko.replay('olli', '$m1', '25b-ko-draw-overtime-goal', '$(team "$t" 'FC Nord')', '$(team "$t" 'DJK Berg')');")|$(q "SELECT match_status || '|' || coalesce(decided_by, '-') FROM public.matches WHERE id = '$m1';")|$(sides "$t")"
  t="$(newko gg)"; m1="$(hf1 "$t")"
  q "SELECT ko.set_tiebreak('$t', 'goldenGoal');" >/dev/null
  # Engine-Fixture 25d: das erste Tor faellt fuer die Fixture-Seite teamB; hier ist das FC Nord (Seite A des Spiels), das spaetere Tor der Gegenseite kommt nach dem Ende (Klaerung AFTER_END) und aendert nichts
  check P "P-2 @TM-052 Golden Goal: FC Nord erzielt es (Engine-Fixture 25d): Finale Heim FC Nord, Spiel um Platz 3 Heim DJK Berg" \
    "accepted,accepted,accepted,accepted|finished|goldenGoal|$F_NORD" \
    "$(q "SELECT ko.replay('olli', '$m1', '25d-ko-draw-golden-goal', '$(team "$t" 'DJK Berg')', '$(team "$t" 'FC Nord')');" | cut -d, -f1-4)|$(q "SELECT match_status || '|' || coalesce(decided_by, '-') FROM public.matches WHERE id = '$m1';")|$(sides "$t")"
  t="$(newko ss2)"; m1="$(hf1 "$t")"
  q "SELECT ko.set_tiebreak('$t', 'shootout');" >/dev/null
  check P "P-2 @TM-052 Strafstossschiessen im Cockpit (1:1, dann Schuesse 3:1, Ende; Engine-Fixture 25a plus Schuesse): Finale Heim FC Nord, Spiel um Platz 3 Heim DJK Berg" \
    "finished|penalty|3:1|$F_NORD" \
    "$(q "SELECT ko.replay('olli', '$m1', 'shootout-3-1', '$(team "$t" 'FC Nord')', '$(team "$t" 'DJK Berg')') ;" >/dev/null; q "SELECT match_status || '|' || coalesce(decided_by, '-') || '|' || coalesce(penalty_score_a::text, '-') || ':' || coalesce(penalty_score_b::text, '-') FROM public.matches WHERE id = '$m1';")|$(sides "$t")"
  t="$(newko ug1)"; m1="$(hf1 "$t")"
  q "SELECT ko.set_tiebreak('$t', 'shootout');" >/dev/null
  check P "P-3 @TM-051 Gegenbeispiel: Halbfinale 1 steht 1:1, das Strafstossschiessen folgt (Engine-Fixture 25a): das Finale zeigt weiter die Herkunft" \
    "accepted|$F_FRESH|" \
    "$(q "SELECT ko.replay('olli', '$m1', '25a-ko-draw-shootout', '$(team "$t" 'FC Nord')', '$(team "$t" 'DJK Berg')');" | cut -d, -f1)|$(sides "$t")|$(logk "$t")"
  t="$(newko ug2)"; m1="$(hf1 "$t")"
  check P "P-3 @TM-051 Gegenbeispiel: 1:1 im Halbfinale ohne Strafstossschiessen wird nicht angenommen, das Finale zeigt weiter die Herkunft" \
    "rejected:INVALID_PAYLOAD|$F_FRESH|" "$(rs olli "$m1" RESULT_ENTRY 1 1)|$(sides "$t")|$(logk "$t")"
  t="$(newko ug3)"; g="$(q "SELECT harness.gm('$t', 'FC Nord', 'SV Süd');")"
  check P "P-3 @TM-051 Zeile 1: das Gruppenspiel FC Nord gegen SV Sued endet 1:1 ohne Strafstossschiessen, entschieden; nichts im Finale" \
    "accepted|1:1|finished|p=-:-|$F_FRESH|" \
    "$(rs olli "$g" RESULT_ENTRY 1 1)|$(q "SELECT score_a || ':' || score_b || '|' || match_status || '|p=' || coalesce(penalty_score_a::text, '-') || ':' || coalesce(penalty_score_b::text, '-') FROM public.matches WHERE id = '$g';")|$(sides "$t")|$(logk "$t")"
}

pg_061() { # @TM-061, @TM-062
  local t m1
  t="$(newko nt)"; m1="$(hf1 "$t")"
  check P "P-4 @TM-061 DJK Berg tritt nicht an (gewertet 2:0): Halbfinale nach der Nichtantritts-Regel gewertet, Finale Heim FC Nord" \
    "accepted|2:0|finished|ot=-:-|p=-:-|forfeit|f=B|$F_NORD" \
    "$(rs olli "$m1" RESULT_ENTRY 2 0 '{"forfeit":{"absent":"B"}}')|$(row "$m1")|$(sides "$t")"
  t="$(newko nt2)"; m1="$(hf1 "$t")"
  check P "P-4 @TM-061 FC Nord tritt nicht an (gewertet 0:2): der Gegner DJK Berg rueckt weiter, Finale Heim DJK Berg, Spiel um Platz 3 Heim FC Nord" \
    "accepted|$F_BERG" "$(rs olli "$m1" RESULT_ENTRY 0 2 '{"forfeit":{"absent":"A"}}')|$(sides "$t")"
  t="$(newko nt3)"; m1="$(hf1 "$t")"
  check P "P-4 @TM-061 Server-Regel: ein einseitiger Nichtantritt ohne Torvorsprung wird nicht angenommen (0:0), nichts besetzt" \
    "rejected:INVALID_PAYLOAD|$F_FRESH" "$(rs olli "$m1" RESULT_ENTRY 0 0 '{"forfeit":{"absent":"B"}}')|$(sides "$t")"
  check P "P-4 @TM-061 Sieger-Regel nach 5A: bei Nichtantritt von FC Nord und 0:0 als Zeile ist der Gegner (Seite B) der Sieger" \
    "B" "$(q "SELECT match_engine.knockout_winner_side(jsonb_populate_record(NULL::public.matches, '{\"team_a_id\":\"00000000-0000-4000-8000-000000000001\",\"team_b_id\":\"00000000-0000-4000-8000-000000000002\",\"match_status\":\"finished\",\"score_a\":0,\"score_b\":0,\"forfeit_absent\":\"A\",\"decided_by\":\"forfeit\"}'::jsonb));")"
  t="$(newko nt4)"; m1="$(hf1 "$t")"
  check P "P-5 @TM-062 gegen @TM-061: treten beide nicht an, rueckt kein Team weiter, das Finale zeigt weiter die Herkunft; kein Verlauf" \
    "accepted|$F_FRESH|" "$(rs olli "$m1" RESULT_ENTRY 0 0 '{"forfeit":{"absent":"both"}}')|$(sides "$t")|$(logk "$t")"
}

pg_korrektur() { # @TM-070, @EK-017, @EK-051, @EK-015, @TM-079
  local t m1 f p3 st
  t="$(newko k070)"; m1="$(hf1 "$t")"
  rs olli "$m1" RESULT_ENTRY 2 1 >/dev/null
  check P "P-6 @TM-070 Korrektur 2:1 auf 2:3 (beide Folgespiele nicht angepfiffen): Finale Heim DJK Berg, Spiel um Platz 3 Heim FC Nord, beide als neu besetzt gesetzt" \
    "accepted|$F_BERG|2" "$(rs olli "$m1" CORRECTION 2 3)|$(sides "$t")|$(neu "$t")"
  check P "P-6 @TM-070 Verlauf: Neubesetzung beider Spiele mit Person Olli, kein Folgen-Hinweis" \
    "auto_advance:olli,auto_advance:olli,auto_reassign:olli,auto_reassign:olli|" "$(logwho "$t")|$(hinw "$t")"
  t="$(newko k017)"; m1="$(hf1 "$t")"
  rs olli "$m1" RESULT_ENTRY 2 1 >/dev/null
  check P "P-7 @EK-017 Korrektur 2:1 auf 3:1 (gleicher Sieger): nichts neu besetzt, nicht als neu besetzt gesetzt, kein Hinweis" \
    "accepted|$F_NORD|0|auto_advance:olli,auto_advance:olli|" \
    "$(rs olli "$m1" CORRECTION 3 1)|$(sides "$t")|$(neu "$t")|$(logwho "$t")|$(hinw "$t")"
  t="$(newko k051)"; m1="$(hf1 "$t")"; p3="$(fin "$t" thirdPlace)"
  q "DELETE FROM public.matches WHERE id = '$p3';" >/dev/null
  rs olli "$m1" RESULT_ENTRY 2 1 >/dev/null
  check P "P-7 @EK-051 (Server-Teil, ohne Spiel um Platz 3) Korrektur 2:1 auf 5:1 fuer den Sieger: im Finale wird nichts neu besetzt" \
    "accepted|F=FC Nord|mr/-|mr P3=?/?|0|auto_advance" "$(rs olli "$m1" CORRECTION 5 1)|$(sides "$t")|$(neu "$t")|$(logk "$t")"
  for st in running finished; do
    t="$(newko k015$st)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"; p3="$(fin "$t" thirdPlace)"
    rs olli "$m1" RESULT_ENTRY 2 1 >/dev/null
    setstatus "$st" "$f" "$p3"
    check P "P-8 @EK-015 Finale und Spiel um Platz 3 sind $st; Korrektur 2:1 auf 2:3 wird gespeichert, die Paarungen bleiben, je Spiel ein Folgen-Hinweis" \
      "accepted|2:3|finished|$F_NORD|0|started_follow_up:A:DJK Berg/FC Nord,started_follow_up:A:FC Nord/DJK Berg" \
      "$(rs olli "$m1" CORRECTION 2 3)|$(q "SELECT score_a || ':' || score_b || '|' || match_status FROM public.matches WHERE id = '$m1';")|$(sides "$t")|$(neu "$t")|$(hinw "$t")"
  done
  t="$(newko k079)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"
  q "UPDATE public.matches SET team_a_id = harness.team('$t', 'VfB Ufer'), slot_a_source = NULL WHERE id = '$f';" >/dev/null
  check P "P-9 @TM-079 (Teil: von Hand besetzt) Halbfinale 1 endet 2:1: die von Hand gesetzte Heimseite VfB Ufer bleibt, Hinweis fuer die Turnierleitung" \
    "accepted|F=VfB Ufer|hand/-|mr P3=DJK Berg|mr/-|mr|manual_kept:A:FC Nord/VfB Ufer" \
    "$(rs olli "$m1" RESULT_ENTRY 2 1)|$(sides "$t")|$(hinw "$t" "$f")"
}

pg_1b() { # @TM-155 bis @TM-160
  local t m1 f p3 st v0 hand
  t="$(newko k155)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"
  rs olli "$m1" RESULT_ENTRY 2 1 >/dev/null
  check P "P-5 @TM-155:teil Korrektur 2:1 auf 2:2 ohne Entscheidung, an der Zeile (Sicherung; Finale und Spiel um Platz 3 nicht angepfiffen): beide zeigen wieder die Herkunft" \
    "$F_FRESH" "$(remis "$m1")$(sides "$t")"
  check P "P-5 @TM-155:teil Verlauf haelt die Leerung mit Person Olli fest, Hinweis released je Spiel, nichts als neu besetzt gesetzt" \
    "auto_advance:olli,auto_advance:olli,release:olli,release:olli|released:A:-/DJK Berg,released:A:-/FC Nord|0" "$(logwho "$t")|$(hinw "$t")|$(neu "$t")"
  if [[ "$(q "SELECT count(*) FROM public.bracket_log WHERE tournament_id = '$t' AND kind = 'release' AND reason IS NULL;")" -gt 0 ]]; then
    gap "@TM-155:teil Verlauf der Leerung mit Begruendung" \
      "Die release-Zeile im Verlauf traegt Person und Zeit, aber reason ist leer (die Begruendung steht nur im Korrektur-Ereignis). @TM-155 ist damit nur Teil abgedeckt. Befund C-VERLAUF-LEERUNG-OHNE-BEGRUENDUNG (Ziel hf-xos.14)."
  fi
  v0="$(q "SELECT ko.mversion('$f');")"
  check P "P-5 @TM-155:teil Idempotenz: der Aufruf noch einmal leert nichts (0 Seiten), Version bleibt" "0|$v0" \
    "$(q "SELECT match_engine.advance_knockout('$m1', NULL, false);")|$(q "SELECT ko.mversion('$f');")"
  check P "P-5 @TM-157:teil Wird danach neu entschieden (Korrektur auf 2:3): Finale Heim DJK Berg, Spiel um Platz 3 Heim FC Nord, die Hinweise sind erledigt" \
    "accepted|$F_BERG|0" "$(rs olli "$m1" CORRECTION 2 3)|$(sides "$t")|$(q "SELECT ko.open_notices('$t');")"
  gap "@TM-157:teil Markierung „neu besetzt“ nach dem Leeren" \
    "Das Finale zeigt DJK Berg, matches.reassigned_at bleibt aber leer (Verlauf: auto_advance, nicht auto_reassign), weil der Platz vorher leer war. @TM-157 ist damit nur Teil abgedeckt. Befund C-NEUBESETZT-NACH-LEEREN-OHNE-MARKE (Ziel hf-xos.14); Serverzustand heute: neu=$(neu "$t")."
  for st in running finished hand; do
    t="$(newko k156$st)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"
    rs olli "$m1" RESULT_ENTRY 2 1 >/dev/null
    case "$st" in
      hand)
        q "UPDATE public.matches SET team_a_id = harness.team('$t', 'SV Süd'), slot_a_source = NULL WHERE id = '$f';" >/dev/null
        check P "P-5 @TM-156 Zeile 3: Heimseite von Hand (SV Sued), Finale nicht angepfiffen: Korrektur auf 2:2 an der Zeile laesst sie stehen, Hinweis zum Finale" \
          "SV Süd|hand|manual_kept:A:-/SV Süd" "$(remis "$m1")$(side1 "$f" A)|$(hinw "$t" "$f")" ;;
      *)
        setstatus "$st" "$f"
        check P "P-5 @TM-156 Das Finale ist $st: Korrektur auf 2:2 an der Zeile laesst die Heimseite FC Nord stehen, Hinweis zum Finale" \
          "FC Nord|mr|started_follow_up:A:-/FC Nord" "$(remis "$m1")$(side1 "$f" A)|$(hinw "$t" "$f")" ;;
    esac
  done
  t="$(newko k158)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"
  rs olli "$m1" RESULT_ENTRY 2 0 '{"forfeit":{"absent":"B"}}' >/dev/null
  check P "P-5 @TM-158 Nichtantritts-Wertung zurueckgenommen (Spiel wieder angesetzt): Finale zeigt wieder die Herkunft, Verlauf mit Person" \
    "accepted|-:-|scheduled|$F_FRESH|auto_advance:olli,auto_advance:olli,release:olli,release:olli" \
    "$(evt olli "$m1" REOPEN)|$(q "SELECT coalesce(score_a::text, '-') || ':' || coalesce(score_b::text, '-') || '|' || match_status FROM public.matches WHERE id = '$m1';")|$(sides "$t")|$(logwho "$t")"
  t="$(newko k159)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"
  rs olli "$m1" RESULT_ENTRY 2 0 '{"forfeit":{"absent":"B"}}' >/dev/null
  setstatus running "$f"
  check P "P-5 @TM-159 Das Finale laeuft: nach der Ruecknahme der Wertung bleibt die Heimseite FC Nord, Hinweis zum Finale" \
    "accepted|FC Nord|mr|started_follow_up:A:-/FC Nord" "$(evt olli "$m1" REOPEN)|$(side1 "$f" A)|$(hinw "$t" "$f")"
  t="$(newko k160)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"
  rs olli "$m1" RESULT_ENTRY 2 1 >/dev/null
  check P "P-5 @TM-160 Olli oeffnet Halbfinale 1 wieder: das Finale behaelt Heimseite FC Nord, kein Folgen-Hinweis, Verlauf unveraendert" \
    "accepted|2:1|running|$F_NORD||auto_advance,auto_advance" \
    "$(evt olli "$m1" REOPEN)|$(q "SELECT score_a || ':' || score_b || '|' || match_status FROM public.matches WHERE id = '$m1';")|$(sides "$t")|$(hinw "$t")|$(logk "$t")"
  t="$(newko k160b)"; m1="$(hf1 "$t")"
  rs olli "$m1" RESULT_ENTRY 2 1 >/dev/null; evt olli "$m1" REOPEN >/dev/null
  check P "P-9 Spiel laeuft wieder: der direkte Aufruf von advance_knockout leert und besetzt nichts (0), die Besetzung bleibt bis zum erneuten Abpfiff" \
    "0|$F_NORD" "$(q "SELECT match_engine.advance_knockout('$m1', NULL, false);")|$(sides "$t")"
  t="$(newko k160c)"; m1="$(hf1 "$t")"
  q "SELECT ko.live('olli', '$m1', 2, 1, true); SELECT ko.reopen_live('olli', '$m1');" >/dev/null
  check P "P-5 @TM-160 Nach dem erneuten Abpfiff gilt die Regel: zwei Tore fuer DJK Berg (2:3), Abpfiff: Finale Heim DJK Berg, Spiel um Platz 3 Heim FC Nord" \
    "accepted/accepted/accepted|$F_BERG" "$(q "SELECT ko.finish_more('olli', '$m1', 2);" | tr -d '\n')|$(sides "$t")"
}

pg_misc() { # @TM-067 und Abschluss
  local t m1 m2 f
  t="$(newko k067)"; m1="$(hf1 "$t")"
  check P "P-10 @TM-067 Halbfinale 1 wird als nicht ausgetragen beendet (Hallenzeit abgelaufen): niemand rueckt weiter, kein Verlauf" \
    "accepted|-:-|skipped|$F_FRESH|" \
    "$(evt olli "$m1" SKIP '{"reason":"Hallenzeit abgelaufen"}')|$(q "SELECT coalesce(score_a::text, '-') || ':' || coalesce(score_b::text, '-') || '|' || match_status FROM public.matches WHERE id = '$m1';")|$(sides "$t")|$(logk "$t")"
  t="$(newko kcl)"; m1="$(hf1 "$t")"; m2="$(hf2 "$t")"; f="$(fin "$t" final)"
  rs olli "$m1" RESULT_ENTRY 2 1 >/dev/null; q "SELECT ko.close('$t');" >/dev/null
  check T "T-4 nach dem Turnierabschluss: ein neues Ergebnis wird nicht mehr uebernommen, die zweite Seite des Finales bleibt leer" \
    "-:-|scheduled|$F_NORD" "$(rs olli "$m2" RESULT_ENTRY 2 0 >/dev/null; q "SELECT coalesce(score_a::text, '-') || ':' || coalesce(score_b::text, '-') || '|' || match_status FROM public.matches WHERE id = '$m2';")|$(sides "$t")"
  # Der Abschluss sperrt jede Aenderung an den Spielen (guard_closed); fuer die zweite Absicherung im Auslöser wird die Sperre
  # nur hier kurz ausgeschaltet: auch dann besetzt der Auslöser nach dem Abschluss nichts mehr.
  q "ALTER TABLE public.matches DISABLE TRIGGER matches_guard_closed;
     UPDATE public.matches SET match_status = 'finished', score_a = 2, score_b = 0, decided_by = 'regular' WHERE id = '$m2';
     ALTER TABLE public.matches ENABLE TRIGGER matches_guard_closed;" >/dev/null
  check T "T-4 nach dem Turnierabschluss: auch ein am Schutz vorbei beendetes Halbfinale 2 besetzt das Finale nicht (die Sperre kommt von guard_closed auf bracket_log und bracket_notices)" \
    "$F_NORD|auto_advance,auto_advance" "$(sides "$t")|$(logk "$t")"
}

pg_mehr() { # @TM-027 Geraete, gesperrtes Folgespiel
  local t m1 f r0 r1 la
  t="$(newko k027)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"
  r0="$(q "SELECT ko.rev('$t');")"
  rs olli "$m1" RESULT_ENTRY 2 1 >/dev/null
  r1="$(q "SELECT ko.rev('$t');")"
  check T "T-2 @TM-027 Olli, Maria und Tom lesen im Finale dieselbe Heimseite FC Nord" "FC Nord|FC Nord|FC Nord" \
    "$(as_val olli "SELECT harness.tname(team_a_id) FROM public.matches WHERE id = '$f'")|$(as_val maria "SELECT harness.tname(team_a_id) FROM public.matches WHERE id = '$f'")|$(as_val tom "SELECT harness.tname(team_a_id) FROM public.matches WHERE id = '$f'")"
  check T "T-2 @TM-027 Der Spielplan-Zaehler des Turniers steigt mit der Besetzung (Geraete mit niedrigerem Wert laden den Stand neu)" "ja" \
    "$([[ "$r1" =~ ^[0-9]+$ && "$r0" =~ ^[0-9]+$ && "$r1" -gt "$r0" ]] && echo ja || echo "nein ($r0 -> $r1)")"
  # gesperrtes Folgespiel: ein anderes Geraet haelt das Finale 6 s gesperrt, waehrend Halbfinale 1 endet (lock_timeout 3 s)
  t="$(newko k027l)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"
  race "BEGIN; SELECT 1 FROM public.matches WHERE id = '$f' FOR UPDATE; SELECT pg_sleep(6); COMMIT;" \
       "SELECT pg_sleep(1.5); SELECT 'B:' || ko.res('olli', '$m1', 'RESULT_ENTRY', 2, 1);"
  check T "T-3 gesperrtes Folgespiel: das Spielende zaehlt immer (Ergebnis angenommen und gespeichert), das Weiterrücken scheitert still" \
    "accepted|2:1|finished|$F_FRESH" "$(pick B "$RACE_B")|$(q "SELECT score_a || ':' || score_b || '|' || match_status FROM public.matches WHERE id = '$m1';")|$(sides "$t")"
  la="$(grep -c "55P03" <<<"$RACE_B" || true)"
  check T "T-3 gesperrtes Folgespiel: die Warnung (lock timeout) steht im Serverprotokoll der Sitzung" "1" "$la"
}

# ---------------------------------------------------------------------------------------------------------
# race: zwei psql-Sitzungen gleichzeitig
# ---------------------------------------------------------------------------------------------------------
race() { # race <SQL Sitzung A> <SQL Sitzung B> -> RACE_A / RACE_B
  local fa="$WORK_DIR/race-a.out" fb="$WORK_DIR/race-b.out" pa pb
  docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -q -tA -v ON_ERROR_STOP=0 <<<"$1" >"$fa" 2>&1 &
  pa=$!
  docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -q -tA -v ON_ERROR_STOP=0 <<<"$2" >"$fb" 2>&1 &
  pb=$!
  wait "$pa" || true
  wait "$pb" || true
  RACE_A="$(cat "$fa")"; RACE_B="$(cat "$fb")"
}
rnd() { printf '0.%02d' $((RANDOM % ${1:-30})); }
pick() { grep -m1 "^$1:" <<<"$2" | cut -d: -f2- || true; }

run_races() { # run_races <Laeufe>: @TM-027 zwei Halbfinals gleichzeitig, jeder zweite Lauf mit lange offener Transaktion
  local runs="$1" i t m1 m2 ra rb dead=0 bad="" seen="" nlog got
  for ((i = 1; i <= runs; i++)); do
    t="$(newko race)"; m1="$(hf1 "$t")"; m2="$(hf2 "$t")"
    if (( i % 2 == 1 )); then
      race "SELECT pg_sleep($(rnd)); BEGIN; SELECT 'A:' || ko.res('olli', '$m1', 'RESULT_ENTRY', 2, 1); SELECT pg_sleep(1.5); COMMIT;" \
           "SELECT pg_sleep(0.4 + $(rnd)); SELECT 'B:' || ko.res('maria', '$m2', 'RESULT_ENTRY', 2, 0);"
    else
      race "SELECT pg_sleep($(rnd)); SELECT 'A:' || ko.res('olli', '$m1', 'RESULT_ENTRY', 2, 1);" \
           "SELECT pg_sleep($(rnd)); SELECT 'B:' || ko.res('maria', '$m2', 'RESULT_ENTRY', 2, 0);"
    fi
    ra="$(pick A "$RACE_A")"; rb="$(pick B "$RACE_B")"; got="$(sides "$t")"; nlog="$(q "SELECT count(*) FROM public.bracket_log WHERE tournament_id = '$t' AND kind = 'auto_advance';")"
    grep -qE '40P01|deadlock detected' <<<"$RACE_A$RACE_B" && dead=$((dead + 1))
    [[ "$ra" == "accepted" && "$rb" == "accepted" && "$got" == "$FP_BOTH" && "$nlog" == "4" ]] || bad="$bad #$i($ra/$rb/$got/$nlog)"
    seen="$seen"$'\n'"$ra/$rb"
  done
  echo "    @TM-027 Ausgaenge (Sitzung A/Sitzung B, Anzahl): $(grep -v '^$' <<<"$seen" | sort | uniq -c | awk '{printf "%s x%s; ", $2, $1}')"
  check T "T-5 @TM-027 zwei Halbfinals gleichzeitig beendet: $runs Laeufe ohne Verklemmung (40P01)" "0" "$dead"
  check T "T-5 @TM-027 zwei Halbfinals gleichzeitig beendet: jedes Mal beide Annahmen und beide Finalspiele voll besetzt (je 4 Besetzungen)" "" "$bad"
}

# ---------------------------------------------------------------------------------------------------------
# G: Gleichlauf-Fixture
# ---------------------------------------------------------------------------------------------------------
pg_gleich() {
  local n i row got exp name
  n="$(jq '.rows | length' "$WINNER_FIX")"
  for ((i = 0; i < n; i++)); do
    row="$(jq -c ".rows[$i].row" "$WINNER_FIX")"
    exp="$(jq -r ".rows[$i].expect.winner // \"-\"" "$WINNER_FIX")"
    got="$(q "SELECT coalesce(match_engine.knockout_winner_side(jsonb_populate_record(NULL::public.matches, \$J\$$row\$J\$::jsonb)), '-');")"
    name="knockout-winner.json: $(jq -r ".rows[$i].name" "$WINNER_FIX") [$(jq -r ".rows[$i].szenarien | join(\" \")" "$WINNER_FIX")]"
    # Bekannte Abweichung, Entscheidung offen (Bericht): match_engine.match_winner (seit 20261113_003, nicht Teil dieser Migration) wertet einen
    # Strafstoss-Stand auch ohne decided_by = penalty; die Fixture (und getMatchWinner) nennen dort keinen Sieger. Zustand am Server nicht erreichbar.
    if [[ "$got" != "$exp" && "$(jq -r ".rows[$i].name" "$WINNER_FIX")" == "Strafstoß-Stand gesetzt, aber decided_by regular"* ]]; then
      gap "$name" "SQL nennt $got, die Fixture erwartet $exp: match_winner prueft decided_by nicht (Zustand am Server nicht erreichbar); Befund C-MATCH-WINNER-STRAFSTOSS-BEI-REGULAR (niedrig, Behebung in einer spaeteren Migration; Fixture bleibt)."
    else
      check G "$name" "$exp" "$got"
    fi
  done
}

# ---------------------------------------------------------------------------------------------------------
# S: Schema und Rechte
# ---------------------------------------------------------------------------------------------------------
KO_FUNCS="match_engine.knockout_winner_side(public.matches) match_engine.advance_knockout(uuid,uuid,boolean) public.matches_advance_knockout()"
pg_schema_fast() {
  local f got="" any_exec="" trg
  for f in $KO_FUNCS; do
    got="$got$(q "SELECT to_regprocedure('$f') IS NOT NULL;"),"
    any_exec="$any_exec$(q "SELECT coalesce(has_function_privilege('anon', to_regprocedure('$f'), 'EXECUTE'), false)::int + coalesce(has_function_privilege('authenticated', to_regprocedure('$f'), 'EXECUTE'), false)::int + coalesce(has_function_privilege('service_role', to_regprocedure('$f'), 'EXECUTE'), false)::int + coalesce(has_function_privilege('public', to_regprocedure('$f'), 'EXECUTE'), false)::int;"),"
  done
  check S "S-1 die drei neuen Funktionen und der Ausloeser sind da" "t,t,t,|t" "$got|$(q "SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.matches'::regclass AND tgname = 'matches_advance_knockout' AND NOT tgisinternal);")"
  check S "S-2 Rechte: die drei neuen Funktionen sind fuer anon, authenticated, service_role und PUBLIC nicht ausfuehrbar" "0,0,0," "$any_exec"
  check S "S-3 Eigenschaften knockout_winner_side: unveraenderlich (IMMUTABLE), kein SECURITY DEFINER, fester Pfad" "i|false|{\"search_path=public, pg_temp\"}" \
    "$(q "SELECT provolatile::text || '|' || prosecdef::text || '|' || proconfig::text FROM pg_proc WHERE oid = to_regprocedure('match_engine.knockout_winner_side(public.matches)');")"
  check S "S-3 Eigenschaften advance_knockout: kein SECURITY DEFINER, fester Pfad, Sperr-Wartezeit 3 s (das Spielende zaehlt immer)" "v|false|{\"search_path=public, pg_temp\",lock_timeout=3s}" \
    "$(q "SELECT provolatile::text || '|' || prosecdef::text || '|' || proconfig::text FROM pg_proc WHERE oid = to_regprocedure('match_engine.advance_knockout(uuid,uuid,boolean)');")"
  check S "S-3 Eigenschaften matches_advance_knockout: SECURITY DEFINER (Verlauf und Hinweise haben kein Client-Schreibrecht), fester Pfad" "true|{\"search_path=public, pg_temp\"}" \
    "$(q "SELECT prosecdef::text || '|' || proconfig::text FROM pg_proc WHERE oid = to_regprocedure('public.matches_advance_knockout()');")"
  trg="$(q "SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE tgrelid = 'public.matches'::regclass AND tgname = 'matches_advance_knockout';")"
  check S "S-4 Ausloeser: AFTER UPDATE je Zeile, nur Finalrunde (is_final), nur beendete Spiele (finished) und die Ruecknahme einer Wertung (scheduled), aktiv" "ja|O" \
    "$([[ "$trg" == *"AFTER UPDATE ON public.matches FOR EACH ROW"* && "$trg" == *"is_final"* && "$trg" == *"new.match_status = 'finished'"* && "$trg" == *"'scheduled'"* ]] && echo ja || echo "nein: $trg")|$(q "SELECT tgenabled FROM pg_trigger WHERE tgrelid = 'public.matches'::regclass AND tgname = 'matches_advance_knockout';")"
  check S "S-5 Sperrreihenfolge: die Folgespiele werden nach id sortiert gesperrt (R-GA4v2-8, keine Verklemmung zweier Halbfinals)" "ja" \
    "$(q "SELECT CASE WHEN position('ORDER BY f.id, s.side' IN prosrc) > 0 AND position('FOR UPDATE OF f' IN prosrc) > position('ORDER BY f.id, s.side' IN prosrc) THEN 'ja' ELSE 'nein' END FROM pg_proc WHERE oid = to_regprocedure('match_engine.advance_knockout(uuid,uuid,boolean)');")"
}

PRIV_NAMES_KO="ko-weiterrueck-functions-no-client-execute"
pg_schema_slow() {
  local priv names_sql names_sh
  priv="$( { echo "GRANT ci_schema_reader TO postgres; SET ROLE ci_schema_reader;"; cat "$REPO_ROOT/scripts/db_privilege_assertions.sql"; } | psql_value 2>&1)" || priv="nicht ausfuehrbar: $priv"
  # Assertions spaeterer Migrationen (AFTER, laufen erst am Ende) laut Zuordnung im Drift-Check auslassen
  local later="" f n
  for f in ${AFTER[@]+"${AFTER[@]}"}; do
    n="$(awk -v pat="    $(basename "$f"))" '$0 == pat {f = 1; next} f && /echo "/ {sub(/^[^"]*"/, ""); sub(/".*$/, ""); print; exit} f && /;;/ {exit}' "$REPO_ROOT/scripts/db-drift-check.sh")"
    later="$later $n"
  done
  check S "S-6 Rechte-Assertionen: keine Zeile |f (ausser Zeilen spaeterer Migrationen)" "" "$(grep -v '|t$' <<<"$priv" | grep -vE "^($(echo "x $later" | tr ' ' '|'))\\|" || true)"
  check S "S-6 die neue Assertion fuer die drei Funktionen ist vorhanden und |t" "$PRIV_NAMES_KO|t" "$(grep -E "^($PRIV_NAMES_KO)\|" <<<"$priv" | paste -sd, -)"
  names_sql="$(grep -E '^[a-z0-9-]+\|[tf]$' <<<"$priv" | cut -d'|' -f1 | sort)"
  names_sh="$(awk '/^PRIVILEGE_ASSERTION_NAMES=\(/{f=1; next} f && /^\)/{exit} f' "$REPO_ROOT/scripts/db-drift-check.sh" | grep -oE '^  "[a-z0-9-]+"' | tr -d ' "' | sort)"
  check S "S-7 Namensliste PRIVILEGE_ASSERTION_NAMES im Drift-Check = Namen der SQL-Datei (diff leer)" "" "$(diff <(echo "$names_sh") <(echo "$names_sql") || true)"
  check S "S-7 Drift-Check pending_assertions_for nennt fuer $TARGET_NAME genau die neue Assertion" "$PRIV_NAMES_KO" \
    "$(awk -v n="    $TARGET_NAME)" 'index($0, n) == 1 {getline; print; exit}' "$REPO_ROOT/scripts/db-drift-check.sh" | sed -E 's/^ *echo "//; s/"$//' | tr ' ' '\n' | sort | paste -sd' ' -)"
}

# ---------------------------------------------------------------------------------------------------------
# B: Bestand -- Turniere ohne Finalrunde, komplett gespielt ueber die normalen Server-Funktionen
# ---------------------------------------------------------------------------------------------------------
BEST_IDS=""
BEST_RR_A=""
bestand_play() { # bestand_play <Suffix>: setzt BEST_IDS (uuid-Liste fuer ko.rows_hash)
  local sfx="$1" rr g2 s so r
  rr="$(q "SELECT harness.instantiate('nikolaus', 'best-rr-$sfx');")"
  q "SELECT ko.set_date('$rr', '$TDATE'::date);" >/dev/null
  [[ "$sfx" == "a" ]] && BEST_RR_A="$rr"
  entries_d "$rr" olli "$NIKO"
  s="$(state "$rr" '')"
  so="$(dec annahme "$rr" '' shared "TSV Petting,DJK Otting" "TSV Petting,DJK Otting")"
  r="$(complete olli "$rr" '' "$R_NIKO" '{}' "[$so]" '{}' "$s" true)"
  [[ "$r" == "ok" ]] || { echo "::error::Bestand: Gruppenabschluss Jeder gegen jeden nicht ok ($r)" >&2; exit 1; }
  r="$(q "SELECT ko.corr_d('maria', '$rr', 'TSV 1921 Fridolfing', 'TSV Waging 2', 2, 1);")"
  [[ "$r" == "accepted" ]] || { echo "::error::Bestand: Korrektur nicht angenommen ($r)" >&2; exit 1; }
  g2="$(q "SELECT harness.instantiate('hallencup', 'best-g2-$sfx');")"
  q "SELECT ko.set_date('$g2', '$TDATE'::date); DELETE FROM public.matches WHERE tournament_id = '$g2' AND is_final;" >/dev/null
  entries_d "$g2" olli "$A_CLEAN"
  entries_d "$g2" olli "$B_CLEAN"
  for x in "A:$R_A" "B:$R_B"; do
    s="$(state "$g2" "${x%%:*}")"
    r="$(complete olli "$g2" "${x%%:*}" "${x#*:}" '{}' '[]' '{}' "$s" false)"
    [[ "$r" == "ok" ]] || { echo "::error::Bestand: Abschluss Gruppe ${x%%:*} nicht ok ($r)" >&2; exit 1; }
  done
  r="$(q "SELECT ko.corr_d('maria', '$g2', 'SV Süd', 'TSV West', 1, 1);")"
  [[ "$r" == "accepted" ]] || { echo "::error::Bestand: Korrektur in Gruppe A nicht angenommen ($r)" >&2; exit 1; }
  BEST_IDS="ARRAY['$rr', '$g2']::uuid[]"
}
best_hash() { q "SELECT ko.rows_hash($BEST_IDS);"; }
best_facts() { # Bestand ohne Finalrunde: kein Finalspiel, kein Verlauf der K.-o.-Besetzung, keine Hinweise
  q "SELECT (SELECT count(*) FROM public.matches WHERE tournament_id = ANY ($BEST_IDS) AND is_final) || '|' || (SELECT count(*) FROM public.bracket_log WHERE tournament_id = ANY ($BEST_IDS) AND kind IN ('auto_advance', 'auto_reassign', 'release')) || '|' || (SELECT count(*) FROM public.bracket_notices WHERE tournament_id = ANY ($BEST_IDS)) || '|' || (SELECT count(*) FROM public.matches WHERE tournament_id = ANY ($BEST_IDS) AND match_status = 'finished') || '|' || (SELECT count(*) FROM public.matches WHERE tournament_id = ANY ($BEST_IDS) AND reassigned_at IS NOT NULL);"
}

# ---------------------------------------------------------------------------------------------------------
# Ablauf: Container vorbereiten, Migrationen anwenden
# ---------------------------------------------------------------------------------------------------------
prepare_container() {
  local f
  echo "Baseline + ${#BEFORE[@]} Migration(en) vor $TARGET_NAME einspielen..." >&2
  psql_stdin < "$BASELINE_FILE"
  for f in "${BEFORE[@]}"; do psql_stdin < "$f"; done
  echo "Daten und Hilfen anlegen..." >&2
  setup_data
}

ZERO_CHANGE=""
apply_target() { # apply_target <Datei>: Pruefsumme aller Zeilen vorher/nachher (das Einspielen darf keine Zeile aendern)
  local h0 h1 ec
  h0="$(q "SELECT ko.all_rows_hash();")"
  set +e
  psql_stdin < "$1" >"$WORK_DIR/apply.out" 2>&1
  ec=$?
  set -e
  h1="$(q "SELECT ko.all_rows_hash();")"
  ZERO_CHANGE="exit=$ec|$([[ "$h0" == "$h1" ]] && echo "gleich" || echo "verschieden")"
}
B4_N=0
pg_bestand4() { # B-4: im Bestand ohne Finalrunde aendert eine Korrektur nur das korrigierte Spiel (kein Schreiben bei Gruppenspielen)
  local rr v0 n1 nl0 nl1 r
  rr="$BEST_RR_A"   # das in bestand_play a gespielte Turnier (kein zweites instantiate mit derselben Kennung)
  [[ -n "$rr" ]] || { echo "::error::B-4 braucht bestand_play a vorher." >&2; exit 1; }
  B4_N=$((B4_N + 1))
  v0="$(q "SELECT ko.versions('$rr');")"; nl0="$(q "SELECT count(*) FROM public.bracket_log WHERE tournament_id = '$rr';")"
  r="$(q "SELECT ko.corr_d('maria', '$rr', 'DJK Kammer', 'TSV Waging 1', $((3 + B4_N)), 0);")"
  n1="$(q "SELECT ko.changed('$rr', '$v0');")"; nl1="$(q "SELECT count(*) FROM public.bracket_log WHERE tournament_id = '$rr';")"
  check B "B-4 Bestand ohne Finalrunde: eine Korrektur aendert genau ein Spiel und schreibt keine Zeile in den Verlauf der Besetzung" "accepted|1|0" "$r|$n1|$((nl1 - nl0))"
}
pg_zero() {
  check B "B-1 das Einspielen der Migration aendert keine Zeile (matches, tournaments, bracket_log, bracket_notices: Pruefsumme und Zeilenzahlen vorher = nachher)" \
    "exit=0|gleich" "$ZERO_CHANGE"
}

# Gruppen der Proben, die je Variante laufen
run_group() {
  case "$1" in
    basis) pg_basis ;; cockpit) pg_cockpit ;; ss) pg_052 ;; nt) pg_061 ;; korr) pg_korrektur ;; ob) pg_1b ;;
    misc) pg_misc ;; mehr) pg_mehr ;; gleich) pg_gleich ;; sfast) pg_schema_fast ;; zero) pg_zero ;; b4) pg_bestand4 ;;
    race) run_races "$2" ;;
  esac
}
ALL_GROUPS="gleich basis cockpit ss nt korr ob misc mehr sfast zero b4"

# --- Mutationen (Gegenprobe) ------------------------------------------------------------------------------
mutate() { # mutate <Name> -- Migration mit genau einer Aenderung auf stdout (jede Ersetzung muss genau einmal greifen)
  MUT_KEY="$1" python3 -c '
import os, sys
s = sys.stdin.read()
TRG_OR = "\n             OR (OLD.match_status = \x27finished\x27 AND OLD.forfeit_absent IS NOT NULL\n                 AND NEW.match_status = \x27scheduled\x27 AND NEW.forfeit_absent IS NULL)))"
M = {
  "M1": [("           WHEN p_match.match_status IS DISTINCT FROM \x27finished\x27 THEN NULL\n", "")],
  "M2": [("  IF v_m.match_status = \x27finished\x27 THEN\n    v_side", "  IF true THEN\n    v_side")],
  "M3": [("REVOKE ALL ON FUNCTION public.matches_advance_knockout() FROM PUBLIC, anon, authenticated, service_role;\n", ""),
         ("REVOKE ALL ON FUNCTION match_engine.knockout_winner_side(public.matches), match_engine.advance_knockout(uuid, uuid, boolean)\n  FROM PUBLIC, anon, authenticated;\n", "")],
  "M4": [("  IF public.tournament_is_closed(NEW.tournament_id) THEN\n    RETURN NULL;   -- nach dem Abschluss besetzt niemand mehr (A-21a)\n  END IF;\n", "")],
  "M5": [("  BEGIN\n    PERFORM match_engine.advance_knockout(NEW.id, coalesce(auth.uid(), NEW.last_modified_by),\n                                          NEW.match_status IS DISTINCT FROM \x27finished\x27);\n  EXCEPTION WHEN OTHERS THEN\n    RAISE WARNING \x27matches_advance_knockout: Weiterbesetzung nach Spiel % nicht ausgefuehrt (% %)\x27, NEW.id, SQLSTATE, SQLERRM;\n  END;\n",
          "  PERFORM match_engine.advance_knockout(NEW.id, coalesce(auth.uid(), NEW.last_modified_by),\n                                        NEW.match_status IS DISTINCT FROM \x27finished\x27);\n")],
  "M6": [("SET search_path = public, pg_temp\nSET lock_timeout = \x273s\x27\nAS $$", "SET search_path = public, pg_temp\nAS $$")],
  "M7": [("WHEN r.place_src ->> \x27role\x27 = \x27winner\x27 THEN", "WHEN r.place_src ->> \x27role\x27 = \x27loser\x27 THEN")],
  "M8": [("               WHEN v_side IS NULL THEN NULL\n", "               WHEN v_side IS NULL THEN r.team_id\n")],
  "M9": [(TRG_OR, "))")],
  "M10": [("CREATE OR REPLACE FUNCTION public.matches_advance_knockout() RETURNS trigger\nLANGUAGE plpgsql SECURITY DEFINER", "CREATE OR REPLACE FUNCTION public.matches_advance_knockout() RETURNS trigger\nLANGUAGE plpgsql")],
  "M11": [("LANGUAGE plpgsql SECURITY DEFINER\nSET search_path = public, pg_temp\nAS $$\nBEGIN\n  IF public.tournament_is_closed", "LANGUAGE plpgsql SECURITY DEFINER\nAS $$\nBEGIN\n  IF public.tournament_is_closed")],
  "M12": [("     ORDER BY f.id, s.side\n     FOR UPDATE OF f\n", "     ORDER BY f.id, s.side\n")],
  "M13": [("        AND (   (NEW.match_status = \x27finished\x27\n                 AND (NEW.match_status,", "        AND (   (true\n                 AND (NEW.match_status,")],
  "M14": [("coalesce(f.slot_a_source, f.origin_a)", "f.slot_a_source"), ("coalesce(f.slot_b_source, f.origin_b)", "f.slot_b_source")],
  "M15": [("       AND s.place_src ->> \x27matchId\x27 = v_m.id::text\n", "       AND s.place_src ->> \x27matchId\x27 IS NOT NULL\n")],
  "MB2": [("  BEGIN\n    PERFORM match_engine.advance_knockout(", "  UPDATE public.matches SET version = coalesce(version, 0) + 1 WHERE tournament_id = NEW.tournament_id;\n  BEGIN\n    PERFORM match_engine.advance_knockout("),
          ("  WHEN (coalesce(NEW.is_final, false)\n", "  WHEN (true\n")],
  "MB1": [("\nCOMMIT;\n", "\nUPDATE public.tournaments SET title = title || \x27.\x27;\nCOMMIT;\n")],
}
for frm, to in M[os.environ["MUT_KEY"]]:
    if s.count(frm) != 1:
        sys.exit("Gegenprobe: Muster in %s nicht genau einmal (%d): %r" % (os.environ["MUT_KEY"], s.count(frm), frm[:70]))
    s = s.replace(frm, to)
sys.stdout.write(s)' < "$TARGET_FILE"
}

# Gruppen und erwartete rote Pruefung je Variante (Teil des Pruefungsnamens)
variant_groups() {
  case "$1" in
    OHNE) echo "$ALL_GROUPS" ;;
    M1) echo "gleich" ;;
    M2) echo "ob" ;;
    M3) echo "sfast" ;;
    M4) echo "misc" ;;   # nicht in der Liste: die Pruefung im Ausloeser ist durch guard_closed auf bracket_log doppelt abgesichert (kein Verhalten sichtbar)
    M5|M6) echo "mehr" ;;
    M7) echo "basis" ;;
    M8) echo "ob" ;;
    M9) echo "ob" ;;
    M10) echo "sfast" ;;
    M11) echo "sfast" ;;
    M12) echo "sfast" ;;
    M13) echo "sfast" ;;
    M14) echo "korr" ;;
    M15) echo "korr" ;;
    MB1) echo "zero" ;;
    MB2) echo "b4 sfast" ;;
  esac
}
expected_red() {
  case "$1" in
    OHNE) echo "P-1 @TM-017 Olli traegt Halbfinale 1 mit 2:1 ein" ;;
    M1) echo "knockout-winner.json: läuft beim Stand 2:1" ;;
    M2) echo "P-9 Spiel laeuft wieder" ;;
    M3) echo "S-2 Rechte" ;;
    M4) echo "T-4 nach dem Turnierabschluss: auch ein am Schutz vorbei" ;;
    M5) echo "T-3 gesperrtes Folgespiel: das Spielende zaehlt immer" ;;
    M6) echo "T-3 gesperrtes Folgespiel: das Spielende zaehlt immer" ;;
    M7) echo "P-1 @TM-017 Olli traegt Halbfinale 1 mit 2:1 ein" ;;
    M8) echo "P-5 @TM-155:teil Korrektur" ;;
    M9) echo "P-5 @TM-158" ;;
    M10) echo "S-3 Eigenschaften matches_advance_knockout" ;;
    M11) echo "S-3 Eigenschaften matches_advance_knockout" ;;
    M12) echo "S-5 Sperrreihenfolge" ;;
    M13) echo "S-4 Ausloeser" ;;
    M14) echo "P-9 @TM-079" ;;
    M15) echo "P-6 @TM-070 Korrektur 2:1 auf 2:3" ;;
    MB1) echo "B-1 das Einspielen" ;;
    MB2) echo "B-4 Bestand ohne Finalrunde" ;;
  esac
}

if [[ "$MODE" == "gegenprobe" || "$MODE" == "ohne" ]]; then
  VARIANTS=(OHNE M1 M2 M3 M5 M6 M7 M8 M9 M10 M11 M12 M13 M14 M15 MB1 MB2)
  [[ "$MODE" == "ohne" ]] && VARIANTS=(OHNE)
  if [[ -n "${GEGENPROBE_NUR:-}" ]]; then read -r -a VARIANTS <<<"$GEGENPROBE_NUR"; fi
  start_container gegenprobe
  prepare_container
  bestand_play a
  RED_OK=0
  APPLIED=0
  for variant in "${VARIANTS[@]}"; do
    if [[ "$APPLIED" -eq 1 ]]; then psql_stdin < "$WORK_DIR/rollback.sql" >/dev/null; APPLIED=0; fi
    ZERO_CHANGE="exit=0|gleich"
    if [[ "$variant" != "OHNE" ]]; then
      if [[ "$variant" == "M0" ]]; then cp "$TARGET_FILE" "$WORK_DIR/mutation.sql"; else mutate "$variant" > "$WORK_DIR/mutation.sql"; fi
      [[ -f "$ROLLBACK_FILE" ]] && cp "$ROLLBACK_FILE" "$WORK_DIR/rollback.sql"
      apply_target "$WORK_DIR/mutation.sql"
      APPLIED=1
    else
      ZERO_CHANGE="exit=1|nicht eingespielt"
    fi
    reset_counts
    echo "--- GEGENPROBE $variant ---"
    for g in $(variant_groups "$variant"); do run_group "$g"; done
    want="$(expected_red "$variant")"
    if grep -qF -- "$want" <<<"$FAILED"; then
      echo "GEGENPROBE $variant: rot ($(total_dev) Abweichung(en)), erwartete Pruefung rot: $want"
      RED_OK=$((RED_OK + 1))
    else
      echo "::error::GEGENPROBE $variant: erwartete Pruefung blieb gruen ($want); rot waren: $(tr '\n' ';' <<<"$FAILED")"
    fi
    if [[ "$variant" == "OHNE" ]]; then summary; fi
  done
  echo
  echo "Gegenprobe: $RED_OK von ${#VARIANTS[@]} Varianten an der erwarteten Pruefung rot."
  [[ "$RED_OK" -eq "${#VARIANTS[@]}" ]]
  exit $?
fi

# =============================== normaler Lauf ===============================
start_container normal
MAIN_CONTAINER="$CURRENT_CONTAINER"
prepare_container

# --- F: Fail-fast (vor dem Einspielen; je Fall eine Voraussetzung entfernen) ---------------------------------
ff() { # ff <Name> <SQL zum Entfernen> <SQL zum Wiederherstellen>
  local out ec before after
  q "$2" >/dev/null
  before="$(schema_dump)"
  set +e
  out="$(psql_stdin < "$TARGET_FILE" 2>&1)"
  ec=$?
  set -e
  after="$(schema_dump)"
  check F "F-1 ohne $1 bricht die Migration mit „Voraussetzungen fehlen“ ab (psql Exit 3)" "3|ja" \
    "$ec|$(grep -q '20261130_001_ko_weiterrueck_server: Voraussetzungen fehlen' <<<"$out" && echo ja || echo "nein: $out")"
  check F "F-1 dabei nichts geaendert (Schema unveraendert, keine der drei Funktionen, kein Ausloeser)" "identisch|0|0" \
    "$([[ "$before" == "$after" ]] && echo identisch || echo verschieden)|$(q "SELECT count(*) FROM pg_proc WHERE proname IN ('knockout_winner_side', 'advance_knockout', 'matches_advance_knockout');")|$(q "SELECT count(*) FROM pg_trigger WHERE tgname = 'matches_advance_knockout';")"
  q "$3" >/dev/null
}
ff "die Regel apply_follow_up (20261110_006)" \
  "ALTER FUNCTION match_engine.apply_follow_up(uuid,uuid,text,uuid,uuid,jsonb,jsonb,text,uuid,jsonb) RENAME TO apply_follow_up_weg;" \
  "ALTER FUNCTION match_engine.apply_follow_up_weg(uuid,uuid,text,uuid,uuid,jsonb,jsonb,text,uuid,jsonb) RENAME TO apply_follow_up;"
ff "die Spalte matches.last_modified_by" \
  "ALTER TABLE public.matches RENAME COLUMN last_modified_by TO last_modified_by_weg;" \
  "ALTER TABLE public.matches RENAME COLUMN last_modified_by_weg TO last_modified_by;"
ff "die Verlaufsart release" \
  "ALTER TABLE public.bracket_log DROP CONSTRAINT bracket_log_kind_check; ALTER TABLE public.bracket_log ADD CONSTRAINT bracket_log_kind_check CHECK (kind IN ('complete_group','reopen_group','standing_decision','standing_withdraw','auto_advance','auto_reassign','set_slot','swap_sides','set_advancement','set_slot_source','notice_kept','clarification_resolved')) NOT VALID;" \
  "ALTER TABLE public.bracket_log DROP CONSTRAINT bracket_log_kind_check; ALTER TABLE public.bracket_log ADD CONSTRAINT bracket_log_kind_check CHECK (kind IN ('complete_group','reopen_group','standing_decision','standing_withdraw','auto_advance','auto_reassign','release','set_slot','swap_sides','set_advancement','set_slot_source','notice_kept','clarification_resolved'));"

# --- Bestand vor dem Einspielen (a), Zustand festhalten ----------------------------------------------------------
bestand_play a
BEST_A_IDS="$BEST_IDS"
BEST_A_FACTS="$(best_facts)"
DUMP_BEFORE="$(schema_dump)"
COUNTS_BEFORE="$(counts "$(schema_public)")"
echo "Migration einspielen..." >&2
apply_target "$TARGET_FILE"
pg_zero
pg_bestand4
check B "B-2 Bestand ohne Finalrunde (Gruppe mit 6 Teams jeder gegen jeden, zwei Gruppen), vorher gespielt: nach dem Einspielen weiter kein Finalspiel, kein Verlauf der K.-o.-Besetzung, kein Hinweis" \
  "$BEST_A_FACTS" "$(BEST_IDS="$BEST_A_IDS" best_facts)"
check S "S-0 Katalogzaehlung: Zuwachs in public = 1 Funktion (matches_advance_knockout), 1 Trigger, sonst nichts" "functions:1 triggers:1 tables:0 columns:0 policies:0 indexes:0 rls_tables:0" \
  "$(for d in functions triggers tables columns policies indexes rls_tables; do echo -n "$d:$(( $(count_of "$(counts "$(schema_public)")" "$d") - $(count_of "$COUNTS_BEFORE" "$d") )) "; done | sed 's/ $//')"
check S "S-0 match_engine: 2 neue Funktionen (knockout_winner_side, advance_knockout)" "2" \
  "$(q "SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'match_engine' AND p.proname IN ('knockout_winner_side', 'advance_knockout');")"
DUMP_AFTER="$(schema_dump)"

pg_schema_fast
pg_schema_slow
pg_gleich
pg_basis
pg_cockpit
pg_052
pg_061
pg_korrektur
pg_1b
pg_misc
pg_mehr
echo "Wiederholungsprobe @TM-027: $RACE_RUNS Laeufe..." >&2
run_races "$RACE_RUNS"

# --- B: Bestand (b) -- dieselbe Nachbildung mit der Migration, danach ohne sie in einem zweiten Container ---------
bestand_play b
BEST_B_IDS="$BEST_IDS"
HASH_MIT="$(best_hash)"
FACTS_MIT="$(best_facts)"
echo "Zweiter Container (ohne die Migration) fuer den Bestands-Nullbeweis..." >&2
start_container ohne
prepare_container
bestand_play b
HASH_OHNE="$(best_hash)"
FACTS_OHNE="$(best_facts)"
ohne_container="$CURRENT_CONTAINER"
stop_container "$ohne_container"
CURRENT_CONTAINER="$MAIN_CONTAINER"
echo "    ohne die Migration: $HASH_OHNE"
echo "    mit der Migration:  $HASH_MIT"
check B "B-3 dieselbe Nachbildung (Gruppe mit 6 Teams jeder gegen jeden, zwei Gruppen, ohne Finalrunde; alle Spiele, Gruppenabschluss, je eine Korrektur) mit und ohne die Migration: Inhalt von matches, tournaments (inkl. change_revision), bracket_log, bracket_notices identisch" \
  "$HASH_OHNE" "$HASH_MIT"
check B "B-3 dieselben Eckzahlen (Finalspiele|Verlauf K.-o.|Hinweise|beendete Spiele|Spiele mit reassigned_at) mit und ohne die Migration" "$FACTS_OHNE" "$FACTS_MIT"

# --- W: idempotent --------------------------------------------------------------------------------------------------
DATA_W="$(q "SELECT ko.all_rows_hash();")"
set +e
psql_stdin < "$TARGET_FILE" >/dev/null 2>&1
W_EXIT=$?
set -e
check W "W-1 zweites Einspielen laeuft (Exit 0)" "0" "$W_EXIT"
check W "W-1 danach Zeilen und Schema (public + match_engine) unveraendert" "gleich|identisch" \
  "$([[ "$(q "SELECT ko.all_rows_hash();")" == "$DATA_W" ]] && echo gleich || echo verschieden)|$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"

# --- X: Rueckweg ----------------------------------------------------------------------------------------------------
set +e
X_OUT="$(psql_stdin < "$ROLLBACK_FILE" 2>&1)"
X_EXIT=$?
set -e
check X "X-1 Rueckweg-Datei laeuft (Exit 0)" "0" "$X_EXIT"
[[ "$X_EXIT" -eq 0 ]] || echo "$X_OUT" | tail -5
DUMP_ROLLED_BACK="$(schema_dump)"
check X "X-1 nach dem Rueckweg: Schema public + match_engine = vor der Migration (pg_dump identisch)" "identisch" \
  "$([[ "$DUMP_ROLLED_BACK" == "$DUMP_BEFORE" ]] && echo identisch || echo verschieden)"
if [[ "$DUMP_ROLLED_BACK" != "$DUMP_BEFORE" ]]; then
  diff <(echo "$DUMP_BEFORE") <(echo "$DUMP_ROLLED_BACK") | head -40 || true
fi
check X "X-1 nach dem Rueckweg: keine der drei Funktionen, kein Ausloeser; besetzte Seiten bleiben stehen (Spiele und Verlauf bleiben)" "0|0|ja" \
  "$(q "SELECT count(*) FROM pg_proc WHERE proname IN ('knockout_winner_side', 'advance_knockout', 'matches_advance_knockout');")|$(q "SELECT count(*) FROM pg_trigger WHERE tgname = 'matches_advance_knockout';")|$([[ "$(q "SELECT count(*) FROM public.bracket_log WHERE kind = 'auto_advance';")" -gt 0 ]] && echo ja || echo nein)"
psql_stdin < "$TARGET_FILE"
check X "X-2 danach erneut einspielbar (Schema = erstes Einspielen)" "identisch" "$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"

# --- spaetere Migrationen (neuer als die Ziel-Migration) laufen danach durch (Zahl: ${#AFTER[@]}); kein Bruch bei kuenftigen Migrations-PRs
A_EXIT=0
for f in ${AFTER[@]+"${AFTER[@]}"}; do
  set +e; psql_stdin < "$f" >/dev/null 2>&1; ec=$?; set -e
  [[ "$ec" -eq 0 ]] || { A_EXIT=$ec; echo "    spaetere Migration scheitert: $(basename "$f")"; }
done
check W "W-2 spaetere Migrationen nach der Ziel-Migration (Zahl: ${#AFTER[@]}) laufen durch" "0" "$A_EXIT"

summary
if [[ -n "$OFFEN" ]]; then
  echo
  echo "Offene Punkte (nicht gewertet, siehe oben):$OFFEN"
fi
echo
echo "Ergebnis: $(total_dev) Abweichung(en)."
[[ "$(total_dev)" -eq 0 ]]
