#!/usr/bin/env bash
#
# korrektur-strafstoss-check.sh — Container-Beweis fuer supabase/migrations/20261223_001_korrektur_strafstoss.sql
# (Korrektur-Paket PR C, hf-xos.15): die Korrektur traegt und loescht das Strafstossergebnis, mit der Regel am Server.
# Muster und Hilfen wie scripts/ko-weiterrueck-check.sh (Wegwerf-Container supabase/postgres ohne veroeffentlichte Ports,
# Baseline + Migrationen seit Baseline, trap). Die Proben sind aus dem Gherkin abgeleitet (Record Ergebnisse korrigieren und
# Turniermodi), nie am Code abgelesen: @EK-018, @EK-053, @EK-064, @EK-065, @FU-083, @SL-075, @TM-051, @TM-052.
# Alle Ergebnisse laufen ueber append_match_events bzw. take_field_control (echter Weg).
#
#   bash scripts/korrektur-strafstoss-check.sh                alle Proben, dazu Rechte, zweites Einspielen, Rueckweg, Fail-fast
#   bash scripts/korrektur-strafstoss-check.sh --gegenprobe   ohne Migration und je Mutation: die erwartete Probe MUSS rot sein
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
TARGET_NAME="20261223_001_korrektur_strafstoss.sql"
TARGET_FILE="$MIGRATIONS_DIR/$TARGET_NAME"
ROLLBACK_FILE="$REPO_ROOT/supabase/rollbacks/20261223_001_korrektur_strafstoss_rollback.sql"
FIX_DIR="$REPO_ROOT/src/core/standings/__fixtures__"
ENGINE_FIX_DIR="$REPO_ROOT/src/core/match/__fixtures__"
CONTAINER="korrektur-strafstoss-check-$$"
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/korrektur-strafstoss-check.XXXXXX")"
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
  elif [[ "$(basename "$line")" == "20261228_001_sieger_nach_schiessen.sql" ]]; then
    : # ersetzt cache_columns erneut -> S-4/S-6 spielen 20261223_001 ueber dessen Fail-fast wieder ein; eigener Beweis: sieger-nach-schiessen-check.sh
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
# Daten und Hilfen (Schema kx: Korrektur mit Ablehnungsgrund, Ereignis mit Ziel)
# ---------------------------------------------------------------------------------------------------------
setup_data() {
  local owner f
  psql_stdin < "$REPO_ROOT/scripts/lib/group-completion-harness.sql"
  psql_stdin < "$REPO_ROOT/scripts/lib/ko-weiterrueck-harness.sql"
  { printf "INSERT INTO harness.doc VALUES ('group-state', \$J\$"; cat "$FIX_DIR/group-state.json"; printf "\$J\$::jsonb);\n"; } | psql_stdin
  owner="$(jq -r '.owner' "$FIX_DIR/group-state.json")"
  psql_stdin <<SQL
INSERT INTO harness.people VALUES
  ('olli', '$owner', false, NULL, NULL),
  ('maria', md5('b2:maria')::uuid, false, 'co-admin', 'Maria'),
  ('tom', md5('b2:tom')::uuid, true, 'helper', 'Tom');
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
  f="25a-ko-draw-shootout"
  { printf "INSERT INTO ko.fx VALUES ('shootout-3-1', \$J\$"
    jq -c '{events: (.events + [
      {id: "k1", type: "SHOOTOUT_KICK", at: 700000, section: 1, clockMs: null, teamId: "teamA", payload: {scored: true}},
      {id: "k2", type: "SHOOTOUT_KICK", at: 710000, section: 1, clockMs: null, teamId: "teamB", payload: {scored: false}},
      {id: "k3", type: "SHOOTOUT_KICK", at: 720000, section: 1, clockMs: null, teamId: "teamA", payload: {scored: true}},
      {id: "k4", type: "SHOOTOUT_KICK", at: 730000, section: 1, clockMs: null, teamId: "teamB", payload: {scored: false}},
      {id: "k5", type: "SHOOTOUT_KICK", at: 740000, section: 1, clockMs: null, teamId: "teamA", payload: {scored: true}},
      {id: "k6", type: "SHOOTOUT_KICK", at: 745000, section: 1, clockMs: null, teamId: "teamB", payload: {scored: false}},
      {id: "k7", type: "SHOOTOUT_END", at: 750000, section: 1, clockMs: null, payload: {}}])}' "$ENGINE_FIX_DIR/$f.json"
    printf "\$J\$::jsonb);\n"; } | psql_stdin
  psql_stdin <<'SQL'
CREATE SCHEMA kx;
-- Korrektur (bzw. Wertung) eines Spiels; Antwort "Status:Code:Grund". p_extra: {"shootout":{"A":3,"B":2}};
-- p_epoch: mitgesendete Feldsteuerung (eine veraltete schickt den Eintrag in die Klaerungsliste). Die Ereignis-ID bleibt in kx.last.
CREATE TABLE kx.last (id uuid);
CREATE FUNCTION kx.corr(p_person text, m uuid, sa int, sb int, p_extra jsonb DEFAULT '{}', p_epoch int DEFAULT NULL)
RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE a uuid; b uuid; pl jsonb; base text; v jsonb; e jsonb; eid uuid; s text;
BEGIN
  SELECT team_a_id, team_b_id INTO a, b FROM public.matches WHERE id = m;
  PERFORM harness.claims(harness.p('olli'), false, 'authenticated');
  base := public.compute_match_state(m) ->> 'lastScoreEventId';
  PERFORM set_config('role', 'postgres', true);
  pl := jsonb_build_object('scores', jsonb_build_object(a, sa, b, sb), 'reason', 'Eingabefehler', 'basedOn', base);
  IF p_extra ? 'shootout' THEN
    pl := pl || jsonb_build_object('shootout', jsonb_build_object(a, (p_extra -> 'shootout' ->> 'A')::int, b, (p_extra -> 'shootout' ->> 'B')::int));
  END IF;
  eid := harness.u('corr:' || m || clock_timestamp());
  DELETE FROM kx.last;
  INSERT INTO kx.last VALUES (eid);
  e := jsonb_build_object('id', eid, 'type', 'CORRECTION', 'at', ko.nowms() - 30000, 'section', NULL, 'clockMs', NULL,
                          'teamId', NULL, 'targetId', NULL, 'payload', pl);
  IF p_epoch IS NOT NULL THEN e := e || jsonb_build_object('controlEpoch', p_epoch); END IF;
  PERFORM harness.claims(harness.p(p_person), harness.pa(p_person), 'authenticated');
  BEGIN
    v := public.append_match_events(m, jsonb_build_array(e), 1, CASE WHEN p_epoch IS NULL THEN NULL ELSE harness.u('device:' || p_person) END);
    s := coalesce((SELECT string_agg(concat_ws(':', x ->> 'status', x ->> 'code', x -> 'detail' ->> 'reason'), ',')
                     FROM jsonb_array_elements(v -> 'results') x), 'leer');
  EXCEPTION WHEN OTHERS THEN
    s := 'error:' || SQLSTATE;
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN s;
END $fn$;
-- Ereignis mit Ziel (RETRACT einer Korrektur, REVIEW_ACCEPT, AMEND)
CREATE FUNCTION kx.target(p_person text, m uuid, p_type text, p_target uuid, p_payload jsonb DEFAULT '{}') RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE v jsonb; s text;
BEGIN
  PERFORM harness.claims(harness.p(p_person), harness.pa(p_person), 'authenticated');
  BEGIN
    v := public.append_match_events(m, jsonb_build_array(jsonb_build_object(
      'id', harness.u('t:' || m || p_type || clock_timestamp()), 'type', p_type, 'at', ko.nowms() - 20000,
      'section', NULL, 'clockMs', NULL, 'teamId', NULL, 'targetId', p_target, 'payload', p_payload)), 1,
      harness.u('device:' || p_person));
    s := coalesce((SELECT string_agg(concat_ws(':', x ->> 'status', x ->> 'code', x -> 'detail' ->> 'reason'), ',')
                     FROM jsonb_array_elements(v -> 'results') x), 'leer');
  EXCEPTION WHEN OTHERS THEN
    s := 'error:' || SQLSTATE;
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN s;
END $fn$;
-- Ergebniszeile: Stand|Strafstoss|decided_by
CREATE FUNCTION kx.row(m uuid) RETURNS text LANGUAGE sql VOLATILE AS $fn$
  SELECT coalesce(score_a::text, '-') || ':' || coalesce(score_b::text, '-')
      || '|p=' || coalesce(penalty_score_a::text, '-') || ':' || coalesce(penalty_score_b::text, '-')
      || '|' || coalesce(decided_by, '-') FROM public.matches WHERE id = m $fn$;
-- Zahl der Schuesse, die im berechneten Zustand als zurueckgenommen stehen. compute_match_state liefert „retracted“ nicht aus,
-- deshalb eine Kopie der Funktion, die den ganzen Zustand zurueckgibt.
DO $do$ BEGIN
  EXECUTE regexp_replace(replace(pg_get_functiondef('public.compute_match_state(uuid)'::regprocedure), 'public.compute_match_state', 'kx.full_state'),
    'public\.match_server_state\((.*) -> ''state''\);', '\1 -> ''state'';');
END $do$;
CREATE FUNCTION kx.weg(m uuid) RETURNS bigint LANGUAGE plpgsql AS $fn$
DECLARE v jsonb; n bigint;
BEGIN
  PERFORM harness.claims(harness.p('olli'), false, 'authenticated');
  v := kx.full_state(m);
  PERFORM set_config('role', 'postgres', true);
  SELECT count(*) INTO n FROM public.match_events e
   WHERE e.match_id = m AND e.type = 'SHOOTOUT_KICK' AND (v -> 'retracted') ? e.id::text;
  RETURN n;
END $fn$;
GRANT USAGE ON SCHEMA kx TO anon, authenticated, service_role;
GRANT ALL ON kx.last TO anon, authenticated, service_role;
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
newko() { # frisches K.-o.-Turnier: Halbfinale 1 = FC Nord - DJK Berg
  local seq out
  seq=$(( $(cat "$SEQ_FILE") + 1 )); echo "$seq" > "$SEQ_FILE"
  out="$(q "SELECT ko.ko('$RUN$seq', '$TDATE'::date);")"
  [[ "$out" =~ ^[0-9a-f-]{36}$ ]] || { echo "::error::K.-o.-Turnier nicht angelegt: $out" >&2; exit 1; }
  echo "$out"
}
hf1() { q "SELECT harness.hf('$1', 'A1');"; }
sides() { q "SELECT ko.sides('$1');"; }
row() { q "SELECT kx.row('$1');"; }
entry() { # entry <Spiel> <a> <b> [Zusatz-JSON]; bricht ab, wenn der Eintrag nicht angenommen wird
  local x="${4:-}" out
  [[ -z "$x" ]] && x='{}'
  out="$(q "SELECT ko.res('olli', '$1', 'RESULT_ENTRY', $2, $3, \$J\$$x\$J\$::jsonb);")"
  [[ "$out" == "accepted" ]] || echo "Vorbereitung: Eintrag nicht angenommen ($out)" >&2
}
corr() { # corr <Spiel> <a> <b> [Zusatz-JSON]
  local x="${4:-}"
  [[ -z "$x" ]] && x='{}'
  q "SELECT kx.corr('olli', '$1', $2, $3, \$J\$$x\$J\$::jsonb);"
}
lastid() { q "SELECT id FROM kx.last;"; }
retract() { q "SELECT kx.target('olli', '$1', 'RETRACT', '$2');"; }
reopen() { q "SELECT ko.reopen_live('olli', '$1');"; }
so() { echo "{\"shootout\":{\"A\":$1,\"B\":$2}}"; }
led() { # led <tid> <Spiel>: im Cockpit geleitetes Schiessen, 1:1, dann 3:0 fuer FC Nord
  q "SELECT ko.set_tiebreak('$1', 'shootout');" >/dev/null
  echo "    Verlauf: $(q "SELECT ko.replay('olli', '$2', 'shootout-3-1', harness.team('$1', 'FC Nord'), harness.team('$1', 'DJK Berg'));")"
}
F_NORD="F=FC Nord|mr/-|mr P3=DJK Berg|mr/-|mr"
F_BERG="F=DJK Berg|mr/-|mr P3=FC Nord|mr/-|mr"
REQUIRED="rejected:INVALID_PAYLOAD:SHOOTOUT_REQUIRED"

take() { # take <Person> <tid> <Spiel>: Feldsteuerung uebernehmen (eine Transaktion, damit die Anmeldung gilt), Antwort = Epoche
  q "BEGIN;
     SELECT set_config('kx.epoch', coalesce((SELECT epoch FROM public.field_control WHERE tournament_id = '$2'), 0)::text, true);
     SELECT harness.claims(harness.p('$1'), false, 'authenticated');
     SELECT public.take_field_control('$2', (SELECT field FROM public.matches WHERE id = '$3'), harness.u('device:$1'), NULL,
            current_setting('kx.epoch')::int);
     COMMIT;" >/dev/null
  q "SELECT epoch FROM public.field_control WHERE tournament_id = '$2';"
}
pruefung() { # pruefung <tid> <Spiel> <Zusatz-JSON>: setzt COPY (Antwort auf Ollis Korrektur), CID, END (Abpfiff durch Maria)
  local ep
  q "SELECT ko.live('olli', '$2', 2, 1, true);" >/dev/null
  ep="$(take olli "$1" "$2")"
  take maria "$1" "$2" >/dev/null
  q "SELECT ko.reopen_live('maria', '$2');" >/dev/null
  COPY="$(q "SELECT kx.corr('olli', '$2', 2, 2, \$J\$$3\$J\$::jsonb, ${ep:-0});")"
  CID="$(lastid)"
  END="$(q "SELECT ko.ev('maria', '$2', 'MATCH_END', '{}', harness.u('device:maria'), NULL, ko.nowms() - 10000);")"
}

# ---------------------------------------------------------------------------------------------------------
# Proben
# ---------------------------------------------------------------------------------------------------------
probes() {
  local t m g n c1 c2 before COPY CID END

  t="$(newko)"; m="$(hf1 "$t")"; entry "$m" 2 1 >/dev/null
  check "P-9 @EK-064 K.-o.: Korrektur 2:1 auf 2:2 ohne Strafstossergebnis wird abgelehnt (auch vom alten App-Stand); Stand und Finale bleiben" \
    "$REQUIRED|2:1|p=-:-|regular|$F_NORD" "$(corr "$m" 2 2)|$(row "$m")|$(sides "$t")"
  check "P-9 @EK-064 K.-o.: Strafstossergebnis ohne Sieger (3:3) und zu einem Sieger (2:1) wird abgelehnt" \
    "rejected:INVALID_PAYLOAD|rejected:INVALID_PAYLOAD|2:1|p=-:-|regular" \
    "$(corr "$m" 2 2 "$(so 3 3)")|$(corr "$m" 2 1 "$(so 4 3)")|$(row "$m")"
  n="$(newko)"; g="$(q "SELECT harness.gm('$n', 'FC Nord', 'SV Süd');")"; q "SELECT ko.res('olli', '$g', 'RESULT_ENTRY', 2, 1);" >/dev/null
  check "P-9 @EK-064 Gruppenspiel: Korrektur auf 2:2 mit Strafstossergebnis 4:3 wird abgelehnt, ohne angenommen" \
    "rejected:INVALID_PAYLOAD:SHOOTOUT_NOT_ALLOWED|2:1|accepted|2:2|p=-:-" \
    "$(corr "$g" 2 2 "$(so 4 3)")|$(row "$g" | cut -d'|' -f1)|$(corr "$g" 2 2)|$(row "$g" | cut -d'|' -f1-2)"

  t="$(newko)"; m="$(hf1 "$t")"; entry "$m" 2 1 >/dev/null
  check "P-10 @EK-018 K.-o.: Korrektur 2:1 auf 2:2 mit Strafstossergebnis 4:3 wird angenommen, Zeile nennt Strafstoss" \
    "accepted|2:2|p=4:3|penalty|$F_NORD" "$(corr "$m" 2 2 "$(so 4 3)")|$(row "$m")|$(sides "$t")"
  check "P-12 @TM-052 @EK-065 neues Schiessen 1:3 fuer DJK Berg: Finale und Spiel um Platz 3 folgen dem Strafstoss-Sieger" \
    "accepted|2:2|p=1:3|penalty|$F_BERG" "$(corr "$m" 2 2 "$(so 1 3)")|$(row "$m")|$(sides "$t")"
  t="$(newko)"; m="$(hf1 "$t")"; entry "$m" 2 1 >/dev/null
  check "P-12 @TM-052 Korrektur 2:1 auf 1:1, Schiessen fuer DJK Berg: Finale Heim DJK Berg" \
    "accepted|$F_BERG" "$(corr "$m" 1 1 "$(so 2 4)")|$(sides "$t")"

  t="$(newko)"; m="$(hf1 "$t")"; led "$t" "$m"
  before="$(row "$m")|$(sides "$t")"
  check "P-11 Vorbedingung: im Cockpit geleitetes Schiessen 1:1, 3:0 (FC Nord weiter)" "1:1|p=3:0|penalty|$F_NORD" "$before"
  check "P-11 @SL-075 Gegenbeispiel: ohne Korrektur ist Wiederoeffnen nach dem Strafstossschiessen abgelehnt" \
    "rejected:INVALID_TRANSITION" "$(reopen "$m")"
  check "P-11 @EK-064 K.-o. nach geleitetem Schiessen: Korrektur auf 2:2 ohne Strafstossergebnis wird abgelehnt" \
    "$REQUIRED|$before" "$(corr "$m" 2 2)|$(row "$m")|$(sides "$t")"
  check "P-11 @EK-053 Korrektur auf 2:1: Strafstossergebnis ist geloescht, entschieden in der regulaeren Zeit, FC Nord bleibt weiter" \
    "accepted|2:1|p=-:-|regular|$F_NORD" "$(corr "$m" 2 1)|$(row "$m")|$(sides "$t")"
  c1="$(lastid)"
  check "P-11 @EK-053 die sechs Schuesse stehen als zurueckgenommen" "6" "$(q "SELECT kx.weg('$m');")"
  check "P-11 Ruecknahme der Korrektur stellt das Schiessen wieder her (1:1, 3:0, penalty, Schuesse gelten)" \
    "accepted|$before|0" "$(retract "$m" "$c1")|$(row "$m")|$(sides "$t")|$(q "SELECT kx.weg('$m');")"
  corr "$m" 2 1 >/dev/null
  check "P-11 @SL-075 nach der Korrektur auf 2:1 darf die Turnierleitung wieder oeffnen, ein Strafstossstand bleibt nicht stehen" \
    "accepted|p=-:-|running" "$(reopen "$m")|$(row "$m" | cut -d'|' -f2)|$(q "SELECT match_status FROM public.matches WHERE id = '$m';")"

  t="$(newko)"; m="$(hf1 "$t")"; entry "$m" 1 1 "$(so 4 3)" >/dev/null
  corr "$m" 2 1 >/dev/null; c1="$(lastid)"
  check "K-1 @FU-083 Kette, Schritt 1: Eintrag 1:1 (4:3), Korrektur 2:1 ohne Strafstoss" "2:1|p=-:-|regular" "$(row "$m")"
  check "K-1 @FU-083 Kette, Schritt 2: Korrektur 2:2 mit neuem Schiessen 3:5, Finale folgt DJK Berg" \
    "accepted|2:2|p=3:5|penalty|$F_BERG" "$(corr "$m" 2 2 "$(so 3 5)")|$(row "$m")|$(sides "$t")"
  c2="$(lastid)"
  check "K-1 @FU-083 Ruecknahme der letzten Korrektur: wieder 2:1 ohne Strafstoss, FC Nord" \
    "accepted|2:1|p=-:-|regular|$F_NORD" "$(retract "$m" "$c2")|$(row "$m")|$(sides "$t")"
  check "K-1 @FU-083 Ruecknahme auch der ersten Korrektur: wieder 1:1 mit 4:3" \
    "accepted|1:1|p=4:3|penalty|$F_NORD" "$(retract "$m" "$c1")|$(row "$m")|$(sides "$t")"

  t="$(newko)"; m="$(hf1 "$t")"; entry "$m" 0 0 '{"forfeit":{"absent":"both"}}' >/dev/null
  check "R9 beide nicht angetreten (0:0): Korrektur auf 0:0 bleibt ohne Strafstoss moeglich, auf 1:1 nicht" \
    "accepted|$REQUIRED|0:0|p=-:-" "$(corr "$m" 0 0)|$(corr "$m" 1 1)|$(row "$m" | cut -d'|' -f1-2)"
  t="$(newko)"; m="$(hf1 "$t")"; entry "$m" 2 1 >/dev/null
  check "R9 Gegenbeispiel: ein gespieltes 2:1 auf 0:0 ohne Strafstoss wird abgelehnt" "$REQUIRED|2:1|p=-:-" \
    "$(corr "$m" 0 0)|$(row "$m" | cut -d'|' -f1-2)"

  # P-9b: ohne Netz entstandene Korrektur -> Klaerungsliste (A-35). Eine Eingabe der Leitung geht nur dann zur Klaerung, wenn
  # das Spiel wieder laeuft: Olli leitet, verliert die Steuerung an Maria, Maria oeffnet wieder; Ollis Korrektur (alter Stand)
  # wird geprueft, Maria pfeift ab. „Uebernehmen“ gibt es fuer eine Korrektur nicht: am Server fuehrt kein Weg an der Regel vorbei.
  t="$(newko)"; m="$(hf1 "$t")"; pruefung "$t" "$m" '{}'
  check "P-9b die ohne Netz gemachte Korrektur auf 2:2 geht zur Klaerung, Maria pfeift danach 2:1 ab" \
    "review:CONTROL_LOST|accepted|2:1|p=-:-|regular" "$COPY|$END|$(row "$m")"
  check "P-9b @EK-064 die Korrektur aus der Klaerungsliste laesst sich nicht uebernehmen: keine Kopie, Stand 2:1, Finale bleibt" \
    "rejected:INVALID_PAYLOAD:NOT_ACCEPTABLE|0|2:1|p=-:-|regular|$F_NORD" \
    "$(q "SELECT kx.target('maria', '$m', 'REVIEW_ACCEPT', '$CID');")|$(q "SELECT count(*) FROM public.match_events WHERE match_id = '$m' AND target_event_id = '$CID';")|$(row "$m")|$(sides "$t")"
}

# --- Gegenbeispiele nach dem Einspielen (Review V4) -------------------------------------------------------
hinweis() { q "SELECT ko.hinw('$1', ko.fin('$1', 'final'));"; }
finale_heim() { q "SELECT harness.side(ko.fin('$1', 'final'), 'A');"; }
finale_marke() { q "SELECT CASE WHEN reassigned_at IS NULL THEN 'ohne Marke' ELSE 'neu besetzt' END FROM public.matches WHERE id = ko.fin('$1', 'final');"; }
gruppenzeilen() { # alle Gruppenspiele des Turniers: daraus (und nur daraus) entsteht die Tabelle
  q "SELECT md5(string_agg(concat_ws('|', id, score_a, score_b, coalesce(penalty_score_a, -1), coalesce(penalty_score_b, -1), coalesce(decided_by, '-'), match_status), ';' ORDER BY id))
       FROM public.matches WHERE tournament_id = '$1' AND NOT coalesce(is_final, false);"
}
gegenbeispiele() {
  local t m g h vorher

  t="$(newko)"; m="$(hf1 "$t")"; entry "$m" 1 1 "$(so 3 4)" >/dev/null
  check "V5-1 @EK-068 Vorbedingung: 1:1, 3:4 fuer DJK Berg, Finale nicht angepfiffen und ohne Marke" \
    "1:1|p=3:4|penalty|DJK Berg|mr|ohne Marke" "$(row "$m")|$(finale_heim "$t")|$(finale_marke "$t")"
  check "V5-1 @EK-068 nur das Strafstossergebnis 3:4 auf 4:3: Finale Heim FC Nord, als neu besetzt markiert" \
    "accepted|1:1|p=4:3|penalty|FC Nord|mr|neu besetzt" \
    "$(corr "$m" 1 1 "$(so 4 3)")|$(row "$m")|$(finale_heim "$t")|$(finale_marke "$t")"
  t="$(newko)"; m="$(hf1 "$t")"; entry "$m" 1 1 "$(so 3 4)" >/dev/null
  check "V5-2 @EK-068 Gegenbeispiel 3:4 auf 3:5 (gleicher Sieger): keine Marke, kein Hinweis" \
    "accepted|1:1|p=3:5|penalty|DJK Berg|mr|ohne Marke|" \
    "$(corr "$m" 1 1 "$(so 3 5)")|$(row "$m")|$(finale_heim "$t")|$(finale_marke "$t")|$(hinweis "$t")"
  t="$(newko)"; m="$(hf1 "$t")"; led "$t" "$m"
  check "V5-3 @EK-068 nach geleitetem Schiessen (3:0) nur das Strafstossergebnis auf 2:4: Finale Heim DJK Berg, markiert" \
    "accepted|1:1|p=2:4|penalty|DJK Berg|mr|neu besetzt" \
    "$(corr "$m" 1 1 "$(so 2 4)")|$(row "$m")|$(finale_heim "$t")|$(finale_marke "$t")"

  t="$(newko)"; m="$(hf1 "$t")"; entry "$m" 1 1 "$(so 4 3)" >/dev/null
  h="$(q "SELECT harness.hf('$t', 'B1');")"; entry "$h" 2 0 >/dev/null
  q "SELECT ko.live('olli', ko.fin('$t', 'final'), 0, 0, false);" >/dev/null
  check "V4-2 @TM-156 Vorbedingung: das Finale mit Heimseite FC Nord laeuft" "running|FC Nord|mr" \
    "$(q "SELECT match_status FROM public.matches WHERE id = ko.fin('$t', 'final');")|$(finale_heim "$t")"
  check "V4-2 @TM-156 neuer Strafstoss-Sieger DJK Berg bei laufendem Finale: Korrektur angenommen, Heimseite bleibt FC Nord, Hinweis zum Finale" \
    "accepted|1:1|p=2:4|penalty|FC Nord|mr|started_follow_up:A:DJK Berg/FC Nord" \
    "$(corr "$m" 1 1 "$(so 2 4)")|$(row "$m")|$(finale_heim "$t")|$(hinweis "$t")"

  t="$(newko)"; g="$(q "SELECT harness.gm('$t', 'FC Nord', 'SV Süd');")"; q "SELECT ko.res('olli', '$g', 'RESULT_ENTRY', 2, 1);" >/dev/null
  vorher="$(gruppenzeilen "$t")"
  check "V4-3 @EK-064 Zeile 2: nach der abgelehnten Korrektur (2:2 mit 4:3) ist die Tabelle von Gruppe A unveraendert" \
    "rejected:INVALID_PAYLOAD:SHOOTOUT_NOT_ALLOWED|$vorher" "$(corr "$g" 2 2 "$(so 4 3)")|$(gruppenzeilen "$t")"
}

# --- Altbestand (Review V4-1, B2a): VOR dem Einspielen entstanden. Haelt den Ist-Stand fest (Befund, kein Soll) ----
ALT_ABFRAGE="SELECT string_agg(x.id::text, ',' ORDER BY x.id::text) FROM (
SELECT DISTINCT m.id
  FROM public.matches m
  JOIN public.match_events c ON c.match_id = m.id AND c.type = 'CORRECTION'
       AND c.event_format IS NOT NULL AND c.review_state IS NULL
  JOIN public.match_events k ON k.match_id = m.id AND k.type = 'SHOOTOUT_KICK' AND k.seq < c.seq
 WHERE m.penalty_score_a IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.match_events r
                    WHERE r.match_id = m.id AND r.type = 'RETRACT' AND r.target_event_id = c.id)) x;"
nachtrag() { # Rueckennummer am ersten Tor nachtragen (nach dem Ende erlaubt)
  q "SELECT kx.target('olli', '$1', 'AMEND', (SELECT id FROM public.match_events WHERE match_id = '$1' AND type = 'GOAL' ORDER BY seq LIMIT 1), '{\"playerNumber\":7}'::jsonb);"
}
altbestand_anlegen() { # Korrektur nach geleitetem Schiessen mit dem ALTEN Server: (a) auf 2:2, (b) auf 2:2 bei laufendem Finale, (c) auf 1:2
  AT="$(newko)"; AM="$(hf1 "$AT")"; led "$AT" "$AM"; corr "$AM" 2 2 >/dev/null
  BT="$(newko)"; BM="$(hf1 "$BT")"; led "$BT" "$BM"; corr "$BM" 2 2 >/dev/null
  entry "$(q "SELECT harness.hf('$BT', 'B1');")" 2 0 >/dev/null
  q "SELECT ko.live('olli', ko.fin('$BT', 'final'), 0, 0, false);" >/dev/null
  CT="$(newko)"; CM="$(hf1 "$CT")"; led "$CT" "$CM"; corr "$CM" 1 2 >/dev/null
  AV="$(row "$AM")|$(finale_heim "$AT")"; BV="$(row "$BM")|$(finale_heim "$BT")"; CV="$(row "$CM")|$(finale_heim "$CT")"
}
altbestand_pruefen() { # nach dem Einspielen
  check "V4-1 Altbestand: das Einspielen allein aendert die drei Spiele nicht" \
    "2:2|p=3:0|regular|FC Nord|mr / 2:2|p=3:0|regular|FC Nord|mr / 1:2|p=3:0|regular|DJK Berg|mr" \
    "$(row "$AM")|$(finale_heim "$AT") / $(row "$BM")|$(finale_heim "$BT") / $(row "$CM")|$(finale_heim "$CT")"
  check "B2a Bestandsabfrage der Freigabe-Unterlage findet genau diese drei Spiele" \
    "$(printf '%s\n' "$AM" "$BM" "$CM" | sort | paste -sd, -)" "$(q "$ALT_ABFRAGE")"
  check "V4-1 BEFUND (a) Nachtrag am Altspiel 2:2: Strafstossstand wird leer, der Platz im nicht angepfiffenen Finale wird GELEERT" \
    "accepted|2:2|p=-:-|regular|-|mr" "$(nachtrag "$AM")|$(row "$AM")|$(finale_heim "$AT")"
  check "V4-1 BEFUND (b) dasselbe bei laufendem Finale: Besetzung bleibt, Hinweis zum Finale" \
    "accepted|2:2|p=-:-|regular|FC Nord|mr|started_follow_up:A:-/FC Nord" "$(nachtrag "$BM")|$(row "$BM")|$(finale_heim "$BT")|$(hinweis "$BT")"
  check "V4-1 BEFUND (c) Nachtrag am Altspiel 1:2: nur der alte Strafstossstand wird leer, der Finalplatz folgte schon seit der Korrektur dem Stand (DJK Berg)" \
    "accepted|1:2|p=-:-|regular|DJK Berg|mr" "$(nachtrag "$CM")|$(row "$CM")|$(finale_heim "$CT")"
}

# --- Rechte, Eigenschaften, zweites Einspielen, Rueckweg, Fail-fast --------------------------------------
FUNCS="'match_engine.payload_valid(jsonb,jsonb)','match_engine.apply_correction(jsonb,jsonb,jsonb)','match_engine.apply_retract(jsonb,jsonb,jsonb)','match_engine.apply_effect(jsonb,jsonb,jsonb)','match_engine.cache_columns(jsonb,jsonb)','public.append_match_events(uuid,jsonb,integer,uuid)'"
props() { q "SELECT string_agg(p.oid::regprocedure::text || ' ' || pg_get_userbyid(p.proowner) || ' ' || p.prosecdef || ' ' || coalesce(p.proconfig::text, '-') || ' ' || coalesce(p.proacl::text, '-') || ' ' || p.provolatile::text, E'\n' ORDER BY 1) FROM unnest(ARRAY[$FUNCS]) s JOIN pg_proc p ON p.oid = to_regprocedure(s);" | md5sum_; }
bodies() { q "SELECT string_agg(md5(p.prosrc), ',' ORDER BY p.oid::regprocedure::text) FROM unnest(ARRAY[$FUNCS]) s JOIN pg_proc p ON p.oid = to_regprocedure(s);"; }
data() { q "SELECT ko.all_rows_hash();"; }
md5sum_() { python3 -c 'import hashlib,sys; print(hashlib.md5(sys.stdin.buffer.read()).hexdigest())'; }
apply() { # apply <Datei> -> exit-Code
  local ec=0
  psql_stdin < "$1" >"$WORK_DIR/apply.out" 2>&1 || ec=$?
  echo "$ec"
}

# --- Mutationen (Gegenprobe): genau eine Aenderung an der Migration, ohne den Fail-fast-Block --------------
mutate() { # mutate <Name>
  MUT="$1" python3 -c '
import os, re, sys
s = sys.stdin.read()
s, n = re.subn(r"\nDO \$\$\n.*?\n\$\$;\n", "\n", s, count=1, flags=re.S)
if n != 1: sys.exit("Fail-fast-Block nicht gefunden")
M = {
  "M1": ("LIMIT 1), false))\n              THEN \x27SHOOTOUT_REQUIRED\x27", "LIMIT 1), false))\n              THEN NULL"),
  "M2": ("THEN \x27SHOOTOUT_NOT_ALLOWED\x27\n            WHEN v_knockout AND NOT ((v_event -> \x27payload\x27) ? \x27shootout\x27)\n                 AND (v_event", "THEN NULL\n            WHEN v_knockout AND NOT ((v_event -> \x27payload\x27) ? \x27shootout\x27)\n                 AND (v_event"),
  "M3": ("-> -1 -> \x27afterShootout\x27 = \x27true\x27::jsonb, false);", "-> -1 -> \x27gibtsNicht\x27 = \x27true\x27::jsonb, false);"),
  "M4": ("IF v_target_type = \x27CORRECTION\x27 AND p_state ->> \x27phase\x27 = \x27shootout\x27", "IF false AND p_state ->> \x27phase\x27 = \x27shootout\x27"),
  "M5": ("AND NOT coalesce(p_state -> \x27overrides\x27 -> -1 -> \x27afterShootout\x27 = \x27true\x27::jsonb, false) THEN", "THEN"),
  "M6": ("WHERE x.o ->> \x27kind\x27 <> \x27correction\x27 ORDER BY x.ord DESC LIMIT 1), false))", "WHERE false LIMIT 1), false))"),
  "M7": ("THEN jsonb_build_object(\x27shootout\x27, p_event -> \x27payload\x27 -> \x27shootout\x27) ELSE \x27{}\x27::jsonb END", "THEN \x27{}\x27::jsonb ELSE \x27{}\x27::jsonb END"),
  "M8": ("(payloadValidation.ts).\n      IF v_payload ? \x27shootout\x27\n", "(payloadValidation.ts).\n      IF false\n"),
}
frm, to = M[os.environ["MUT"]]
if s.count(frm) != 1: sys.exit("Gegenprobe: Muster %s nicht genau einmal (%d)" % (os.environ["MUT"], s.count(frm)))
sys.stdout.write(s.replace(frm, to))' < "$TARGET_FILE"
}
expected_red() {
  case "$1" in
    OHNE) echo "P-10 @EK-018" ;;
    M1) echo "P-9 @EK-064 K.-o.: Korrektur 2:1 auf 2:2 ohne" ;;
    M2) echo "P-9 @EK-064 Gruppenspiel" ;;
    M3) echo "P-11 @EK-053" ;;
    M4) echo "P-11 Ruecknahme der Korrektur" ;;
    M5) echo "P-11 @SL-075 nach der Korrektur" ;;
    M6) echo "R9 beide nicht angetreten" ;;
    M7) echo "P-10 @EK-018" ;;
    M8) echo "P-9 @EK-064 K.-o.: Strafstossergebnis ohne Sieger" ;;
  esac
}

# ---------------------------------------------------------------------------------------------------------
prepare
if [[ "$MODE" == "gegenprobe" ]]; then
  RED=0
  VARIANTS=(OHNE M1 M2 M3 M4 M5 M6 M7 M8)
  for v in "${VARIANTS[@]}"; do
    if [[ "$v" != "OHNE" ]]; then
      mutate "$v" > "$WORK_DIR/mutation.sql"
      [[ "$(apply "$WORK_DIR/mutation.sql")" == "0" ]] || { cat "$WORK_DIR/apply.out"; echo "::error::$v nicht eingespielt" >&2; exit 1; }
      for f in ${AFTER[@]+"${AFTER[@]}"}; do psql_stdin < "$f"; done
    fi
    OKS=0; DEVS=0; FAILED=""; RUN="$v"
    probes >"$WORK_DIR/$v.out"
    if grep -qF -- "$(expected_red "$v")" <<<"$FAILED"; then
      RED=$((RED + 1)); echo "ROT wie erwartet  $v ($DEVS Abweichungen): $(expected_red "$v")"
    else
      echo "NICHT ROT         $v: erwartet rot: $(expected_red "$v")"; grep -A2 ABWEICHUNG "$WORK_DIR/$v.out" || true
    fi
  done
  echo "Gegenprobe: $RED von ${#VARIANTS[@]} Varianten wie erwartet rot"
  [[ "$RED" -eq "${#VARIANTS[@]}" ]] && exit 0 || exit 1
fi

altbestand_anlegen
props0="$(props)"; bodies0="$(bodies)"; data0="$(data)"
check "S-1 Einspielen laeuft durch und aendert keine Zeile" "0|$data0" "$(apply "$TARGET_FILE")|$(data)"
bodies1="$(bodies)"
for f in ${AFTER[@]+"${AFTER[@]}"}; do psql_stdin < "$f"; done
check "S-2 Eigentuemer, Rechte, search_path und Eigenschaften der sechs Funktionen unveraendert" "$props0" "$(props)"
check "S-3 md5 aller sechs Funktionen wie im Fail-fast-Block der Migration" \
  "$(grep -oE "^    \('[a-z_.]+\([a-z,]+\)', '[0-9a-f]{32}', '[0-9a-f]{32}'\)" "$TARGET_FILE" | awk -F"'" '{print $6}' | sort | paste -sd, -)" \
  "$(tr ',' '\n' <<<"$bodies1" | sort | paste -sd, -)"
check "S-4 zweites Einspielen laeuft durch, gleiche Funktionen" "0|$bodies1" "$(apply "$TARGET_FILE")|$(bodies)"
altbestand_pruefen
probes
gegenbeispiele
data1="$(data)"
check "S-5 Rueckweg: laeuft durch, die sechs Funktionen sind woertlich die der Vorgaenger, keine Zeile geaendert" \
  "0|$bodies0|$data1" "$(apply "$ROLLBACK_FILE")|$(bodies)|$(data)"
check "S-6 erneutes Einspielen nach dem Rueckweg" "0|$bodies1" "$(apply "$TARGET_FILE")|$(bodies)"
apply "$ROLLBACK_FILE" >/dev/null
q "DO \$do\$ BEGIN EXECUTE replace(pg_get_functiondef('match_engine.cache_columns(jsonb,jsonb)'::regprocedure), 'BEGIN', E'BEGIN\n  -- fremde Fassung\n'); END \$do\$;" >/dev/null
bodiesF="$(bodies)"
check "F-1 Fail-fast: eine fremde Fassung einer Funktion bricht das Einspielen ab, nichts wird geaendert" \
  "abgebrochen|$bodiesF" \
  "$([[ "$(apply "$TARGET_FILE")" != "0" ]] && grep -q 'unbekannte Fassung' "$WORK_DIR/apply.out" && echo abgebrochen || cat "$WORK_DIR/apply.out")|$(bodies)"

echo
echo "Ergebnis: $OKS OK, $DEVS Abweichungen"
[[ "$DEVS" -eq 0 ]]
