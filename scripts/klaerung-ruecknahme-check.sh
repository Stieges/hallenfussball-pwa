#!/usr/bin/env bash
#
# klaerung-ruecknahme-check.sh — Container-Beweis fuer supabase/migrations/20261227_001_klaerung_ruecknahme_ende.sql
# (hf-gi8h): Nach einer Uebernahme zaehlt Zurueckgenommenes nicht, das alte Spielende blockiert nicht (@FU-147 bis @FU-151).
# Muster und Harness: scripts/klaerungsliste-check.sh (Wegwerf-Container supabase/postgres, Baseline + alle Migrationen).
# Testwerte aus dem Gherkin (Fundament F1b): Tom = altes Geraet (Helfer), Olli uebernimmt (Turnierleitung), Maria Co-Admin.
# Jeder Fall laeuft auf einem eigenen Spiel und Feld; alle Eintraege ueber append_match_events, die Uebernahme ueber
# take_field_control. Geraetezeiten (`at`) relativ zum Uebernahme-Zeitpunkt.
#
#   bash scripts/klaerung-ruecknahme-check.sh                       Pruefung (F, K, G, S, W, X)
#   bash scripts/klaerung-ruecknahme-check.sh --without-migration   Gegenprobe: ohne die Migration muss K ROT sein
#   bash scripts/klaerung-ruecknahme-check.sh --gegenprobe          Gegenprobe: jede Mutation muss eine Pruefung ROT machen
#
# Aendert NICHTS an der Produktionsdatenbank und nichts am lokalen Supabase-Stack -- eigener Wegwerf-Container (trap).
#
set -euo pipefail

MODE="normal"
case "${1:-}" in
  "") ;;
  --without-migration) MODE="without-migration" ;;
  --gegenprobe) MODE="gegenprobe" ;;
  *) echo "::error::Unbekannte Option: $1 (erlaubt: --without-migration, --gegenprobe)" >&2; exit 2 ;;
esac

POSTGRES_IMAGE="supabase/postgres:17.6.1.063" # wie klaerungsliste-check.sh
DOCKER_PLATFORM="${DOCKER_PLATFORM:-}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="$REPO_ROOT/supabase/migrations"
BASELINE_FILE="$MIGRATIONS_DIR/00000000000000_baseline_live_schema.sql"
TARGET_NAME="20261227_001_klaerung_ruecknahme_ende.sql"
TARGET_FILE="$MIGRATIONS_DIR/$TARGET_NAME"
ROLLBACK_FILE="$REPO_ROOT/supabase/rollbacks/20261227_001_klaerung_ruecknahme_ende_rollback.sql"
CONTAINER_PREFIX="klaerung-ruecknahme-check-$$"
CURRENT_CONTAINER=""

source "$REPO_ROOT/scripts/lib/migrations-since-baseline.sh"
bash "$REPO_ROOT/scripts/lib/docker-abbild.sh" "$POSTGRES_IMAGE" || exit 1
NEWER_RAW="$(migrations_newer_than_baseline "$MIGRATIONS_DIR" "$BASELINE_FILE")" || exit 1
BEFORE=(); AFTER=(); SEEN_TARGET=0
while IFS= read -r line; do
  [[ -z "$line" ]] && continue
  if [[ "$(basename "$line")" == "$TARGET_NAME" ]]; then SEEN_TARGET=1
  elif [[ "$SEEN_TARGET" -eq 0 ]]; then BEFORE+=("$line")
  else AFTER+=("$line"); fi
done <<< "$NEWER_RAW"
[[ "$SEEN_TARGET" -eq 1 ]] || { echo "::error::$TARGET_NAME nicht in der Liste 'neuer als Baseline'." >&2; exit 1; }

cleanup() { [[ -n "$CURRENT_CONTAINER" ]] && docker rm -f "$CURRENT_CONTAINER" >/dev/null 2>&1 || true; }
trap cleanup EXIT

start_container() {
  CURRENT_CONTAINER="$CONTAINER_PREFIX-$1"
  docker run -d ${DOCKER_PLATFORM:+--platform "$DOCKER_PLATFORM"} --name "$CURRENT_CONTAINER" -e POSTGRES_PASSWORD=postgres -p 5432 "$POSTGRES_IMAGE" >/dev/null
  local ready=0
  for _ in $(seq 1 120); do
    if [[ "$(docker logs "$CURRENT_CONTAINER" 2>&1 | grep -c "database system is ready to accept connections" || true)" -ge 2 ]]; then
      ready=1
      break
    fi
    sleep 1
  done
  if [[ "$ready" -ne 1 ]]; then
    echo "::error::Container wurde nach 120s nicht bereit." >&2
    docker logs "$CURRENT_CONTAINER" 2>&1 | tail -30 >&2
    exit 1
  fi
  for _ in $(seq 1 30); do
    docker exec "$CURRENT_CONTAINER" pg_isready -U postgres >/dev/null 2>&1 && break
    sleep 1
  done
}
stop_container() { docker rm -f "$CURRENT_CONTAINER" >/dev/null 2>&1 || true; CURRENT_CONTAINER=""; }

psql_stdin() {
  docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q
}
psql_value() {
  docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CURRENT_CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q -tA
}
q() { psql_value <<<"$1" 2>&1 || true; }
schema_public() { docker exec "$CURRENT_CONTAINER" pg_dump -U postgres --schema-only --schema=public postgres | grep -vE '^\\(un)?restrict '; }
schema_dump() { docker exec "$CURRENT_CONTAINER" pg_dump -U postgres --schema-only --schema=public --schema=match_engine postgres | grep -vE '^\\(un)?restrict '; }
counts() { python3 "$REPO_ROOT/scripts/db_catalog_counts.py" /dev/stdin <<<"$1"; }
count_of() { python3 -c "import json,sys; print(json.load(sys.stdin)['$2'])" <<<"$1"; }
transitions_state() { q "SELECT string_agg(from_status || '/' || event_type || '/' || actor || '/' || to_status, ',' ORDER BY from_status, event_type) FROM public.match_transitions;"; }

# Zaehler je Kategorie (bash 3.2: keine assoziativen Arrays).
CATS=(F K G S W X)
DEVS=(0 0 0 0 0 0)
OKS=(0 0 0 0 0 0)
GAPS=0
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
    DEVS[i]=$((DEVS[i] + 1)); echo "ABWEICHUNG  [$1] $2"; echo "    erwartet: $3"; echo "    erhalten: ${4:0:600}"
  fi
}
# Bekannter Befund (nicht Teil dieses Auftrags): haelt das heutige Verhalten fest, wie it.fails in Vitest. Weicht es ab,
# ist das eine Abweichung -- dann ist der Befund behoben und die Zeile wird zu einer normalen Pruefung.
befund() { # befund <Name> <heutiges Verhalten> <erhalten>
  if [[ "$2" == "$3" ]]; then GAPS=$((GAPS + 1)); echo "BEFUND      [G] $1 (heute: $2)"; else check G "$1 -- Befund nicht mehr wie beschrieben" "$2" "$3"; fi
}
total_dev() { local s=0 d; for d in "${DEVS[@]}"; do s=$((s + d)); done; echo "$s"; }
reset_counts() { DEVS=(0 0 0 0 0 0); OKS=(0 0 0 0 0 0); GAPS=0; }

uuid_for() {
  local h
  h="$(printf '%s' "klaerung-ruecknahme-check:$1" | shasum -a 256 | cut -c1-32)"
  echo "${h:0:8}-${h:8:4}-4${h:13:3}-8${h:17:3}-${h:20:12}"
}
U_OLLI="$(uuid_for user:olli)"; U_MARIA="$(uuid_for user:maria)"; U_TOM="$(uuid_for user:tom)"; U_CLARA="$(uuid_for user:clara)"
D_OLLI="$(uuid_for device:olli)"; D_MARIA="$(uuid_for device:maria)"; D_TOM="$(uuid_for device:tom)"; D_TOM2="$(uuid_for device:tom-tablet)"
T_CUP="$(uuid_for tournament:live-cup)"
TN="$(uuid_for team:fc-nord)"; TS="$(uuid_for team:sv-sued)"
E() { uuid_for "event:$1"; }
FIELDS=47

EVS=""
ev() { # ev <Typ> <ID> [Zusatz-JSON]
  local extra="${3:-}" one
  [[ -z "$extra" ]] && extra='{}'
  one="$(jq -cn --arg type "$1" --arg id "$2" --argjson extra "$extra" \
    '{id: $id, type: $type, at: 1000, section: 1, clockMs: 0, teamId: null, targetId: null, payload: {}} + $extra')"
  EVS="$EVS$one"$'\n'
}
ANON_UIDS=" "
is_anon() { [[ "$ANON_UIDS" == *" $1 "* ]] && echo true || echo false; }
sqlnull() { [[ -z "$1" ]] && echo "NULL" || echo "'$1'"; }
OUT=""
send() { # send <Nutzer> <Geraet|leer> <Spiel>
  local events
  events="$(jq -cs '.' <<<"$EVS")"
  EVS=""
  OUT="$(q "SELECT harness.call('$1'::uuid, $(is_anon "$1"), '$3'::uuid, \$J\$$events\$J\$::jsonb, $(sqlnull "$2")::uuid);")"
}
results() { jq -r '[.results[]? | .status + (if .code then ":" + .code else "" end) + (if .detail.reason then ":" + .detail.reason else "" end)] | join(",")' <<<"$1" 2>/dev/null || echo "keine-json:$1"; }
now_ms() { q "SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint;"; }
row() { q "SELECT coalesce(score_a::text, '-') || ':' || coalesce(score_b::text, '-') || '|' || coalesce(match_status, '-') FROM public.matches WHERE id = '$1';"; }
score() { row "$1" | cut -d'|' -f1; }
status_of() { row "$1" | cut -d'|' -f2; }
take() { q "SELECT harness.take('$1'::uuid, $(is_anon "$1"), '$T_CUP'::uuid, $2, '$3'::uuid, $4);"; }
taken_ms() { q "SELECT floor(extract(epoch FROM claimed_at) * 1000)::bigint FROM public.field_control_log WHERE tournament_id = '$T_CUP' AND field = $1 AND epoch = $2;"; }
# Grund eines Klaerungseintrags bzw. Hinweises: kind:why (bei „nach Uebernahme“ kind:after).
info() { q "SELECT coalesce((SELECT r.kind || ':' || coalesce(r.detail ->> 'why', r.detail ->> 'timing', r.reason) FROM public.match_reviews r WHERE r.event_id = '$1'), '-');"; }
infos() { local out="" n; for n in "$@"; do out="$out${out:+,}$(info "$(E "$n")")"; done; echo "$out"; }
open_reviews() { q "SELECT count(*) FROM public.match_reviews r WHERE r.match_id = '$1' AND r.kind = 'review' AND NOT EXISTS (SELECT 1 FROM public.match_events d WHERE d.target_event_id = r.event_id AND d.type IN ('REVIEW_ACCEPT', 'REVIEW_DISCARD') AND d.review_state IS NULL);"; }
pstate() { q "SELECT public.compute_match_state('$1'::uuid) -> '$2';"; }
cms() { q "SELECT harness.cms('$U_OLLI'::uuid, '$1'::uuid);"; }

setup_helpers() {
  psql_stdin <<'SQL'
CREATE SCHEMA harness;
GRANT USAGE ON SCHEMA harness TO anon, authenticated, service_role;
CREATE FUNCTION harness.claims(p_user uuid, p_anon boolean, p_role text) RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  PERFORM set_config('request.jwt.claims', CASE WHEN p_user IS NULL THEN '' ELSE
    json_build_object('sub', p_user, 'role', p_role, 'is_anonymous', coalesce(p_anon, false))::text END, true);
  PERFORM set_config('role', p_role, true);
END;
$fn$;
CREATE FUNCTION harness.call(p_user uuid, p_anon boolean, p_match uuid, p_events jsonb, p_device uuid) RETURNS jsonb
LANGUAGE plpgsql AS $fn$
DECLARE v jsonb;
BEGIN
  PERFORM harness.claims(p_user, p_anon, 'authenticated');
  BEGIN
    v := public.append_match_events(p_match, p_events, 1, p_device);
  EXCEPTION WHEN OTHERS THEN
    v := jsonb_build_object('exception', SQLSTATE, 'message', SQLERRM);
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN v;
END;
$fn$;
CREATE FUNCTION harness.take(p_user uuid, p_anon boolean, p_tournament uuid, p_field integer, p_device uuid, p_epoch integer)
RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE v jsonb;
BEGIN
  PERFORM harness.claims(p_user, p_anon, 'authenticated');
  BEGIN
    v := public.take_field_control(p_tournament, p_field, p_device, NULL, p_epoch);
  EXCEPTION WHEN OTHERS THEN
    v := jsonb_build_object('status', 'exception:' || SQLSTATE);
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN coalesce(v ->> 'status', '-') || coalesce(':' || (v ->> 'code'), '');
END;
$fn$;
CREATE FUNCTION harness.as_json(p_user uuid, p_anon boolean, p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE v jsonb;
BEGIN
  PERFORM harness.claims(p_user, p_anon, 'authenticated');
  BEGIN
    EXECUTE p_sql INTO v;
  EXCEPTION WHEN OTHERS THEN
    v := jsonb_build_object('exception', SQLSTATE, 'message', SQLERRM);
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN v;
END;
$fn$;
CREATE FUNCTION harness.list(p_user uuid, p_anon boolean) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE v jsonb;
BEGIN
  PERFORM harness.claims(p_user, p_anon, 'authenticated');
  BEGIN
    v := public.list_match_reviews((SELECT id FROM public.tournaments WHERE title = 'Live-Cup'));
  EXCEPTION WHEN OTHERS THEN
    v := jsonb_build_object('exception', SQLSTATE);
  END;
  PERFORM set_config('role', 'postgres', true);
  RETURN v;
END;
$fn$;
-- compute_match_state als Nutzer: Status|effektiver Stand
CREATE FUNCTION harness.cms(p_user uuid, p_match uuid) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE v jsonb; m public.matches%ROWTYPE;
BEGIN
  SELECT * INTO m FROM public.matches WHERE id = p_match;
  PERFORM harness.claims(p_user, false, 'authenticated');
  v := public.compute_match_state(p_match);
  PERFORM set_config('role', 'postgres', true);
  RETURN (v ->> 'status') || '|' || coalesce(v -> 'effectiveScores' ->> m.team_a_id::text, '-') || ':'
         || coalesce(v -> 'effectiveScores' ->> m.team_b_id::text, '-');
END;
$fn$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA harness TO anon, authenticated, service_role;
SQL
}

# Daten (VOR der Ziel-Migration, damit der Lauf ohne Migration dieselben Daten hat). Je Fall ein Spiel auf eigenem Feld.
setup_data() {
  psql_stdin <<SQL
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, 'x', now(),
       '{"provider":"email","providers":["email"]}', '{}', now(), now()
FROM (VALUES ('$U_OLLI'::uuid, 'olli@kr.test'), ('$U_MARIA'::uuid, 'maria@kr.test'), ('$U_TOM'::uuid, 'tom@kr.test'),
             ('$U_CLARA'::uuid, 'clara@kr.test')) AS u(id, email);
INSERT INTO public.profiles (id, display_name, email)
VALUES ('$U_OLLI', 'Olli', 'olli@kr.test'), ('$U_MARIA', 'Maria', 'maria@kr.test'), ('$U_TOM', 'Tom', 'tom@kr.test')
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name, email = EXCLUDED.email;
INSERT INTO public.tournaments (id, owner_id, title, date, number_of_teams, group_phase_duration, final_round_duration, config, finals_config)
VALUES ('$T_CUP', '$U_OLLI', 'Live-Cup', current_date + 1, 2, 10, 10, '{"gamePeriods": 2}'::jsonb,
        '{"tiebreakerByRound": {"final": "shootout"}}'::jsonb);
INSERT INTO public.tournament_collaborators (tournament_id, user_id, role, accepted_at, label) VALUES
  ('$T_CUP', '$U_MARIA', 'co-admin', now(), 'Maria'), ('$T_CUP', '$U_TOM', 'collaborator', now(), 'Tom'),
  ('$T_CUP', '$U_CLARA', 'collaborator', now(), 'Clara');
INSERT INTO public.teams (id, tournament_id, name) VALUES ('$TN', '$T_CUP', 'FC Nord'), ('$TS', '$T_CUP', 'SV Süd');
SQL
  local i sql=""
  for i in $(seq 1 $FIELDS); do
    sql="$sql INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, scheduled_start, group_letter)
      VALUES ('$(uuid_for "match:$i")', '$T_CUP', $i, $i, '$TN', '$TS', $i, '14:00', 'A');"
  done
  psql_stdin <<<"$sql"
  q "UPDATE public.matches SET score_a = NULL, score_b = NULL WHERE tournament_id = '$T_CUP';" >/dev/null
}

# ---------------------------------------------------------------------------------------------------------
# Bausteine je Fall
# ---------------------------------------------------------------------------------------------------------
CASE=0; C=""; F=0; TAKEN=0; OLD_U=""; OLD_D=""
neu() { # neu [semifinal|final] [alter-Nutzer] [altes-Geraet] -- naechstes Spiel, das alte Geraet pfeift an (Epoche 1)
  CASE=$((CASE + 1)); F=$CASE; C="$(uuid_for "match:$CASE")"
  OLD_U="${2:-$U_TOM}"; OLD_D="${3:-$D_TOM}"
  if [[ -n "${1:-}" ]]; then
    q "UPDATE public.matches SET phase = '$1', is_final = true, final_type = $([[ "$1" == final ]] && echo "'final'" || echo "'semifinal'"), group_letter = NULL WHERE id = '$C';" >/dev/null
  fi
  ev MATCH_START "$(E "c$CASE-start")" "$(jq -cn --argjson at $(( $(now_ms) - 600000 )) '{at: $at, clockMs: null, controlEpoch: 0}')"
  send "$OLD_U" "$OLD_D" "$C"
  [[ "$(results "$OUT")" == "accepted" ]] || check K "Aufbau Fall $CASE: Anpfiff" "accepted" "$(results "$OUT")"
  # Die Epoche des alten Geraets begann im Gherkin Minuten vor der Uebernahme (nur Wegwerf-Container).
  q "UPDATE public.field_control_log SET claimed_at = claimed_at - interval '15 minutes' WHERE tournament_id = '$T_CUP' AND field = $F AND epoch = 1;" >/dev/null
  TAKEN=0
}
uebernehmen() { # Olli uebernimmt das Feld (Epoche 2)
  local r
  r="$(take "$U_OLLI" "$F" "$D_OLLI" 1)"
  [[ "$r" == "taken" ]] || check K "Aufbau Fall $CASE: Uebernahme" "taken" "$r"
  TAKEN="$(taken_ms "$F" 2)"
}
AT=0
rel() { AT=$(( (TAKEN == 0 ? $(now_ms) : TAKEN) + $1 )); } # Geraetezeit relativ zur Uebernahme (vor ihr: relativ zu jetzt)
# Eintraege: <Name> <Zeit relativ (ms)> [...]; Epoche aus EP (altes Geraet: 1, neue Leitung: 2).
EP=1
tor() { rel "$3"; ev "${4:-GOAL}" "$(E "$1")" "$(jq -cn --arg t "$2" --argjson at "$AT" --argjson ep "$EP" --argjson ms "${5:-60000}" '{at: $at, clockMs: $ms, teamId: $t, controlEpoch: $ep}')"; }
karte() { # karte <Name> <Typ> <Team> <Zeit> [Angaben-JSON]
  local p="${5:-}"
  [[ -n "$p" ]] || p='{}'
  rel "$4"; ev "$2" "$(E "$1")" "$(jq -cn --arg t "$3" --argjson at "$AT" --argjson ep "$EP" --argjson p "$p" '{at: $at, clockMs: 60000, teamId: $t, controlEpoch: $ep, payload: $p}')"
}
zurueck() { rel "$3"; ev RETRACT "$(E "$1")" "$(jq -cn --arg t "$(E "$2")" --argjson at "$AT" --argjson ep "$EP" '{at: $at, clockMs: null, targetId: $t, controlEpoch: $ep}')"; }
nummer() { rel "$4"; ev AMEND "$(E "$1")" "$(jq -cn --arg t "$(E "$2")" --argjson n "$3" --argjson at "$AT" --argjson ep "$EP" '{at: $at, clockMs: null, section: null, targetId: $t, controlEpoch: $ep, payload: {playerNumber: $n}}')"; }
loeschen_nummer() { rel "$3"; ev AMEND "$(E "$1")" "$(jq -cn --arg t "$(E "$2")" --argjson at "$AT" --argjson ep "$EP" '{at: $at, clockMs: null, section: null, targetId: $t, controlEpoch: $ep, payload: {clear: ["playerNumber"]}}')"; }
abschnitt() { rel "$3"; ev "$2" "$1" "$(jq -cn --argjson at "$AT" --argjson ep "$EP" --argjson ms "${4:-300000}" --argjson s "${5:-1}" '{at: $at, section: $s, clockMs: $ms, controlEpoch: $ep}')"; }
alt() { EP=1; send "$OLD_U" "$OLD_D" "$C"; }          # das alte Geraet sendet (offline gesammelt)
olli() { send "$U_OLLI" "$D_OLLI" "$C"; }
# Zustand aus den GESPEICHERTEN Zeilen (wie compute_match_state: actor leitung, seq), mit `details` und `retracted`,
# die die Projektion von compute_match_state nicht ausgibt.
fstate() { q "SELECT public.match_reduce(
  (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id::text, 'type', e.type, 'actor', 'leitung',
            'at', floor(extract(epoch FROM coalesce(e.client_time, e.recorded_at)) * 1000)::bigint,
            'section', e.section, 'clockMs', e.clock_ms, 'teamId', e.team_id::text,
            'targetId', e.target_event_id::text, 'payload', e.payload) ORDER BY e.seq), '[]'::jsonb)
     FROM public.match_events e WHERE e.match_id = '$C' AND e.event_format IS NOT NULL AND e.review_state IS NULL),
  (SELECT jsonb_build_object('matchId', m.id::text, 'teamAId', m.team_a_id::text, 'teamBId', m.team_b_id::text) FROM public.matches m WHERE m.id = '$C'),
  (SELECT jsonb_agg(jsonb_build_object('from', from_status, 'type', event_type, 'actor', actor, 'to', to_status)) FROM public.match_transitions),
  'log') -> 'state' -> '$1';"; }
details() { fstate details | jq -r --arg id "$(E "$1")" '.[$id].playerNumber // "-"'; }
zurueckgenommen() { fstate retracted | jq -r --arg id "$(E "$1")" 'if index($id) then "weg" else "da" end'; }
sstatus() { q "SELECT public.compute_match_state('$C'::uuid) ->> 'status';"; }
gezaehlt() { q "SELECT count(*) FROM public.match_events WHERE id = '$(E "$1")' AND review_state IS NULL;"; }

# ---------------------------------------------------------------------------------------------------------
# Proben (Auftrag Abschnitt 5; Erwartungen aus dem Gherkin und der Tabelle, nie aus dem Code)
# ---------------------------------------------------------------------------------------------------------
run_probes() {
  local a b c d g before t2 s id one two sid

  CASE=0
  # 1 @FU-147 Zeile 1
  neu; uebernehmen
  tor c1-tor "$TN" -120000; zurueck c1-weg c1-tor -119000; alt
  check K "@FU-147 Tor + Ruecknahme, Olli traegt nichts ein: beide zaehlen, 0:0, nichts offen" "accepted,accepted|0:0|0" "$(results "$OUT")|$(score "$C")|$(open_reviews "$C")"

  # 2 @FU-147 Zeile 2
  neu; uebernehmen
  tor c2-tor "$TN" -120000; zurueck c2-weg c2-tor -119000; tor c2-eigen "$TS" -119000 OWN_GOAL; alt
  check K "@FU-147 Tor Heim + Ruecknahme + Eigentor Gast: 1:0, nichts offen" "accepted,accepted,accepted|1:0|0" "$(results "$OUT")|$(score "$C")|$(open_reviews "$C")"
  s="$(results "$OUT")"
  tor c2-tor "$TN" -120000; zurueck c2-weg c2-tor -119000; alt
  check G "Wiederholung einer angenommenen Ruecknahme: duplicate, Stand gleich" "duplicate,duplicate|1:0" "$(results "$OUT")|$(score "$C")"

  # 3 zwei Aufrufe statt einem
  neu; uebernehmen
  tor c3-tor "$TN" -120000; alt; a="$(results "$OUT")"
  zurueck c3-weg c3-tor -119000; alt; b="$(results "$OUT")"
  tor c3-eigen "$TS" -119000 OWN_GOAL; alt
  check K "@FU-147 dasselbe in drei Aufrufen: gleiches Ergebnis (1:0, nichts offen)" "accepted|accepted|accepted|1:0|0" "$a|$b|$(results "$OUT")|$(score "$C")|$(open_reviews "$C")"

  # 4 @FU-148 Tor schon am Server
  neu
  tor c4-tor "$TN" -300000; alt; a="$(score "$C")"
  uebernehmen
  zurueck c4-weg c4-tor -60000; alt
  check K "@FU-148 Tor war schon sichtbar, Ruecknahme von vor der Uebernahme kommt nach: zaehlt nicht mehr, Hinweis, 0:0" \
    "1:0|accepted|0:0|notice:before|0" "$a|$(results "$OUT")|$(score "$C")|$(infos c4-weg)|$(open_reviews "$C")"

  # 5 @FU-151 Olli traegt dasselbe Tor ein
  neu; uebernehmen
  EP=2; tor c5-olli "$TN" 1000; olli; EP=1
  tor c5-tor "$TN" -120000; zurueck c5-weg c5-tor -119000; tor c5-eigen "$TS" -119000 OWN_GOAL; alt
  check K "@FU-151 Olli trug dasselbe Tor ein: alle drei von Tom in der Klaerung, 1:0" \
    "review,review,review|1:0|review:DUPLICATE,review:STATUS_EVENT,review:PAIR_IN_REVIEW" \
    "$(results "$OUT" | sed 's/:CONTROL_LOST//g')|$(score "$C")|$(infos c5-tor c5-weg c5-eigen)"
  # 5b ein ANDERES Eigentor, Geraetezeit mehr als 5 s nach der wartenden Ruecknahme (gleiche Spielzeit) zaehlt
  tor c5-eigen2 "$TS" -113999 OWN_GOAL; alt
  check G "@FU-151 Gegenfall: ein anderes Eigentor, Geraetezeit mehr als 5 s nach der wartenden Ruecknahme (gleiche Spielzeit), zaehlt: 2:0" \
    "accepted|2:0" "$(results "$OUT")|$(score "$C")"
  tor c5-eigen3 "$TS" -114000 OWN_GOAL; alt
  check K "@FU-151 genau 5 s nach der wartenden Ruecknahme: gehoert zum Paar (Klaerung), 2:0" \
    "review:CONTROL_LOST|2:0" "$(results "$OUT")|$(score "$C")"

  # 6 @FU-148/@FU-151 Olli aendert nur die Rueckennummer, Tom hat in ein Eigentor geaendert
  neu
  tor c6-tor "$TN" -300000; alt
  uebernehmen
  EP=2; nummer c6-olli-nr c6-tor 7 1000; olli; EP=1
  zurueck c6-weg c6-tor -60000; tor c6-eigen "$TS" -60000 OWN_GOAL; alt
  check K "@FU-148 @FU-151 Olli aenderte die Nummer des Tores, Tom macht daraus ein Eigentor: beides zur Klaerung, 1:0" \
    "review,review|1:0|review:STATUS_EVENT,review:PAIR_IN_REVIEW" \
    "$(results "$OUT" | sed 's/:CONTROL_LOST//g')|$(score "$C")|$(infos c6-weg c6-eigen)"

  # 7 @FU-149
  neu; uebernehmen
  tor c7-tor "$TN" -120000; nummer c7-nr c7-tor 9 -119000; alt
  check K "@FU-149 die vor der Uebernahme eingetragene Rueckennummer 9 kommt mit, nichts offen" "accepted,accepted|1:0|9|0" \
    "$(results "$OUT")|$(score "$C")|$(details c7-tor)|$(open_reviews "$C")"

  # 8 Nummer von vor der Uebernahme, Olli hat dieselbe Angabe geaendert
  neu
  tor c8-tor "$TN" -300000; alt
  uebernehmen
  EP=2; nummer c8-olli-nr c8-tor 7 1000; olli; EP=1
  nummer c8-nr c8-tor 9 -60000; alt
  check K "Olli hat dieselbe Angabe geaendert: Toms Nummer zur Klaerung, Nummer bleibt 7" "review:CONTROL_LOST|7|review:STATUS_EVENT" \
    "$(results "$OUT")|$(details c8-tor)|$(infos c8-nr)"

  # 9 Olli nimmt ein ANDERES Tor zurueck
  neu
  tor c9-tor1 "$TN" -300000; tor c9-tor2 "$TN" -290000; alt
  uebernehmen
  EP=2; zurueck c9-olli c9-tor2 1000; olli; EP=1
  zurueck c9-weg c9-tor1 -60000; alt
  check K "Olli nimmt ein anderes Tor zurueck: Toms Ruecknahme zaehlt trotzdem (kein DUPLICATE), 0:0" "accepted|0:0|0" \
    "$(results "$OUT")|$(score "$C")|$(open_reviews "$C")"

  # 10 Olli nimmt DASSELBE Tor zurueck
  neu
  tor c10-tor "$TN" -300000; alt
  uebernehmen
  EP=2; zurueck c10-olli c10-tor 1000; olli; EP=1
  zurueck c10-weg c10-tor -60000; alt
  check K "Olli hat dasselbe Tor zurueckgenommen: Toms Ruecknahme zur Klaerung, Ollis Stand 0:0" "review:CONTROL_LOST|0:0|review:STATUS_EVENT" \
    "$(results "$OUT")|$(score "$C")|$(infos c10-weg)"

  # 11 Olli korrigiert den Stand (Direkteintrag im Spielplan beendet das Spiel)
  neu
  tor c11-tor "$TN" -300000; alt
  uebernehmen
  rel 1000
  ev RESULT_ENTRY "$(E c11-ende)" "$(jq -cn --arg a "$TN" --arg b "$TS" --arg based "$(E c11-tor)" --argjson at "$AT" \
    '{at: $at, clockMs: null, section: null, payload: {scores: {($a): 3, ($b): 1}, basedOn: $based}}')"; olli
  zurueck c11-weg c11-tor -60000; alt
  check K "Olli hat den Stand eingetragen (3:1): Toms Ruecknahme zur Klaerung, Ollis Stand bleibt" "review:CONTROL_LOST|3:1|finished" \
    "$(results "$OUT")|$(row "$C")"

  # 12/13 fremder Eintrag (andere Person bzw. anderes Geraet; Urheber nur im Wegwerf-Container umgeschrieben)
  neu
  tor c12-tor "$TN" -300000; alt
  q "SET session_replication_role = replica; UPDATE public.match_event_authors SET user_id = '$U_CLARA' WHERE event_id = '$(E c12-tor)'; SET session_replication_role = origin;" >/dev/null
  uebernehmen
  zurueck c12-weg c12-tor -60000; alt
  check K "Tom nimmt den Eintrag einer anderen Person zurueck: Klaerung, 1:0" "review:CONTROL_LOST|1:0|review:STATUS_EVENT" "$(results "$OUT")|$(score "$C")|$(infos c12-weg)"
  neu
  tor c13-tor "$TN" -300000; alt
  q "SET session_replication_role = replica; UPDATE public.match_event_authors SET device_id = '$D_TOM2' WHERE event_id = '$(E c13-tor)'; SET session_replication_role = origin;" >/dev/null
  uebernehmen
  zurueck c13-weg c13-tor -60000; alt
  check K "Tom nimmt den Eintrag eines anderen Geraets zurueck: Klaerung, 1:0" "review:CONTROL_LOST|1:0|review:STATUS_EVENT" "$(results "$OUT")|$(score "$C")|$(infos c13-weg)"

  # 14 Zeiten: nach / genau zum / vor dem eigenen Steuerbeginn
  neu
  tor c14-tor1 "$TN" -300000; tor c14-tor2 "$TN" -290000; tor c14-tor3 "$TN" -280000; alt
  uebernehmen
  t2="$(q "SELECT floor(extract(epoch FROM claimed_at) * 1000)::bigint FROM public.field_control_log WHERE tournament_id = '$T_CUP' AND field = $F AND epoch = 1;")"
  zurueck c14-nach c14-tor1 5000; zurueck c14-genau c14-tor2 0; zurueck c14-vor c14-tor3 $((t2 - TAKEN - 60000)); alt
  check G "Ruecknahme nach der Uebernahme / genau zum Zeitpunkt / vor Toms Steuerbeginn: Klaerung, 3:0" \
    "review:after,review:after,review:IMPLAUSIBLE_TIME|3:0" "$(infos c14-nach c14-genau c14-vor)|$(score "$C")"

  # 15 GOAL gegen GOAL desselben Teams
  neu; uebernehmen
  EP=2; tor c15-olli "$TN" 1000; olli; EP=1
  tor c15-tor "$TN" -120000; alt
  check G "GOAL gegen GOAL desselben Teams bleibt DUPLICATE, 1:0" "review:DUPLICATE|1:0" "$(infos c15-tor)|$(score "$C")"

  # 16 Gelb, Zeitstrafe, Foul, Wechsel je mit Ruecknahme
  neu; uebernehmen
  karte c16-gelb YELLOW_CARD "$TS" -120000 '{"playerNumber": 4}'; zurueck c16-gelb-weg c16-gelb -119000
  karte c16-strafe TIME_PENALTY "$TS" -118000 '{"playerNumber": 4, "durationSeconds": 120}'; zurueck c16-strafe-weg c16-strafe -117000
  karte c16-foul FOUL "$TS" -116000; zurueck c16-foul-weg c16-foul -115000
  karte c16-wechsel SUBSTITUTION "$TS" -114000 '{"playerNumber": 4}'; zurueck c16-wechsel-weg c16-wechsel -113000
  alt
  check K "Gelb, Zeitstrafe, Foul, Wechsel je mit Ruecknahme: alles angenommen und weg, nichts offen" \
    "accepted,accepted,accepted,accepted,accepted,accepted,accepted,accepted|0|4" \
    "$(results "$OUT")|$(open_reviews "$C")|$(fstate retracted | jq length)"

  # 17 Gegentor zurueckgenommen: Zeitstrafen rechnet nur die App (R18); der Server fuehrt das Tor als zurueckgenommen,
  # die Strafe bleibt -- damit laeuft sie weiter wie vorher.
  neu
  karte c17-strafe TIME_PENALTY "$TS" -300000 '{"playerNumber": 4, "durationSeconds": 120}'; alt
  uebernehmen
  tor c17-tor "$TN" -120000 GOAL 90000; alt
  zurueck c17-weg c17-tor -119000; alt
  check K "Gegentor vor der Uebernahme zurueckgenommen: Tor weg, Zeitstrafe bleibt, 0:0" "accepted|weg|da|0:0" \
    "$(results "$OUT")|$(zurueckgenommen c17-tor)|$(zurueckgenommen c17-strafe)|$(score "$C")"

  # 18 Tor + Ruecknahme + Wiederherstellen
  neu; uebernehmen
  tor c18-tor "$TN" -120000; zurueck c18-weg c18-tor -119000; tor c18-wieder "$TN" -118000; alt
  check K "Tor + Ruecknahme + Wiederherstellen: genau 1 Tor, nichts offen" "accepted,accepted,accepted|1:0|0" "$(results "$OUT")|$(score "$C")|$(open_reviews "$C")"

  # 19 zweite Uebernahme (Tom -> Olli -> Maria): massgeblich ist die erste nach Toms Steuerung
  neu
  tor c19-tor1 "$TN" -300000; tor c19-tor2 "$TN" -290000; alt
  uebernehmen
  q "UPDATE public.field_control_log SET claimed_at = claimed_at - interval '2 minutes' WHERE tournament_id = '$T_CUP' AND field = $F AND epoch = 2;" >/dev/null
  t2="$(taken_ms "$F" 2)"
  a="$(take "$U_MARIA" "$F" "$D_MARIA" 2)"
  TAKEN="$t2"
  zurueck c19-vor c19-tor1 -60000; zurueck c19-zwischen c19-tor2 30000; alt
  check K "zweite Uebernahme: vor der ersten -> zaehlt, zwischen erster und zweiter -> nach der Uebernahme" \
    "taken|notice:before,review:after|1:0" "$a|$(infos c19-vor c19-zwischen)|$(score "$C")"

  # 20 @FU-151 Tor am Server, Aenderung in Eigentor kommt in der Abschnittspause an
  neu
  tor c20-tor "$TN" -300000; alt
  uebernehmen
  EP=2; abschnitt "$(E c20-hz)" SECTION_END 1000; olli; EP=1
  a="$(sstatus)"
  zurueck c20-weg c20-tor -60000; tor c20-eigen "$TS" -60000 OWN_GOAL; alt
  check K "@FU-151 Aenderung in ein Eigentor kommt in der Abschnittspause an: beides in der Klaerung, 1:0" \
    "section_break|review:STATUS_EVENT,review:PAIR_IN_REVIEW|1:0" "$a|$(infos c20-weg c20-eigen)|$(score "$C")"

  # 21 @FU-148 Ruecknahme eines Tores in der Abschnittspause
  neu
  tor c21-tor "$TN" -300000; alt
  uebernehmen
  EP=2; abschnitt "$(E c21-hz)" SECTION_END 1000; olli; EP=1
  zurueck c21-weg c21-tor -60000; alt
  check K "@FU-148 Ruecknahme eines Tores kommt erst in der Halbzeitpause an: Klaerung, Stand bleibt 1:0" "review:STATUS_EVENT|1:0" "$(infos c21-weg)|$(score "$C")"

  # 22 Karte, Zeitstrafe, Foul mit Ruecknahme in der Abschnittspause; Ziele schon am Server
  neu
  karte c22-gelb YELLOW_CARD "$TS" -300000 '{"playerNumber": 4}'; karte c22-strafe TIME_PENALTY "$TS" -299000 '{"playerNumber": 4, "durationSeconds": 120}'; karte c22-foul FOUL "$TS" -298000; alt
  uebernehmen
  EP=2; abschnitt "$(E c22-hz)" SECTION_END 1000; olli; EP=1
  zurueck c22-g c22-gelb -60000; zurueck c22-s c22-strafe -59000; zurueck c22-f c22-foul -58000; alt
  check K "Karte, Zeitstrafe, Foul: Ruecknahme in der Abschnittspause zaehlt" "accepted,accepted,accepted|0" "$(results "$OUT")|$(open_reviews "$C")"

  # 23 Tor aus der regulaeren Zeit, Ruecknahme und Eigentor kommen in der Verlaengerung an
  neu semifinal
  tor c23-heim "$TN" -300000; tor c23-gast "$TS" -290000; alt
  uebernehmen
  EP=2; abschnitt "$(E c23-h1)" SECTION_END 1000; olli
  abschnitt "$(E c23-s2)" SECTION_START 2000 300000 2; olli
  abschnitt "$(E c23-end)" MATCH_END 3000 600000 2; olli
  abschnitt "$(E c23-ot)" SECTION_START 4000 600000 3; olli; EP=1
  a="$(q "SELECT (public.compute_match_state('$C'::uuid) ->> 'status') || '/' || (public.compute_match_state('$C'::uuid) ->> 'phase');")"
  zurueck c23-weg c23-heim -60000; tor c23-eigen "$TS" -60000 OWN_GOAL; alt
  check K "Verlaengerung: die Rechenfunktion lehnt die Ruecknahme ab -> Ruecknahme und Eigentor in der Klaerung, 1:1" \
    "running/overtime|review,review|review:before,review:PAIR_IN_REVIEW|1:1" \
    "$a|$(results "$OUT" | sed 's/:CONTROL_LOST//g')|$(infos c23-weg c23-eigen)|$(score "$C")"

  # 24 Strafstossschiessen: Ruecknahme eines Tores
  neu final
  tor c24-heim "$TN" -300000; tor c24-gast "$TS" -290000; alt
  uebernehmen
  EP=2; abschnitt "$(E c24-h1)" SECTION_END 1000; olli
  abschnitt "$(E c24-s2)" SECTION_START 2000 300000 2; olli
  abschnitt "$(E c24-end)" MATCH_END 3000 600000 2; olli; EP=1
  a="$(sstatus)"
  zurueck c24-weg c24-heim -60000; alt
  check K "Strafstossschiessen: Ruecknahme eines Tores in die Klaerung, 1:1" "shootout|review:STATUS_EVENT|1:1" "$a|$(infos c24-weg)|$(score "$C")"

  # 25 Eigentor am Server, zurueckgenommen und stattdessen Tor, Ankunft in der Abschnittspause
  neu
  tor c25-eigen "$TS" -300000 OWN_GOAL; alt
  uebernehmen
  EP=2; abschnitt "$(E c25-hz)" SECTION_END 1000; olli; EP=1
  zurueck c25-weg c25-eigen -60000; tor c25-tor "$TN" -60000; alt
  check K "Eigentor am Server, Tom nimmt es zurueck und traegt ein Tor ein, Abschnittspause: beides in der Klaerung, 1:0" \
    "review,review|1:0|2" "$(results "$OUT" | sed 's/:CONTROL_LOST//g')|$(score "$C")|$(open_reviews "$C")"

  # 26 (D) Tor am Server, Tom aendert es in ein Eigentor, Olli traegt ein weiteres Eigentor desselben Teams ein
  neu
  tor c26-tor "$TN" -300000; alt
  uebernehmen
  EP=2; tor c26-olli "$TS" 1000 OWN_GOAL; olli; EP=1
  zurueck c26-weg c26-tor -60000; tor c26-eigen "$TS" -60000 OWN_GOAL; alt
  check K "@FU-151 weiteres Eigentor von Olli: beide Eigentore zaehlen, 2:0, nichts offen" "accepted,accepted|2:0|0" \
    "$(results "$OUT")|$(score "$C")|$(open_reviews "$C")"

  # 27 (D) Tor NICHT am Server, Olli erfasst dasselbe Eigentor ueber „Nachtragen“
  neu; uebernehmen
  EP=2; tor c27-olli "$TS" 1000 OWN_GOAL; olli; EP=1
  tor c27-tor "$TN" -120000; zurueck c27-weg c27-tor -119000; tor c27-eigen "$TS" -119000 OWN_GOAL; alt
  check K "Olli hat das Eigentor nachgetragen: Toms Eigentor DUPLICATE, 1:0" "accepted,accepted,review:CONTROL_LOST|1:0|review:DUPLICATE" \
    "$(results "$OUT")|$(score "$C")|$(infos c27-eigen)"

  # 28 Spiel beendet, altes Geraet ist `leitung`: Ruecknahme einer Karte
  neu "" "$U_MARIA" "$D_MARIA"
  karte c28-gelb YELLOW_CARD "$TS" -300000 '{"playerNumber": 4}'; alt
  uebernehmen
  EP=2; abschnitt "$(E c28-ende)" MATCH_END 1000 600000; olli; EP=1
  zurueck c28-weg c28-gelb -60000; alt
  befund "Auftrag §5 „Spiel beendet, altes Geraet ist leitung, Ruecknahme einer Karte -> Klaerung“: die fruehe Rueckgabe fuer die Turnierleitung laesst sie durch" \
    "accepted|finished|-" "$(results "$OUT")|$(status_of "$C")|$(infos c28-weg)"
  # 28b dasselbe als Helfer: Klaerung
  neu
  karte c29-gelb YELLOW_CARD "$TS" -300000 '{"playerNumber": 4}'; alt
  uebernehmen
  EP=2; abschnitt "$(E c29-ende)" MATCH_END 1000 600000; olli; EP=1
  zurueck c29-weg c29-gelb -60000; alt
  check G "@FU-130 Spiel beendet, Helfer: Ruecknahme einer Karte in die Klaerung" "finished|review:CONTROL_LOST|review:STATUS_EVENT" \
    "$(status_of "$C")|$(results "$OUT")|$(infos c29-weg)"

  # 30 @FU-150 Ende vom alten Geraet zuerst, dann das Ende der neuen Leitung mit DERSELBEN Kennung (Spiel und Halbzeit)
  for s in MATCH_END SECTION_END; do
    neu; uebernehmen
    id="$(E "c$CASE-autoende")"
    abschnitt "$id" "$s" 30000; alt; a="$(results "$OUT")"
    EP=2; abschnitt "$id" "$s" 30000; olli; EP=1
    check K "@FU-150 $s: Toms Ende zur Klaerung, dann Ollis mit derselben Kennung -> accepted" \
      "review:CONTROL_LOST|accepted|$([[ $s == MATCH_END ]] && echo finished || echo section_break)" "$a|$(results "$OUT")|$(sstatus)"
    sid="$(q "SELECT event_id FROM public.match_reviews WHERE match_id = '$C' AND kind = 'review';")"
    check K "@FU-150 $s: Toms Meldung steht offen zum Verwerfen (abgeleitete Kennung, urspruengliche als sentId)" "1|$id|true" \
      "$(open_reviews "$C")|$(q "SELECT detail ->> 'sentId' FROM public.match_reviews WHERE event_id = '$sid';")|$([[ "$sid" != "$id" ]] && echo true || echo false)"
    abschnitt "$id" "$s" 30000; alt
    check G "@FU-150 $s: Toms Wiederholung, nachdem Ollis Ende gilt: duplicate" "duplicate" "$(results "$OUT")"
    ev REVIEW_DISCARD "$(E "c$CASE-verwerfen")" "$(jq -cn --arg t "$sid" '{clockMs: null, section: null, targetId: $t}')"; olli
    check G "@FU-150 $s: Verwerfen geht" "accepted|0" "$(results "$OUT")|$(open_reviews "$C")"

    # Ollis Ende zuerst
    neu; uebernehmen
    id="$(E "c$CASE-autoende")"
    EP=2; abschnitt "$id" "$s" 30000; olli; EP=1
    abschnitt "$id" "$s" 30000; alt
    check G "@FU-150 $s: Ollis Ende zuerst -> Toms Ende duplicate, nichts offen" "duplicate|0" "$(results "$OUT")|$(open_reviews "$C")"

    # zweimal, verwerfen, nochmal
    neu; uebernehmen
    id="$(E "c$CASE-autoende")"
    abschnitt "$id" "$s" 30000; alt; a="$(results "$OUT")"
    abschnitt "$id" "$s" 30000; alt; b="$(results "$OUT")"
    one="$(q "SELECT count(*) FROM public.match_reviews WHERE match_id = '$C';")"
    sid="$(q "SELECT event_id FROM public.match_reviews WHERE match_id = '$C' LIMIT 1;")"
    ev REVIEW_DISCARD "$(E "c$CASE-verwerfen")" "$(jq -cn --arg t "$sid" '{clockMs: null, section: null, targetId: $t}')"; olli; c="$(results "$OUT")"
    abschnitt "$id" "$s" 30000; alt
    check G "@FU-150 $s: Toms Ende zweimal = eine Zeile, verwerfen, danach wieder review" "review:CONTROL_LOST|review:CONTROL_LOST|1|accepted|review:CONTROL_LOST|1" \
      "$a|$b|$one|$c|$(results "$OUT")|$(q "SELECT count(*) FROM public.match_reviews WHERE match_id = '$C';")"
  done

  # 31 100er-Grenze erreicht, dann Wiederholung des Endes
  neu; uebernehmen
  id="$(E "c$CASE-autoende")"
  abschnitt "$id" MATCH_END 30000; alt
  q "INSERT INTO public.match_events (id, match_id, type, team_id, timestamp_seconds, payload, score_home, score_away, event_format, client_time, clock_ms, section, review_state)
     SELECT md5('fuell-' || g)::uuid, '$C', 'GOAL', '$TN', 60, '{}'::jsonb, 0, 0, 1, now(), 60000, 1, 'pending' FROM generate_series(1, 99) g;
     INSERT INTO public.match_reviews (event_id, tournament_id, match_id, field, kind, reason, user_id, device_id)
     SELECT md5('fuell-' || g)::uuid, '$T_CUP', '$C', $F, 'review', 'CONTROL_LOST', '$U_TOM', '$D_TOM' FROM generate_series(1, 99) g;" >/dev/null
  abschnitt "$id" MATCH_END 30000; alt
  check G "100er-Grenze erreicht: die Wiederholung des Endes bleibt review" "review:CONTROL_LOST" "$(results "$OUT")"

  # 32 entzogenes Helferrecht: Ende zur Klaerung, dann Ollis Ende
  neu; uebernehmen
  id="$(E "c$CASE-autoende")"
  q "SET session_replication_role = replica; UPDATE public.tournament_collaborators SET declined_at = now() + interval '1 hour' WHERE tournament_id = '$T_CUP' AND user_id = '$U_TOM'; SET session_replication_role = origin;" >/dev/null
  abschnitt "$id" MATCH_END -1000; alt; a="$(results "$OUT")"
  EP=2; abschnitt "$id" MATCH_END 2000; olli; EP=1
  check K "@FU-150 entzogenes Helferrecht: Toms Ende zur Klaerung, Ollis Ende angenommen" "review:RIGHTS_REVOKED|accepted|finished" \
    "$a|$(results "$OUT")|$(status_of "$C")"
  q "SET session_replication_role = replica; UPDATE public.tournament_collaborators SET declined_at = NULL WHERE tournament_id = '$T_CUP' AND user_id = '$U_TOM'; SET session_replication_role = origin;" >/dev/null

  # 33 @FU-056 Nummer am beendeten Spiel nach der Uebernahme nachtragen
  neu
  tor c$((CASE))-tor "$TN" -300000; alt; g="c$CASE-tor"
  uebernehmen
  EP=2; abschnitt "$(E "c$CASE-ende")" MATCH_END 1000 600000; olli; EP=1
  nummer "c$CASE-nr" "$g" 9 5000; alt
  check K "@FU-056 Nummer am beendeten Spiel nach der Uebernahme nachtragen: angenommen, Stand gleich" "accepted|9|1:0|finished" \
    "$(results "$OUT")|$(details "$g")|$(row "$C")"
  nummer "c$CASE-nr2" "$g" 7 6000; alt
  check G "belegte Nummer am beendeten Spiel ueberschreiben (Helfer): abgelehnt" "rejected:FORBIDDEN_ACTOR|9" "$(results "$OUT")|$(details "$g")"

  # 34 dasselbe, Olli hatte die Nummer seit der Uebernahme geloescht
  neu
  g="c$CASE-tor"
  tor "$g" "$TN" -300000; nummer "c$CASE-alt-nr" "$g" 5 -299000; alt
  uebernehmen
  EP=2; loeschen_nummer "c$CASE-weg" "$g" 1000; olli
  abschnitt "$(E "c$CASE-ende")" MATCH_END 2000 600000; olli; EP=1
  nummer "c$CASE-nr" "$g" 9 5000; alt
  check K "@FU-056 Olli hatte die Nummer seit der Uebernahme geloescht: Klaerung, Nummer bleibt leer" "review:CONTROL_LOST|-" "$(results "$OUT")|$(details "$g")"

  # 35 @FU-030 gleichzeitiger Anpfiff bleibt Ablehnung
  CASE=$((CASE + 1)); C="$(uuid_for "match:$CASE")"
  ev MATCH_START "$(E "c$CASE-tom")" "$(jq -cn --argjson at "$(now_ms)" '{at: $at, clockMs: null, controlEpoch: 0}')"; send "$U_TOM" "$D_TOM" "$C"
  ev MATCH_START "$(E "c$CASE-clara")" "$(jq -cn --argjson at "$(now_ms)" '{at: $at, clockMs: null, controlEpoch: 0}')"; send "$U_CLARA" "" "$C"
  check G "@FU-030 gleichzeitiger Anpfiff bleibt Ablehnung" "rejected:NOT_CONTROLLER:OTHER_DEVICE" "$(results "$OUT" | sed 's/:OTHER_DEVICE.*/:OTHER_DEVICE/')"
  [[ "$CASE" -le "$FIELDS" ]] || check K "Aufbau: genug Spiele" "<=$FIELDS" "$CASE"
}

# C-EIGENTOR-SERVER-LEHNT-NUR-RUECKNAHME-AB (REVIEW-PR771 V2): zwei Geraete machen aus demselben Tor je ein Eigentor, bevor sie
# voneinander wissen. Nur beobachten und festhalten (nicht Teil dieses Auftrags).
befund_eigentor() {
  # ohne Uebernahme: Tom steuert, die Turnierleitung (Maria, ohne Steuer) traegt nichts am laufenden Spiel ein -> Weg nur am
  # beendeten Spiel; am laufenden Spiel lehnt der Server das zweite Geraet ab (NOT_CONTROLLER).
  neu
  tor b1-tor "$TN" -300000; alt
  zurueck b1-weg-tom b1-tor -60000; tor b1-eigen-tom "$TS" -60000 OWN_GOAL; alt
  zurueck b1-weg-olli b1-tor -59000; tor b1-eigen-olli "$TS" -59000 OWN_GOAL; send "$U_OLLI" "$D_OLLI" "$C"
  echo "EIGENTOR ohne Uebernahme, laufendes Spiel: zweites Geraet -> $(results "$OUT"), Stand $(score "$C")"
  # beendetes Spiel: Turnierleitung an zwei Geraeten (keine Feldsteuerung)
  neu
  tor b2-tor "$TN" -300000; abschnitt "$(E b2-ende)" MATCH_END -200000 600000; alt
  zurueck b2-weg-m b2-tor -60000; tor b2-eigen-m "$TS" -60000 OWN_GOAL; send "$U_MARIA" "$D_MARIA" "$C"; echo "EIGENTOR beendet, erstes Geraet: $(results "$OUT")"
  zurueck b2-weg-olli b2-tor -59000; tor b2-eigen-olli "$TS" -59000 OWN_GOAL; send "$U_OLLI" "$D_OLLI" "$C"
  echo "EIGENTOR ohne Uebernahme, beendetes Spiel: zweites Geraet -> $(results "$OUT"), Stand $(score "$C")"
  # mit Uebernahme: Olli macht nach der Uebernahme aus Toms sichtbarem Tor ein Eigentor, Toms Eigentor von vorher kommt nach
  neu
  tor b3-tor "$TN" -300000; alt
  uebernehmen
  EP=2; zurueck b3-weg-olli b3-tor 1000; tor b3-eigen-olli "$TS" 1000 OWN_GOAL; olli; EP=1
  zurueck b3-weg-tom b3-tor -60000; tor b3-eigen-tom "$TS" -60000 OWN_GOAL; alt
  echo "EIGENTOR mit Uebernahme (Olli zuerst): Toms Stapel -> $(results "$OUT") ($(infos b3-weg-tom b3-eigen-tom)), Stand $(score "$C")"
  # mit Uebernahme, Toms Tor noch nicht am Server: Olli traegt Tor ein und macht daraus ein Eigentor
  neu; uebernehmen
  EP=2; tor b4-tor-olli "$TN" 1000; olli; zurueck b4-weg-olli b4-tor-olli 2000; tor b4-eigen-olli "$TS" 2000 OWN_GOAL; olli; EP=1
  tor b4-tor "$TN" -120000; zurueck b4-weg b4-tor -119000; tor b4-eigen "$TS" -119000 OWN_GOAL; alt
  echo "EIGENTOR mit Uebernahme, Tor nicht am Server: Toms Stapel -> $(results "$OUT") ($(infos b4-tor b4-weg b4-eigen)), Stand $(score "$C")"
  # umgekehrte Ankunft (REVIEW-PR771 V2): Toms Stapel (vor der Uebernahme) kommt zuerst an, Olli ist ohne Netz, hat noch
  # das Tor vor Augen und macht daraus selbst ein Eigentor.
  neu
  tor b5-tor "$TN" -300000; alt
  uebernehmen
  zurueck b5-weg-tom b5-tor -60000; tor b5-eigen-tom "$TS" -60000 OWN_GOAL; alt
  echo "EIGENTOR mit Uebernahme (Tom zuerst): Toms Stapel -> $(results "$OUT"), Stand $(score "$C")"
  EP=2; zurueck b5-weg-olli b5-tor 1000; tor b5-eigen-olli "$TS" 1000 OWN_GOAL; olli; EP=1
  echo "EIGENTOR mit Uebernahme (Tom zuerst): Ollis Stapel -> $(results "$OUT"), Stand $(score "$C")"
}

fn_md5() { q "SELECT string_agg(p.proname || '=' || md5(p.prosrc), ',' ORDER BY p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'match_engine' AND p.proname IN ('review_route', 'review_store');"; }
fn_rights() { q "SELECT string_agg(p.proname || ':' || has_function_privilege('anon', p.oid, 'EXECUTE') || ':' || has_function_privilege('authenticated', p.oid, 'EXECUTE') || ':' || coalesce(array_to_string(p.proconfig, ';'), '-') || ':' || p.prosecdef || ':' || p.provolatile::text, ',' ORDER BY p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'match_engine' AND p.proname IN ('review_route', 'review_store');"; }
data_state() { q "SELECT (SELECT count(*) FROM public.match_events) || '|' || (SELECT count(*) FROM public.match_reviews) || '|' || (SELECT md5(string_agg(id || ':' || coalesce(score_a::text, '-') || ':' || coalesce(score_b::text, '-') || ':' || coalesce(match_status, '-'), ',' ORDER BY id)) FROM public.matches);"; }
summary() {
  local i
  echo
  for i in "${!CATS[@]}"; do echo "Kategorie ${CATS[$i]}: ${OKS[$i]} OK, ${DEVS[$i]} Abweichung(en)"; done
  echo "Bekannte Befunde: $GAPS"
}
setup_before() {
  local f
  echo "Baseline + ${#BEFORE[@]} Migration(en) vor $TARGET_NAME einspielen..." >&2
  psql_stdin < "$BASELINE_FILE"
  for f in "${BEFORE[@]}"; do psql_stdin < "$f"; done
  setup_helpers
  setup_data
}

if [[ "$MODE" == "gegenprobe" ]]; then
  MUTATIONS=(M1 M2 M3 M4 M5 M6 M7 M8 M9 M10 M11 M12 M13 M14)
  if [[ -n "${GEGENPROBE_NUR:-}" ]]; then read -r -a MUTATIONS <<<"$GEGENPROBE_NUR"; fi
  RED_TOTAL=0
  for mut in "${MUTATIONS[@]}"; do
    start_container "$mut"
    setup_before
    MUT_KEY="$mut" python3 -c '
import os, sys
s = sys.stdin.read()
B = "  IF v_type IN (\x27RETRACT\x27, \x27AMEND\x27) THEN\n"
M = {
  # M1 Zweig B entfernt (Ruecknahme und Aenderung wieder immer Klaerung)
  "M1": [(B, "  IF false THEN\n")],
  # M2 Urheber-Bedingung des Ziels entfernt
  "M2": [("                           AND ga.user_id = p_uid AND ga.device_id = p_device_id\n", "")],
  # M3 „jemand anderes hat geaendert“ entfernt (nur Zweig B)
  "M3": [("            AND NOT EXISTS (SELECT 1 FROM public.match_events x LEFT JOIN", "            AND NOT EXISTS (SELECT 1 WHERE false AND EXISTS (SELECT 1 FROM public.match_events x LEFT JOIN"),
         ("                                    AND (b.user_id IS DISTINCT FROM p_uid OR b.device_id IS DISTINCT FROM p_device_id))) THEN", "                                    AND (b.user_id IS DISTINCT FROM p_uid OR b.device_id IS DISTINCT FROM p_device_id)))) THEN")],
  # M4 Doppelung wieder auch fuer RETRACT
  "M4": [("  IF v_type = ANY (c_record_types)\n     AND NOT (v_type", "  IF v_type = ANY (c_record_types || \x27RETRACT\x27::text)\n     AND NOT (v_type")],
  # M5 Zweig C entfernt
  "M5": [("  IF v_type = \x27OWN_GOAL\x27 AND EXISTS (\n", "  IF false AND EXISTS (\n")],
  # M6 Zeitvergleich in C entfernt
  "M6": [("          AND abs(p_device_at - floor(extract(epoch FROM r.client_time) * 1000)::bigint) <= 5000) THEN", "          ) THEN")],
  # M7 Zweig A ohne Aenderungs-Bedingung
  "M7": [("                        AND (b.user_id IS DISTINCT FROM p_uid OR b.device_id IS DISTINCT FROM p_device_id)) THEN\n    RETURN NULL;", "                        AND false) THEN\n    RETURN NULL;")],
  # M8 Zweig A entfernt
  "M8": [("  IF v_type = \x27AMEND\x27 AND p_status = \x27finished\x27 AND v_taken IS NOT NULL\n", "  IF false\n")],
  # M9 abgeleitete Kennung entfernt
  "M9": [("    v_id := md5(\x27a35-ende:\x27", "    v_id := (p_event ->> \x27id\x27)::uuid; PERFORM md5(\x27a35-ende:\x27")],
  # M10 Wiederholungs-Erkennung entfernt
  "M10": [("    IF EXISTS (SELECT 1 FROM public.match_reviews r WHERE r.event_id = v_id AND r.kind = \x27review\x27) THEN", "    IF false THEN")],
  # M11 Ausnahme Ruecknahme eines Tores in der Abschnittspause entfernt
  "M11": [("                           AND (v_type <> \x27RETRACT\x27 OR g.type NOT IN (\x27GOAL\x27, \x27OWN_GOAL\x27) OR p_status IN (\x27running\x27, \x27paused\x27)))", ")")],
  # M12 dieselbe Ausnahme nur fuer GOAL
  "M12": [("g.type NOT IN (\x27GOAL\x27, \x27OWN_GOAL\x27)", "g.type NOT IN (\x27GOAL\x27)")],
  # M13 Zweig D entfernt
  "M13": [("     AND NOT (v_type = \x27OWN_GOAL\x27 AND EXISTS (", "     AND NOT (false AND EXISTS (")],
  # M14 g.recorded_at < v_taken in D entfernt
  "M14": [("          AND g.recorded_at < v_taken\n", "")],
}
for frm, to in M[os.environ["MUT_KEY"]]:
    if s.count(frm) != 1:
        sys.exit("Gegenprobe: Muster in %s nicht genau einmal (%d): %r" % (os.environ["MUT_KEY"], s.count(frm), frm[:60]))
    s = s.replace(frm, to)
sys.stdout.write(s)' < "$TARGET_FILE" | psql_stdin
    reset_counts
    echo "--- GEGENPROBE $mut ---"
    log="$(mktemp "${TMPDIR:-/tmp}/kr-gegenprobe.XXXXXX")"
    run_probes > "$log" 2>&1 || true
    grep -E '^(ABWEICHUNG|    )' "$log" | head -30 || true
    n="$(grep -c '^ABWEICHUNG' "$log" || true)"
    rm -f "$log"
    if [[ "$n" -gt 0 ]]; then
      echo "GEGENPROBE $mut: rot ($n Abweichung(en)) -- wie verlangt"; RED_TOTAL=$((RED_TOTAL + 1))
    else
      echo "::error::GEGENPROBE $mut blieb gruen (zahnlos)"
    fi
    docker rm -f "$CURRENT_CONTAINER" >/dev/null 2>&1 || true; CURRENT_CONTAINER=""
  done
  echo
  echo "Gegenprobe: $RED_TOTAL von ${#MUTATIONS[@]} Mutationen rot."
  [[ "$RED_TOTAL" -eq "${#MUTATIONS[@]}" ]]
  exit $?
fi

start_container "$MODE"

if [[ "$MODE" == "without-migration" ]]; then
  setup_before
  run_probes
  befund_eigentor
  summary
  if [[ "${DEVS[$(cat_index K)]}" -gt 0 ]]; then
    echo "Ohne Migration: K rot -- Gegenprobe wie verlangt."; exit 0
  fi
  echo "::error::Ohne Migration nicht wie verlangt."; exit 1
fi

setup_before
MD5_OLD="$(fn_md5)"; RIGHTS_OLD="$(fn_rights)"; DUMP_BEFORE="$(schema_dump)"; DATA_BEFORE="$(data_state)"

# --- F: Fail-fast ------------------------------------------------------------------------------------------
for fn in review_route review_store; do
  set +e
  F_OUT="$( { echo "BEGIN;"; echo "DO \$x\$ DECLARE d text; BEGIN SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'match_engine' AND p.proname = '$fn'; EXECUTE replace(d, E'BEGIN\n', E'BEGIN\n  -- fremd\n'); END \$x\$;"; sed -e '/^BEGIN;$/d' -e '/^COMMIT;$/d' "$TARGET_FILE"; } | psql_stdin 2>&1)"
  F_EXIT=$?
  set -e
  check F "fremde Fassung von $fn: Migration bricht ab, nichts geaendert" "3|ja|gleich" \
    "$F_EXIT|$(grep -q 'Voraussetzungen fehlen' <<<"$F_OUT" && echo ja || echo "nein: $F_OUT")|$([[ "$(fn_md5)" == "$MD5_OLD" ]] && echo gleich || echo verschieden)"
done

echo "Migration einspielen..." >&2
psql_stdin < "$TARGET_FILE"
check S "Bestand: beim Einspielen aendert sich keine Zeile" "$DATA_BEFORE" "$(data_state)"
check S "Rechte, search_path, Volatilitaet der zwei Funktionen wie vorher" "$RIGHTS_OLD" "$(fn_rights)"
check S "kein EXECUTE fuer anon/authenticated" "review_route:false:false,review_store:false:false" \
  "$(q "SELECT string_agg(p.proname || ':' || has_function_privilege('anon', p.oid, 'EXECUTE') || ':' || has_function_privilege('authenticated', p.oid, 'EXECUTE'), ',' ORDER BY p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'match_engine' AND p.proname IN ('review_route', 'review_store');")"
check S "genau die zwei Funktionskoerper sind neu" "verschieden|verschieden" \
  "$(paste -d' ' <(tr ',' '\n' <<<"$MD5_OLD") <(fn_md5 | tr ',' '\n') | awk '{print ($1 == $2) ? "gleich" : "verschieden"}' | paste -sd'|' -)"
MD5_NEW="$(fn_md5)"; DUMP_AFTER="$(schema_dump)"
echo "Pruefsummen alt: $MD5_OLD"
echo "Pruefsummen neu: $MD5_NEW"

run_probes
befund_eigentor

PRIV="$( { echo "GRANT ci_schema_reader TO postgres; SET ROLE ci_schema_reader;"; cat "$REPO_ROOT/scripts/db_privilege_assertions.sql"; } | psql_value 2>&1)" || PRIV="nicht ausfuehrbar: $PRIV"
for a in klaerung-ruecknahme-ende klaerungsliste-helpers-no-client-execute klaerungsliste-append-routes-reviews; do
  check S "Rechte-Assertion $a |t" "$a|t" "$(grep -E "^$a\|" <<<"$PRIV" || true)"
done

# --- W: idempotent -----------------------------------------------------------------------------------------
DATA_W="$(data_state)"
set +e; psql_stdin < "$TARGET_FILE" >/dev/null 2>&1; W_EXIT=$?; set -e
check W "zweites Einspielen: Exit 0, Daten und Schema unveraendert" "0|gleich|identisch" \
  "$W_EXIT|$([[ "$(data_state)" == "$DATA_W" ]] && echo gleich || echo verschieden)|$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"

# --- X: Rueckweg mit vorhandenen neuen Daten ----------------------------------------------------------------
NEUE_DATEN="$(q "SELECT (SELECT count(*) FROM public.match_reviews WHERE detail ? 'sentId') > 0 AND (SELECT count(*) FROM public.match_reviews r JOIN public.match_events e ON e.id = r.event_id WHERE r.kind = 'notice' AND e.type = 'RETRACT') > 0;")"
set +e; X_OUT="$(psql_stdin < "$ROLLBACK_FILE" 2>&1)"; X_EXIT=$?; set -e
check X "Rueckweg laeuft mit neuen Daten (abgeleitete Kennungen, einsortierte Ruecknahmen): Exit 0, Daten unveraendert" "t|0|gleich" \
  "$NEUE_DATEN|$X_EXIT|$([[ "$(data_state)" == "$DATA_W" ]] && echo gleich || echo "verschieden $X_OUT")"
check X "nach dem Rueckweg: Funktionen und Schema wie vor der Migration" "$MD5_OLD|identisch" "$(fn_md5)|$([[ "$(schema_dump)" == "$DUMP_BEFORE" ]] && echo identisch || echo verschieden)"
# Danach: ein Spiel mit einsortierter Ruecknahme rechnet sich unveraendert nach.
check X "nach dem Rueckweg: einsortierte Ruecknahmen bleiben gueltig (Fall 1 und 2 nachgerechnet)" "running|0:0,running|1:0" \
  "$(cms "$(uuid_for match:1)"),$(cms "$(uuid_for match:2)")"
neu; uebernehmen; tor x-tor "$TN" -120000; zurueck x-weg x-tor -119000; alt
check X "nach dem Rueckweg gilt wieder das alte Verhalten (Ruecknahme zur Klaerung)" "accepted,review:CONTROL_LOST" "$(results "$OUT")"
psql_stdin < "$TARGET_FILE"
check X "danach erneut einspielbar" "$MD5_NEW|identisch" "$(fn_md5)|$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"

for f in ${AFTER[@]+"${AFTER[@]}"}; do
  psql_stdin < "$f"
  echo "OK    spaetere Migration laeuft: $(basename "$f")" >&2
done

summary
echo
echo "Ergebnis: $(total_dev) Abweichung(en)."
[[ "$(total_dev)" -eq 0 ]]
