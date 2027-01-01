#!/usr/bin/env bash
# removed-goals-parity.sh — die Falltabelle der entfallenen Tore (src/core/match/__contracts__/removed-goals.json, hf-9ld9)
# gegen die Server-Regel: public_view.match_events (Text der jüngsten Migration) in einem Wegwerf-Container mit nur der
# Ereignis-Tabelle. Die Geräteseite prüft removedGoals.table.test.ts mit derselben Datei. Exit != 0 bei Abweichung.
# Ändert nichts an der Produktion; der Container wird am Ende entfernt.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGE="supabase/postgres:17.6.1.063"
NAME="removed-goals-parity-$$"
bash "$ROOT/scripts/lib/docker-abbild.sh" "$IMAGE" || exit 1
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=postgres "$IMAGE" >/dev/null
for _ in $(seq 1 60); do
  docker exec "$NAME" psql -U postgres -h 127.0.0.1 -tAc 'SELECT 1' >/dev/null 2>&1 && break
  sleep 1
done
python3 -I - "$ROOT" <<'PY' | docker exec -i "$NAME" psql -U postgres -X -q -tA -v ON_ERROR_STOP=1 | tee "${TMPDIR:-/tmp}/$NAME.out"
import glob, json, re, sys
root = sys.argv[1]
table = json.load(open(f"{root}/src/core/match/__contracts__/removed-goals.json"))
def function(name):
    for path in sorted(glob.glob(f"{root}/supabase/migrations/*.sql"), reverse=True):
        found = re.search(r"CREATE OR REPLACE FUNCTION " + re.escape(name) + r"\(.*?\$\$;", open(path).read(), re.S)
        if found:
            return found.group(0)
    sys.exit(f"Funktion {name} nicht gefunden")
print("""CREATE SCHEMA IF NOT EXISTS public_view;
CREATE TABLE public.match_events (id uuid, match_id uuid, seq bigint, type text, team_id uuid, section int, clock_ms bigint,
  payload jsonb, target_event_id uuid, event_format int, review_state text);""")
print(function("public_view.without_nulls"))
print(function("public_view.match_events"))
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
total="$(grep -c -E '^(OK|ABWEICHUNG) ' "${TMPDIR:-/tmp}/$NAME.out" || true)"
bad="$(grep -c '^ABWEICHUNG ' "${TMPDIR:-/tmp}/$NAME.out" || true)"
rm -f "${TMPDIR:-/tmp}/$NAME.out"
echo "Fälle: $total, Abweichungen: $bad"
[[ "$total" -gt 0 && "$bad" -eq 0 ]]
