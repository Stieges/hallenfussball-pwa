# shellcheck shell=bash
# Teil von scripts/public-payload-check.sh (wird dort eingebunden, nutzt dessen Helfer und Testdaten).
# Abschnitt K: ein durch Korrektur entfallenes Tor (payload.removedGoals) ist fuer Zuschauer und Monitor nicht sichtbar
# (@EK-011, @EK-039, @ZM-099; Migration 20261231_001). Eigener Container mit allen Migrationen vor 20261231_001 -- so
# steht public_view.match_events davor in der Fassung 20261212_001 (Vorher/Nachher, Rueckweg). Kommen spaeter Migrationen
# dazu, laeuft derselbe Abschnitt noch einmal als "endstand" mit ALLEN Migrationen (nur die Wirkung).
#
# Gegenproben (--gegenprobe): G22 Ausschluss fehlt, G23 aeltere statt juengste Korrektur, G24 zurueckgenommene
# Korrektur zaehlt weiter, G25 falscher Typ fuehrt zum Fehler, G26 auch Karten werden ausgeschlossen.

K_NAME="20261231_001_korrektur_entfallenes_tor.sql"
K_FILE="$MIGRATIONS_DIR/$K_NAME"
K_ROLLBACK="$REPO_ROOT/supabase/rollbacks/20261231_001_korrektur_entfallenes_tor_rollback.sql"
K_MD5_ALT="5a3f3e4f4d0b6e5fe0b19e7b64fea070"
K_MD5_NEU="13565ea286a3d28b5a6c5948d9a6e9b7"
K_SIG="public_view.match_events(uuid,boolean,boolean,boolean,boolean)"
KX="$(uuid_for match:spiel-12-korrektur)"
KY="$(uuid_for match:spiel-13-ohne-korrektur)"

k_md5() { q "SELECT md5(prosrc) FROM pg_proc WHERE oid = to_regprocedure('$1');"; }

# k_start <name> [alle] -- Baseline + Migrationen vor $K_NAME (bzw. alle), Helfer, Testdaten
k_start() {
  start_container "$1"
  psql_stdin < "$BASELINE_FILE"
  local f
  while IFS= read -r f; do
    [[ -z "$f" ]] && continue
    [[ "${2:-}" != "alle" && "$(basename "$f")" == "$K_NAME" ]] && break
    psql_stdin < "$f" >/dev/null || { echo "::error::$(basename "$f") scheitert" >&2; exit 1; }
  done <<< "$NEWER_RAW"
  setup_helpers
  setup_data
  psql_stdin <<SQL
UPDATE public.tournaments SET config = config || '{"publicEvents":true,"publicScorers":true,"publicLiveScore":true}'::jsonb WHERE id = '$T';
INSERT INTO public.matches (id, tournament_id, round, field, match_number, scheduled_start, group_letter, phase, team_a_id, team_b_id)
VALUES ('$KX', '$T', 7, 1, 21, '16:00', 'A', 'groupStage', '$FC_NORD', '$SV_SUED'),
       ('$KY', '$T', 7, 2, 22, '16:00', 'A', 'groupStage', '$FC_NORD', '$SV_SUED');
SQL
}

# k_goal <name> <typ> <team> <nummer> <clockMs>
k_goal() {
  ev "$2" "$(E "k-$1")" "{\"at\":$5,\"clockMs\":$5,\"teamId\":\"$3\",\"payload\":{\"playerNumber\":$4}}"
}
# Spiel 7 aus dem Gherkin: FC Nord #9 (hier 39, 3. Minute) und #7 (37, 8. Minute), SV Sued 35, Eigentor SV Sued 34 (9.
# Minute, zaehlt FC Nord) -> 3:1. Eigene Nummern, damit der Zwischenstand nicht mit Spiel 7 des Grundbestands zusammenfaellt.
k_play() {
  ev MATCH_START "$(E k-x-start)" '{"at":1000,"clockMs":null}'
  k_goal x-n39 GOAL "$FC_NORD" 39 180000
  k_goal x-s35 GOAL "$SV_SUED" 35 300000
  k_goal x-n37 GOAL "$FC_NORD" 37 480000
  k_goal x-own OWN_GOAL "$SV_SUED" 34 540000
  ev YELLOW_CARD "$(E k-x-gelb)" "{\"at\":560000,\"clockMs\":560000,\"teamId\":\"$FC_NORD\",\"payload\":{\"playerNumber\":31}}"
  ev MATCH_END "$(E k-x-ende)" '{"at":600000,"clockMs":600000}'
  send "$U_OLLI" "$KX"; need_accepted "Spiel 12 (3:1)" "accepted,accepted,accepted,accepted,accepted,accepted,accepted"
  ev MATCH_START "$(E k-y-start)" '{"at":1000,"clockMs":null}'
  k_goal y-n37 GOAL "$FC_NORD" 37 120000
  ev MATCH_END "$(E k-y-ende)" '{"at":600000,"clockMs":600000}'
  send "$U_OLLI" "$KY"; need_accepted "Spiel 13 (1:0)" "accepted,accepted,accepted"
}

# k_corr <name> <Nord> <Sued> [payload-Zusatz als JSON] -- CORRECTION auf Spiel 12
k_corr() {
  local base extra="${4:-}"
  [[ -z "$extra" ]] && extra='{}'
  base="$(q "SELECT public.compute_match_state('$KX') ->> 'lastScoreEventId';")"
  ev CORRECTION "$(E "k-$1")" "$(jq -cn --arg a "$FC_NORD" --arg b "$SV_SUED" --argjson x "$2" --argjson y "$3" --arg base "$base" --argjson extra "$extra" \
    '{at: 700000, clockMs: null, section: null, payload: ({scores: {($a): $x, ($b): $y}, reason: "Geheimer Grund K", basedOn: (if $base == "" then null else $base end)} + $extra)}')"
  send "$U_OLLI" "$KX"; need_accepted "Korrektur $1" "accepted"
}
# k_removed <name...> -- {"removedGoals":[ids]}
k_removed() {
  local ids=() n
  for n in "$@"; do ids+=("$(E "k-$n")"); done
  printf '%s\n' ${ids[@]+"${ids[@]}"} | jq -cRn '{removedGoals: [inputs | select(length > 0)]}'
}
k_undo() { # k_undo <name> -- die Korrektur <name> zuruecknehmen
  ev RETRACT "$(E "k-undo-$1")" "{\"at\":800000,\"clockMs\":null,\"section\":null,\"targetId\":\"$(E "k-$1")\"}"
  send "$U_OLLI" "$KX"; need_accepted "Ruecknahme $1" "accepted"
}

K_REPLY=""
k_fetch() { K_REPLY="$(pub anon null)"; }
# Nummern der Tore eines Spiels in der oeffentlichen Antwort, in Spielzeit-Reihenfolge
k_tore() { jq -r --arg id "$1" '[.matches[]? | select(.id == $id) | .events[]? | select(.type == "GOAL" or .type == "OWN_GOAL") | .number] | join(",")' <<<"$K_REPLY" 2>/dev/null; }
# Zwischenstand der Nummern 34..39: nummer=tore
k_stand() { jq -r '[.scorers[]? | select(.number >= 34 and .number <= 39) | "\(.number)=\(.goals)"] | sort | join(",")' <<<"$K_REPLY" 2>/dev/null; }
k_alles() { k_fetch; echo "$(k_tore "$KX")|$(k_tore "$KY")|$(k_stand)"; }
# Alle Ereignis-Listen aller Spiele und beide vollen Antworten (ohne server_now) als Text
k_snapshot() {
  # ohne das Lauf-Turnier der Messung: dessen Korrekturen tragen absichtlich removedGoals
  q "SELECT string_agg(m.id::text || '=' || public_view.match_events(m.id, true, true, true, true)::text, E'\n' ORDER BY m.id) FROM public.matches m WHERE m.tournament_id <> '$(uuid_for tournament:laufzeit)';"
  jq -cS 'del(.server_now)' <<<"$(pub anon null)"
  jq -cS 'del(.server_now)' <<<"$(disp anon "$T" mon-feld1 null)"
}

run_entfallenes_tor() { # run_entfallenes_tor <mit|ohne|endstand> [mutierte Datei]
  local apply="$1" file="${2:-$K_FILE}" before_w snap_before snap_after v st alle=""
  [[ "$apply" == "endstand" ]] && alle="alle"
  k_start "k-$apply-${3:-normal}" "$alle"
  k_play
  # Eine Korrektur von heute (ohne removedGoals) gehoert zum Bestand des Vorher/Nachher-Vergleichs.
  k_corr heute 2 1
  age_rows
  start_rest
  [[ "$apply" == "endstand" ]] || check S "Fassung vorher: match_events = 20261212_001, public_payload = 20261229_001" \
    "$K_MD5_ALT|bb88289d0001e171f423348acd7496ed" \
    "$(k_md5 "$K_SIG")|$(k_md5 'public_view.public_payload(uuid,bigint,text,text)')"
  k_messen vorher   # legt das Lauf-Turnier an -- vor dem Vorher-Abbild, das alle Spiele umfasst
  snap_before="$(k_snapshot)"
  local dump_before dump_after
  dump_before="$(schema_dump)"
  if [[ "$apply" == "mit" ]]; then
    psql_stdin < "$file" >/dev/null || { echo "::error::$K_NAME scheitert" >&2; exit 1; }
    snap_after="$(k_snapshot)"
    check P "Korrektur ohne removedGoals (heutiger Stand): Ereignis-Listen aller Spiele, Zuschauer- und Monitor-Antwort bytegleich" \
      "gleich" "$([[ "$snap_after" == "$snap_before" ]] && echo gleich || echo verschieden)"
  fi

  # Eigentore stehen bei keinem Schuetzen: 34 zaehlt im Zwischenstand nie.
  local alle="39,35,37,34|37|35=1,37=2,39=1"
  check P "Ausgang 3:1: alle Tore in Ereignissen und Zwischenstand" "$alle" "$(k_alles)"

  age_rows
  v="$(jq -r '.version' <<<"$(pub anon null)")"
  k_corr eigentor 2 1 "$(k_removed x-own)"
  check P "@EK-039 Eigentor als entfallend gewaehlt: nur das Eigentor fehlt" "39,35,37|37|35=1,37=2,39=1" "$(k_alles)"
  st="$(pub anon "$v")"
  check A "Teilantwort nach der Korrektur (since_version): delta mit Spiel 12, ohne das entfallene Tor" "delta|39,35,37" \
    "$(state_of "$st")|$(K_REPLY="$st"; k_tore "$KX")"

  k_corr zwei 1 1 "$(k_removed x-own x-n37)"
  check P "@EK-011 removedGoals mit #7: #7 fehlt in Ereignissen und Zwischenstand; das Tor derselben Nummer in Spiel 13 bleibt" \
    "39,35|37|35=1,37=1,39=1" "$(k_alles)"
  check P "Monitor-Antwort (display_tournament): dieselben Tore wie fuer Zuschauer" "39,35" \
    "$(K_REPLY="$(disp anon "$T" mon-feld1 null)"; k_tore "$KX")"
  k_fetch
  check P "aus der Korrektur geht nichts nach aussen (kein removedGoals, kein Grund, kein CORRECTION, keine Kennung entfallener Tore)" "0" \
    "$(grep -c -e removedGoals -e 'Geheimer Grund' -e CORRECTION -e "$(E k-x-n37)" -e "$(E k-x-own)" <<<"$K_REPLY" || true)"
  check P "@ZM-099 Schalter Ereignisse und Zwischenstand bleiben: Karte sichtbar" "31" \
    "$(jq -r --arg id "$KX" '[.matches[] | select(.id == $id) | .events[] | select(.type == "YELLOW_CARD") | .number] | join(",")' <<<"$K_REPLY")"

  k_corr ohne-feld 3 1
  check P "juengere Korrektur ohne Feld: #7 ist wieder da" "$alle" "$(k_alles)"
  k_corr wieder 1 1 "$(k_removed x-own x-n37)"
  k_corr leer 3 1 '{"removedGoals":[]}'
  check P "juengere Korrektur mit leerer Menge: #7 ist wieder da" "$alle" "$(k_alles)"

  k_corr basis 2 1 "$(k_removed x-own)"
  k_corr juengste 1 1 "$(k_removed x-own x-n37)"
  k_undo juengste
  check P "juengste Korrektur zurueckgenommen: die vorige Menge gilt" "39,35,37|37|35=1,37=2,39=1" "$(k_alles)"

  local typ name
  for name in text objekt zahl wahr nichts; do
    case "$name" in
      text) typ="{\"removedGoals\":\"$(E k-x-n37)\"}" ;;
      objekt) typ="{\"removedGoals\":{\"$(E k-x-n37)\":true}}" ;;
      zahl) typ='{"removedGoals":7}' ;;
      wahr) typ='{"removedGoals":true}' ;;
      nichts) typ='{"removedGoals":null}' ;;
    esac
    k_corr "typ-$name" 3 1 "$typ"
    check P "removedGoals ist $name: nichts ausgeschlossen, kein Fehler" "$alle" "$(k_alles)"
  done
  k_corr gemischt 2 1 "$(jq -cn --arg id "$(E k-x-n37 | tr a-f A-F)" '{removedGoals: [5, null, true, {}, [], "kein-tor", "", $id]}')"
  check P "falsche Eintraege neben einer Kennung in Grossbuchstaben: nur #7 fehlt, kein Fehler" "39,35,34|37|35=1,37=1,39=1" "$(k_alles)"

  k_corr karte 3 1 "$(k_removed x-gelb y-n37)"
  k_fetch
  check P "removedGoals nennt eine Karte und ein Tor eines anderen Spiels: beides bleibt" "$alle|31" \
    "$(k_alles)|$(jq -r --arg id "$KX" '[.matches[] | select(.id == $id) | .events[] | select(.type == "YELLOW_CARD") | .number] | join(",")' <<<"$K_REPLY")"

  # Ein Direkteintrag auf ein beendetes Spiel lehnt der Server ab (MATCH_FINISHED); er kommt erst nach „wieder oeffnen“.
  k_corr vor-eintrag 1 1 "$(k_removed x-own x-n37)"
  ev REOPEN "$(E k-x-offen)" '{"at":850000,"clockMs":null,"section":null}'
  send "$U_OLLI" "$KX"; need_accepted "Spiel 12 wieder oeffnen" "accepted"
  local base
  base="$(q "SELECT public.compute_match_state('$KX') ->> 'lastScoreEventId';")"
  ev RESULT_ENTRY "$(E k-x-direkt)" "{\"at\":900000,\"clockMs\":null,\"section\":null,\"payload\":{\"scores\":{\"$FC_NORD\":2,\"$SV_SUED\":1},\"basedOn\":\"$base\"}}"
  send "$U_OLLI" "$KX"; need_accepted "Direkteintrag nach dem Wieder-Oeffnen" "accepted"
  check P "wieder geoeffnet und spaeterer Direkteintrag: die Menge gilt weiter" "39,35|37|35=1,37=1,39=1" "$(k_alles)"

  k_messen nachher
  k_messen nachher-ohne-feld   # dieselben Daten ohne removedGoals: Vergleich zu „vorher“ bei gleicher Torzahl

  # --- Schema, Wiederholbarkeit, Rueckweg ---
  if [[ "$apply" == "mit" && "$file" == "$K_FILE" ]]; then
    check S "nachher: match_events neue Fassung, public_payload unveraendert" "$K_MD5_NEU|bb88289d0001e171f423348acd7496ed" \
      "$(k_md5 "$K_SIG")|$(k_md5 'public_view.public_payload(uuid,bigint,text,text)')"
    check S "public_view.match_events: nicht fuer anon/authenticated, STABLE, search_path fest, kein SECURITY DEFINER" \
      "false|false|s|true|false" \
      "$(q "SELECT has_function_privilege('anon', p.oid, 'EXECUTE') || '|' || has_function_privilege('authenticated', p.oid, 'EXECUTE') || '|' || p.provolatile::text || '|' || (p.proconfig @> ARRAY['search_path=public, pg_temp']) || '|' || p.prosecdef FROM pg_proc p WHERE p.oid = to_regprocedure('$K_SIG');")"
    check S "Rechte-Assertionen (db_privilege_assertions.sql) alle |t" "" \
      "$({ echo "GRANT ci_schema_reader TO postgres; SET ROLE ci_schema_reader;"; cat "$REPO_ROOT/scripts/db_privilege_assertions.sql"; } | psql_value 2>&1 | grep -v '|t$' || true)"
    dump_after="$(schema_dump)"
    set +e; psql_stdin < "$K_FILE" >/dev/null 2>&1; st=$?; set -e
    check W "20261231_001: zweites Einspielen laeuft, Schema unveraendert" "0|identisch" \
      "$st|$([[ "$(schema_dump)" == "$dump_after" ]] && echo identisch || echo verschieden)"
    before_w="$(k_md5 "$K_SIG")"
    set +e; psql_stdin < "$K_ROLLBACK" >/dev/null 2>&1; st=$?; set -e
    check X "20261231_001: Rueckweg laeuft, match_events = 20261212_001, Schema public = vorher" "0|$K_MD5_ALT|identisch" \
      "$st|$(k_md5 "$K_SIG")|$([[ "$(schema_dump)" == "$dump_before" ]] && echo identisch || echo verschieden)"
    check X "nach dem Rueckweg ist das entfallene Tor wieder sichtbar (gespeicherte Daten unveraendert)" "39,35,37,34" \
      "$(k_fetch; k_tore "$KX")"
    set +e; psql_stdin < "$K_ROLLBACK" >/dev/null 2>&1; st=$?; set -e
    check X "20261231_001: Rueckweg zweimal laeuft" "0" "$st"
    set +e; psql_stdin < "$K_FILE" >/dev/null 2>&1; st=$?; set -e
    check X "20261231_001: nach dem Rueckweg erneut einspielbar" "0|$K_MD5_NEU" "$st|$(k_md5 "$K_SIG")"
    # Fassungspruefung: eine fremde Fassung wird nicht ueberschrieben.
    psql_stdin <<<"$(q "SELECT pg_get_functiondef(to_regprocedure('$K_SIG'));" | sed 's/ORDER BY a.seq DESC/ORDER BY a.seq  DESC/');"
    before_w="$(k_md5 "$K_SIG")"
    set +e; psql_stdin < "$K_FILE" >/dev/null 2>&1; st=$?; set -e
    check W "fremde Fassung von match_events: Migration bricht ab und aendert nichts" "abgebrochen|$before_w" \
      "$([[ "$st" -ne 0 ]] && echo abgebrochen || echo gelaufen)|$(k_md5 "$K_SIG")"
    set +e; psql_stdin < "$K_ROLLBACK" >/dev/null 2>&1; st=$?; set -e
    check X "fremde Fassung: Rueckweg bricht ab und aendert nichts" "abgebrochen|$before_w" \
      "$([[ "$st" -ne 0 ]] && echo abgebrochen || echo gelaufen)|$(k_md5 "$K_SIG")"
  fi
  stop_container
}

# Laufzeit (nur Ausgabe): Turnier „Lauf“ mit 100 Spielen zu je 24 Toren/Karten und je einer Korrektur mit 6 entfallenen Toren.
k_messen() { # k_messen <vorher|nachher>
  local tp a b
  tp="$(uuid_for tournament:laufzeit)"; a="$(uuid_for team:lauf-a)"; b="$(uuid_for team:lauf-b)"
  if [[ "$1" == "vorher" ]]; then
    psql_stdin <<SQL
INSERT INTO public.tournaments (id, owner_id, title, date, start_time, number_of_teams, number_of_fields, group_phase_duration, config)
VALUES ('$tp', '$U_OLLI', 'Lauf', '2026-12-31', '10:00', 2, 2, 10, '{"publishedAt":"2026-11-01T00:00:00.000Z","publicEvents":true,"publicScorers":true,"publicLiveScore":true}');
UPDATE public.tournaments SET is_public = true, share_code = 'LAUFZT', status = 'published' WHERE id = '$tp';
INSERT INTO public.teams (id, tournament_id, name, sort_order) VALUES ('$a', '$tp', 'Team A', 1), ('$b', '$tp', 'Team B', 2);
INSERT INTO public.matches (id, tournament_id, round, field, match_number, scheduled_start, phase, team_a_id, team_b_id, match_status, score_a, score_b)
SELECT md5('lauf-m' || n)::uuid, '$tp', n, 1, n, '10:00', 'groupStage', '$a', '$b', 'finished', 10, 10 FROM generate_series(1, 100) AS n;
INSERT INTO public.match_events (id, match_id, type, team_id, payload, event_format, recorded_at, clock_ms, section, timestamp_seconds, score_home, score_away)
SELECT md5('lauf-e' || m || '-' || e)::uuid, md5('lauf-m' || m)::uuid, CASE WHEN e <= 20 THEN 'GOAL' ELSE 'YELLOW_CARD' END,
       CASE WHEN e % 2 = 0 THEN '$a' ELSE '$b' END::uuid, jsonb_build_object('playerNumber', e % 12 + 1), 1, now(), e * 1000, 1, e, 0, 0
  FROM generate_series(1, 100) AS m, generate_series(1, 24) AS e ORDER BY m, e;
INSERT INTO public.match_events (id, match_id, type, payload, event_format, recorded_at, timestamp_seconds, score_home, score_away)
SELECT md5('lauf-c' || m)::uuid, md5('lauf-m' || m)::uuid, 'CORRECTION',
       jsonb_build_object('reason', 'x', 'basedOn', NULL, 'removedGoals',
                          (SELECT jsonb_agg(md5('lauf-e' || m || '-' || e)::uuid) FROM generate_series(1, 6) AS e)),
       1, now(), 0, 7, 7
  FROM generate_series(1, 100) AS m;
ANALYZE public.match_events;
SQL
  fi
  if [[ "$1" == "nachher-ohne-feld" ]]; then
    psql_stdin <<SQL
SET session_replication_role = replica;
UPDATE public.match_events SET payload = payload - 'removedGoals'
 WHERE type = 'CORRECTION' AND match_id IN (SELECT id FROM public.matches WHERE tournament_id = '$tp');
SQL
  fi
  psql_stdin <<<"VACUUM (ANALYZE) public.match_events;"
  printf 'MESSUNG  K %-17s public_payload (100 Spiele, 2500 Ereignisse), Mittel aus 20 Laeufen: %s ms, Tore im Zwischenstand: %s\n' "$1" \
    "$(q "CREATE OR REPLACE FUNCTION harness.lauf(t uuid) RETURNS numeric LANGUAGE plpgsql AS \$f\$ DECLARE s timestamptz; i int; BEGIN PERFORM public_view.public_payload(t, NULL, 'viewer'); s := clock_timestamp(); FOR i IN 1..20 LOOP PERFORM public_view.public_payload(t, NULL, 'viewer'); END LOOP; RETURN round((extract(epoch FROM clock_timestamp() - s) * 1000 / 20)::numeric, 1); END \$f\$; SELECT harness.lauf('$tp');")" \
    "$(q "SELECT coalesce(sum((x ->> 'goals')::int), 0) FROM jsonb_array_elements(public_view.public_payload('$tp', NULL, 'viewer') -> 'scorers') AS x;")"
}

k_gegenprobe() { # setzt K_RED/K_TOTAL; je Mutation ein Lauf
  export G22_FROM="       AND NOT (ev.type IN ('GOAL', 'OWN_GOAL') AND EXISTS (SELECT 1 FROM removed d WHERE d.id = ev.id::text))"
  export G22_TO=""
  export G23_FROM="             ORDER BY c.seq DESC
             LIMIT 1) AS latest"
  export G23_TO="             ORDER BY c.seq
             LIMIT 1) AS latest"
  export G24_FROM="               AND NOT EXISTS (SELECT 1 FROM ev r WHERE r.type = 'RETRACT' AND r.target_event_id = c.id)
"
  export G24_TO=""
  export G25_FROM="CASE WHEN jsonb_typeof(c.payload -> 'removedGoals') = 'array'
                        THEN c.payload -> 'removedGoals' ELSE '[]'::jsonb END AS ids"
  export G25_TO="c.payload -> 'removedGoals' AS ids"
  export G26_FROM="       AND NOT (ev.type IN ('GOAL', 'OWN_GOAL') AND EXISTS (SELECT 1 FROM removed d"
  export G26_TO="       AND NOT (EXISTS (SELECT 1 FROM removed d"
  K_RED=0; K_TOTAL=0
  local mut
  for mut in G22 G23 G24 G25 G26; do
    MUT_KEY="$mut" python3 -c '
import os, sys
s = sys.stdin.read()
k = os.environ["MUT_KEY"]
frm = os.environ[k + "_FROM"]
if s.count(frm) != 1:
    sys.exit("Gegenprobe: Muster %s nicht genau einmal in der Migration (%d)" % (k, s.count(frm)))
sys.stdout.write(s.replace(frm, os.environ[k + "_TO"]))' < "$K_FILE" > "$WORK/$mut.sql"
    reset_counts
    echo "--- GEGENPROBE $mut ---"
    run_entfallenes_tor mit "$WORK/$mut.sql" "$(tr 'A-Z' 'a-z' <<<"$mut")"
    K_TOTAL=$((K_TOTAL + 1))
    if [[ "$(total_dev)" -gt 0 ]]; then
      echo "GEGENPROBE $mut: rot ($(total_dev) Abweichung(en)) -- wie verlangt"
      K_RED=$((K_RED + 1))
    else
      echo "::error::GEGENPROBE $mut blieb gruen (zahnlos)"
    fi
  done
}
