#!/usr/bin/env bash
# removed-goals-parity.sh — die Falltabelle der entfallenen Tore (src/core/match/__contracts__/removed-goals.json, hf-9ld9)
# gegen die Server-Regel: public_view.match_events (Text der jüngsten Migration) in einem Wegwerf-Container mit nur der
# Ereignis-Tabelle. Die Geräteseite prüft removedGoals.table.test.ts mit derselben Datei. Exit != 0 bei Abweichung.
# Ändert nichts an der Produktion; der Container wird am Ende entfernt. Die CI führt beides aus (removed-goals.yml, @TA-049):
#   bash scripts/removed-goals-parity.sh               jeder Fall muss übereinstimmen
#   bash scripts/removed-goals-parity.sh --gegenprobe  Server-Regel nur im Container ohne „entfallen“; Exit 0 NUR, wenn
#                                                      jeder Fall eine Zeile liefert und mindestens einer abweicht
set -euo pipefail
MODE="pruefen"
case "${1:-}" in
  "") ;;
  --gegenprobe) MODE="gegenprobe" ;;
  *) echo "::error::Unbekannte Option: $1 (erlaubt: --gegenprobe)" >&2; exit 2 ;;
esac
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGE="supabase/postgres:17.6.1.063"
NAME="removed-goals-parity-$$"
OUT="${TMPDIR:-/tmp}/$NAME.out"
TABLE="$ROOT/src/core/match/__contracts__/removed-goals.json"
CASES="$(python3 -I -c 'import json,sys; print(len(json.load(open(sys.argv[1]))["cases"]))' "$TABLE")"
[[ "$CASES" -gt 0 ]] || { echo "::error::Falltabelle ohne Fälle – nichts geprüft." >&2; exit 1; }
bash "$ROOT/scripts/lib/docker-abbild.sh" "$IMAGE" || exit 1
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -f "$OUT"' EXIT
docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=postgres "$IMAGE" >/dev/null
READY=0
for _ in $(seq 1 60); do
  if docker exec "$NAME" psql -U postgres -h 127.0.0.1 -tAc 'SELECT 1' >/dev/null 2>&1; then READY=1; break; fi
  sleep 1
done
[[ "$READY" -eq 1 ]] || { echo "::error::Postgres wurde nach 60 s nicht bereit – nichts geprüft." >&2; docker logs "$NAME" 2>&1 | tail -30 >&2; exit 1; }
python3 -I - "$ROOT" "$MODE" <<'PY' | docker exec -i "$NAME" psql -U postgres -X -q -tA -v ON_ERROR_STOP=1 | tee "$OUT"
import glob, json, re, sys
root, mode = sys.argv[1], sys.argv[2]
table = json.load(open(f"{root}/src/core/match/__contracts__/removed-goals.json"))
# Jüngste Definition: letzte in der jüngsten Datei. Steht dort eine Schreibweise, die das Muster nicht ganz erfasst
# (ohne OR REPLACE, kleingeschrieben, anderes $-Zeichen), wird abgebrochen statt still eine ältere Fassung zu prüfen.
def function(name):
    for path in sorted(glob.glob(f"{root}/supabase/migrations/*.sql"), reverse=True):
        text = open(path).read()
        heads = re.findall(r"(?im)^\s*CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+" + re.escape(name) + r"\s*\(", text)
        if not heads:
            continue
        found = re.findall(r"CREATE OR REPLACE FUNCTION " + re.escape(name) + r"\((?:(?!\bCREATE\b).)*?\bAS \$\$(?:(?!\$\$).)*\$\$;", text, re.S)
        if len(found) != len(heads):
            sys.exit(f"{path}: Definition von {name} nicht lesbar")
        return found[-1]
    sys.exit(f"Funktion {name} nicht gefunden")
print("""CREATE SCHEMA IF NOT EXISTS public_view;
CREATE TABLE public.match_events (id uuid, match_id uuid, seq bigint, type text, team_id uuid, section int, clock_ms bigint,
  payload jsonb, target_event_id uuid, event_format int, review_state text);""")
print(function("public_view.without_nulls"))
match_events = function("public_view.match_events")
if mode == "gegenprobe":
    rule = "EXISTS (SELECT 1 FROM removed d WHERE d.id = ev.id::text)"
    if match_events.count(rule) != 1:
        sys.exit(f"Gegenprobe: Muster nicht genau einmal in public_view.match_events ({match_events.count(rule)})")
    match_events = match_events.replace(rule, "false")
print(match_events)
goals = table["goals"]
def resolve(v):
    if isinstance(v, str) and v.startswith("$"):
        key = v[1:]; gid = goals[key.lower()]["id"]
        return gid if key == key.lower() else gid.upper()
    if isinstance(v, list):
        return [resolve(x) for x in v]
    if isinstance(v, dict):
        return {resolve(k): x for k, x in v.items()}
    return v
def lit(v):
    return "'" + str(v).replace("'", "''") + "'"
for c, case in enumerate(table["cases"]):
    match = f"00000000-0000-4000-9000-{c:012d}"
    rows, corrections = [], []
    def row(eid, typ, payload, target=None):
        rows.append((eid, typ, payload, target))
    for g in goals.values():
        row(g["id"], g["type"], {"playerNumber": g["number"]})
    for i, step in enumerate(case["steps"]):
        eid = f"00000000-0000-4000-a000-{c:06d}{i:06d}"
        if step["step"] == "retract":
            row(eid, "RETRACT", {}, corrections[step["of"]])
            continue
        payload = {}
        if "raw" in step:
            payload["removedGoals"] = resolve(step["raw"])
        elif "removed" in step:
            payload["removedGoals"] = [goals[n]["id"] for n in step["removed"]]
        corrections.append(eid)
        row(eid, "CORRECTION", payload)
    for n, (eid, typ, payload, target) in enumerate(rows):
        print(f"INSERT INTO public.match_events (id, match_id, seq, type, payload, target_event_id, event_format) VALUES "
              f"({lit(eid)}, {lit(match)}, {n}, {lit(typ)}, {lit(json.dumps(payload))}::jsonb, {lit(target) if target else 'NULL'}, 1);")
    expected = sorted(goals[n]["id"] for n in case["visible"])
    print(f"""SELECT CASE WHEN actual = ARRAY[{','.join(map(lit, expected))}]::text[] THEN 'OK ' ELSE 'ABWEICHUNG ' END || {lit(case['name'])} || CASE WHEN actual = ARRAY[{','.join(map(lit, expected))}]::text[] THEN '' ELSE ' -> ' || actual::text END
  FROM (SELECT coalesce(array_agg(x ->> 'id' ORDER BY x ->> 'id'), ARRAY[]::text[]) AS actual
          FROM jsonb_array_elements(public_view.match_events({lit(match)}, true, false, false, true)) AS x) AS a;""")
PY
total="$(grep -c -E '^(OK|ABWEICHUNG) ' "$OUT" || true)"
bad="$(grep -c '^ABWEICHUNG ' "$OUT" || true)"
echo "Fälle: $total von $CASES, Abweichungen: $bad"
[[ "$total" -eq "$CASES" ]] || { echo "::error::Nicht jeder Fall lieferte eine Zeile." >&2; exit 1; }
if [[ "$MODE" == "gegenprobe" ]]; then
  [[ "$bad" -gt 0 ]] || { echo "::error::Gegenprobe zahnlos: kein Fall weicht ab." >&2; exit 1; }
  echo "Gegenprobe: rot wie verlangt."
  exit 0
fi
[[ "$bad" -eq 0 ]]
