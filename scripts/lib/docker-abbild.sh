#!/usr/bin/env bash
#
# docker-abbild.sh <abbild> [<abbild> ...] — stellt Container-Abbilder vor dem ersten `docker run` bereit (@TA-045).
#
# Warum: Oeffentliche Verzeichnisse haben Mengengrenzen („Data limit exceeded“, „Rate exceeded“); ein Pruefskript brach
# dann ab, bevor es etwas geprueft hatte (Befund C-CI-ABBILD-LADEGRENZE). Ablauf je Abbild:
#   schon da                 -> nichts laden
#   Ladegrenze / Netzfehler  -> nach kurzer Wartezeit erneut, danach naechste Quelle mit derselben Version
#   Version gibt es nicht    -> sofort Abbruch, ohne weitere Versuche
#   alle Quellen verweigern  -> Exit 1, „nichts geprueft“
# Kam das Abbild aus einer zweiten Quelle, bekommt es per `docker tag` den angefragten Namen: Die Aufrufer starten
# unveraendert ihr eigenes $..._IMAGE. Keine Anmeldung, keine Geheimnisse.
#
# Umgebung: ABBILD_VERSUCHE (je Quelle, Vorgabe 2), ABBILD_WARTEZEIT (Sekunden, Vorgabe 15, waechst je Versuch),
#           DOCKER_PLATFORM (wie in den Aufrufern).
set -uo pipefail

VERSUCHE="${ABBILD_VERSUCHE:-2}"
WARTEZEIT="${ABBILD_WARTEZEIT:-15}"
PLATTFORM="${DOCKER_PLATFORM:-}"

# Quellen mit demselben Inhalt, die angefragte zuerst. Gleiche Digests nachgeprueft (25.12.2026, `docker manifest
# inspect`) fuer postgrest:v16.2 sowie postgres:17.6.1.063 und :17.6.1.167. Bei neuer Version erneut vergleichen.
# supabase/postgrest auf Docker Hub hat v16.2 nicht und steht deshalb nicht in der Liste.
quellen() {
  local ref="$1" name q
  local -a alle=()
  case "$ref" in
    public.ecr.aws/supabase/postgrest:* | ghcr.io/supabase/postgrest:*)
      name="supabase/postgrest:${ref##*:}"
      alle=("public.ecr.aws/$name" "ghcr.io/$name") ;;
    supabase/postgres:* | ghcr.io/supabase/postgres:* | public.ecr.aws/supabase/postgres:*)
      name="supabase/postgres:${ref##*:}"
      alle=("$name" "ghcr.io/$name" "public.ecr.aws/$name") ;;
  esac
  echo "$ref"
  for q in ${alle[@]+"${alle[@]}"}; do [[ "$q" == "$ref" ]] || echo "$q"; done
}

vorhanden() {
  local ist
  ist="$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$1" 2>/dev/null)" || return 1
  [[ -z "$PLATTFORM" || "$PLATTFORM" == "$ist" || "$PLATTFORM" == "$ist"/* ]]
}

abbruch() { echo "::error::$* – nichts geprüft." >&2; exit 1; }

bereitstellen() {
  local ref="$1" quelle n aus meldung
  vorhanden "$ref" && return 0
  for quelle in $(quellen "$ref"); do
    for ((n = 1; n <= VERSUCHE; n++)); do
      if aus="$(docker pull ${PLATTFORM:+--platform "$PLATTFORM"} "$quelle" 2>&1)"; then
        if [[ "$quelle" != "$ref" ]]; then
          docker tag "$quelle" "$ref" || abbruch "Abbild $quelle ließ sich nicht als $ref benennen"
        fi
        echo "Abbild $ref geladen aus Quelle $quelle (Versuch $n)." >&2
        return 0
      fi
      meldung="$(grep -v '^[[:space:]]*$' <<<"$aus" | tail -n 1)"
      echo "Abbild nicht geladen: Quelle $quelle, Versuch $n von $VERSUCHE: $meldung" >&2
      if grep -qiE 'cannot connect to the docker daemon' <<<"$aus"; then abbruch "Docker ist nicht erreichbar"; fi
      if grep -qiE 'manifest unknown|manifest for [^ ]+ not found|: not found$' <<<"$meldung"; then
        # Fehlt die Version an der angefragten Quelle, gibt es sie nicht. Eine Ersatzquelle ohne sie wird nur uebergangen.
        [[ "$quelle" == "$ref" ]] && abbruch "Abbild $ref gibt es nicht ($meldung), keine weiteren Versuche"
        break
      fi
      if ((n < VERSUCHE)); then sleep $((WARTEZEIT * n)); fi
    done
  done
  abbruch "Abbild $ref ließ sich aus keiner Quelle laden ($(quellen "$ref" | paste -sd ' ' -))"
}

command -v docker >/dev/null 2>&1 || abbruch "docker fehlt"
[[ $# -gt 0 ]] || abbruch "Aufruf ohne Abbild"
for abbild in "$@"; do bereitstellen "$abbild"; done
