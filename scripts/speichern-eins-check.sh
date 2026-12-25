#!/usr/bin/env bash
#
# speichern-eins-check.sh — Container-Beweis fuer supabase/migrations/20261207_001_speichern_in_einem_schritt.sql
# (Weg 3, PR 2: Server-Funktion save_tournament, @FU-140). Muster: scripts/ko-weiterrueck-check.sh (Wegwerf-Container
# supabase/postgres, Baseline + Migrationen seit Baseline, trap, zwei psql-Sitzungen fuer Gleichzeitigkeit).
#
# Die Pruefungen sind aus dem Gherkin abgeleitet (docs/anforderungen, Record gemeinsamer Stand; @FU-140, @FU-126, @FU-123, @FU-124,
# @FU-106, @FU-110, @FU-010, @FU-012; Turniermodi @TM-027, @TM-017; Zuschauer/Monitor @ZM-180), nie am Code abgelesen; die
# Kennung der Planpruefung (A1 ... A11, R1 ... R6, S, Z1, X, W) steht im Namen jeder Pruefung. Turnier: „Hallencup Nord“ aus
# src/core/standings/__fixtures__/group-state.json. Olli = Eigentuemer, Maria = Co-Admin, Tom = Helfer-Geraet (anonym),
# Bildschirm = Monitor-Zugang (anonym), Fremd = angemeldet ohne Rolle. Turnierdatum: der Tag nach dem Lauf.
#
# Kategorien: A Verhalten (A1 ... A11, A10 mit Sperr-Reihenfolge), R Rechte je Rolle, S Schema und Rechte, Z Zeit und Groesse,
#             X Rueckweg, W zweites Einspielen und spaetere Migrationen, F Fail-fast (Voraussetzungen).
#
# Aufruf:
#   bash scripts/speichern-eins-check.sh                  normaler Lauf, Exit 0 nur ohne Abweichung
#   bash scripts/speichern-eins-check.sh --ohne-migration alle Pruefungen ohne Migration (muessen rot sein), Exit 0, wenn das so ist
#   bash scripts/speichern-eins-check.sh --variante V     nur die Pruefgruppe der Variante V gegen eine Migration mit EINER
#                                                         absichtlichen Aenderung (V siehe VARIANTEN); Exit 0 NUR, wenn sie rot wird
#   bash scripts/speichern-eins-check.sh --gegenprobe     alle Varianten nacheinander (GEGENPROBE_NUR="orderby-id nofp" schraenkt ein)
#   RUNS_A10=10 ...                                        Laeufe je Startreihenfolge der Verklemmungsprobe (Vorgabe 10)
#
# Aendert NICHTS an der Produktionsdatenbank und nichts am lokalen Supabase-Stack — eigene Wegwerf-Container (ohne
# veroeffentlichten Port, Zugriff nur per docker exec), werden am Ende entfernt (trap).
#
set -euo pipefail

MODE="normal"
VARIANT=""
case "${1:-}" in
  "") ;;
  --ohne-migration) MODE="ohne" ;;
  --variante) MODE="variante"; VARIANT="${2:-}"; [[ -n "$VARIANT" ]] || { echo "::error::--variante braucht einen Namen." >&2; exit 2; } ;;
  --gegenprobe) MODE="gegenprobe" ;;
  *) echo "::error::Unbekannte Option: $1 (erlaubt: --ohne-migration, --variante V, --gegenprobe)" >&2; exit 2 ;;
esac

POSTGRES_IMAGE="supabase/postgres:17.6.1.063" # wie ko-weiterrueck-check.sh
DOCKER_PLATFORM="${DOCKER_PLATFORM:-}"
RUNS_A10="${RUNS_A10:-10}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="$REPO_ROOT/supabase/migrations"
BASELINE_FILE="$MIGRATIONS_DIR/00000000000000_baseline_live_schema.sql"
TARGET_NAME="20261207_001_speichern_in_einem_schritt.sql"
TARGET_FILE="$MIGRATIONS_DIR/$TARGET_NAME"
ROLLBACK_FILE="$REPO_ROOT/supabase/rollbacks/20261207_001_speichern_in_einem_schritt_rollback.sql"
HARNESS_SQL="$REPO_ROOT/scripts/lib/group-completion-harness.sql"
KO_HARNESS_SQL="$REPO_ROOT/scripts/lib/ko-weiterrueck-harness.sql"
SV_HARNESS_SQL="$REPO_ROOT/scripts/lib/speichern-eins-harness.sql"
FIX_DIR="$REPO_ROOT/src/core/standings/__fixtures__"
RULE_FIX="$REPO_ROOT/src/core/repositories/__fixtures__/save-besetzung-regel.json"
CONTAINER_PREFIX="speichern-eins-check-$$"
CURRENT_CONTAINER=""
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/speichern-eins-check.XXXXXX")"
TDATE="$(python3 -c 'import datetime; print(datetime.date.today() + datetime.timedelta(days=1))')"
# Bekannte Varianten (je EINE absichtliche Aenderung der Migration) und die Pruefgruppe, die sie rot faerben muss
VARIANTEN="orderby-id:a10 innerjoin:a10a nocount:a10e nofp:a4 notrigger:a9 noregel:a7z definer:r anongrant:s nomust:a6 nofree:a8 nocompl:a12 noforeign:a12"

command -v jq >/dev/null 2>&1 || { echo "::error::jq wird benoetigt." >&2; exit 1; }
for f in "$SV_HARNESS_SQL" "$KO_HARNESS_SQL" "$HARNESS_SQL"; do [[ -f "$f" ]] || { echo "::error::$f fehlt." >&2; exit 1; }; done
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
    AFTER+=("$line")
  fi
done <<< "$NEWER_RAW"

CONTAINERS=()
BGPIDS=()
cleanup() {
  local c p
  for p in ${BGPIDS[@]+"${BGPIDS[@]}"}; do kill "$p" >/dev/null 2>&1 || true; done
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
stop_container() { docker rm -f "$1" >/dev/null 2>&1 || true; }

psql_stdin() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q; }
psql_value() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q -tA; }
q() { psql_value <<<"$1" 2>&1 || true; }
schema_public() { docker exec "$CURRENT_CONTAINER" pg_dump -U postgres --schema-only --schema=public postgres | grep -vE '^\\(un)?restrict '; }
schema_dump() { docker exec "$CURRENT_CONTAINER" pg_dump -U postgres --schema-only --schema=public --schema=match_engine postgres | grep -vE '^\\(un)?restrict '; }
counts() { python3 "$REPO_ROOT/scripts/db_catalog_counts.py" /dev/stdin <<<"$1"; }
count_of() { python3 -c "import json,sys; print(json.load(sys.stdin)['$2'])" <<<"$1"; }

CATS=(F S A R Z X W)
DEVS=(0 0 0 0 0 0 0)
OKS=(0 0 0 0 0 0 0)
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
gap() { echo "OFFEN       $1"; echo "    $2"; OFFEN="$OFFEN"$'\n'"$1"; }
note() { echo "    $*"; }
total_dev() { local s=0 d; for d in "${DEVS[@]}"; do s=$((s + d)); done; echo "$s"; }
reset_counts() { DEVS=(0 0 0 0 0 0 0); OKS=(0 0 0 0 0 0 0); FAILED=""; OFFEN=""; }
summary() {
  local i
  echo
  for i in "${!CATS[@]}"; do echo "Kategorie ${CATS[$i]}: ${OKS[$i]} OK, ${DEVS[$i]} Abweichung(en)"; done
}

# ---------------------------------------------------------------------------------------------------------
# Daten, Hilfen
# ---------------------------------------------------------------------------------------------------------
setup_data() {
  psql_stdin < "$HARNESS_SQL"
  psql_stdin < "$KO_HARNESS_SQL"
  psql_stdin < "$SV_HARNESS_SQL"
  { printf "INSERT INTO harness.doc VALUES ('group-state', \$J\$"; cat "$FIX_DIR/group-state.json"; printf "\$J\$::jsonb);\n"; } | psql_stdin
  local owner
  owner="$(jq -r '.owner' "$FIX_DIR/group-state.json")"
  psql_stdin <<SQL
INSERT INTO harness.people VALUES
  ('olli', '$owner', false, NULL, NULL),
  ('maria', md5('sv:maria')::uuid, false, 'co-admin', 'Maria'),
  ('tom', md5('sv:tom')::uuid, true, 'helper', 'Tom'),
  ('bildschirm', md5('sv:bildschirm')::uuid, true, 'screen', 'Hallen-Monitor'),
  ('fremd', md5('sv:fremd')::uuid, false, NULL, NULL);
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
       CASE WHEN anon THEN NULL ELSE name || '@sv.test' END, 'x', now(),
       '{"provider":"email","providers":["email"]}', '{}', now(), now()
  FROM harness.people;
INSERT INTO public.profiles (id, display_name, email)
SELECT id, initcap(name), name || '@sv.test' FROM harness.people WHERE NOT anon
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
SQL
}

SEQ_FILE="$WORK_DIR/seq"
echo "${SV_SEQ_START:-0}" > "$SEQ_FILE"   # SV_SEQ_START nur fuer Wiederholungslaeufe im selben Container (Entwicklung)
nextn() { local n; n=$(( $(cat "$SEQ_FILE") + 1 )); echo "$n" > "$SEQ_FILE"; echo "$n"; }
newko() { # newko <Name> -- frisches K.-o.-Turnier (Halbfinale 1 = FC Nord - DJK Berg, Halbfinale 2 = SG Mitte - SV Sued)
  local n out
  n="$(nextn)"
  out="$(q "SELECT ko.ko('s${n}-$1', '$TDATE'::date);")"
  [[ "$out" =~ ^[0-9a-f-]{36}$ ]] || { echo "::error::Turnier $1 nicht angelegt: $out" >&2; exit 1; }
  echo "$out"
}
newfix() { # newfix <Name> -- K.-o.-Turnier mit festen Kennungen (Finale/Platz 3 kleiner als die Halbfinals)
  local n out
  n="$(nextn)"
  out="$(q "SELECT sv.ko_fixed('s${n}-$1', '$TDATE'::date, $n);")"
  [[ "$out" =~ ^[0-9a-f-]{36}$ ]] || { echo "::error::Turnier $1 (fest) nicht angelegt: $out" >&2; exit 1; }
  echo "$out"
}
hf1() { q "SELECT harness.hf('$1', 'A1');"; }
hf2() { q "SELECT harness.hf('$1', 'B1');"; }
fin() { q "SELECT ko.fin('$1', '$2');"; }
sides() { q "SELECT ko.sides('$1');"; }
ver() { q "SELECT version FROM public.tournaments WHERE id = '$1';"; }
fpr() { q "SELECT coalesce(save_fingerprint, '-') FROM public.tournaments WHERE id = '$1';"; }
snap() { q "SELECT sv.snap('$1');"; }
xmins() { q "SELECT sv.xmins('$1');"; }
shift_opts() { echo "jsonb_build_object('matches_sched', sv.shift(sv.sched('$1'), ${2:-10}))"; }
save() { # save <Person> <tid> <Basis> <Kennung> <opts-SQL-Ausdruck> [muss-existieren]
  q "SELECT sv.save('$1', '$2', $3, '$4', ${5:-'{}'::jsonb}, ${6:-true});"
}
F_NORD="F=FC Nord|mr/-|mr P3=DJK Berg|mr/-|mr"
FP_BOTH="F=FC Nord|mr/SG Mitte|mr P3=DJK Berg|mr/SV Süd|mr"
rs() { q "SELECT ko.res('$1', '$2', 'RESULT_ENTRY', $3, $4);"; }

# --- Gleichzeitigkeit -------------------------------------------------------------------------------------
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
bg() { # bg <Name> <SQL>: Sitzung im Hintergrund, Ausgabe in Datei, PID in BG_PID
  docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -q -tA -v ON_ERROR_STOP=0 <<<"$2" >"$WORK_DIR/bg-$1.out" 2>&1 &
  BG_PID=$!
  BGPIDS+=("$BG_PID")
}
bgout() { cat "$WORK_DIR/bg-$1.out" 2>/dev/null || true; }
wait_lock() { # wait_lock <Marke> [Zehntelsekunden]: wartet, bis eine Sitzung mit /*Marke*/ im Text auf eine Sperre wartet
  local i
  for ((i = 0; i < ${2:-200}; i++)); do
    [[ "$(q "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%/*$1*/%' AND pid <> pg_backend_pid();")" -ge 1 ]] && return 0
    sleep 0.1
  done
  echo "::error::Sitzung $1 wartet nicht auf eine Sperre." >&2
  return 1
}
wait_adv() { # wartet, bis die Steuer-Sitzung die Beratungssperre haelt
  local i
  for ((i = 0; i < 100; i++)); do
    [[ "$(q "SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND granted AND objid = 7771;")" -ge 1 ]] && return 0
    sleep 0.1
  done
  return 1
}
# Die Halter-Anordnung (A10): Steuer-Sitzung C haelt die Beratungssperre 7771; Halter H sperrt die Zeile $1 und wartet auf 7771.
# release_holder beendet C (Beratungssperre frei) -> H gibt die Zeile mit COMMIT frei. So bestimmt das Skript den Zeitpunkt.
HOLD_PIDS=""
start_holder() { # start_holder <Zeile>
  bg ctrl "SELECT /*CTRL*/ pg_advisory_lock(7771), pg_sleep(300);"
  HOLD_PIDS="$BG_PID"
  wait_adv
  bg hold "BEGIN; SELECT 1 FROM public.matches WHERE id = '$1' FOR UPDATE; SELECT /*HOLD*/ pg_advisory_lock(7771); COMMIT;"
  HOLD_PIDS="$HOLD_PIDS $BG_PID"
  wait_lock HOLD
}
release_holder() {
  q "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE query LIKE '%/*CTRL*/%' AND pid <> pg_backend_pid();" >/dev/null
  local p
  for p in $HOLD_PIDS; do wait "$p" 2>/dev/null || true; done
  HOLD_PIDS=""
}

# ---------------------------------------------------------------------------------------------------------
# A1 bis A9
# ---------------------------------------------------------------------------------------------------------
pg_a1() { # @FU-140: kein Zwischenstand sichtbar (neue Version mit alten Uhrzeiten)
  local t m v0 old new i alt neu mix ra rb
  t="$(newko a1)"; m="$(q "SELECT id FROM public.matches WHERE tournament_id = '$t' ORDER BY match_number LIMIT 1;")"
  v0="$(ver "$t")"
  old="$(q "SELECT scheduled_start FROM public.matches WHERE id = '$m';")"
  new="$(q "SELECT (scheduled_start + interval '10 minutes')::time FROM public.matches WHERE id = '$m';")"
  q "SELECT sv.test_trigger_on();" >/dev/null
  race "SELECT 'A:' || sv.save('olli', '$t', $v0, 'fp-a1', jsonb_build_object('gucs', jsonb_build_object('sv.sleep', '3'), 'matches_sched', sv.shift(sv.sched('$t'), 10)));" \
       "SELECT pg_sleep(0.3); SELECT 'B:' || sv.watch('$t', '$m', $v0, '$old', '$new', 5);"
  q "SELECT sv.test_trigger_off();" >/dev/null
  ra="$(pick A "$RACE_A")"; rb="$(pick B "$RACE_B")"
  alt="$(sed -n 's/.*alt=\([0-9]*\).*/\1/p' <<<"$rb")"; neu="$(sed -n 's/.*neu=\([0-9]*\).*/\1/p' <<<"$rb")"; mix="$(sed -n 's/.*gemischt=\([0-9]*\).*/\1/p' <<<"$rb")"
  note "A1 Leser: $rb"
  check A "A1 @FU-140 Speichern dauert 3 s (Testausloeser in der Mitte): der Aufruf endet ok" "ok:$((v0 + 1))" "$ra"
  check A "A1 @FU-140 die zweite Sitzung sieht nie die neue Version mit alter Uhrzeit (oder umgekehrt): gemischt = 0" "0" "${mix:-?}"
  check A "A1 @FU-140 die Leser-Sitzung sah vor und nach dem Speichern je einen vollstaendigen Stand (alt > 0 und neu > 0)" "ja" \
    "$([[ "${alt:-0}" -gt 0 && "${neu:-0}" -gt 0 ]] && echo ja || echo "nein alt=${alt:-?} neu=${neu:-?}")"
}

pg_a2() { # @FU-140: Fehler mitten in der Funktion -> Zustand danach = davor
  local t v0 s0 r s1
  t="$(newko a2)"; v0="$(ver "$t")"
  s0="$(snap "$t")"
  q "SELECT sv.test_trigger_on();" >/dev/null
  r="$(save olli "$t" "$v0" fp-a2 "jsonb_build_object('gucs', jsonb_build_object('sv.fail', 'on'), 'matches_sched', sv.shift(sv.sched('$t'), 10), 'renames', jsonb_build_array(jsonb_build_object('id', harness.team('$t', 'FC Nord'), 'name', 'FC Nord II')))")"
  q "SELECT sv.test_trigger_off();" >/dev/null
  s1="$(snap "$t")"
  check A "A2 @FU-140 Fehler mitten in der Funktion (nach den Spielen, vor dem Ende): Aufruf scheitert mit P0001" "error:P0001" "$r"
  check A "A2 @FU-140 danach Turnier, Teams (auch die Umbenennung) und Spiele = vorher, Version und Kennung unveraendert" "gleich|$v0|-" \
    "$([[ "$s0" == "$s1" ]] && echo gleich || echo verschieden)|$(ver "$t")|$(fpr "$t")"
}

pg_a3() { # @FU-140, @FU-010: zweiter Aufruf mit gleicher Basis und gleicher Kennung
  local t v0 r1 x0 r2 x1
  t="$(newko a3)"; v0="$(ver "$t")"
  r1="$(save olli "$t" "$v0" fp-a3 "$(shift_opts "$t")")"
  x0="$(xmins "$t")"
  r2="$(save olli "$t" "$v0" fp-a3 "$(shift_opts "$t")")"
  x1="$(xmins "$t")"
  check A "A3 @FU-140 erster Aufruf ok, danach steht die Kennung am Turnier" "ok:$((v0 + 1))|fp-a3" "$r1|$(fpr "$t")"
  check A "A3 @FU-140 @FU-010 zweiter Aufruf, gleiche Basis, gleiche Kennung: already_applied mit der erreichten Version" "already_applied:$((v0 + 1))" "$r2"
  check A "A3 @FU-140 dabei keine Zeile angefasst (xmin aller Zeilen von Turnier, Teams und Spielen unveraendert)" "gleich" "$([[ "$x0" == "$x1" ]] && echo gleich || echo verschieden)"
}

pg_a4() { # @FU-126: gleiche Basis, andere Kennung -> conflict
  local t v0 r1 s0 r2 s1
  t="$(newko a4)"; v0="$(ver "$t")"
  r1="$(save olli "$t" "$v0" fp-a4 "$(shift_opts "$t")")"
  s0="$(snap "$t")"
  r2="$(save maria "$t" "$v0" fp-andere "$(shift_opts "$t" 20)")"
  s1="$(snap "$t")"
  check A "A4 @FU-126 zweiter Aufruf (Maria), gleiche Basis, ANDERE Kennung: conflict mit der Serverversion" "ok:$((v0 + 1))|conflict:$((v0 + 1))" "$r1|$r2"
  check A "A4 @FU-126 der abgelehnte Aufruf aendert nichts (Zustand = vorher)" "gleich" "$([[ "$s0" == "$s1" ]] && echo gleich || echo verschieden)"
}

pg_a5() { # @FU-126: zwei Aufrufe gleichzeitig, gleiche Basis -> genau einer ok
  local i t v0 ra rb bad="" seen=""
  for i in 1 2 3 4 5 6; do
    t="$(newko a5)"; v0="$(ver "$t")"
    race "SELECT pg_sleep($(rnd)); SELECT 'A:' || sv.save('olli', '$t', $v0, 'fp-a5-a', $(shift_opts "$t" 10));" \
         "SELECT pg_sleep($(rnd)); SELECT 'B:' || sv.save('maria', '$t', $v0, 'fp-a5-b', $(shift_opts "$t" 20));"
    ra="$(pick A "$RACE_A")"; rb="$(pick B "$RACE_B")"
    seen="$seen $ra/$rb"
    case "$ra/$rb" in
      "ok:$((v0 + 1))/conflict:$((v0 + 1))" | "conflict:$((v0 + 1))/ok:$((v0 + 1))") [[ "$(ver "$t")" == "$((v0 + 1))" ]] || bad="$bad #$i(version)" ;;
      *) bad="$bad #$i($ra/$rb)" ;;
    esac
  done
  note "A5 Ausgaenge:$seen"
  check A "A5 @FU-126 zwei Aufrufe gleichzeitig, gleiche Basis (6 Laeufe): jedes Mal genau einer ok, der andere conflict, Version Basis + 1" "" "$bad"
}

pg_a6() { # @FU-123, @FU-124
  local t r new
  t="$(newko a6)"
  r="$(save olli "$(q "SELECT gen_random_uuid();")" 0 fp-a6 "jsonb_build_object('tournament', sv.trow('$t'))" true)"
  check A "A6 @FU-123 Turnier am Server nicht (mehr) vorhanden, Pflichtangabe: gone, es wird nicht neu angelegt" "gone:-" "$r"
  new="$(q "SELECT gen_random_uuid();")"
  r="$(save olli "$new" 0 fp-a6 "jsonb_build_object('tournament', sv.trow('$t'))" false)"
  check A "A6 @FU-124 noch nie in der Cloud (ohne Pflichtangabe): wird mit Version 1 angelegt, Kennung steht" "ok:1|1|fp-a6" "$r|$(ver "$new")|$(fpr "$new")"
  r="$(save olli "$new" 0 fp-a6 "jsonb_build_object('tournament', sv.trow('$t'))" false)"
  check A "A6 @FU-124 derselbe Aufruf noch einmal (Antwort verloren): kein zweites Turnier, already_applied" "already_applied:1" "$r"
}

pg_a7() { # @ZM-180 @FU-012 @TM-027: Spielstand bleibt, Spiele mit Eintraegen bleiben, Besetzung bleibt
  local t m1 f p3 row0 ev0 r row1 ev1 s0 s1 v0
  t="$(newko a7)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"; p3="$(fin "$t" thirdPlace)"
  rs olli "$m1" 2 1 >/dev/null
  v0="$(ver "$t")"
  row0="$(q "SELECT md5((to_jsonb(m) - 'updated_at' - 'version' - 'label')::text) FROM public.matches m WHERE id = '$m1';")"
  ev0="$(q "SELECT count(*) FROM public.match_events WHERE match_id = '$m1';")"
  # Der Client sendet das Finale OHNE die vom Server besetzte Seite (lokal offen) und das beendete Halbfinale ohne Spielstand
  r="$(save olli "$t" "$v0" fp-a7 "jsonb_build_object('matches_sched', sv.patch(sv.patch(sv.sched('$t'), '$f', jsonb_build_object('team_a_id', NULL, 'slot_a_source', NULL, 'label', 'Endspiel')), '$m1', jsonb_build_object('label', 'Halbfinale eins')))")"
  row1="$(q "SELECT md5((to_jsonb(m) - 'updated_at' - 'version' - 'label')::text) FROM public.matches m WHERE id = '$m1';")"
  ev1="$(q "SELECT count(*) FROM public.match_events WHERE match_id = '$m1';")"
  check A "A7 @ZM-180 beendetes Halbfinale: Aufruf ok, Spielstand-Spalten (Tore, Status, Entschieden durch ...) und Eintraege unveraendert, nur das Etikett aendert sich" \
    "ok:$((v0 + 1))|$row0|$ev0|Halbfinale eins" "$r|$row1|$ev1|$(q "SELECT label FROM public.matches WHERE id = '$m1';")"
  check A "A7 @TM-027 Besetzungsregel gegen die gesperrte Zeile: lokal offene Seite, am Server besetzt: Finale behaelt FC Nord samt Herkunft, Spiel um Platz 3 ebenso; das uebrige Feld (Etikett) wird uebernommen" \
    "$F_NORD|Endspiel" "$(sides "$t")|$(q "SELECT label FROM public.matches WHERE id = '$f';")"
  # Gegenbeispiel: lokal von Hand besetzt (nicht offen) -> lokaler Wert gilt
  s0="$(q "SELECT team_b_id FROM public.matches WHERE id = '$f';")"
  r="$(save olli "$t" "$((v0 + 1))" fp-a7b "jsonb_build_object('matches_sched', sv.patch(sv.sched('$t'), '$f', jsonb_build_object('team_b_id', harness.team('$t', 'TuS Tal'), 'slot_b_source', NULL)))")"
  check A "A7 @TM-027 Gegenbeispiel: lokal von Hand besetzte Seite (TuS Tal) gilt, die offene Seite A bleibt am Server besetzt" \
    "ok:$((v0 + 2))|FC Nord|TuS Tal" "$r|$(harness_tname "$(q "SELECT team_a_id FROM public.matches WHERE id = '$f';")")|$(harness_tname "$(q "SELECT team_b_id FROM public.matches WHERE id = '$f';")")"
  # Spiel mit Eintraegen loeschen: nicht ueber die Funktion (und ein fehlendes Spiel in der Liste bleibt stehen)
  s0="$(snap "$t")"
  r="$(save olli "$t" "$((v0 + 2))" fp-a7c "jsonb_build_object('match_del', jsonb_build_array('$m1'))")"
  s1="$(snap "$t")"
  check A "A7 @FU-012 Spiel mit Eintraegen soll geloescht werden: wird abgelehnt (Fehler), nichts geaendert, Spiel und Eintraege bleiben" "error|gleich|$ev0" \
    "$([[ "$r" == error:* ]] && echo error || echo "$r")|$([[ "$s0" == "$s1" ]] && echo gleich || echo verschieden)|$(q "SELECT count(*) FROM public.match_events WHERE match_id = '$m1';")"
  note "A7 Fehler beim Loeschen eines Spiels mit Eintraegen: $(q "SELECT sv.err();")"
  r="$(save olli "$t" "$((v0 + 2))" fp-a7d "jsonb_build_object('matches_sched', (SELECT jsonb_agg(e) FROM jsonb_array_elements(sv.sched('$t')) e WHERE e ->> 'id' <> '$m1'))")"
  check A "A7 @FU-012 Spiel fehlt in der gesendeten Liste (ohne Loeschauftrag): das Spiel bleibt mit allen Eintraegen" "ok:$((v0 + 3))|1|$ev0" \
    "$r|$(q "SELECT count(*) FROM public.matches WHERE id = '$m1';")|$(q "SELECT count(*) FROM public.match_events WHERE match_id = '$m1';")"
}
harness_tname() { q "SELECT harness.tname('$1');"; }

pg_a7z() { # Zwilling zu keepsRemoteSide (TypeScript): dieselbe Fixture save-besetzung-regel.json, Wirkung am Server
  local t f s1 v n i side c row srv_t srv_s loc_t loc_s exp got want ta tb srcj r bad="" cnt=0
  t="$(newko a7z)"; f="$(fin "$t" final)"; s1="$(hf1 "$t")"
  ta="$(q "SELECT harness.team('$t', 'FC Nord');")"; tb="$(q "SELECT harness.team('$t', 'DJK Berg');")"
  srcj="jsonb_build_object('kind', 'matchResult', 'matchId', '$s1', 'role', 'winner')"
  n="$(jq '.rows | length' "$RULE_FIX")"
  for ((i = 0; i < n; i++)); do
    for side in A B; do
      c="$(tr 'AB' 'ab' <<<"$side")"
      row="$(jq -c ".rows[$i]" "$RULE_FIX")"
      tid() { case "$1" in A) echo "'$ta'::uuid" ;; B) echo "'$tb'::uuid" ;; *) echo "NULL::uuid" ;; esac; }
      srv_t="$(tid "$(jq -r '.server.team // "-"' <<<"$row")")"; loc_t="$(tid "$(jq -r '.local.team // "-"' <<<"$row")")"
      srv_s="$([[ "$(jq -r '.server.source // "-"' <<<"$row")" == "matchResult" ]] && echo "$srcj" || echo "NULL::jsonb")"
      loc_s="$([[ "$(jq -r '.local.source // "-"' <<<"$row")" == "matchResult" ]] && echo "$srcj" || echo "NULL::jsonb")"
      q "UPDATE public.matches SET team_${c}_id = $srv_t, slot_${c}_source = $srv_s WHERE id = '$f';" >/dev/null
      v="$(ver "$t")"
      r="$(save olli "$t" "$v" "fp-a7z-$i$side" "jsonb_build_object('matches_sched', sv.patch(sv.sched('$t'), '$f', jsonb_build_object('team_${c}_id', $loc_t, 'slot_${c}_source', $loc_s)))")"
      got="$(q "SELECT coalesce(team_${c}_id::text, '-') || '|' || coalesce(slot_${c}_source::text, '-') FROM public.matches WHERE id = '$f';")"
      exp="$(jq -r '.expect' <<<"$row")"
      if [[ "$exp" == "server" ]]; then want="$(q "SELECT coalesce(($srv_t)::text, '-') || '|' || coalesce(($srv_s)::text, '-');")"; else want="$(q "SELECT coalesce(($loc_t)::text, '-') || '|' || coalesce(($loc_s)::text, '-');")"; fi
      cnt=$((cnt + 1))
      [[ "$r" == ok:* && "$got" == "$want" ]] || bad="$bad #$i$side($(jq -r '.name' <<<"$row" | cut -c1-40): $r got=$got want=$want)"
    done
  done
  check A "A7 @TM-027 Zwilling zu keepsRemoteSide: alle $cnt Zeilen der Fixture save-besetzung-regel.json (je Seite A und B) wirken am Server wie in TypeScript (Server-Wert bleibt bzw. lokaler Wert gilt, Team UND Herkunft)" "" "$bad"
}

pg_a8() { # Schutz-Ausloeser wirken mit gleichem Code (HF005, 55000, HF002 nicht erreichbar)
  local t m1 v0 s0 r s1 o0 o1 c
  t="$(newko a8)"; m1="$(hf1 "$t")"; v0="$(ver "$t")"
  rs olli "$m1" 2 1 >/dev/null
  s0="$(snap "$t")"
  r="$(save olli "$t" "$v0" fp-a8 "$(shift_opts "$t" 10)")"
  s1="$(snap "$t")"
  check A "A8 HF005 (Uhrzeit eines beendeten Spiels aendern): dieselbe Ablehnung wie bei der einzelnen Anfrage, alles zurueckgerollt" "error:HF005|gleich" "$r|$([[ "$s0" == "$s1" ]] && echo gleich || echo verschieden)"
  c="$(q "SELECT harness.exec(harness.p('olli'), false, \$S\$UPDATE public.matches SET scheduled_start = scheduled_start + interval '10 minutes' WHERE id = '$m1'\$S\$);")"
  check A "A8 HF005 gleicher Code wie die einzelne Anfrage (PATCH auf das Spiel)" "error:HF005" "$c"
  # HF002 (Herkunft unveraenderlich): die Funktion schreibt origin_a/origin_b nie, auch nicht, wenn sie mitgesendet werden
  t="$(newko a8b)"; m1="$(hf1 "$t")"; v0="$(ver "$t")"
  o0="$(q "SELECT origin_a::text || origin_b::text FROM public.matches WHERE id = '$(fin "$t" final)';")"
  r="$(save olli "$t" "$v0" fp-a8b "jsonb_build_object('matches_sched', sv.patch(sv.sched('$t'), '$(fin "$t" final)', jsonb_build_object('origin_a', jsonb_build_object('kind', 'groupRank', 'group', 'Z', 'rank', 9), 'label', 'x')))")"
  o1="$(q "SELECT origin_a::text || origin_b::text FROM public.matches WHERE id = '$(fin "$t" final)';")"
  check A "A8 HF002 ist ueber die Funktion nicht erreichbar: ein mitgesendetes origin_a wird nicht geschrieben (Herkunft unveraendert, Aufruf ok)" "ok:$((v0 + 1))|gleich" "$r|$([[ "$o0" == "$o1" ]] && echo gleich || echo verschieden)"
  # 55000 (Turnier abgeschlossen): ein abgeschlossenes Turnier nimmt weder Spiele noch Teams an
  t="$(newko a8c)"; v0="$(ver "$t")"
  q "SELECT ko.close('$t');" >/dev/null
  s0="$(snap "$t")"
  r="$(save olli "$t" "$(ver "$t")" fp-a8c "$(shift_opts "$t" 10)")"
  c="$(q "SELECT harness.exec(harness.p('olli'), false, \$S\$UPDATE public.matches SET label = 'x' WHERE id = '$(hf1 "$t")'\$S\$);")"
  note "A8 abgeschlossenes Turnier: Funktion '$r' / einzelne Anfrage '$c' / Fehler: $(q "SELECT sv.err();")"
  check A "A8 abgeschlossenes Turnier: die Funktion lehnt ab, wo die einzelne Anfrage ablehnt (gleiches Ergebnis ok/Fehler)" "$([[ "$c" == error:* ]] && echo error || echo ok)" "$([[ "$r" == error:* ]] && echo error || echo ok)"
  # A8d (Review B1): abgeschlossenes Turnier, nur freie Spalten bzw. nichts geaendert: wie die einzelne Anfrage ok (Kennung ist eine freie Spalte)
  t="$(newko a8d)"; q "SELECT ko.close('$t');" >/dev/null; v0="$(ver "$t")"
  c="$(q "SELECT harness.exec(harness.p('olli'), false, \$S\$UPDATE public.tournaments SET is_public = true, version = version + 1 WHERE id = '$t'\$S\$);")"
  v0="$(ver "$t")"
  r="$(save olli "$t" "$v0" fp-a8d "'{}'::jsonb")"
  check A "A8d abgeschlossenes Turnier, nichts geaendert: save_tournament ok wie die einzelne Anfrage (nur freie Spalten: Version, Kennung)" "ok:$((v0 + 1))|nicht abgelehnt|fp-a8d" "$r|$([[ "$c" == error:* ]] && echo abgelehnt || echo nicht abgelehnt)|$(fpr "$t")"
  v0="$(ver "$t")"
  r="$(save olli "$t" "$v0" fp-a8d2 "jsonb_build_object('tournament', jsonb_build_object('is_public', false))")"
  check A "A8d abgeschlossenes Turnier, nur is_public geaendert: save_tournament ok" "ok:$((v0 + 1))|f" "$r|$(q "SELECT is_public FROM public.tournaments WHERE id = '$t';")"
  c="$(q "SELECT harness.exec(harness.p('olli'), false, \$S\$UPDATE public.tournaments SET version = version + 1 WHERE id = '$t'\$S\$);")"
  check A "A8d abgeschlossenes Turnier, Kennung gesetzt, dann hebt der alte Weg die Version: ok (nicht 55000), Kennung geleert" "nicht abgelehnt|-" "$([[ "$c" == error:* ]] && echo "abgelehnt $c" || echo nicht abgelehnt)|$(fpr "$t")"
}

pg_a9() { # @FU-140: Kennung-Ausloeser
  local t v0 r1 r2 r3
  t="$(newko a9)"; v0="$(ver "$t")"
  r1="$(save olli "$t" "$v0" fp-a9 "$(shift_opts "$t")")"
  check A "A9 @FU-140 nach save_tournament: Kennung steht (Ausloeser leert sie nicht, die Sitzungsmarke gilt nur um den eigenen UPDATE)" "ok:$((v0 + 1))|fp-a9" "$r1|$(fpr "$t")"
  q "UPDATE public.tournaments SET version = version + 1 WHERE id = '$t';" >/dev/null   # alter Weg (Upsert, complete_group, record_standing_decision)
  check A "A9 @FU-140 Version aendert sich ausserhalb der Funktion (alter Upsert): Kennung wird geleert" "-" "$(fpr "$t")"
  r2="$(save olli "$t" "$((v0 + 1))" fp-a9 "$(shift_opts "$t")")"
  check A "A9 @FU-140 Kennung war gleich, Basis passt zum Fremdstand: kein falsches already_applied, sondern conflict" "conflict:$((v0 + 2))" "$r2"
  # complete_group (echter Server-Weg): hebt die Turnierversion NICHT (nur change_revision); die Kennung des gespeicherten Stands bleibt dann richtig
  local n9 resp
  n9="$(nextn)"
  t="$(q "SELECT sv.ko_fixed('s${n9}-a9c', '$TDATE'::date, $n9, false);")"; v0="$(ver "$t")"
  r3="$(save olli "$t" "$v0" fp-a9c "$(shift_opts "$t")")"
  entries_a "$t" "$A_CLEAN"
  resp="$(complete_a "$t")"
  note "A9 complete_group: Antwort ${resp:0:60}; Version $((v0 + 1)) -> $(ver "$t"), Kennung $(fpr "$t")"
  check A "A9 @FU-140 complete_group (Server-Weg) hebt die Turnierversion nicht (nur change_revision): Kennung bleibt, ein Wiederholungsaufruf gibt zu Recht already_applied" "ok:$((v0 + 1))|$((v0 + 1))|fp-a9c|already_applied" \
    "$r3|$(ver "$t")|$(fpr "$t")|$(save olli "$t" "$v0" fp-a9c "$(shift_opts "$t")" | sed -E 's/:.*//')"
}

# ---------------------------------------------------------------------------------------------------------
# A10: Verklemmung (Sperr-Reihenfolge), deterministisch mit Halter-Sitzung
# ---------------------------------------------------------------------------------------------------------
a10_probe() { # a10_probe <s1> <s2> <f> <p3> -> Spiele, die jetzt frei sind (nicht von Halter oder save_tournament gesperrt)
  q "BEGIN; SELECT coalesce(string_agg(CASE id WHEN '$1' THEN 'S1' WHEN '$2' THEN 'S2' WHEN '$3' THEN 'F' WHEN '$4' THEN 'P3' END, ',' ORDER BY id), '') FROM (SELECT id FROM public.matches WHERE id IN ('$1', '$2', '$3', '$4') FOR UPDATE SKIP LOCKED) x; ROLLBACK;"
}
A10_BAD=""
A10_PROBE_A=""
a10_run() { # a10_run <A|B> <Modus N|D> <Nummer>: A = save wartet zuerst, dann Spielende; B = Spielende zuerst
  local ord="$1" mode="$2" n="$3" t s1 s2 f p3 v0 opts xcmd ycmd y2cmd rx ry ry2 got nlog warn ok=1 why=""
  t="$(newfix "a10${ord}${mode}")"
  s1="$(hf1 "$t")"; s2="$(hf2 "$t")"; f="$(fin "$t" final)"; p3="$(fin "$t" thirdPlace)"; v0="$(ver "$t")"
  # Aenderungsmenge: Halbfinale 1 (Etikett), Halbfinale 2, Finale und Platz 3 (Uhrzeit +5); Halbfinal-Zeiten bleiben (angepfiffene Spiele dulden keine Verschiebung)
  opts="jsonb_build_object('matches_sched', sv.shift(sv.patch(sv.patch(sv.sched('$t'), '$s1', '{\"label\": \"Halbfinale eins\"}'::jsonb), '$s2', '{\"label\": \"Halbfinale zwei\"}'::jsonb), 5, '$(q "SELECT scheduled_start FROM public.matches WHERE id = '$f';")'))"
  xcmd="SELECT /*XSAVE*/ 'X:' || sv.save('olli', '$t', $v0, 'fp-a10-$n', $opts);"
  ycmd="SELECT /*YEND1*/ 'Y:' || ko.res('olli', '$s1', 'RESULT_ENTRY', 2, 1);"
  y2cmd="SELECT /*YEND2*/ 'Z:' || ko.res('maria', '$s2', 'RESULT_ENTRY', 2, 0);"
  start_holder "$f"
  local px py pz=""
  if [[ "$ord" == "A" ]]; then
    bg x "$xcmd"; px="$BG_PID"; wait_lock XSAVE
    if [[ "$n" == "1" && "$mode" == "N" ]]; then A10_PROBE_A="$(a10_probe "$s1" "$s2" "$f" "$p3")"; fi
    bg y "$ycmd"; py="$BG_PID"; wait_lock YEND1
    if [[ "$mode" == "D" ]]; then bg z "$y2cmd"; pz="$BG_PID"; wait_lock YEND2; fi
  else
    bg y "$ycmd"; py="$BG_PID"; wait_lock YEND1
    if [[ "$mode" == "D" ]]; then bg z "$y2cmd"; pz="$BG_PID"; wait_lock YEND2; fi
    bg x "$xcmd"; px="$BG_PID"; wait_lock XSAVE
  fi
  sleep 0.3          # Y startet kurz vor dem Erwachen von X: die Frist der Verklemmungserkennung (1 s) ist noch nicht abgelaufen
  release_holder
  wait "$px" 2>/dev/null || true; wait "$py" 2>/dev/null || true; [[ -n "$pz" ]] && { wait "$pz" 2>/dev/null || true; }
  rx="$(pick X "$(bgout x)")"; ry="$(pick Y "$(bgout y)")"; ry2="$(pick Z "$(bgout z)")"
  got="$(sides "$t")"; nlog="$(q "SELECT count(*) FROM public.bracket_log WHERE tournament_id = '$t' AND kind = 'auto_advance';")"
  warn="$(cat "$WORK_DIR"/bg-x.out "$WORK_DIR"/bg-y.out "$WORK_DIR"/bg-z.out 2>/dev/null | grep -cE '40P01|deadlock|Weiterbesetzung nicht ausgefuehrt|55P03' || true)"
  rm -f "$WORK_DIR"/bg-z.out
  if [[ "$mode" == "D" ]]; then
    [[ "$got" == "$FP_BOTH" && "$nlog" == "4" && "$ry2" == "accepted" ]] || { ok=0; why="beide Halbfinals: $got/$nlog/$ry2"; }
  else
    [[ "$got" == "$F_NORD" && "$nlog" == "2" ]] || { ok=0; why="$got/$nlog"; }
  fi
  [[ "$rx" == "ok:$((v0 + 1))" && "$ry" == "accepted" && "$warn" == "0" ]] || { ok=0; why="$why X=$rx Y=$ry Warnungen=$warn"; }
  [[ "$ok" == "1" ]] || A10_BAD="$A10_BAD #$ord$mode$n($why)"
}
pg_a10() {
  local i
  A10_BAD=""
  note "A10 Halter-Anordnung: Halter sperrt das Finale; save_tournament und Spielende von Halbfinale 1 stellen sich dahinter an"
  for ((i = 1; i <= RUNS_A10; i++)); do a10_run A N "$i"; done
  check A "A10 @TM-017 Sperr-Reihenfolge belegt (Halter-Probe): waehrend save_tournament hinter dem gesperrten Finale wartet, halten beide Halbfinals bereits die Sperre von save_tournament; frei ist nur Platz 3 (Fortschrittsrichtung: erst die Quellspiele)" "P3" "$A10_PROBE_A"
  check A "A10 @TM-017 Startreihenfolge A (Speichern wartet zuerst, das Spielende von Halbfinale 1 kurz vor dem Erwachen): $RUNS_A10 Laeufe, jedes Mal Speichern ok, Spielende angenommen, Weiterbesetzung steht (2 Verlaufseintraege), keine Warnung" "" "$A10_BAD"
  A10_BAD=""
  for ((i = 1; i <= RUNS_A10; i++)); do a10_run B N "$i"; done
  check A "A10 @TM-017 Startreihenfolge B (das Spielende wartet zuerst, Speichern kurz danach): $RUNS_A10 Laeufe, jedes Mal Speichern ok, Weiterbesetzung steht, keine Warnung" "" "$A10_BAD"
  A10_BAD=""
  for ((i = 1; i <= RUNS_A10; i++)); do a10_run A D "$i"; a10_run B D "$i"; done
  check A "A10d @TM-027 zwei Halbfinals gleichzeitig beendet und gleichzeitig gespeichert (beide Startreihenfolgen, $RUNS_A10 Laeufe je): beide Annahmen, Speichern ok, beide Finalspiele voll besetzt (4 Verlaufseintraege), keine Warnung" "" "$A10_BAD"
}
pg_a10a() { # B1: eine Zeile der Aenderungsmenge ohne erreichbare Quelle wird in Schritt 1 gesperrt (Stufe 0)
  local t s1 o v0 free r
  t="$(newfix a10a)"; s1="$(hf1 "$t")"; v0="$(ver "$t")"
  o="$(q "SELECT id FROM public.matches WHERE tournament_id = '$t' AND NOT coalesce(is_final, false) ORDER BY match_number LIMIT 1;")"
  onew="00000000-0000-4000-8000-$(printf '%012x' "$(cat "$SEQ_FILE")")"   # kleiner als jede Halbfinal-Kennung, je Lauf eindeutig
  q "UPDATE public.matches SET id = '$onew' WHERE id = '$o';" >/dev/null
  o="$onew"
  q "UPDATE public.matches SET slot_a_source = jsonb_build_object('kind', 'matchResult', 'matchId', '00000000-0000-4000-8000-00000000dead', 'role', 'winner') WHERE id = '$o';" >/dev/null
  start_holder "$s1"
  bg x "SELECT /*XSAVE*/ 'X:' || sv.save('olli', '$t', $v0, 'fp-a10a', jsonb_build_object('matches_sched', sv.patch(sv.patch(sv.sched('$t'), '$s1', '{\"label\": \"HF1\"}'::jsonb), '$o', '{\"label\": \"Waise\"}'::jsonb)));"
  wait_lock XSAVE
  free="$(q "BEGIN; SELECT coalesce(string_agg(CASE id WHEN '$o' THEN 'Waise' WHEN '$s1' THEN 'HF1' END, ','), '') FROM (SELECT id FROM public.matches WHERE id IN ('$o', '$s1') FOR UPDATE SKIP LOCKED) x; ROLLBACK;")"
  release_holder
  wait "$BG_PID" 2>/dev/null || true
  r="$(pick X "$(bgout x)")"
  check A "A10a B1 Zeile ohne erreichbare Quelle (matchResult auf ein nicht vorhandenes Spiel) steht in der Aenderungsmenge: sie ist in Schritt 1 gesperrt (Stufe 0), waehrend save_tournament hinter dem Halbfinale wartet" "" "$free"
  check A "A10a B1 der Aufruf endet ok (die Zeile wird nicht erst spaeter gesperrt und dann abgelehnt)" "ok:$((v0 + 1))" "$r"
}
pg_a10e() { # Zaehlpruefung: gesendete Kennung nicht im Turnier -> RAISE, nichts geaendert
  local t t2 v0 s0 s1 r w0 w1 other
  t="$(newko a10e)"; t2="$(newko a10e2)"; v0="$(ver "$t")"
  s0="$(snap "$t")"; w0="$(snap "$t2")"
  r="$(save olli "$t" "$v0" fp-a10e "jsonb_build_object('matches_sched', sv.patch(sv.sched('$t'), '$(hf1 "$t")', '{\"label\": \"x\"}'::jsonb) || jsonb_build_array((sv.sched('$t') -> 0) || jsonb_build_object('id', gen_random_uuid(), 'label', 'fremd')))")"
  s1="$(snap "$t")"
  check A "A10e Zaehlpruefung: eine gesendete Spiel-Kennung gibt es im Turnier nicht: P0001, nichts geaendert (auch nicht die Version)" "error:P0001|gleich" "$r|$([[ "$s0" == "$s1" ]] && echo gleich || echo verschieden)"
  other="$(hf1 "$t2")"
  r="$(save olli "$t" "$v0" fp-a10e2 "jsonb_build_object('matches_sched', sv.sched('$t') || jsonb_build_array((sv.sched('$t') -> 0) || jsonb_build_object('id', '$other', 'label', 'Einbruch')))")"
  check A "A10e Zaehlpruefung: Kennung eines Spiels aus einem ANDEREN Turnier: P0001, das fremde Spiel bleibt unveraendert" "error:P0001|gleich" "$r|$([[ "$w0" == "$(snap "$t2")" ]] && echo gleich || echo verschieden)"
}

# ---------------------------------------------------------------------------------------------------------
# A12 (Review S1, K1): Eingaben - fehlender Schluessel im Zeitplan, fremde Turnier-Kennung bei neuen Teams und Spielen
# ---------------------------------------------------------------------------------------------------------
pg_a12() {
  local t t2 v0 s0 s1 w0 f r
  t="$(newko a12)"; t2="$(newko a12b)"; v0="$(ver "$t")"; f="$(fin "$t" final)"
  s0="$(snap "$t")"
  r="$(save olli "$t" "$v0" fp-a12 "jsonb_build_object('matches_sched', (SELECT jsonb_agg(CASE WHEN e ->> 'id' = '$f' THEN e - 'slot_a_source' ELSE e END) FROM jsonb_array_elements(sv.sched('$t')) e))")"
  check A "A12 S1 Zeitplan-Zeile ohne Schluessel slot_a_source (Seite des Finales): 22023, nichts geschrieben (auch nicht die Version)" "error:22023|gleich" "$r|$([[ "$s0" == "$(snap "$t")" ]] && echo gleich || echo verschieden)"
  r="$(save olli "$t" "$v0" fp-a12b "jsonb_build_object('matches_sched', (SELECT jsonb_agg(e - 'referee_number') FROM jsonb_array_elements(sv.sched('$t')) e))")"
  check A "A12 S1 alle Zeilen ohne referee_number: 22023, nichts geschrieben" "error:22023|gleich" "$r|$([[ "$s0" == "$(snap "$t")" ]] && echo gleich || echo verschieden)"
  r="$(save olli "$t" "$v0" fp-a12c "jsonb_build_object('matches_sched', sv.sched('$t'))")"
  check A "A12 S1 Gegenbeispiel: volle Zeilen (Werte duerfen null sein) werden angenommen" "ok:$((v0 + 1))" "$r"
  v0="$(ver "$t")"; s0="$(snap "$t")"; w0="$(snap "$t2")"
  r="$(save olli "$t" "$v0" fp-a12d "jsonb_build_object('teams_new', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tournament_id', '$t2'::uuid, 'name', 'Fremdes Team')))")"
  check A "A12 K1 neues Team mit der Turnier-Kennung eines ANDEREN Turniers (gleicher Aufrufer hat dort Rechte): 22023, in keinem der beiden Turniere geaendert" "error:22023|gleich|gleich" \
    "$r|$([[ "$s0" == "$(snap "$t")" ]] && echo gleich || echo verschieden)|$([[ "$w0" == "$(snap "$t2")" ]] && echo gleich || echo verschieden)"
  r="$(save olli "$t" "$v0" fp-a12e "jsonb_build_object('matches_new', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tournament_id', '$t2'::uuid, 'label', 'Fremdes Spiel')))")"
  check A "A12 K1 neues Spiel mit der Turnier-Kennung eines ANDEREN Turniers: 22023, in keinem der beiden Turniere geaendert" "error:22023|gleich|gleich" \
    "$r|$([[ "$s0" == "$(snap "$t")" ]] && echo gleich || echo verschieden)|$([[ "$w0" == "$(snap "$t2")" ]] && echo gleich || echo verschieden)"
  r="$(save olli "$t" "$v0" fp-a12f "jsonb_build_object('teams_new', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tournament_id', '$t'::uuid, 'name', 'Eigenes Team')))")"
  check A "A12 K1 Gegenbeispiel: neues Team mit der Kennung des eigenen Turniers wird angenommen" "ok:$((v0 + 1))" "$r"
}

# ---------------------------------------------------------------------------------------------------------
# A11: Signale (Realtime-Nachbildung), updated_at
# ---------------------------------------------------------------------------------------------------------
setup_realtime() {
  docker exec -i -e PGPASSWORD=postgres -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" \
    psql -U supabase_admin -h localhost -d postgres -X -v ON_ERROR_STOP=1 -q <<'SQL'
CREATE SCHEMA IF NOT EXISTS realtime;
CREATE TABLE IF NOT EXISTS realtime.messages (
  id uuid NOT NULL DEFAULT gen_random_uuid(), topic text NOT NULL, extension text NOT NULL, payload jsonb, event text,
  private boolean DEFAULT false, updated_at timestamp without time zone NOT NULL DEFAULT now(), inserted_at timestamp without time zone NOT NULL DEFAULT now());
CREATE OR REPLACE FUNCTION realtime.send(payload jsonb, event text, topic text, private boolean DEFAULT true ) RETURNS void
AS $$
DECLARE generated_id uuid; final_payload jsonb;
BEGIN
  generated_id := gen_random_uuid();
  IF payload ? 'id' THEN final_payload := payload; ELSE final_payload := jsonb_set(payload, '{id}', to_jsonb(generated_id)); END IF;
  EXECUTE format('SET LOCAL realtime.topic TO %L', topic);
  INSERT INTO realtime.messages (id, payload, event, topic, private, extension) VALUES (generated_id, final_payload, event, topic, private, 'broadcast');
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ErrorSendingBroadcastMessage: %', SQLERRM;
END;
$$ LANGUAGE plpgsql;
GRANT USAGE ON SCHEMA realtime TO postgres, anon, authenticated, service_role;
GRANT ALL ON realtime.messages TO postgres;
GRANT SELECT, INSERT, UPDATE ON realtime.messages TO anon, authenticated, service_role;
ALTER FUNCTION realtime.send(jsonb, text, text, boolean) OWNER TO postgres;
ALTER TABLE realtime.messages OWNER TO postgres;
SQL
}
pg_a11() { # Satz-Anweisung: nur geaenderte Zeilen; Signale; updated_at
  local t v0 m1 m2 u0 u1 n_all n_m n_t chg
  setup_realtime
  t="$(newko a11)"; v0="$(ver "$t")"
  m1="$(q "SELECT id FROM public.matches WHERE tournament_id = '$t' ORDER BY match_number LIMIT 1;")"
  m2="$(q "SELECT id FROM public.matches WHERE tournament_id = '$t' ORDER BY match_number LIMIT 1 OFFSET 1;")"
  sleep 0.05
  u0="$(q "SELECT md5(string_agg(id::text || updated_at::text, '|' ORDER BY id)) FROM public.matches WHERE tournament_id = '$t' AND id <> '$m1';")"
  q "TRUNCATE realtime.messages;" >/dev/null
  save olli "$t" "$v0" fp-a11 "jsonb_build_object('matches_sched', sv.patch(sv.sched('$t'), '$m1', '{\"label\": \"nur dieses\"}'::jsonb))" >/dev/null
  u1="$(q "SELECT md5(string_agg(id::text || updated_at::text, '|' ORDER BY id)) FROM public.matches WHERE tournament_id = '$t' AND id <> '$m1';")"
  chg="$(q "SELECT count(*) FROM public.matches WHERE tournament_id = '$t' AND version > 1;")"
  n_all="$(q "SELECT count(*) FROM realtime.messages;")"
  note "A11 Signale nach EINEM geaenderten Spiel (von $(q "SELECT count(*) FROM public.matches WHERE tournament_id = '$t';") gesendeten): $(q "SELECT coalesce(string_agg(topic || '/' || coalesce(event, '-') || ' x' || c, '; '), '-') FROM (SELECT topic, event, count(*) c FROM realtime.messages GROUP BY 1, 2 ORDER BY 1, 2) s;")"
  check A "A11 Satz-Anweisung: nur das eine geaenderte Spiel wird geschrieben (die anderen sind zeilengleich, updated_at und xmin unveraendert)" "gleich" "$([[ "$u0" == "$u1" ]] && echo gleich || echo verschieden)"
  check A "A11 Signale bei EINEM geaenderten Spiel: 3 (1 fuer matches in der Satz-Anweisung, 2 fuer tournaments: Version und Aenderungszaehler des einen Spiels)" "3" "$n_all"
  q "TRUNCATE realtime.messages;" >/dev/null
  save olli "$t" "$((v0 + 1))" fp-a11b "jsonb_build_object('matches_sched', sv.shift(sv.sched('$t'), 10))" >/dev/null
  n_m="$(q "SELECT count(*) FROM public.matches WHERE tournament_id = '$t';")"
  n_sig="$(q "SELECT count(*) FROM realtime.messages;")"
  note "A11 Signale nach Verschieben aller $n_m Spiele: $(q "SELECT coalesce(string_agg(topic || '/' || coalesce(event, '-') || ' x' || c, '; '), '-') FROM (SELECT topic, event, count(*) c FROM realtime.messages GROUP BY 1, 2 ORDER BY 1, 2) s;")"
  check A "A11 Signale: ein Signal fuer matches (Satz-Anweisung) und je geaendertem Spiel eines fuer tournaments; alle $n_m Spiele geaendert, das Verschieben insgesamt $((n_m + 2)) Signale (plus Turnierzeile selbst)" "$((n_m + 2))" "$n_sig"
  q "TRUNCATE realtime.messages;" >/dev/null
  save olli "$t" "$((v0 + 1))" fp-a11b "jsonb_build_object('matches_sched', sv.shift(sv.sched('$t'), 10))" >/dev/null
  check A "A11 already_applied schreibt nichts und sendet kein Signal" "0" "$(q "SELECT count(*) FROM realtime.messages;")"
}

# ---------------------------------------------------------------------------------------------------------
# R: Rechte je Rolle (gleiches Ergebnis wie die alten Anfragen), S: Schema und Rechte
# ---------------------------------------------------------------------------------------------------------
pg_r() { # R1 ... R6: je Rolle Aufruf der Funktion = Ergebnis der alten PATCH-Anfrage (Versionspruefung auf die Turnierzeile)
  local who label n=0 to tn v old vis new exp
  for who in olli maria tom bildschirm fremd; do
    n=$((n + 1))
    case "$who" in
      olli) label="R1 Eigentuemer" ;; maria) label="R2 Co-Admin" ;; tom) label="R3 Helfer (Geraet, anonym)" ;;
      bildschirm) label="R4 Helfer-Zugang (Bildschirm, anonym)" ;; fremd) label="R6 Fremder (angemeldet, ohne Rolle)" ;;
    esac
    to="$(newko r-alt)"; tn="$(newko r-neu)"; v="$(ver "$to")"
    old="$(q "SELECT harness.exec(harness.p('$who'), harness.pa('$who'), \$S\$UPDATE public.tournaments SET version = version + 1 WHERE id = '$to' AND version = $v\$S\$);")"
    vis="$(q "SELECT harness.val(harness.p('$who'), harness.pa('$who'), \$S\$SELECT count(*)::text FROM public.tournaments WHERE id = '$to'\$S\$);")"
    new="$(save "$who" "$tn" "$(ver "$tn")" "fp-r-$who" "$(shift_opts "$tn")")"
    case "$old|$vis" in
      "ok:1|"*) exp="ok:$(( $(ver "$tn") ))" ; exp="ok" ;;
      "ok:0|0") exp="gone" ;;
      "ok:0|"*) exp="conflict" ;;
      *) exp="error" ;;
    esac
    check R "$label: die Funktion liefert dasselbe wie die alte PATCH-Anfrage (alt: $old, Turnier sichtbar: $vis)" "$exp" "$(sed -E 's/^(ok|conflict|gone|already_applied):.*/\1/; s/^error:.*/error/' <<<"$new")"
    note "$label: Funktion $new (Turnierversion danach $(ver "$tn"))"
  done
  check R "R5 Zuschauer (Rolle anon, ohne Anmeldung): kein EXECUTE-Recht (42501), wie ein Schreibversuch am Server" "ok|error:42501" \
    "$(q "SELECT CASE WHEN has_function_privilege('anon', 'public.save_tournament(uuid,integer,text,boolean,jsonb,jsonb,jsonb,jsonb,uuid[],jsonb,jsonb,uuid[])', 'EXECUTE') THEN 'ja' ELSE 'ok' END;")|$(q "SELECT harness.exec(NULL, false, \$S\$SELECT public.save_tournament('$(newko r-anon)'::uuid, 1, 'x', true, '{}', '[]', '[]', '[]', '{}', '[]', '[]', '{}')\$S\$, 'anon');")"
}

SAVE_SIG="public.save_tournament(uuid,integer,text,boolean,jsonb,jsonb,jsonb,jsonb,uuid[],jsonb,jsonb,uuid[])"
pg_s() {
  check S "S-1 save_tournament ist SECURITY INVOKER (prosecdef = false): die Policies und Schutz-Ausloeser gelten wie fuer die einzelnen Anfragen" "f" \
    "$(q "SELECT prosecdef FROM pg_proc WHERE oid = '$SAVE_SIG'::regprocedure;")"
  check S "S-2 feste Einstellungen: search_path = public, pg_temp und lock_timeout = 3s" "ja" \
    "$(q "SELECT CASE WHEN proconfig @> ARRAY['search_path=public, pg_temp', 'lock_timeout=3s'] THEN 'ja' ELSE coalesce(proconfig::text, 'leer') END FROM pg_proc WHERE oid = '$SAVE_SIG'::regprocedure;")"
  check S "S-3 EXECUTE: nur authenticated (anon, service_role, PUBLIC nicht)" "authenticated" \
    "$(q "SELECT string_agg(r, ',' ORDER BY r) FROM (SELECT r FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r WHERE has_function_privilege(r, '$SAVE_SIG'::regprocedure, 'EXECUTE')) x;")"
  check S "S-3 EXECUTE ueber PUBLIC: keine Berechtigung fuer PUBLIC (acl ohne =X)" "0" \
    "$(q "SELECT count(*) FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE p.oid = '$SAVE_SIG'::regprocedure AND a.grantee = 0;")"
  check S "S-4 die Ausloeser-Funktion hat kein Client-Recht (weder anon noch authenticated noch service_role)" "0" \
    "$(q "SELECT count(*) FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r WHERE has_function_privilege(r, 'public.tournaments_clear_save_fingerprint()'::regprocedure, 'EXECUTE');")"
  check S "S-5 neue Spalte tournaments.save_fingerprint: text, nullbar" "text|YES" \
    "$(q "SELECT data_type || '|' || is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tournaments' AND column_name = 'save_fingerprint';")"
  check S "S-6 Ausloeser tournaments_clear_save_fingerprint: BEFORE UPDATE, je Zeile, nur wenn sich die Version aendert" "1|BEFORE|ROW" \
    "$(q "SELECT count(*) FROM pg_trigger WHERE tgname = 'tournaments_clear_save_fingerprint' AND NOT tgisinternal;")|$(q "SELECT CASE WHEN (tgtype & 2) = 2 THEN 'BEFORE' ELSE 'AFTER' END FROM pg_trigger WHERE tgname = 'tournaments_clear_save_fingerprint';")|$(q "SELECT CASE WHEN (tgtype & 1) = 1 THEN 'ROW' ELSE 'STATEMENT' END FROM pg_trigger WHERE tgname = 'tournaments_clear_save_fingerprint';")"
  check S "S-7 der bestehende Ausloeser matches_advance_knockout ist unveraendert (Frage 6 gehoert nicht in diesen PR): Funktionstext = vor der Migration" "$KO_TRG_MD5" \
    "$(q "SELECT md5(prosrc) FROM pg_proc WHERE proname = 'matches_advance_knockout' AND pronamespace = 'public'::regnamespace;")"
  check S "S-7 tournaments_guard_lifecycle: Fassung dieser Migration (md5 4e755fddb31908e3a9ed25b47e09cda2 = Fassung 20261119_001 mit save_fingerprint in c_free)" "4e755fddb31908e3a9ed25b47e09cda2|ja" \
    "$(q "SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.tournaments_guard_lifecycle()'::regprocedure;")|$(q "SELECT CASE WHEN prosrc LIKE '%''gathering_id'', ''save_fingerprint''%' THEN 'ja' ELSE 'nein' END FROM pg_proc WHERE oid = 'public.tournaments_guard_lifecycle()'::regprocedure;")"
  local priv names_sql names_sh later="" later_pat f n
  priv="$( { echo "GRANT ci_schema_reader TO postgres; SET ROLE ci_schema_reader;"; cat "$REPO_ROOT/scripts/db_privilege_assertions.sql"; } | psql_value 2>&1)" || priv="nicht ausfuehrbar: $priv"
  for f in ${AFTER[@]+"${AFTER[@]}"}; do
    n="$(awk -v pat="    $(basename "$f"))" '$0 == pat {f = 1; next} f && /echo "/ {sub(/^[^"]*"/, ""); sub(/".*$/, ""); print; exit} f && /;;/ {exit}' "$REPO_ROOT/scripts/db-drift-check.sh")"
    later="$later $n"
  done
  later_pat="x"; for n in $later; do later_pat="$later_pat|$n"; done
  check S "S-8 Rechte-Assertionen: keine Zeile |f (ausser Zeilen spaeterer Migrationen)" "" "$(grep -v '|t$' <<<"$priv" | grep -vE "^($later_pat)\\|" || true)"
  check S "S-8 die neue Assertion ist vorhanden und |t" "$PRIV_NAME|t" "$(grep -E "^($PRIV_NAME)\|" <<<"$priv" | paste -sd, -)"
  names_sql="$(grep -E '^[a-z0-9-]+\|[tf]$' <<<"$priv" | cut -d'|' -f1 | sort)"
  names_sh="$(awk '/^PRIVILEGE_ASSERTION_NAMES=\(/{f=1; next} f && /^\)/{exit} f' "$REPO_ROOT/scripts/db-drift-check.sh" | grep -oE '^  "[a-z0-9-]+"' | tr -d ' "' | sort)"
  check S "S-8 Namensliste PRIVILEGE_ASSERTION_NAMES im Drift-Check = Namen der SQL-Datei (diff leer)" "" "$(diff <(echo "$names_sh") <(echo "$names_sql") || true)"
  check S "S-8 Drift-Check pending_assertions_for nennt fuer $TARGET_NAME genau die neue Assertion" "$PRIV_NAME" \
    "$(awk -v n="    $TARGET_NAME)" 'index($0, n) == 1 {getline; print; exit}' "$REPO_ROOT/scripts/db-drift-check.sh" | sed -E 's/^ *echo "//; s/"$//' | tr ' ' '\n' | sort | paste -sd' ' -)"
}
PRIV_NAME="speichern-eins-save-tournament-invoker-authenticated-only"

# ---------------------------------------------------------------------------------------------------------
# Z1: grosses Turnier (200 Spiele, 48 Teams)
# ---------------------------------------------------------------------------------------------------------
pg_z() {
  local t base opts size ms r
  t="$(newko z1)"
  q "INSERT INTO public.teams (id, tournament_id, name)
       SELECT md5('z1team' || g || '$t')::uuid, '$t', 'Z-Team ' || g FROM generate_series(1, 48) g;" >/dev/null
  # 200 Spiele: Kopien der Gruppenspiele mit eigener Kennung und Teams aus den 48 (nur Zeitplan, Herkunft leer)
  q "INSERT INTO public.matches (id, tournament_id, team_a_id, team_b_id, round, field, slot, match_number, scheduled_start, original_start, match_status, group_letter, phase)
       SELECT md5('z1match' || g || '$t')::uuid, '$t', md5('z1team' || (1 + g % 48) || '$t')::uuid, md5('z1team' || (1 + (g * 7 + 3) % 48) || '$t')::uuid,
              1 + g / 20, 1 + g % 4, g, 1000 + g, (time '08:00' + make_interval(mins => (g / 4) * 10)), NULL, 'scheduled', 'Z', 'groupStage'
         FROM generate_series(1, 200) g;" >/dev/null
  base="$(q "SELECT count(*) FROM public.matches WHERE tournament_id = '$t';")"
  opts="jsonb_build_object('matches_sched', sv.shift(sv.sched('$t'), 10), 'teams_changed', (SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name || ' b')) FROM public.teams WHERE tournament_id = '$t'))"
  size="$(q "SELECT length(($opts)::text);")"
  ms="$(printf '\\timing on\nSELECT sv.save('"'"'olli'"'"', '"'"'%s'"'"', %s, '"'"'fp-z1'"'"', %s, true);\n' "$t" "$(ver "$t")" "$opts" | docker exec -i "$CURRENT_CONTAINER" psql -U postgres -X -q -tA 2>&1 | sed -n 's/^Time: \([0-9.]*\) ms.*/\1/p' | head -1)"
  r="$(q "SELECT sv.err();")"
  note "Z1 Turnier mit $base Spielen und $(q "SELECT count(*) FROM public.teams WHERE tournament_id = '$t';") Teams: Aufruf $ms ms, Nutzlast $size Zeichen ($((size / 1024)) KiB)"
  check Z "Z1 grosses Turnier ($base Spiele, 48+ Teams, alle verschoben, alle Teams umbenannt): ein Aufruf endet ok in unter 8 s (Statement-Zeitgrenze lokal)" "ok|ja" \
    "$([[ "$(q "SELECT version FROM public.tournaments WHERE id = '$t'")" == "2" ]] && echo ok || echo "nicht ok: $r")|$(awk -v m="${ms:-99999}" 'BEGIN { print (m < 8000) ? "ja" : "nein" }')"
}

# ---------------------------------------------------------------------------------------------------------
# Gruppe b/c der Planpruefung A10: complete_group parallel zum Speichern (@TM-017, H3)
# ---------------------------------------------------------------------------------------------------------
A_CLEAN="FC Nord|SV Süd|2|1;FC Nord|TSV West|2|1;FC Nord|SC Ost|0|0;SV Süd|TSV West|2|1;SV Süd|SC Ost|2|0;TSV West|SC Ost|2|0"
R_A="FC Nord,SV Süd,TSV West,SC Ost"

state() { q "SELECT harness.state('$1', '$2')::text;"; }
entries_a() { # entries_a <tid> "A|B|x|y;..." (Person Olli)
  local tid="$1" spec="$2" a b x y sql="" out
  while IFS='|' read -r a b x y; do
    [[ -z "$a" ]] && continue
    sql="$sql SELECT ko.entry_d('olli', '$tid', '$a', '$b', $x, $y);"
  done <<< "$(tr ';' '\n' <<<"$spec")"
  out="$(q "$sql")"
  if grep -qv '^accepted$' <<<"$out"; then echo "::error::Vorbereitung: Ergebnis nicht angenommen ($out)" >&2; exit 1; fi
}
complete_a() { # complete_a <tid>: Gruppe A abschliessen (Person Olli), Antwort als Text
  local st
  st="$(state "$1" A)"
  q "SELECT harness.complete('olli', '$1', 'A', '$R_A', '{}', '[]', '{}', \$J\$${st}\$J\$::jsonb, false);"
}
GC_BAD=""
GC_VICTIMS=0
GC_SAVE_VICTIMS=0
gc_run() { # gc_run <A|B> <G|M> <Nummer>: complete_group (Gruppe A) gleichzeitig zu save_tournament; M = Mischspiel (groupRank + matchResult) mit kleiner Kennung
  local ord="$1" mode="$2" n="$3" t s1 s2 f p3 v0 st opts xcmd ycmd px py rx ry warn got ok=1 why=""
  local nn
  nn="$(nextn)"
  t="$(q "SELECT sv.ko_fixed('s${nn}-gc$ord$mode', '$TDATE'::date, $nn, false);")"
  s1="$(hf1 "$t")"; s2="$(hf2 "$t")"; f="$(fin "$t" final)"; p3="$(fin "$t" thirdPlace)"
  if [[ "$mode" == "M" ]]; then   # Platz 3: Seite A = Verlierer Halbfinale 1 (matchResult), Seite B = Dritter der Gruppe A (groupRank)
    q "SELECT sv.make_mixed('$p3');" >/dev/null
  fi
  entries_a "$t" "$A_CLEAN"
  st="$(state "$t" A)"; v0="$(ver "$t")"
  opts="jsonb_build_object('matches_sched', sv.patch(sv.patch(sv.sched('$t'), '$s1', '{\"label\": \"HF1\"}'::jsonb), '$p3', '{\"label\": \"Platz drei\"}'::jsonb))"
  xcmd="SELECT /*XSAVE*/ 'X:' || sv.save('olli', '$t', $v0, 'fp-gc-$n', $opts);"
  ycmd="SELECT /*YCOMP*/ 'Y:' || harness.complete('olli', '$t', 'A', '$R_A', '{}', '[]', '{}', \$J\$${st}\$J\$::jsonb, false);"
  start_holder "$s2"
  if [[ "$ord" == "A" ]]; then
    bg x "$xcmd"; px="$BG_PID"; wait_lock XSAVE; bg y "$ycmd"; py="$BG_PID"; wait_lock YCOMP
  else
    bg y "$ycmd"; py="$BG_PID"; wait_lock YCOMP; bg x "$xcmd"; px="$BG_PID"; wait_lock XSAVE
  fi
  sleep 0.3
  release_holder
  wait "$px" 2>/dev/null || true; wait "$py" 2>/dev/null || true
  rx="$(pick X "$(bgout x)")"; ry="$(pick Y "$(bgout y)")"
  warn="$(cat "$WORK_DIR"/bg-x.out "$WORK_DIR"/bg-y.out | grep -cE '40P01|deadlock' || true)"
  got="$(q "SELECT harness.tname(team_a_id) || '/' || harness.tname(team_b_id) FROM public.matches WHERE id = '$s1';")|$(q "SELECT harness.tname(team_b_id) FROM public.matches WHERE id = '$p3';")"
  [[ "$rx" == "ok:$((v0 + 1))" && "$warn" == "0" && "$ry" == "ok" && "$got" == "FC Nord/-|$([[ "$mode" == "M" ]] && echo "TSV West" || echo "-")" ]] || { ok=0; why="X=$rx Y=${ry:0:60} Warnungen=$warn HF1|P3=$got"; }
  if [[ "$ok" == "0" && "$mode" == "M" && "$rx" == "ok:$((v0 + 1))" && "$ry" == "error:40P01" && "$got" == "-/-|-" ]]; then
    GC_VICTIMS=$((GC_VICTIMS + 1)); ok=1   # H3: complete_group ist Opfer, sichtbarer Fehler, nichts von complete_group geschrieben, Speichern ok
  fi
  if [[ "$ok" == "0" && "$mode" == "M" && "$rx" == "error:40P01" && "$ry" == "ok" && "$got" == "FC Nord/-|TSV West" && "$(ver "$t")" == "$v0" ]]; then
    GC_SAVE_VICTIMS=$((GC_SAVE_VICTIMS + 1)); ok=1   # K2: das Speichern ist Opfer (sichtbares 40P01, nichts geschrieben), complete_group hat voll besetzt
  fi
  [[ "$ok" == "1" ]] || GC_BAD="$GC_BAD #$ord$mode$n($why)"
}
pg_a10g() {
  local i m modes="G M"
  for m in $modes; do
    GC_BAD=""; GC_VICTIMS=0; GC_SAVE_VICTIMS=0
    for ((i = 1; i <= RUNS_A10; i++)); do gc_run A "$m" "$i"; gc_run B "$m" "$i"; done
    if [[ "$m" == "G" ]]; then
      check A "A10b @TM-017 complete_group (Gruppe A) gleichzeitig zu save_tournament (Aenderungsmenge: Halbfinale 1, Platz 3), beide Startreihenfolgen, $RUNS_A10 Laeufe je: kein 40P01, Speichern ok, Halbfinale 1 besetzt" "" "$GC_BAD"
    else
      check A "A10c H3 Mischspiel (Platz 3: eine Seite groupRank, eine matchResult, kleine Kennung) parallel zu complete_group, beide Startreihenfolgen, $RUNS_A10 Laeufe je: nie ein stiller Verlust; jeder Lauf endet voll besetzt oder mit EINEM sichtbaren 40P01 (Opfer ist entweder complete_group, dann nichts von complete_group geschrieben, oder das Speichern, dann nichts gespeichert); nie ein stiller Verlust" "" "$GC_BAD"
      [[ "$GC_SAVE_VICTIMS" -eq 0 ]] || note "A10c: in $GC_SAVE_VICTIMS von $((2 * RUNS_A10)) Laeufen war das Speichern das Opfer (sichtbares 40P01, nichts geschrieben, Wiederholung heilt)"
      [[ "$GC_VICTIMS" -eq 0 ]] || gap "A10c H3 BELEGT: Mischspiel verklemmt gegen complete_group in $GC_VICTIMS von $((2 * RUNS_A10)) Laeufen (Opfer ist entweder complete_group oder das Speichern, jeweils mit sichtbarem 40P01; nichts geht still verloren, Wiederholung heilt)" \
        "Ursache: complete_group sperrt id-aufsteigend, save_tournament nach Stufe; ein Spiel mit groupRank- UND matchResult-Seite und kleinerer Kennung als sein Quellspiel kreuzt beide. Entscheidung offen (nicht Teil dieses PR)."
    fi
  done
}

# ---------------------------------------------------------------------------------------------------------
# Lauf
# ---------------------------------------------------------------------------------------------------------
ALL_GROUPS="a1 a2 a3 a4 a5 a6 a7 a7z a8 a9 a10 a10a a10e a10g a11 a12 r s z"
run_group() {
  case "$1" in
    a1) pg_a1 ;; a2) pg_a2 ;; a3) pg_a3 ;; a4) pg_a4 ;; a5) pg_a5 ;; a6) pg_a6 ;; a7) pg_a7 ;; a7z) pg_a7z ;; a8) pg_a8 ;; a9) pg_a9 ;;
    a10) pg_a10 ;; a10a) pg_a10a ;; a10e) pg_a10e ;; a10g) pg_a10g ;; a11) pg_a11 ;; a12) pg_a12 ;; r) pg_r ;; s) pg_s ;; z) pg_z ;;
    *) echo "::error::Unbekannte Gruppe $1" >&2; exit 2 ;;
  esac
}
prepare_container() {
  local f
  echo "Baseline + ${#BEFORE[@]} Migration(en) vor $TARGET_NAME einspielen..." >&2
  psql_stdin < "$BASELINE_FILE"
  for f in ${BEFORE[@]+"${BEFORE[@]}"}; do psql_stdin < "$f"; done
  echo "Daten und Hilfen anlegen..." >&2
  setup_data
}
variant_sql() { # Migration mit genau einer absichtlichen Aenderung auf stdout (jede Ersetzung muss genau einmal greifen)
  VAR="$1" python3 -c '
import os, sys
s = sys.stdin.read()
V = {
  "orderby-id": [("ORDER BY coalesce(s.stufe, 0), m.id", "ORDER BY m.id")],
  "innerjoin": [("LEFT JOIN stufe s ON s.id = m.id", "JOIN stufe s ON s.id = m.id")],
  "nocount": [("IF cardinality(v_gesperrt) <> cardinality(v_sent) THEN", "IF false THEN")],
  "nofp": [("v_cur_ver = p_expected_version + 1 AND v_cur_fp IS NOT DISTINCT FROM p_fingerprint", "v_cur_ver = p_expected_version + 1")],
  "notrigger": [("    NEW.save_fingerprint := NULL;", "    NULL;")],
  "noregel": [("CASE WHEN r.team_a_id IS NULL AND m.team_a_id IS NOT NULL THEN m.team_a_id ELSE r.team_a_id END", "r.team_a_id"),
              ("CASE WHEN r.team_a_id IS NULL AND m.team_a_id IS NOT NULL THEN m.slot_a_source ELSE r.slot_a_source END", "r.slot_a_source"),
              ("CASE WHEN r.team_b_id IS NULL AND m.team_b_id IS NOT NULL THEN m.team_b_id ELSE r.team_b_id END", "r.team_b_id"),
              ("CASE WHEN r.team_b_id IS NULL AND m.team_b_id IS NOT NULL THEN m.slot_b_source ELSE r.slot_b_source END", "r.slot_b_source")],
  "definer": [("SECURITY INVOKER\nSET search_path = public, pg_temp\nSET lock_timeout = \x273s\x27", "SECURITY DEFINER\nSET search_path = public, pg_temp\nSET lock_timeout = \x273s\x27")],
  "anongrant": [("  TO authenticated;\n\nNOTIFY", "  TO authenticated, anon;\n\nNOTIFY")],
  "nomust": [("      IF p_must_exist THEN", "      IF false THEN")],
  "nofree": [("\x27config\x27, \x27gathering_id\x27, \x27save_fingerprint\x27];", "\x27config\x27, \x27gathering_id\x27];")],
  "nocompl": [("WHERE NOT (e ?& ARRAY[\x27team_a_id\x27", "WHERE false AND (e ?& ARRAY[\x27team_a_id\x27")],
  "noforeign": [("WHERE e ->> \x27tournament_id\x27 IS DISTINCT FROM p_tournament_id::text) THEN", "WHERE false) THEN")],
}
for old, new in V[os.environ["VAR"]]:
    if s.count(old) != 1:
        sys.stderr.write("Variante %s: Ersetzung greift %d mal: %s\n" % (os.environ["VAR"], s.count(old), old[:60])); sys.exit(3)
    s = s.replace(old, new)
sys.stdout.write(s)
'
}
group_of_variant() { local v; for v in $VARIANTEN; do [[ "${v%%:*}" == "$1" ]] && { echo "${v#*:}"; return; }; done; echo ""; }

run_with_target() { # run_with_target <Datei oder -> "Gruppen": Container, Migration, Gruppen
  local target="$1" groups="$2" g
  start_container "$3"
  prepare_container
  if [[ -n "$target" ]]; then psql_stdin < "$target"; fi
  KO_TRG_MD5="$(q "SELECT md5(prosrc) FROM pg_proc WHERE proname = 'matches_advance_knockout' AND pronamespace = 'public'::regnamespace;")"
  for g in $groups; do echo "--- Gruppe $g ---" >&2; run_group "$g"; done
}

if [[ "$MODE" == "ohne" ]]; then
  KO_TRG_MD5=""
  start_container ohne
  prepare_container
  KO_TRG_MD5="$(q "SELECT md5(prosrc) FROM pg_proc WHERE proname = 'matches_advance_knockout' AND pronamespace = 'public'::regnamespace;")"
  for g in ${GRUPPEN:-$ALL_GROUPS}; do
    # Die Halter-Anordnung braucht die Funktion selbst (ohne sie wartet nichts hinter dem Halter); die Gruppen sind ohne Migration trivial rot
    [[ "$g" == a10 || "$g" == a10a || "$g" == a10g ]] && { echo "--- Gruppe $g uebersprungen (Halter-Anordnung braucht die Funktion) ---" >&2; continue; }
    echo "--- Gruppe $g (ohne Migration) ---" >&2
    run_group "$g" >"$WORK_DIR/ohne.txt" 2>&1 || true
    grep -E '^(OK|ABWEICHUNG|OFFEN)' "$WORK_DIR/ohne.txt" || true
  done
  summary
  echo
  echo "Ohne Migration: $(total_dev) Abweichung(en), $(( ${OKS[0]} + ${OKS[1]} + ${OKS[2]} + ${OKS[3]} + ${OKS[4]} )) Pruefung(en) trotzdem gruen (z. B. Schema ohne Funktion)."
  [[ "$(total_dev)" -gt 0 ]]
  exit $?
fi

one_variant() { # one_variant <Name>: Exit 0, wenn die Pruefgruppe der Variante rot wird
  local v="$1" g file
  g="$(group_of_variant "$v")"
  [[ -n "$g" ]] || { echo "::error::Unbekannte Variante $v (bekannt: $VARIANTEN)" >&2; return 2; }
  file="$WORK_DIR/variant-$v.sql"
  variant_sql "$v" < "$TARGET_FILE" > "$file" || return 3
  reset_counts
  run_with_target "$file" "$g" "var-$v"
  echo "Variante $v: Gruppe $g -> $(total_dev) Abweichung(en)"
  stop_container "$CURRENT_CONTAINER"
  [[ "$(total_dev)" -gt 0 ]]
}
if [[ "$MODE" == "variante" ]]; then
  RUNS_A10="${RUNS_A10:-10}"
  one_variant "$VARIANT"; ec=$?
  [[ "$ec" -eq 0 ]] && echo "OK: Variante $VARIANT faerbt ihre Pruefung rot (Gegenprobe wirkt)." || echo "FEHLER: Variante $VARIANT bleibt gruen oder lief nicht (Exit $ec)."
  exit "$ec"
fi
if [[ "$MODE" == "gegenprobe" ]]; then
  bad=""
  for v in ${GEGENPROBE_NUR:-$(for x in $VARIANTEN; do echo "${x%%:*}"; done)}; do
    if one_variant "$v"; then echo "OK: Variante $v rot"; else bad="$bad $v"; echo "FEHLER: Variante $v bleibt gruen oder lief nicht"; fi
  done
  [[ -z "$bad" ]] && { echo "Gegenprobe: alle Varianten rot."; exit 0; }
  echo "Gegenprobe: Varianten ohne rote Pruefung:$bad"
  exit 1
fi

if [[ -n "${SV_DEV:-}" ]]; then   # Entwicklung: vorhandenen, fertig vorbereiteten Container nutzen (keine Gruppenauswahl noetig)
  CURRENT_CONTAINER="$SV_DEV"
  KO_TRG_MD5="$(q "SELECT md5(prosrc) FROM pg_proc WHERE proname = 'matches_advance_knockout' AND pronamespace = 'public'::regnamespace;")"
  for g in ${GRUPPEN:-$ALL_GROUPS}; do echo "--- Gruppe $g ---" >&2; run_group "$g"; done
  summary
  exit 0
fi

# ---------------------------------------------------------------------------------------------------------
# Normaler Lauf
# ---------------------------------------------------------------------------------------------------------
start_container main
MAIN_CONTAINER="$CURRENT_CONTAINER"
prepare_container
KO_TRG_MD5="$(q "SELECT md5(prosrc) FROM pg_proc WHERE proname = 'matches_advance_knockout' AND pronamespace = 'public'::regnamespace;")"

# --- F: Fail-fast (vor dem Einspielen; je Fall eine Voraussetzung entfernen) --------------------------------------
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
    "$ec|$(grep -q '20261207_001_speichern_in_einem_schritt: Voraussetzungen fehlen' <<<"$out" && echo ja || echo "nein: $out")"
  check F "F-1 dabei nichts geaendert (Schema unveraendert, keine Funktion save_tournament, keine neue Spalte)" "identisch|0|0" \
    "$([[ "$before" == "$after" ]] && echo identisch || echo verschieden)|$(q "SELECT count(*) FROM pg_proc WHERE proname = 'save_tournament';")|$(q "SELECT count(*) FROM information_schema.columns WHERE table_name = 'tournaments' AND column_name = 'save_fingerprint';")"
  q "$3" >/dev/null
}
ff "die Spalte matches.original_start" \
  "ALTER TABLE public.matches RENAME COLUMN original_start TO original_start_weg;" \
  "ALTER TABLE public.matches RENAME COLUMN original_start_weg TO original_start;"
ff "die Spalte matches.slot_a_source" \
  "ALTER TABLE public.matches RENAME COLUMN slot_a_source TO slot_a_source_weg;" \
  "ALTER TABLE public.matches RENAME COLUMN slot_a_source_weg TO slot_a_source;"

HASH_VOR="$(q "SELECT ko.all_rows_hash();")"
DUMP_BEFORE="$(schema_dump)"
COUNTS_BEFORE="$(counts "$(schema_public)")"
echo "Migration einspielen..." >&2
set +e
psql_stdin < "$TARGET_FILE" >"$WORK_DIR/apply.out" 2>&1
APPLY_EXIT=$?
set -e
[[ "$APPLY_EXIT" -eq 0 ]] || { cat "$WORK_DIR/apply.out" >&2; echo "::error::Migration laeuft nicht." >&2; exit 1; }
DUMP_AFTER="$(schema_dump)"
check S "S-5 kein Backfill: nach dem Einspielen ist save_fingerprint in keiner Zeile gesetzt, Zeilen und Versionen unveraendert (Pruefsumme aller Turniere)" "0|gleich" \
  "$(q "SELECT count(*) FROM public.tournaments WHERE save_fingerprint IS NOT NULL;")|$([[ "$(q "SELECT ko.all_rows_hash();")" == "$HASH_VOR" ]] && echo gleich || echo verschieden)"
check S "S-0 Katalogzaehlung: Zuwachs in public = 2 Funktionen (save_tournament, Ausloeser-Funktion), 1 Trigger, 1 Spalte, sonst nichts" "functions:2 triggers:1 tables:0 columns:1 policies:0 indexes:0 rls_tables:0" \
  "$(for d in functions triggers tables columns policies indexes rls_tables; do echo -n "$d:$(( $(count_of "$(counts "$(schema_public)")" "$d") - $(count_of "$COUNTS_BEFORE" "$d") )) "; done | sed 's/ $//')"

for g in ${GRUPPEN:-$ALL_GROUPS}; do echo "--- Gruppe $g ---" >&2; run_group "$g"; done

# --- W: zweites Einspielen -----------------------------------------------------------------------------------------------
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
[[ "$DUMP_ROLLED_BACK" == "$DUMP_BEFORE" ]] || { diff <(echo "$DUMP_BEFORE") <(echo "$DUMP_ROLLED_BACK") | head -30 || true; }
check X "X-1 nach dem Rueckweg: keine Funktion save_tournament, kein Ausloeser, keine Spalte; Turniere und Spiele bleiben" "0|0|0|ja" \
  "$(q "SELECT count(*) FROM pg_proc WHERE proname IN ('save_tournament', 'tournaments_clear_save_fingerprint');")|$(q "SELECT count(*) FROM pg_trigger WHERE tgname = 'tournaments_clear_save_fingerprint';")|$(q "SELECT count(*) FROM information_schema.columns WHERE table_name = 'tournaments' AND column_name = 'save_fingerprint';")|$([[ "$(q "SELECT count(*) FROM public.matches;")" -gt 0 ]] && echo ja || echo nein)"
psql_stdin < "$TARGET_FILE"
check X "X-2 danach erneut einspielbar (Schema = erstes Einspielen)" "identisch" "$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"

A_EXIT=0
for f in ${AFTER[@]+"${AFTER[@]}"}; do
  set +e; psql_stdin < "$f" >/dev/null 2>&1; ec=$?; set -e
  [[ "$ec" -eq 0 ]] || { A_EXIT=$ec; echo "    spaetere Migration scheitert: $(basename "$f")"; }
done
check W "W-2 spaetere Migrationen nach der Ziel-Migration (Zahl: ${#AFTER[@]}) laufen durch" "0" "$A_EXIT"

summary
[[ -z "$OFFEN" ]] || { echo; echo "Offene Punkte (nicht gewertet):$OFFEN"; }
echo
echo "Ergebnis: $(total_dev) Abweichung(en)."
[[ "$(total_dev)" -eq 0 ]]
