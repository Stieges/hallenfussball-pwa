#!/usr/bin/env bash
#
# sieger-nach-schiessen-check.sh — Container-Beweis fuer supabase/migrations/20261228_001_sieger_nach_schiessen.sql
# (hf-q518): ein am Feld geleitetes Strafstossschiessen nach Korrektur und „Wieder oeffnen“ entscheidet das Spiel.
# Muster und Hilfen wie scripts/korrektur-strafstoss-check.sh (Wegwerf-Container supabase/postgres ohne veroeffentlichte
# Ports, Baseline + Migrationen seit Baseline, trap). Die Proben sind aus dem Gherkin abgeleitet (Record Ergebnisse
# korrigieren): @EK-071, @EK-018, @EK-053. Alle Ergebnisse laufen ueber append_match_events (echter Weg); Zuschauer- und
# Monitor-Antwort kommen aus public_tournament bzw. display_tournament.
#
#   bash scripts/sieger-nach-schiessen-check.sh                alle Proben, dazu Rechte, zweites Einspielen, Rueckweg, Fail-fast
#   bash scripts/sieger-nach-schiessen-check.sh --gegenprobe   ohne Migration und ohne Gleichstands-Bedingung: MUSS rot sein
set -euo pipefail

MODE="normal"
case "${1:-}" in
  "") ;;
  --gegenprobe) MODE="gegenprobe" ;;
  *) echo "::error::Unbekannte Option: $1 (erlaubt: --gegenprobe)" >&2; exit 2 ;;
esac

POSTGRES_IMAGE="supabase/postgres:17.6.1.063" # wie ko-weiterrueck-check.sh
DOCKER_PLATFORM="${DOCKER_PLATFORM:-}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="$REPO_ROOT/supabase/migrations"
BASELINE_FILE="$MIGRATIONS_DIR/00000000000000_baseline_live_schema.sql"
TARGET_NAME="20261228_001_sieger_nach_schiessen.sql"
TARGET_FILE="$MIGRATIONS_DIR/$TARGET_NAME"
ROLLBACK_FILE="$REPO_ROOT/supabase/rollbacks/20261228_001_sieger_nach_schiessen_rollback.sql"
FIX_DIR="$REPO_ROOT/src/core/standings/__fixtures__"
CONTAINER="sieger-nach-schiessen-check-$$"
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/sieger-nach-schiessen-check.XXXXXX")"
TDATE="$(python3 -c 'import datetime; print(datetime.date.today() + datetime.timedelta(days=1))')"

command -v jq >/dev/null 2>&1 || { echo "::error::jq wird benoetigt." >&2; exit 1; }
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

cleanup() { docker rm -f "$CONTAINER" >/dev/null 2>&1 || true; rm -rf "$WORK_DIR"; }
trap cleanup EXIT

psql_stdin() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q; }
q() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q -tA <<<"$1" 2>&1 || true; }

start_container() {
  docker run -d ${DOCKER_PLATFORM:+--platform "$DOCKER_PLATFORM"} --name "$CONTAINER" -e POSTGRES_PASSWORD=postgres "$POSTGRES_IMAGE" >/dev/null
  local ready=0
  for _ in $(seq 1 480); do
    if [[ "$(docker logs "$CONTAINER" 2>&1 | grep -c "database system is ready to accept connections" || true)" -ge 2 ]]; then ready=1; break; fi
    sleep 1
  done
  [[ "$ready" -eq 1 ]] || { echo "::error::Container wurde nicht bereit." >&2; docker logs "$CONTAINER" 2>&1 | tail -30 >&2; exit 1; }
  for _ in $(seq 1 60); do docker exec "$CONTAINER" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
}

OKS=0
DEVS=0
FAILED=""
check() { # check <Name> <erwartet> <erhalten>
  if [[ "$2" == "$3" ]]; then OKS=$((OKS + 1)); echo "OK          $1"
  else DEVS=$((DEVS + 1)); FAILED="$FAILED"$'\n'"$1"; echo "ABWEICHUNG  $1"; echo "    erwartet: $2"; echo "    erhalten: $3"; fi
}

# ---------------------------------------------------------------------------------------------------------
# Daten und Hilfen (Schema sx: Korrektur mit Grundlage, Ruecknahme, Schuesse)
# ---------------------------------------------------------------------------------------------------------
setup_data() {
  local owner
  psql_stdin < "$REPO_ROOT/scripts/lib/group-completion-harness.sql"
  psql_stdin < "$REPO_ROOT/scripts/lib/ko-weiterrueck-harness.sql"
  { printf "INSERT INTO harness.doc VALUES ('group-state', \$J\$"; cat "$FIX_DIR/group-state.json"; printf "\$J\$::jsonb);\n"; } | psql_stdin
  owner="$(jq -r '.owner' "$FIX_DIR/group-state.json")"
  psql_stdin <<SQL
INSERT INTO harness.people VALUES ('olli', '$owner', false, NULL, NULL);
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', name || '@q518.test', 'x', now(),
       '{"provider":"email","providers":["email"]}', '{}', now(), now()
  FROM harness.people;
INSERT INTO public.profiles (id, display_name, email)
SELECT id, initcap(name), name || '@q518.test' FROM harness.people
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
CREATE SCHEMA sx;
CREATE TABLE sx.last (id uuid);
-- Korrektur auf den geltenden Stand; die Ereignis-ID bleibt in sx.last.
CREATE FUNCTION sx.corr(m uuid, sa int, sb int) RETURNS text LANGUAGE plpgsql AS \$fn\$
DECLARE a uuid; b uuid; base text; eid uuid; s text; v jsonb;
BEGIN
  SELECT team_a_id, team_b_id INTO a, b FROM public.matches WHERE id = m;
  PERFORM harness.claims(harness.p('olli'), false, 'authenticated');
  base := public.compute_match_state(m) ->> 'lastScoreEventId';
  eid := harness.u('corr:' || m || clock_timestamp());
  BEGIN
    v := public.append_match_events(m, jsonb_build_array(jsonb_build_object(
      'id', eid, 'type', 'CORRECTION', 'at', ko.nowms() - 120000, 'section', NULL, 'clockMs', NULL, 'teamId', NULL, 'targetId', NULL,
      'payload', jsonb_build_object('scores', jsonb_build_object(a, sa, b, sb), 'reason', 'Eingabefehler', 'basedOn', base))), 1, NULL);
    s := coalesce((SELECT string_agg(concat_ws(':', x ->> 'status', x ->> 'code'), ',') FROM jsonb_array_elements(v -> 'results') x), 'leer');
  EXCEPTION WHEN OTHERS THEN
    s := 'error:' || SQLSTATE;
  END;
  PERFORM set_config('role', 'postgres', true);
  DELETE FROM sx.last;
  INSERT INTO sx.last VALUES (eid);
  RETURN s;
END \$fn\$;
CREATE FUNCTION sx.retract(m uuid, p_target uuid) RETURNS text LANGUAGE plpgsql AS \$fn\$
DECLARE v jsonb; s text;
BEGIN
  PERFORM harness.claims(harness.p('olli'), false, 'authenticated');
  BEGIN
    v := public.append_match_events(m, jsonb_build_array(jsonb_build_object(
      'id', harness.u('t:' || m || clock_timestamp()), 'type', 'RETRACT', 'at', ko.nowms() - 5000,
      'section', NULL, 'clockMs', NULL, 'teamId', NULL, 'targetId', p_target, 'payload', '{}'::jsonb)), 1, harness.u('device:olli'));
    s := coalesce((SELECT string_agg(concat_ws(':', x ->> 'status', x ->> 'code'), ',') FROM jsonb_array_elements(v -> 'results') x), 'leer');
  EXCEPTION WHEN OTHERS THEN
    s := 'error:' || SQLSTATE;
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN s;
END \$fn\$;
-- Tore der Gastseite am wieder geoeffneten Spiel, dann Abpfiff (bei Gleichstand beginnt im K.-o. das Strafstossschiessen).
CREATE FUNCTION sx.more(m uuid, p_goals_b int) RETURNS text LANGUAGE plpgsql AS \$fn\$
BEGIN
  RETURN ko.finish_more('olli', m, p_goals_b);
END \$fn\$;
-- Schiessen 4:3 fuer die Heimseite (je fuenf Schuesse), dann SHOOTOUT_END.
CREATE FUNCTION sx.shoot(m uuid) RETURNS text LANGUAGE plpgsql AS \$fn\$
DECLARE a uuid; b uuid; dev uuid := harness.u('device:olli'); n bigint := ko.nowms() - 40000; i int; s text := '';
BEGIN
  SELECT team_a_id, team_b_id INTO a, b FROM public.matches WHERE id = m;
  FOR i IN 1 .. 10 LOOP
    s := s || ko.ev('olli', m, 'SHOOTOUT_KICK', jsonb_build_object('scored', CASE WHEN i % 2 = 1 THEN i <= 7 ELSE i <= 6 END),
                    dev, CASE WHEN i % 2 = 1 THEN a ELSE b END, n + 1000 * i) || '/';
  END LOOP;
  RETURN s || ko.ev('olli', m, 'SHOOTOUT_END', '{}', dev, NULL, n + 11000);
END \$fn\$;
-- Ergebniszeile: Stand|Strafstoss|decided_by|Status
CREATE FUNCTION sx.row(m uuid) RETURNS text LANGUAGE sql VOLATILE AS \$fn\$
  SELECT coalesce(score_a::text, '-') || ':' || coalesce(score_b::text, '-')
      || '|p=' || coalesce(penalty_score_a::text, '-') || ':' || coalesce(penalty_score_b::text, '-')
      || '|' || coalesce(decided_by, '-') || '|' || coalesce(match_status, '-') FROM public.matches WHERE id = m \$fn\$;
-- Dieselbe Zeile aus der Antwort fuer Zuschauer ('public') bzw. Monitor ('screen').
CREATE FUNCTION sx.seen(p_tid uuid, m uuid, p_kind text) RETURNS text LANGUAGE plpgsql AS \$fn\$
DECLARE v jsonb; x jsonb; code text;
BEGIN
  UPDATE public.tournaments SET is_public = true, status = 'published',
         share_code = coalesce(share_code, upper(substr(md5(p_tid::text), 1, 6))),
         config = coalesce(config, '{}'::jsonb) || '{"monitors":[{"id":"mon-feld1","name":"Feld 1","slides":[]}]}'::jsonb
   WHERE id = p_tid RETURNING share_code INTO code;
  v := CASE p_kind WHEN 'public' THEN public.public_tournament(code, NULL) ELSE public.display_tournament(p_tid, 'mon-feld1', NULL) END;
  SELECT e INTO x FROM jsonb_array_elements(v -> 'matches') e WHERE e ->> 'id' = m::text;
  IF x IS NULL THEN RETURN 'kein Spiel: ' || coalesce(v ->> 'state', '?'); END IF;
  RETURN concat(x ->> 'score_a', ':', x ->> 'score_b', '|p=', coalesce(x ->> 'penalty_score_a', '-'), ':',
                coalesce(x ->> 'penalty_score_b', '-'), '|', coalesce(x ->> 'decided_by', '-'));
END \$fn\$;
GRANT USAGE ON SCHEMA sx TO anon, authenticated, service_role;
GRANT ALL ON sx.last TO anon, authenticated, service_role;
SQL
}

prepare() {
  local f
  start_container
  echo "Baseline + ${#BEFORE[@]} Migration(en) vor $TARGET_NAME einspielen..." >&2
  psql_stdin < "$BASELINE_FILE"
  for f in "${BEFORE[@]}"; do psql_stdin < "$f"; done
  setup_data
}

# --- Kurzformen ------------------------------------------------------------------------------------------
SEQ_FILE="$WORK_DIR/seq"
echo 0 > "$SEQ_FILE"
RUN="x"
newko() { # frisches K.-o.-Turnier mit Strafstossschiessen: Halbfinale 1 = FC Nord - DJK Berg
  local seq out
  seq=$(( $(cat "$SEQ_FILE") + 1 )); echo "$seq" > "$SEQ_FILE"
  out="$(q "SELECT ko.ko('$RUN$seq', '$TDATE'::date);")"
  [[ "$out" =~ ^[0-9a-f-]{36}$ ]] || { echo "::error::K.-o.-Turnier nicht angelegt: $out" >&2; exit 1; }
  q "SELECT ko.set_tiebreak('$out', 'shootout');" >/dev/null
  echo "$out"
}
hf1() { q "SELECT harness.hf('$1', 'A1');"; }
row() { q "SELECT sx.row('$1');"; }
seen() { q "SELECT sx.seen('$1', '$2', 'public') || ' / ' || sx.seen('$1', '$2', 'screen');"; }
finale_heim() { q "SELECT harness.side(ko.fin('$1', 'final'), 'A');"; }
corr() { q "SELECT sx.corr('$1', $2, $3);"; }
lastid() { q "SELECT id FROM sx.last;"; }
step() { # step <SQL>: Vorbereitungsschritt; jede Antwort ausser "accepted" wird gemeldet
  local out
  out="$(q "$1")"
  [[ "$out" =~ ^(accepted[/,]?)+$ ]] || echo "    Vorbereitung: nicht angenommen ($out) bei $1"
}
gespielt() { step "SELECT ko.live('olli', '$1', 1, 0, true);"; }
reopen() { step "SELECT ko.reopen_live('olli', '$1');"; }

# ---------------------------------------------------------------------------------------------------------
# Proben
# ---------------------------------------------------------------------------------------------------------
probes() {
  local t m c2

  t="$(newko)"; m="$(hf1 "$t")"; gespielt "$m"
  check "A-0 Vorbedingung: 1:0 am Feld, FC Nord im Finale" "1:0|p=-:-|regular|finished|FC Nord|mr" "$(row "$m")|$(finale_heim "$t")"
  step "SELECT sx.corr('$m', 2, 1);"; reopen "$m"; step "SELECT sx.more('$m', 1);"; step "SELECT sx.shoot('$m');"
  check "A-1 @EK-071 Korrektur 2:1, wieder geoeffnet, 2:2, Schiessen 4:3: das Spiel ist durch Strafstoss entschieden" \
    "2:2|p=4:3|penalty|finished" "$(row "$m")"
  check "A-2 @EK-071 Finale Heim ist FC Nord" "FC Nord|mr" "$(finale_heim "$t")"
  check "A-3 @EK-071 Zuschauer und Monitor bekommen 2:2, 4:3 und Entscheidung durch Strafstoss" \
    "2:2|p=4:3|penalty / 2:2|p=4:3|penalty" "$(seen "$t" "$m")"
  check "A-4 @EK-053 Gegenbeispiel: danach Korrektur 2:1 ist in der regulaeren Zeit entschieden" \
    "accepted|2:1|p=-:-|regular|finished" "$(corr "$m" 2 1)|$(row "$m")"

  t="$(newko)"; m="$(hf1 "$t")"; gespielt "$m"
  step "SELECT sx.corr('$m', 2, 1);"; reopen "$m"; step "SELECT sx.more('$m', 1);"; step "SELECT sx.shoot('$m');"
  check "A-5 @EK-018 Gegenbeispiel: Schiessen gewonnen, danach Korrektur 3:2: regulaer, ohne Strafstossergebnis" \
    "accepted|3:2|p=-:-|regular|finished" "$(corr "$m" 3 2)|$(row "$m")"
  c2="$(lastid)"
  check "A-6 @EK-071 Ruecknahme dieser Korrektur: wieder 2:2 mit 4:3, durch Strafstoss entschieden" \
    "accepted|2:2|p=4:3|penalty|finished" "$(q "SELECT sx.retract('$m', '$c2');")|$(row "$m")"

  t="$(newko)"; m="$(hf1 "$t")"; gespielt "$m"
  step "SELECT sx.corr('$m', 2, 1);"; step "SELECT sx.corr('$m', 3, 1);"; c2="$(lastid)"
  reopen "$m"; step "SELECT sx.more('$m', 2);"; step "SELECT sx.shoot('$m');"
  check "A-7 Vorbedingung: 3:3, Schiessen 4:3" "3:3|p=4:3|penalty|finished" "$(row "$m")"
  check "A-8 @EK-071 Gegenbeispiel: Ruecknahme einer aelteren Korrektur macht den Stand ungleich (2:3): nicht durch Strafstoss entschieden" \
    "accepted|2:3|p=4:3|regular|finished" "$(q "SELECT sx.retract('$m', '$c2');")|$(row "$m")"
}

# --- Rechte, Eigenschaften, zweites Einspielen, Rueckweg, Fail-fast --------------------------------------
FN="match_engine.cache_columns(jsonb,jsonb)"
props() { q "SELECT pg_get_userbyid(p.proowner) || ' ' || p.prosecdef || ' ' || coalesce(p.proconfig::text, '-') || ' ' || coalesce(p.proacl::text, '-') || ' ' || p.provolatile::text FROM pg_proc p WHERE p.oid = to_regprocedure('$FN');"; }
body() { q "SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = to_regprocedure('$FN');"; }
data() { q "SELECT ko.all_rows_hash();"; }
apply() { # apply <Datei> -> exit-Code
  local ec=0
  psql_stdin < "$1" >"$WORK_DIR/apply.out" 2>&1 || ec=$?
  echo "$ec"
}
ohne_gleichstand() { # Mutation: die Regel ohne die Gleichstands-Bedingung und ohne den Fail-fast-Block
  python3 -c '
import re, sys
s = sys.stdin.read()
s, n = re.subn(r"\nDO \$pre\$\n.*?\n\$pre\$;\n", "\n", s, count=1, flags=re.S)
if n != 1: sys.exit("Fail-fast-Block nicht gefunden")
s, n = re.subn(r"\n +AND match_engine\.effective_score\(p_state, v_a\) = match_engine\.effective_score\(p_state, v_b\)\) THEN", ") THEN", s)
if n != 1: sys.exit("Gleichstands-Bedingung nicht genau einmal (%d)" % n)
sys.stdout.write(s)' < "$TARGET_FILE"
}

# ---------------------------------------------------------------------------------------------------------
prepare
if [[ "$MODE" == "gegenprobe" ]]; then
  RED=0
  for v in OHNE GLEICH; do
    expected="A-1 @EK-071"
    if [[ "$v" == "GLEICH" ]]; then
      expected="A-8 @EK-071"
      ohne_gleichstand > "$WORK_DIR/mutation.sql"
      [[ "$(apply "$WORK_DIR/mutation.sql")" == "0" ]] || { cat "$WORK_DIR/apply.out"; echo "::error::$v nicht eingespielt" >&2; exit 1; }
      for f in ${AFTER[@]+"${AFTER[@]}"}; do psql_stdin < "$f"; done
    fi
    OKS=0; DEVS=0; FAILED=""; RUN="$v"
    probes >"$WORK_DIR/$v.out"
    cat "$WORK_DIR/$v.out"
    if grep -qF -- "$expected" <<<"$FAILED"; then RED=$((RED + 1)); echo "ROT wie erwartet  $v ($DEVS Abweichungen): $expected"
    else echo "NICHT ROT         $v: erwartet rot: $expected"; fi
  done
  echo "Gegenprobe: $RED von 2 Varianten wie erwartet rot"
  [[ "$RED" -eq 2 ]] && exit 0 || exit 1
fi

props0="$(props)"; body0="$(body)"; data0="$(data)"
check "S-1 Einspielen laeuft durch und aendert keine Zeile" "0|$data0" "$(apply "$TARGET_FILE")|$(data)"
body1="$(body)"
for f in ${AFTER[@]+"${AFTER[@]}"}; do psql_stdin < "$f"; done
check "S-2 Eigentuemer, Rechte, search_path und Eigenschaften der Funktion unveraendert" "$props0" "$(props)"
check "S-3 md5 der Funktion wie im Fail-fast-Block der Migration, anders als vorher" "ja|ja" \
  "$(grep -q "$body1" "$TARGET_FILE" && grep -q "$body0" "$TARGET_FILE" && echo ja || echo nein)|$([[ "$body0" != "$body1" ]] && echo ja || echo nein)"
check "S-4 zweites Einspielen laeuft durch, gleiche Funktion" "0|$body1" "$(apply "$TARGET_FILE")|$(body)"
probes
data1="$(data)"
check "S-5 Rueckweg: laeuft durch, die Funktion ist woertlich die des Vorgaengers, keine Zeile geaendert" \
  "0|$body0|$data1" "$(apply "$ROLLBACK_FILE")|$(body)|$(data)"
check "S-6 erneutes Einspielen nach dem Rueckweg" "0|$body1" "$(apply "$TARGET_FILE")|$(body)"
apply "$ROLLBACK_FILE" >/dev/null
q "DO \$do\$ BEGIN EXECUTE replace(pg_get_functiondef('$FN'::regprocedure), 'BEGIN', E'BEGIN\n  -- fremde Fassung\n'); END \$do\$;" >/dev/null
bodyF="$(body)"
check "F-1 Fail-fast: eine fremde Fassung der Funktion bricht das Einspielen ab, nichts wird geaendert" \
  "abgebrochen|$bodyF" \
  "$([[ "$(apply "$TARGET_FILE")" != "0" ]] && grep -q 'unbekannte Fassung' "$WORK_DIR/apply.out" && echo abgebrochen || cat "$WORK_DIR/apply.out")|$(body)"

echo
echo "Ergebnis: $OKS OK, $DEVS Abweichungen"
[[ "$DEVS" -eq 0 ]]
