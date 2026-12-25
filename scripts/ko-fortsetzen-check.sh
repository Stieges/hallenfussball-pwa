#!/usr/bin/env bash
#
# ko-fortsetzen-check.sh — Container-Beweis fuer supabase/migrations/20261225_001_ko_fortsetzen_zurueckdrehen.sql
# (A7-1, hf-dpb: Beim Fortsetzen bzw. Wieder-Oeffnen eines K.-o.-Spiels wird das Weiterruecken zurueckgedreht).
# Muster und Hilfen: scripts/ko-weiterrueck-check.sh (scripts/lib/ko-weiterrueck-harness.sql, group-completion-harness.sql).
# ko-weiterrueck-check.sh spielt spaetere Migrationen erst am Schluss ein; seine @TM-160-Pruefungen zeigen deshalb
# weiter das Verhalten von 20261130_001. Das Verhalten AB 20261225_001 beweist dieses Skript.
#
# Proben aus dem Gherkin (docs/anforderungen, Record Turniermodi, Arbeitsplatz, Spiel leiten): @AP-015, @SL-266, @TM-102,
# @TM-103, @TM-157, @TM-160, @TM-222 bis @TM-225. "Fall N" = Zeile N der Falltabelle des Auftrags A7-1.
# Kategorien: P Faelle 1-13, R "Turnier zuruecksetzen" und Verlauf, W Einspielen auf vorhandene Daten, zweimal, X Rueckweg,
# F Fail-fast.
#
# Aufruf:
#   bash scripts/ko-fortsetzen-check.sh                  normaler Lauf, Exit 0 nur ohne Abweichung
#   bash scripts/ko-fortsetzen-check.sh --ohne-migration alle Faelle ohne Migration (Rot-Beleg), Exit 1 bei Abweichungen
#   bash scripts/ko-fortsetzen-check.sh --gegenprobe     ohne Migration und je Mutation M1-M4; Exit 0 nur, wenn jede rot ist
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
TARGET_NAME="20261225_001_ko_fortsetzen_zurueckdrehen.sql"
TARGET_FILE="$MIGRATIONS_DIR/$TARGET_NAME"
ROLLBACK_FILE="$REPO_ROOT/supabase/rollbacks/20261225_001_ko_fortsetzen_zurueckdrehen_rollback.sql"
FIX_DIR="$REPO_ROOT/src/core/standings/__fixtures__"
CONTAINER_PREFIX="ko-fortsetzen-check-$$"
CURRENT_CONTAINER=""
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/ko-fortsetzen-check.XXXXXX")"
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
schema_dump() { docker exec "$CURRENT_CONTAINER" pg_dump -U postgres --schema-only --schema=public --schema=match_engine postgres | grep -vE '^\\(un)?restrict '; }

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

prepare_container() {
  local f owner
  echo "Baseline + ${#BEFORE[@]} Migration(en) vor $TARGET_NAME einspielen..." >&2
  psql_stdin < "$BASELINE_FILE"
  for f in "${BEFORE[@]}"; do psql_stdin < "$f"; done
  psql_stdin < "$REPO_ROOT/scripts/lib/group-completion-harness.sql"
  psql_stdin < "$REPO_ROOT/scripts/lib/ko-weiterrueck-harness.sql"
  { printf "INSERT INTO harness.doc VALUES ('group-state', \$J\$"; cat "$FIX_DIR/group-state.json"; printf "\$J\$::jsonb);\n"; } | psql_stdin
  owner="$(jq -r '.owner' "$FIX_DIR/group-state.json")"
  psql_stdin <<SQL
INSERT INTO harness.people VALUES
  ('olli', '$owner', false, NULL, NULL),
  ('tom', md5('a71:tom')::uuid, true, 'helper', 'Tom');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
       CASE WHEN anon THEN NULL ELSE name || '@a71.test' END, 'x', now(),
       '{"provider":"email","providers":["email"]}', '{}', now(), now()
  FROM harness.people;
INSERT INTO public.profiles (id, display_name, email)
SELECT id, initcap(name), name || '@a71.test' FROM harness.people WHERE NOT anon
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
SQL
  # Live-Spiel mit Zeiten "jetzt": "Spiel fortsetzen" durch den Helfer geht nur 30 s nach dem Abpfiff (@SL-075)
  psql_stdin <<'SQL'
CREATE OR REPLACE FUNCTION ko.live_now(p_person text, m uuid, p_a int, p_b int) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE
  n bigint := ko.nowms() - 600000; dev uuid := harness.u('device:' || p_person); a uuid; b uuid; i int; s text;
BEGIN
  SELECT team_a_id, team_b_id INTO a, b FROM public.matches WHERE id = m;
  s := ko.ev(p_person, m, 'MATCH_START', '{"rules":{"sections":1,"sectionSeconds":600,"breakSeconds":60,"knockout":true,"tiebreak":"shootout","overtimeSeconds":300,"shootersPerTeam":5,"suddenDeathAfter":5,"penaltySeconds":120}}', dev, NULL, n);
  FOR i IN 1 .. p_a LOOP s := s || '/' || ko.ev(p_person, m, 'GOAL', '{}', dev, a, n + 1000 * i); END LOOP;
  FOR i IN 1 .. p_b LOOP s := s || '/' || ko.ev(p_person, m, 'GOAL', '{}', dev, b, n + 1000 * (p_a + i)); END LOOP;
  RETURN s || '/' || ko.ev(p_person, m, 'MATCH_END', '{}', dev, NULL, ko.nowms());
END $fn$;
CREATE OR REPLACE FUNCTION ko.resume_now(p_person text, m uuid) RETURNS text LANGUAGE sql AS $fn$
  SELECT ko.ev(p_person, m, 'REOPEN', '{}', harness.u('device:' || p_person), NULL, ko.nowms())
$fn$;
-- n Tore fuer die Gastseite, dann Abpfiff
CREATE OR REPLACE FUNCTION ko.finish_now(p_person text, m uuid, p_goals_b int) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE dev uuid := harness.u('device:' || p_person); b uuid; i int; s text := '';
BEGIN
  SELECT team_b_id INTO b FROM public.matches WHERE id = m;
  FOR i IN 1 .. p_goals_b LOOP s := s || ko.ev(p_person, m, 'GOAL', '{}', dev, b, ko.nowms()) || '/'; END LOOP;
  RETURN s || ko.ev(p_person, m, 'MATCH_END', '{}', dev, NULL, ko.nowms());
END $fn$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ko TO anon, authenticated, service_role;
SQL
}

# --- Kurzformen -------------------------------------------------------------------------------------------
SEQ_FILE="$WORK_DIR/seq"
echo 0 > "$SEQ_FILE"
newko() { # frisches K.-o.-Turnier: Halbfinale 1 = FC Nord - DJK Berg, Halbfinale 2 = SG Mitte - SV Sued
  local seq out
  seq=$(( $(cat "$SEQ_FILE") + 1 )); echo "$seq" > "$SEQ_FILE"
  out="$(q "SELECT ko.ko('a71-$seq-$1', '$TDATE'::date);")"
  [[ "$out" =~ ^[0-9a-f-]{36}$ ]] || { echo "::error::K.-o.-Turnier $1 nicht angelegt: $out" >&2; exit 1; }
  echo "$out"
}
hf1() { q "SELECT harness.hf('$1', 'A1');"; }
hf2() { q "SELECT harness.hf('$1', 'B1');"; }
fin() { q "SELECT ko.fin('$1', '$2');"; }
sides() { q "SELECT ko.sides('$1');"; }
logk() { q "SELECT ko.log('$1');"; }
logwho() { q "SELECT ko.logwho('$1');"; }
neu() { q "SELECT ko.neu('$1');"; }
opn() { q "SELECT ko.open_notices('$1');"; }
hinw() { q "SELECT ko.hinw('$1');"; }
mstat() { q "SELECT match_status FROM public.matches WHERE id = '$1';"; }
rs() { q "SELECT ko.res('$1', '$2', 'RESULT_ENTRY', $3, $4);"; }
# live <Spiel> 2:1 von Tom (Helfer-Geraet) angepfiffen und abgepfiffen
live21() { # Vorbereitung: muss vollstaendig angenommen werden
  local r; r="$(q "SELECT ko.live_now('tom', '$1', 2, 1);")"
  [[ "$r" == "accepted/accepted/accepted/accepted/accepted" ]] || echo "::error::Vorbereitung: live 2:1 nicht angenommen ($r)" >&2
}
must() { local r; r="$(q "$1")"; if grep -q 'ERROR' <<<"$r"; then echo "::error::Vorbereitung: $r" >&2; fi; }
resume() { q "SELECT ko.resume_now('tom', '$1');"; }                  # "Spiel fortsetzen" (Helfer)
reopen_lead() { q "SELECT ko.ev('olli', '$1', 'REOPEN', '{\"reason\":\"Tor nachtragen\"}'::jsonb);"; }  # "Wieder oeffnen"
finish() { q "SELECT ko.finish_now('$1', '$2', $3);" | tr -d '\n'; }   # weiterspielen, n Tore Gast, Abpfiff
release_detail() { q "SELECT string_agg((l.detail ->> 'via') || ':' || (l.detail ->> 'side') || ':' || harness.tname((l.detail ->> 'from')::uuid), ',' ORDER BY l.detail ->> 'from') FROM public.bracket_log l WHERE l.tournament_id = '$1' AND l.kind = 'release';"; }

F_OPEN="F=-|mr/-|mr P3=-|mr/-|mr"
F_NORD="F=FC Nord|mr/-|mr P3=DJK Berg|mr/-|mr"
F_BERG="F=DJK Berg|mr/-|mr P3=FC Nord|mr/-|mr"
FP_BOTH="F=FC Nord|mr/SG Mitte|mr P3=DJK Berg|mr/SV Süd|mr"

# --- Faelle -------------------------------------------------------------------------------------------------
faelle() {
  local t m1 m2 f p3 o r0 v

  # Fall 1 (@TM-160, @TM-102, @TM-222; @AP-015 Z. 1, @SL-266 Z. 3 und 5)
  t="$(newko f1)"; m1="$(hf1 "$t")"; live21 "$m1"
  check P "Fall 1 Vorbedingung: Halbfinale 1 2:1 beendet, FC Nord im Finale, DJK Berg um Platz 3" "$F_NORD" "$(sides "$t")"
  check P "Fall 1 @TM-160 @TM-222 Helfer setzt Halbfinale 1 fort: beide Seiten offen mit Herkunft, Spiel laeuft" \
    "accepted|running|$F_OPEN" "$(resume "$m1")|$(mstat "$m1")|$(sides "$t")"
  check P "Fall 1 @TM-102 @TM-160 kein Folgen-Hinweis, keine Marke „neu besetzt“" "0||0" "$(opn "$t")|$(hinw "$t")|$(neu "$t")"
  check P "Fall 1 @TM-160 Verlauf nennt Person: zwei release mit Person Tom" \
    "auto_advance:tom,auto_advance:tom,release:tom,release:tom|reopen:A:DJK Berg,reopen:A:FC Nord" \
    "$(logwho "$t")|$(release_detail "$t" | tr ',' '\n' | sort | paste -sd, -)"

  # Fall 2 (@TM-160, @TM-102): Turnierleitung oeffnet mit Grund wieder
  t="$(newko f2)"; m1="$(hf1 "$t")"; rs olli "$m1" 2 1 >/dev/null
  check P "Fall 2 @TM-160 Olli oeffnet mit Grund wieder: beide Seiten offen mit Herkunft, kein Hinweis, zwei release mit Person Olli" \
    "accepted|$F_OPEN|0|auto_advance:olli,auto_advance:olli,release:olli,release:olli" \
    "$(reopen_lead "$m1")|$(sides "$t")|$(opn "$t")|$(logwho "$t")"

  # Fall 3 (@TM-224): Ende mit demselben Sieger
  t="$(newko f3)"; m1="$(hf1 "$t")"; live21 "$m1"; resume "$m1" >/dev/null
  check P "Fall 3 @TM-224 danach Ende mit demselben Sieger: FC Nord und DJK Berg stehen wieder, keine Marke" \
    "accepted|$F_NORD|0|0" "$(finish tom "$m1" 0)|$(sides "$t")|$(neu "$t")|$(opn "$t")"

  # Fall 4 (@TM-103): Ende mit anderem Sieger
  t="$(newko f4)"; m1="$(hf1 "$t")"; live21 "$m1"; resume "$m1" >/dev/null
  finish tom "$m1" 2 >/dev/null
  check P "Fall 4 @TM-103 danach Ende 2:3 mit anderem Sieger: Teams getauscht, Marke „neu besetzt“ an Finale und Spiel um Platz 3" \
    "$F_BERG|2|0" "$(sides "$t")|$(neu "$t")|$(opn "$t")"

  # Fall 5 (@TM-223): Heimseite des Finales von Hand
  t="$(newko f5)"; m1="$(hf1 "$t")"; f="$(fin "$t" final)"; live21 "$m1"
  q "UPDATE public.matches SET team_a_id = harness.team('$t', 'SV Süd'), slot_a_source = NULL WHERE id = '$f';" >/dev/null
  check P "Fall 5 @TM-223 Finale-Heimseite von Hand (SV Süd): bleibt, kein Hinweis; Spiel um Platz 3 wird geleert" \
    "accepted|F=SV Süd|hand/-|mr P3=-|mr/-|mr|0" "$(resume "$m1")|$(sides "$t")|$(opn "$t")"

  # Fall 6 (@TM-223): Finale per Direkteintrag beendet
  t="$(newko f6)"; m1="$(hf1 "$t")"; m2="$(hf2 "$t")"; f="$(fin "$t" final)"; live21 "$m1"; rs olli "$m2" 2 0 >/dev/null
  rs olli "$f" 1 0 >/dev/null
  check P "Fall 6 Vorbedingung: Finale per Direkteintrag beendet" "finished|$FP_BOTH" "$(mstat "$f")|$(sides "$t")"
  check P "Fall 6 @TM-223 Halbfinale 1 fortsetzen: Finale bleibt unveraendert (beendet, FC Nord), kein Hinweis; Platz-3-Heimseite wird geleert" \
    "accepted|F=FC Nord|mr/SG Mitte|mr P3=-|mr/SV Süd|mr|finished|0" "$(resume "$m1")|$(sides "$t")|$(mstat "$f")|$(opn "$t")"

  # Fall 7: Anpfiff des Finales bei leerer Seite
  t="$(newko f7)"; m1="$(hf1 "$t")"; m2="$(hf2 "$t")"; f="$(fin "$t" final)"; live21 "$m1"; rs olli "$m2" 2 0 >/dev/null; resume "$m1" >/dev/null
  check P "Fall 7 Anpfiff des Finales bei leerer Heimseite: der Server lehnt ab (noch keine zwei Teams), Finale bleibt angesetzt" \
    "error:22023|scheduled" "$(q "SELECT ko.ev('tom', '$f', 'MATCH_START', '{\"rules\":{\"sections\":1,\"sectionSeconds\":600,\"breakSeconds\":60,\"knockout\":true,\"tiebreak\":\"shootout\",\"overtimeSeconds\":300,\"shootersPerTeam\":5,\"suddenDeathAfter\":5,\"penaltySeconds\":120}}'::jsonb, harness.u('device:tom'));")|$(mstat "$f")"

  # Fall 8: andere Seite aus Halbfinale 2 bleibt
  t="$(newko f8)"; m1="$(hf1 "$t")"; m2="$(hf2 "$t")"; live21 "$m1"; rs olli "$m2" 2 0 >/dev/null
  check P "Fall 8 die Seiten aus Halbfinale 2 (SG Mitte im Finale, SV Süd um Platz 3) bleiben unveraendert" \
    "accepted|F=-|mr/SG Mitte|mr P3=-|mr/SV Süd|mr|0" "$(resume "$m1")|$(sides "$t")|$(opn "$t")"

  # Fall 9: zweimal fortsetzen und beenden
  t="$(newko f9)"; m1="$(hf1 "$t")"; live21 "$m1"
  check P "Fall 9 Runde 1: fortsetzen leert, Ende mit demselben Sieger besetzt ohne Marke" \
    "accepted|$F_OPEN|accepted|$F_NORD|0" "$(resume "$m1")|$(sides "$t")|$(finish tom "$m1" 0)|$(sides "$t")|$(neu "$t")"
  check P "Fall 9 @TM-103 Runde 2: fortsetzen leert, Ende 2:3 besetzt getauscht mit Marke, kein Hinweis" \
    "accepted|$F_OPEN|accepted/accepted/accepted|$F_BERG|2|0" "$(resume "$m1")|$(sides "$t")|$(finish tom "$m1" 2)|$(sides "$t")|$(neu "$t")|$(opn "$t")"
  check P "Fall 9 Verlauf ohne doppelte Eintraege (je Runde zwei Besetzungen und zwei Leerungen)" \
    "auto_advance,auto_advance,release,release,auto_advance,auto_advance,release,release,auto_advance,auto_advance" "$(logk "$t")"
  check P "Fall 9 direkter Aufruf noch einmal: 0 Seiten, Verlauf unveraendert" "0|10" \
    "$(q "SELECT match_engine.advance_knockout('$m1', NULL, true);")|$(q "SELECT count(*) FROM public.bracket_log WHERE tournament_id = '$t';")"

  # Fall 10: Viertelfinale -> Halbfinale (beide von Hand angelegt, die Herkunft ist nach dem Anlegen unveraenderlich);
  # Finale und Platz 3 aus Halbfinale 1 und 2 dienen als Gegenprobe
  t="$(newko f10)"; m1="$(hf1 "$t")"; m2="$(hf2 "$t")"
  v="$(q "SELECT harness.u('a71:vf:$t');")"; o="$(q "SELECT harness.u('a71:sf:$t');")"
  rs olli "$m1" 2 1 >/dev/null; rs olli "$m2" 2 0 >/dev/null
  must "INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, match_number, phase, is_final)
     VALUES ('$v', '$t', 1, 9, harness.team('$t', 'TuS Tal'), harness.team('$t', 'VfB Ufer'), 90, 'quarterfinal', true);
     INSERT INTO public.matches (id, tournament_id, round, field, team_a_id, team_b_id, team_a_placeholder, match_number, phase, is_final, origin_a, slot_a_source)
     VALUES ('$o', '$t', 2, 10, NULL, harness.team('$t', 'SC Ost'), 'Sieger Viertelfinale', 91, 'semifinal', true,
             jsonb_build_object('kind', 'matchResult', 'matchId', '$v', 'role', 'winner'),
             jsonb_build_object('kind', 'matchResult', 'matchId', '$v', 'role', 'winner'));"
  live21 "$v"
  check P "Fall 10 Vorbedingung: Sieger des Viertelfinales steht im Halbfinale, Finale und Platz 3 sind voll besetzt" \
    "TuS Tal|mr|$FP_BOTH" "$(q "SELECT harness.side('$o', 'A');")|$(sides "$t")"
  check P "Fall 10 Viertelfinale fortsetzen: nur die Halbfinal-Seite wird geleert, die Gastseite, Finale und Platz 3 bleiben" \
    "accepted|-|mr|SC Ost|hand|$FP_BOTH|0" \
    "$(resume "$v")|$(q "SELECT harness.side('$o', 'A') || '|' || harness.side('$o', 'B');")|$(sides "$t")|$(opn "$t")"

  # Fall 11 (@TM-157): kein Sieger mehr, danach anderer Sieger
  t="$(newko f11)"; m1="$(hf1 "$t")"; rs olli "$m1" 2 1 >/dev/null
  q "UPDATE public.matches SET score_a = 2, score_b = 2, last_modified_by = (SELECT id FROM harness.people WHERE name = 'olli') WHERE id = '$m1';" >/dev/null
  check P "Fall 11 Vorbedingung: ohne Sieger sind beide Seiten geleert" "$F_OPEN|0" "$(sides "$t")|$(neu "$t")"
  check P "Fall 11 @TM-157 danach anderer Sieger (Korrektur 2:3): Teams getauscht, Marke an beiden Spielen, Hinweise erledigt" \
    "accepted|$F_BERG|2|0" "$(q "SELECT ko.res('olli', '$m1', 'CORRECTION', 2, 3);")|$(sides "$t")|$(neu "$t")|$(opn "$t")"
  t="$(newko f11b)"; m1="$(hf1 "$t")"; rs olli "$m1" 2 1 >/dev/null
  q "UPDATE public.matches SET score_a = 2, score_b = 2, last_modified_by = (SELECT id FROM harness.people WHERE name = 'olli') WHERE id = '$m1';" >/dev/null
  check P "Fall 11 Gegenbeispiel: danach derselbe Sieger (Korrektur 3:1): besetzt ohne Marke" \
    "accepted|$F_NORD|0" "$(q "SELECT ko.res('olli', '$m1', 'CORRECTION', 3, 1);")|$(sides "$t")|$(neu "$t")"

  # Fall 12: Gruppenspiel fortsetzen; Turnier abgeschlossen
  t="$(newko f12)"; m1="$(hf1 "$t")"; rs olli "$m1" 2 1 >/dev/null
  o="$(q "SELECT harness.gm('$t', 'FC Nord', 'SV Süd');")"; live21 "$o"
  r0="$(q "SELECT string_agg(to_jsonb(m)::text, '|' ORDER BY id) FROM public.matches m WHERE tournament_id = '$t' AND is_final;")"
  check P "Fall 12 Gruppenspiel fortsetzen: Folgespiele unveraendert, kein Verlauf dazu" \
    "accepted|gleich|auto_advance,auto_advance" \
    "$(resume "$o")|$([[ "$(q "SELECT string_agg(to_jsonb(m)::text, '|' ORDER BY id) FROM public.matches m WHERE tournament_id = '$t' AND is_final;")" == "$r0" ]] && echo gleich || echo verschieden)|$(logk "$t")"
  t="$(newko f12b)"; m1="$(hf1 "$t")"; rs olli "$m1" 2 1 >/dev/null; must "SELECT ko.close('$t');"
  # an der Zeile (append_match_events lehnt nach dem Abschluss ab): dafuer nur den Abschluss-Waechter auf matches kurz aus,
  # alle anderen Ausloeser (auch matches_advance_knockout) bleiben an
  closed_guard() { q "SELECT string_agg(format('ALTER TABLE public.matches %s TRIGGER %I;', '$1', tgname), ' ') FROM pg_trigger WHERE tgrelid = 'public.matches'::regclass AND tgfoid = 'public.guard_closed_tournament()'::regprocedure;"; }
  local off on
  off="$(closed_guard DISABLE)"; on="$(closed_guard ENABLE)"
  must "$off UPDATE public.matches SET match_status = 'running' WHERE id = '$m1'; $on"
  check P "Fall 12 Turnier abgeschlossen: Spiel laeuft (an der Zeile), Folgespiele unveraendert" \
    "running|$F_NORD|auto_advance,auto_advance" "$(mstat "$m1")|$(sides "$t")|$(logk "$t")"

  # Fall 13 (@TM-225): Leibchen-Wahl im Finale
  t="$(newko f13)"; m1="$(hf1 "$t")"; m2="$(hf2 "$t")"; f="$(fin "$t" final)"; live21 "$m1"; rs olli "$m2" 2 0 >/dev/null
  must "UPDATE public.matches SET kit_decision = 'bib', bib_side = 'a' WHERE id = '$f';"
  check P "Fall 13 Vorbedingung: Leibchen im Finale fuer die Heimseite (FC Nord) gewaehlt" "bib|a" \
    "$(q "SELECT coalesce(kit_decision, '-') || '|' || coalesce(bib_side, '-') FROM public.matches WHERE id = '$f';")"
  check P "Fall 13 @TM-225 fortsetzen: Wahl ist geloescht" "accepted|-|-" \
    "$(resume "$m1")|$(q "SELECT coalesce(kit_decision, '-') || '|' || coalesce(bib_side, '-') FROM public.matches WHERE id = '$f';")"
  check P "Fall 13 @TM-225 Ende mit demselben Sieger: FC Nord steht wieder, keine Leibchen-Wahl" \
    "accepted|$FP_BOTH|-|-" \
    "$(finish tom "$m1" 0)|$(sides "$t")|$(q "SELECT coalesce(kit_decision, '-') || '|' || coalesce(bib_side, '-') FROM public.matches WHERE id = '$f';")"
}

# --- R: "Turnier zuruecksetzen" und Verlauf ---------------------------------------------------------------
reset_probe() {
  local t m1 m2 ids olli_id r
  t="$(newko reset)"; m1="$(hf1 "$t")"; live21 "$m1"; resume "$m1" >/dev/null
  ids="$(q "SELECT string_agg(quote_literal(id), ',') FROM public.matches WHERE tournament_id = '$t';")"
  r="$(q "BEGIN; SELECT harness.claims(harness.p('olli'), false, 'authenticated'); SELECT public.reset_match_results('$t', ARRAY[$ids]::uuid[]) ->> 'code'; ROLLBACK;" | grep -E '^HAS_ENTRIES$|error|ERROR' | head -1)"
  check R "R-1 „Turnier zuruecksetzen“ nach einer Leerung: der Server lehnt ab (HAS_ENTRIES), weil das fortgesetzte Spiel Eintraege hat; die release-Zeilen bleiben" \
    "HAS_ENTRIES|2" "$r|$(q "SELECT count(*) FROM public.bracket_log WHERE tournament_id = '$t' AND kind = 'release';")"
  # Spielplan neu erzeugt: die Herkunft ist unveraenderlich, ein neues Halbfinale gibt es also nur mit neuem Finale und
  # Platz-3-Spiel. Beim Loeschen verlieren die alten Verlaufszeilen ihr Spiel (match_id NULL) und zaehlen nie mehr.
  t="$(newko regen)"; m1="$(hf1 "$t")"; live21 "$m1"; resume "$m1" >/dev/null
  must "DELETE FROM public.matches WHERE tournament_id = '$t' AND is_final AND final_type IN ('final', 'thirdPlace');"
  check R "R-2 nach dem Loeschen der Folgespiele haengt keine release-Zeile mehr an einem Spiel" "2|0" \
    "$(q "SELECT count(*)::text || '|' || count(match_id)::text FROM public.bracket_log WHERE tournament_id = '$t' AND kind = 'release';")"
}

apply_target() { psql_stdin < "${1:-$TARGET_FILE}"; }
all_rows() { q "SELECT ko.all_rows_hash();"; }

# --- Gegenprobe ---------------------------------------------------------------------------------------------
mutate() { # mutate <M1..M4> <Ausgabedatei>
  python3 - "$TARGET_FILE" "$1" "$2" <<'PY'
import sys
src, which, out = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(src, encoding='utf-8').read()
rules = {
  'M1': ("             OR (OLD.match_status = 'finished' AND NEW.match_status IN ('running', 'paused'))))", "             ))"),
  'M2': ("      IF r.team_id IS NOT NULL AND r.slot_src IS NOT NULL\n", "      IF r.team_id IS NOT NULL\n"),
  'M3': ("         AND coalesce(r.match_status, 'scheduled') IN ('scheduled', 'waiting') THEN\n", "         THEN\n"),
  'M4': ("      PERFORM match_engine.write_side(r.id, r.side, v_new, r.place_src, true);\n", "      NULL;\n"),
}
a, b = rules[which]
assert s.count(a) == 1, which
open(out, 'w', encoding='utf-8').write(s.replace(a, b))
PY
}

if [[ "$MODE" == "gegenprobe" ]]; then
  start_container gegen
  prepare_container
  # Zwischen den Varianten zurueck auf den Stand davor: Rueckweg ohne seine Fassungs-Sperre (eine Mutante hat eine fremde Fassung)
  sed '/^DO \$pre\$/,/^\$pre\$;/d' "$ROLLBACK_FILE" > "$WORK_DIR/zurueck.sql"
  RED=0
  for variant in OHNE M1 M2 M3 M4; do
    case "$variant" in
      OHNE) want="Fall 1 @TM-160" ;;
      M1) want="Fall 1 @TM-160" ;;
      M2) want="Fall 5 @TM-223" ;;
      M3) want="Fall 6 @TM-223" ;;
      M4) want="Fall 4 @TM-103" ;;
    esac
    psql_stdin < "$WORK_DIR/zurueck.sql"
    if [[ "$variant" != "OHNE" ]]; then mutate "$variant" "$WORK_DIR/$variant.sql"; apply_target "$WORK_DIR/$variant.sql"; fi
    DEV=0; OKS=0; FAILED=""
    echo "--- GEGENPROBE $variant ---"
    faelle
    ok=1
    grep -qF -- "$want" <<<"$FAILED" || ok=0
    if [[ "$variant" == "M4" ]]; then grep -qF -- "Fall 11 @TM-157" <<<"$FAILED" || ok=0; fi
    if [[ "$ok" -eq 1 ]]; then echo "GEGENPROBE $variant: rot ($DEV Abweichung(en)), erwartete Pruefung rot"; RED=$((RED + 1))
    else echo "::error::GEGENPROBE $variant: erwartete Pruefung blieb gruen ($want)"; fi
  done
  echo
  echo "Gegenprobe: $RED von 5 Varianten an der erwarteten Pruefung rot."
  [[ "$RED" -eq 5 ]]
  exit $?
fi

start_container normal
prepare_container

if [[ "$MODE" == "ohne" ]]; then
  faelle
  reset_probe
  echo; echo "Ergebnis ohne Migration: $OKS OK, $DEV Abweichung(en)."
  [[ "$DEV" -eq 0 ]]
  exit $?
fi

# --- F: Fail-fast -------------------------------------------------------------------------------------------
q "ALTER FUNCTION match_engine.write_side(uuid,text,uuid,jsonb,boolean) RENAME TO write_side_weg;" >/dev/null
B4="$(schema_dump)"
set +e; OUT="$(apply_target 2>&1)"; EC=$?; set -e
check F "F-1 ohne Voraussetzung bricht die Migration ab und aendert nichts" "3|ja|identisch" \
  "$EC|$(grep -q 'Voraussetzungen fehlen' <<<"$OUT" && echo ja || echo "nein: $OUT")|$([[ "$(schema_dump)" == "$B4" ]] && echo identisch || echo verschieden)"
q "ALTER FUNCTION match_engine.write_side_weg(uuid,text,uuid,jsonb,boolean) RENAME TO write_side;" >/dev/null

# --- W: Einspielen auf vorhandene Daten (beendete, wieder geoeffnete, besetzte Spiele) ------------------------
T_A="$(newko bestand-a)"; live21 "$(hf1 "$T_A")"
T_B="$(newko bestand-b)"; live21 "$(hf1 "$T_B")"; resume "$(hf1 "$T_B")" >/dev/null   # vor dem Einspielen wieder geoeffnet
check W "W-0 Stand vor dem Einspielen: das wieder geoeffnete Halbfinale hat das Finale noch besetzt (altes Verhalten)" "$F_NORD" "$(sides "$T_B")"
DATA0="$(all_rows)"
DUMP_BEFORE="$(schema_dump)"
apply_target
DUMP_AFTER="$(schema_dump)"
check W "W-1 Einspielen auf vorhandene Daten aendert keine Zeile" "gleich" "$([[ "$(all_rows)" == "$DATA0" ]] && echo gleich || echo verschieden)"
check W "W-2 Rechte: advance_knockout bleibt fuer anon/authenticated gesperrt, lock_timeout und search_path bleiben, kein SECURITY DEFINER" \
  "f|f|f|{\"search_path=public, pg_temp\",lock_timeout=3s}" \
  "$(q "SELECT has_function_privilege('anon', p.oid, 'EXECUTE')::text || '|' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text || '|' || p.prosecdef::text || '|' || p.proconfig::text FROM pg_proc p WHERE p.oid = to_regprocedure('match_engine.advance_knockout(uuid,uuid,boolean)');" | sed 's/false/f/g')"
check W "W-3 vor dem Einspielen wieder geoeffnet: nach dem Ende mit anderem Sieger tauscht die Regel wie gehabt (Marke)" \
  "$F_BERG|2" "$(finish tom "$(hf1 "$T_B")" 2 >/dev/null; echo "$(sides "$T_B")|$(neu "$T_B")")"
check W "W-4 vor dem Einspielen beendet: fortsetzen danach leert" "accepted|$F_OPEN" "$(resume "$(hf1 "$T_A")")|$(sides "$T_A")"
DATA1="$(all_rows)"
set +e; apply_target >/dev/null 2>&1; EC=$?; set -e
check W "W-5 zweites Einspielen laeuft (Exit 0) und aendert weder Zeilen noch Schema" "0|gleich|identisch" \
  "$EC|$([[ "$(all_rows)" == "$DATA1" ]] && echo gleich || echo verschieden)|$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"

faelle
reset_probe

# --- X: Rueckweg --------------------------------------------------------------------------------------------
DATA2="$(all_rows)"
set +e; X_OUT="$(psql_stdin < "$ROLLBACK_FILE" 2>&1)"; EC=$?; set -e
check X "X-1 Rueckweg laeuft (Exit 0) und aendert keine Zeile" "0|gleich" "$EC|$([[ "$(all_rows)" == "$DATA2" ]] && echo gleich || echo "verschieden $X_OUT")"
check X "X-2 nach dem Rueckweg: Schema public + match_engine = vor der Migration (pg_dump identisch)" "identisch" \
  "$([[ "$(schema_dump)" == "$DUMP_BEFORE" ]] && echo identisch || echo verschieden)"
T_C="$(newko rueckweg)"; live21 "$(hf1 "$T_C")"
check X "X-3 nach dem Rueckweg gilt das alte Verhalten: fortsetzen laesst die Besetzung stehen" "accepted|$F_NORD" "$(resume "$(hf1 "$T_C")")|$(sides "$T_C")"
check X "X-4 eine schon geleerte Seite wird nach dem Rueckweg beim erneuten Ende besetzt" "$F_NORD" "$(finish tom "$(hf1 "$T_A")" 0 >/dev/null; sides "$T_A")"
apply_target
check X "X-5 danach erneut einspielbar (Schema = erstes Einspielen)" "identisch" "$([[ "$(schema_dump)" == "$DUMP_AFTER" ]] && echo identisch || echo verschieden)"

A_EXIT=0
for f in ${AFTER[@]+"${AFTER[@]}"}; do
  set +e; psql_stdin < "$f" >/dev/null 2>&1; ec=$?; set -e
  [[ "$ec" -eq 0 ]] || { A_EXIT=$ec; echo "    spaetere Migration scheitert: $(basename "$f")"; }
done
check X "X-6 spaetere Migrationen nach der Ziel-Migration (Zahl: ${#AFTER[@]}) laufen durch" "0" "$A_EXIT"

echo; echo "Ergebnis: $OKS OK, $DEV Abweichung(en)."
[[ "$DEV" -eq 0 ]]
