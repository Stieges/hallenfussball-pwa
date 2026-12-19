#!/usr/bin/env bash
# Installiert die Systempakete für Playwright (@TA-041). Aufruf: playwright-systempakete.sh <browser> <cache-hit>
#
# Warum: Auf manchen Runner-Abbildern fehlen die Ubuntu-Paketquellen ganz (nur eine fremde Paketquelle, nicht Ubuntu, ist
# eingetragen). Die Schriftpakete liegen in „universe“; ein weiteres „apt-get update“ hilft dann nicht, die Installation
# endet mit „Unable to locate package“. Dieses Skript
#   1. ergänzt eine fehlende Ubuntu-Quelle mit „universe“ (deb822, Release aus /etc/os-release),
#   2. schaltet fremde Quellen für diesen Lauf ab (die Browser-Pakete brauchen sie nicht; eine unerreichbare oder nicht
#      mehr signierte Fremdquelle lässt „apt-get update“ sonst scheitern – Runner sind Wegwerf-Maschinen).
#      Nebenwirkung: Die fremde Quelle bleibt für den Rest des Jobs aus; ein späterer Schritt, der ein Paket aus ihr
#      braucht, findet es nicht,
#   3. liest die Ubuntu-Quellen mit „--error-on=any“ (auch Teilausfälle brechen ab), nennt die gelesenen Quellen und
#      bricht hart ab, wenn „universe“ nicht gelesen wurde,
#   4. ruft erst dann „playwright install-deps“ (bei Cache-Treffer) bzw. „install --with-deps“ auf.
# Nur für die Prüfung im Container: PW_APT_DIR, PW_OS_RELEASE, PW_UBUNTU_MIRROR, PW_UBUNTU_SECURITY und
# PW_SYSPAKETE_NUR_QUELLEN=1 (endet nach dem Lesen der Quellen, ohne Playwright).
set -euo pipefail

browser="${1:?Browser fehlt (z. B. chromium)}"
cache_hit="${2:-false}"
apt_dir="${PW_APT_DIR:-/etc/apt}"
os_release="${PW_OS_RELEASE:-/etc/os-release}"
spiegel="${PW_UBUNTU_MIRROR:-http://archive.ubuntu.com/ubuntu}"
sicherheit="${PW_UBUNTU_SECURITY:-http://security.ubuntu.com/ubuntu}"
ubuntu_muster='(archive|security|ports)\.ubuntu\.com|apt-mirrors\.txt'

als_root() { if [ "$(id -u)" -eq 0 ]; then "$@"; else sudo "$@"; fi; }
aktiv() { grep -vE '^[[:space:]]*(#|$)' "$1" || true; }
abbruch() { echo "::error::$*" >&2; exit 1; }

[ -r "$os_release" ] || abbruch "Systempakete: $os_release nicht lesbar"
# shellcheck disable=SC1090
kennung="$(. "$os_release" && echo "${ID:-}")"
codename="$(. "$os_release" && echo "${VERSION_CODENAME:-}")"
[ "$kennung" = "ubuntu" ] && [ -n "$codename" ] || abbruch "Systempakete: kein Ubuntu-Release erkannt (ID=$kennung, VERSION_CODENAME=$codename)"

dateien=()
for d in "$apt_dir"/sources.list "$apt_dir"/sources.list.d/*.sources "$apt_dir"/sources.list.d/*.list; do
  [ -f "$d" ] && dateien+=("$d")
done

ubuntu_vorhanden=false
universe_vorhanden=false
fremde=()
for d in "${dateien[@]}"; do
  inhalt="$(aktiv "$d")"
  if printf '%s\n' "$inhalt" | grep -qE "$ubuntu_muster"; then
    if printf '%s\n' "$inhalt" | grep -qiE '^Enabled:[[:space:]]*no'; then continue; fi
    ubuntu_vorhanden=true
    if printf '%s\n' "$inhalt" | grep -qw universe; then universe_vorhanden=true; fi
  elif [ -n "$inhalt" ] && [ "$d" != "$apt_dir/sources.list" ]; then
    fremde+=("$d")
  fi
done

for d in ${fremde[@]+"${fremde[@]}"}; do
  echo "Systempakete: fremde Paketquelle für diesen Lauf abgeschaltet: $d"
  als_root mv "$d" "$d.ci-abgeschaltet"
done

if [ "$universe_vorhanden" = false ]; then
  komponenten="main universe"
  [ "$ubuntu_vorhanden" = true ] && komponenten="universe"
  echo "Systempakete: keine Ubuntu-Quelle mit universe eingetragen, ergänze $codename ($komponenten)"
  ziel="$apt_dir/sources.list.d/ubuntu-ci-universe.sources"
  als_root mkdir -p "$apt_dir/sources.list.d"
  printf 'Types: deb\nURIs: %s\nSuites: %s %s-updates\nComponents: %s\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n\nTypes: deb\nURIs: %s\nSuites: %s-security\nComponents: %s\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n' \
    "$spiegel" "$codename" "$codename" "$komponenten" "$sicherheit" "$codename" "$komponenten" \
    | als_root tee "$ziel" >/dev/null
fi

echo "Systempakete: lese die Paketlisten"
als_root apt-get update --error-on=any \
  || abbruch "Systempakete: Lesen der Ubuntu-Paketquellen gescheitert (apt-get update), Abbruch ohne Pakete"

echo "Systempakete: gelesene Paketquellen (Quelle, Release, Komponente):"
quellen="$(apt-get indextargets --format '$(SITE) $(RELEASE) $(COMPONENT)' | sort -u)"
printf '%s\n' "$quellen"
printf '%s\n' "$quellen" | grep -qw universe \
  || abbruch "Systempakete: keine Ubuntu-Quelle mit universe gelesen, Abbruch ohne Pakete"

[ "${PW_SYSPAKETE_NUR_QUELLEN:-0}" = "1" ] && exit 0

if [ "$cache_hit" = "true" ]; then
  npx playwright install-deps "$browser"
else
  npx playwright install --with-deps "$browser"
fi
