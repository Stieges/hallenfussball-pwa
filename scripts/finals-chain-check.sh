#!/usr/bin/env bash
#
# finals-chain-check.sh — Turniertag-Kette für die Finalrunde mit 4 und 8 Gruppen (@TM-175, @TM-177; dazu @TM-062,
# @TM-231, @ET-004): Turniere über den echten App-Weg (scripts/finals-chain-fixture.ts) in eine Datenbank aus Baseline +
# allen Migrationen, dann Gruppenspiele, Gruppenabschluss, K.-o.-Ergebnisse, „Weiterkommen festlegen“ und Abschluss über
# die Server-Funktionen. Endstand wie die App (buildFinalStandingsSnapshot), gelesen aus tournament_final_standings.
#
# Eigener Wegwerf-Container ohne veröffentlichten Port, per trap entfernt. Nichts an Produktion oder lokalem Stack.
# Aufruf: bash scripts/finals-chain-check.sh
set -euo pipefail

POSTGRES_IMAGE="supabase/postgres:17.6.1.063" # wie weiterkommen-festlegen-check.sh
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="$REPO_ROOT/supabase/migrations"
BASELINE_FILE="$MIGRATIONS_DIR/00000000000000_baseline_live_schema.sql"
CONTAINER="finals-chain-check-$$"
OWNER="7f1c2a9e-4b1d-4c6e-9a53-0d1f6e2b8c41"
TDATE="$(python3 -c 'import datetime; print(datetime.date.today() + datetime.timedelta(days=1))')"
command -v jq >/dev/null 2>&1 || { echo "::error::jq wird benoetigt." >&2; exit 1; }

source "$REPO_ROOT/scripts/lib/migrations-since-baseline.sh"
bash "$REPO_ROOT/scripts/lib/docker-abbild.sh" "$POSTGRES_IMAGE" || exit 1
NEWER_RAW="$(migrations_newer_than_baseline "$MIGRATIONS_DIR" "$BASELINE_FILE")" || exit 1

cleanup() { docker rm -f "$CONTAINER" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker run -d --name "$CONTAINER" -e POSTGRES_PASSWORD=postgres "$POSTGRES_IMAGE" >/dev/null
ready=0
for _ in $(seq 1 480); do
  if [[ "$(docker logs "$CONTAINER" 2>&1 | grep -c "database system is ready to accept connections" || true)" -ge 2 ]]; then ready=1; break; fi
  sleep 1
done
[[ "$ready" -eq 1 ]] || { echo "::error::Container nicht bereit." >&2; exit 1; }
for _ in $(seq 1 60); do docker exec "$CONTAINER" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done

psql_stdin() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q; }
q() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$CONTAINER" psql -U postgres -X -v ON_ERROR_STOP=1 -q -tA <<<"$1" 2>&1 || true; }

DEV=0
OKS=0
check() { # check <Name> <erwartet> <erhalten>
  if [[ "$2" == "$3" ]]; then OKS=$((OKS + 1)); echo "OK          $1"
  else DEV=$((DEV + 1)); echo "ABWEICHUNG  $1"; echo "    erwartet: $2"; echo "    erhalten: $3"; fi
}
note() { echo "BEOBACHTET  $1: $2"; }

echo "Baseline + Migrationen einspielen..." >&2
psql_stdin < "$BASELINE_FILE" >/dev/null
while IFS= read -r f; do [[ -n "$f" ]] && psql_stdin < "$f" >/dev/null; done <<< "$NEWER_RAW"
for f in group-completion ko-weiterrueck tournament-lifecycle speichern-eins weiterkommen-festlegen; do
  psql_stdin < "$REPO_ROOT/scripts/lib/$f-harness.sql" >/dev/null
done
psql_stdin >/dev/null <<SQL
INSERT INTO harness.people VALUES ('olli', '$OWNER', false, NULL, NULL);
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES ('00000000-0000-0000-0000-000000000000', '$OWNER', 'authenticated', 'authenticated', 'olli@kette.test', 'x', now(),
        '{"provider":"email","providers":["email"]}', '{}', now(), now());
INSERT INTO public.profiles (id, display_name, email) VALUES ('$OWNER', 'Leitung', 'olli@kette.test')
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
SQL

# --- Kurzformen -------------------------------------------------------------------------------------------
T=""
publish() { # publish <Gruppen> <je Gruppe>
  local json
  json="$(cd "$REPO_ROOT" && npx --yes tsx scripts/finals-chain-fixture.ts publish "$OWNER" "$1" "$2" "$TDATE")"
  T="$(jq -r '.tournamentId' <<<"$json")"
  jq -r '.sql' <<<"$json" | psql_stdin >/dev/null
}
match() { # match qf <n> | sf <n> | final | p3
  case "$1" in
    qf) q "SELECT id FROM public.matches WHERE tournament_id='$T' AND phase='quarterfinal' ORDER BY match_number OFFSET $(($2 - 1)) LIMIT 1;" ;;
    sf) q "SELECT id FROM public.matches WHERE tournament_id='$T' AND phase='semifinal' ORDER BY match_number OFFSET $(($2 - 1)) LIMIT 1;" ;;
    final) q "SELECT id FROM public.matches WHERE tournament_id='$T' AND final_type='final';" ;;
    p3) q "SELECT id FROM public.matches WHERE tournament_id='$T' AND final_type='thirdPlace';" ;;
  esac
}
nr() { q "SELECT match_number FROM public.matches WHERE id='$1';"; }
sides() { q "SELECT harness.tname(team_a_id) || '-' || harness.tname(team_b_id) FROM public.matches WHERE id='$1';"; }
qfs() { echo "$(sides "$(match qf 1)") $(sides "$(match qf 2)") $(sides "$(match qf 3)") $(sides "$(match qf 4)")"; }
sfs() { echo "$(sides "$(match sf 1)") $(sides "$(match sf 2)")"; }
res() { q "SELECT ko.res('olli', '$1', 'RESULT_ENTRY', $2, $3);"; }
both() { q "SELECT ko.res('olli', '$1', 'RESULT_ENTRY', 0, 0, '{\"forfeit\":{\"absent\":\"both\"}}');"; }
absent_a() { q "SELECT ko.res('olli', '$1', 'RESULT_ENTRY', 0, 2, '{\"forfeit\":{\"absent\":\"A\"}}');"; }
start() { q "SELECT ko.ev('olli', '$1', 'MATCH_START', '{\"rules\":{\"sections\":1,\"sectionSeconds\":600,\"breakSeconds\":60,\"knockout\":true,\"tiebreak\":\"shootout\",\"overtimeSeconds\":300,\"shootersPerTeam\":5,\"suddenDeathAfter\":5,\"penaltySeconds\":120}}'::jsonb, harness.u('device:olli'), NULL, ko.nowms());"; }
adv() { q "SELECT wk.adv('olli', '$1', harness.team('$T', '$2'), 'nicht angetreten');"; }
share() { q "SELECT wk.adv('olli', '$1', NULL, 'nicht angetreten', NULL, true);"; }
items() { q "SELECT wk.items('$T');"; }
accepted() { local name="$1"; shift; local r; r="$("$@")"; check "$name" "accepted" "$r"; }

# Gruppenspiele: die kleinere Nummer gewinnt 2:0 -> Reihenfolge je Gruppe 1, 2, 3, …
play_groups() {
  q "DO \$d\$ DECLARE m record; r text; BEGIN
       FOR m IN SELECT x.id, a.name AS a, b.name AS b FROM public.matches x
                  JOIN public.teams a ON a.id = x.team_a_id JOIN public.teams b ON b.id = x.team_b_id
                 WHERE x.tournament_id = '$T' AND NOT coalesce(x.is_final, false) ORDER BY x.match_number LOOP
         r := ko.res('olli', m.id, 'RESULT_ENTRY', CASE WHEN m.a < m.b THEN 2 ELSE 0 END, CASE WHEN m.a < m.b THEN 0 ELSE 2 END);
         IF r <> 'accepted' THEN RAISE EXCEPTION 'Gruppenspiel % - %: %', m.a, m.b, r; END IF;
       END LOOP;
     END \$d\$;"
}
close_group() { # close_group <Gruppe> <je Gruppe>
  local names="" i
  for i in $(seq 1 "$2"); do names="$names${names:+,}$1$i"; done
  q "SELECT harness.complete('olli', '$T', '$1', '$names', '{}', '[]'::jsonb, '{}', match_engine.group_state('$T', '$1'), false);"
}
close_all() { # close_all <Gruppen als Buchstaben> <je Gruppe>
  local g r bad=""
  for g in $1; do r="$(close_group "$g" "$2")"; [[ "$r" == ok* ]] || bad="$bad $g=$r"; done
  check "Gruppen $1 abschliessen" "" "$bad"
}
finish_and_read() { # speichert den Endstand wie die App und liefert "Platz:Team" in Reihenfolge
  local snap r
  snap="$(q "SELECT lc.rows('$T');" | (cd "$REPO_ROOT" && npx --yes tsx scripts/finals-chain-fixture.ts snapshot) 2>&1)" \
    || { echo "kein-endstand: $(grep -m1 Endstand <<<"$snap")"; return; }
  r="$(q "SELECT wk.finish_json('$T', \$J\$$snap\$J\$::jsonb);")"
  [[ "$r" == ok* ]] || { echo "abschluss: $r"; return; }
  q "SELECT string_agg((x->>'place') || ':' || (x->>'teamName'), ' ' ORDER BY o)
       FROM public.tournament_final_standings fs, jsonb_array_elements(fs.snapshot->'ranking') WITH ORDINALITY AS y(x, o)
      WHERE fs.tournament_id = '$T';"
}
psql_stdin >/dev/null <<'SQL'
CREATE OR REPLACE FUNCTION wk.finish_json(t uuid, snap jsonb) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE s text; r jsonb;
BEGIN
  s := lc.finish('olli', t, snap, gen_random_uuid());
  r := harness.last();
  RETURN s || coalesce(':' || (r ->> 'reason'), '');
END $fn$;
SQL
places() { tr ' ' '\n' <<<"$1" | awk -F: -v lo="$2" -v hi="$3" '$1>=lo && $1<=hi {print $2}' | sort | tr '\n' ' ' | sed 's/ $//'; }

# --- F3: beide Teams im Viertelfinale, im Finale und um Platz 3 nicht angetreten, bis zum Abschluss -----------
chain_f3() { # chain_f3 <Tag> <Gruppen als Buchstaben> <je Gruppe> <erwartete Viertelfinale>
  local tag="$1" letters="$2" size="$3" expected="$4" qf1 q1a q1b s1 w1 l r ranking losers
  publish "$(wc -w <<<"$letters" | tr -d ' ')" "$size"
  check "$tag vor Gruppenabschluss sind die Viertelfinale leer" "----" "$(q "SELECT string_agg(coalesce(harness.tname(team_a_id),'-') || coalesce(harness.tname(team_b_id),'-'), '') FROM public.matches WHERE tournament_id='$T' AND phase='quarterfinal';" | tr -d '\n' | cut -c1-4)"
  play_groups >/dev/null
  close_all "$letters" "$size"
  check "$tag Viertelfinale-Paarungen nach den Gruppen" "$expected" "$(qfs)"
  qf1="$(match qf 1)"
  q1a="$(q "SELECT harness.tname(team_a_id) FROM public.matches WHERE id='$qf1';")"
  q1b="$(q "SELECT harness.tname(team_b_id) FROM public.matches WHERE id='$qf1';")"
  accepted "$tag VF1 beide nicht angetreten" both "$qf1"
  accepted "$tag VF2" res "$(match qf 2)" 2 1
  accepted "$tag VF3" res "$(match qf 3)" 2 1
  accepted "$tag VF4" res "$(match qf 4)" 2 1
  check "$tag ohne Festlegung: offener Punkt nennt VF1" "ja" "$(grep -q "match_undecided:$(nr "$qf1")\b" <<<"$(items)" && echo ja || items)"
  r="$(q "SELECT wk.finish('olli', '$T', 'A1', ARRAY[1]);")"
  check "$tag ohne Festlegung ist kein Abschluss moeglich" "nein" "$([[ "$r" == ok* ]] && echo ja || echo nein)"
  note "$tag Antwort des Abschlusses ohne Festlegung" "$r"
  r="$(adv "$qf1" "$q1a")"
  check "$tag Weiterkommen im VF1 festlegen" "ok" "$r"
  check "$tag Halbfinale nach den Viertelfinale besetzt" "$q1a-$(q "SELECT harness.tname(team_a_id) FROM public.matches WHERE id='$(match qf 2)';") $(q "SELECT harness.tname(team_a_id) FROM public.matches WHERE id='$(match qf 3)';")-$(q "SELECT harness.tname(team_a_id) FROM public.matches WHERE id='$(match qf 4)';")" "$(sfs)"
  accepted "$tag HF1 (festgelegtes Team spielt)" res "$(match sf 1)" 2 1
  accepted "$tag HF2" res "$(match sf 2)" 2 1
  accepted "$tag Finale beide nicht angetreten" both "$(match final)"
  accepted "$tag Platz 3 beide nicht angetreten" both "$(match p3)"
  w1="$(q "SELECT harness.tname(team_a_id) FROM public.matches WHERE id='$(match final)';")"
  l="$(q "SELECT harness.tname(team_b_id) FROM public.matches WHERE id='$(match final)';")"
  check "$tag Sieger des Finales festlegen" "ok" "$(adv "$(match final)" "$w1")"
  check "$tag Platz 3 teilen" "ok" "$(share "$(match p3)")"
  check "$tag keine offenen Punkte mehr" "" "$(items)"
  ranking="$(finish_and_read)"
  note "$tag gespeicherter Endstand" "$ranking"
  check "$tag Platz 1 und 2" "1:$w1 2:$l" "$(cut -d' ' -f1,2 <<<"$ranking")"
  check "$tag Platz 3 geteilt" "3 3" "$(tr ' ' '\n' <<<"$ranking" | sed -n '3,4p' | cut -d: -f1 | tr '\n' ' ' | sed 's/ $//')"
  losers="$(printf '%s\n' "$q1b" \
    "$(q "SELECT harness.tname(team_b_id) FROM public.matches WHERE id='$(match qf 2)';")" \
    "$(q "SELECT harness.tname(team_b_id) FROM public.matches WHERE id='$(match qf 3)';")" \
    "$(q "SELECT harness.tname(team_b_id) FROM public.matches WHERE id='$(match qf 4)';")" | sort | tr '\n' ' ' | sed 's/ $//')"
  check "$tag Plaetze 5 bis 8 sind die vier Verlierer der Viertelfinale" "$losers" "$(places "$ranking" 5 8)"
  check "$tag alle Teams stehen im Endstand" "$(q "SELECT count(*) FROM public.teams WHERE tournament_id='$T';")" "$(wc -w <<<"$ranking" | tr -d ' ')"
}
chain_f3 "F3 4x4" "A B C D" 4 "A1-B2 C1-D2 B1-A2 D1-C2"
# 8 Gruppen: nur die Gruppensieger, Paarungen wie die Vorlage sie bildet
chain_f3 "F3 8x2" "A B C D E F G H" 2 "${QF_8X2:-A1-B1 C1-D1 E1-F1 G1-H1}"

# --- 2 Gruppen à 5: acht Teams ins Viertelfinale, bis in die Halbfinale ---------------------------------------
publish 2 5
play_groups >/dev/null
close_all "A B" 5
note "2x5 Viertelfinale" "$(qfs)"
check "2x5 Viertelfinale haben je zwei Teams" "0" "$(q "SELECT count(*) FROM public.matches WHERE tournament_id='$T' AND phase='quarterfinal' AND (team_a_id IS NULL OR team_b_id IS NULL);")"
for n in 1 2 3 4; do accepted "2x5 VF$n" res "$(match qf $n)" 2 1; done
check "2x5 Halbfinale besetzt" "0" "$(q "SELECT count(*) FROM public.matches WHERE tournament_id='$T' AND phase='semifinal' AND (team_a_id IS NULL OR team_b_id IS NULL);")"

# --- Nichtantreten eines Teams im Viertelfinale ---------------------------------------------------------------
publish 4 4
play_groups >/dev/null
close_all "A B C D" 4
accepted "Nichtantreten: VF1, Heimteam fehlt" absent_a "$(match qf 1)"
accepted "Nichtantreten: VF2" res "$(match qf 2)" 2 1
check "Nichtantreten: Halbfinale 1 = anwesendes Team gegen Sieger VF2" "B2-C1" "$(sides "$(match sf 1)")"

# --- Gruppenspiel nach Anpfiff eines Viertelfinales korrigiert -------------------------------------------------
publish 4 4
play_groups >/dev/null
close_all "A B C D" 4
check "Korrektur: VF1 anpfeifen" "accepted" "$(start "$(match qf 1)")"
before="$(qfs)"
for pair in "A1 A2" "A1 A3"; do
  r="$(q "SELECT harness.correction('olli', '$T', '${pair% *}', '${pair#* }', 0, 5);")"
  note "Korrektur $pair" "$r"
done
check "Korrektur: laufendes und uebrige Viertelfinale bleiben bis zum neuen Abschluss" "$before" "$(qfs)"
note "Korrektur: Zustand Gruppe A" "$(q "SELECT harness.gc('$T', 'A');")"
r="$(q "SELECT harness.complete('olli', '$T', 'A', 'A2,A3,A1,A4', '{}', '[]'::jsonb, '{}', match_engine.group_state('$T', 'A'), false);")"
note "Korrektur: Gruppe A neu abschliessen" "$r"
check "Korrektur: angepfiffenes VF1 behaelt seine Teams" "A1-B2" "$(sides "$(match qf 1)")"
note "Korrektur: Viertelfinale danach" "$(qfs)"
note "Korrektur: Hinweise" "$(q "SELECT harness.notices('$T');")"

# --- Viertelfinale wieder oeffnen, wenn das Halbfinale schon besetzt ist --------------------------------------
publish 4 4
play_groups >/dev/null
close_all "A B C D" 4
accepted "Wiederoeffnen: VF1" res "$(match qf 1)" 2 1
accepted "Wiederoeffnen: VF2" res "$(match qf 2)" 2 1
check "Wiederoeffnen: Halbfinale 1 besetzt" "A1-C1" "$(sides "$(match sf 1)")"
r="$(q "SELECT ko.res('olli', '$(match qf 1)', 'CORRECTION', 1, 3);")"
check "Wiederoeffnen: VF1 korrigiert (anderer Sieger)" "accepted" "$r"
check "Wiederoeffnen: offenes Halbfinale 1 bekommt den neuen Sieger" "B2-C1" "$(sides "$(match sf 1)")"
note "Wiederoeffnen: Hinweise" "$(q "SELECT harness.notices('$T');")"

echo
echo "Ergebnis: $OKS OK, $DEV Abweichung(en)."
[[ "$DEV" -eq 0 ]]
