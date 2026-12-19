# shellcheck shell=bash
#
# rls-matrix.d/spur-speichern-eins.sh — Zeilen von 20261207_001_speichern_in_einem_schritt.sql (Weg 3, PR 2: save_tournament,
# @FU-140, @FU-126, @FU-123) fuer scripts/rls-role-matrix.sh. Per `source` eingebunden, nutzt a27_sql (spur-geraete-a27.sh),
# perm_expected(), user_id_for_id(), role_for_id(), MATRIX_IDS, T_MAIN, CONTAINER_NAME.
#
# Je Identitaet aus MATRIX_IDS (und die Rolle anon ohne Sitzung) ruft save_tournament die Turnierzeile T_MAIN mit der
# bestaetigten Basisversion auf (nie committete Transaktion). SECURITY INVOKER: dieselben Policies wie die einzelne PATCH-Anfrage.
#   Recht tournamentSettings (rolePermissions.json) -> "ok"; ohne Recht, aber das Turnier ist sichtbar -> "conflict" (wie die alte
#   Anfrage mit 0 Zeilen: der Helfer bekommt conflict wie heute); ohne Recht und unsichtbar -> "gone". Rolle anon: kein EXECUTE.
# Ohne die Migration (Gegenprobe-Modi des Hauptskripts ohne diese Datei) wird die Spur uebersprungen.

SVM_MISMATCHES=0
SVM_CELLS=0
svm_cell() { # svm_cell <Name> <erhalten> <erwartet>
  SVM_CELLS=$((SVM_CELLS + 1))
  TOTAL=$((TOTAL + 1))
  if [[ "$2" != "$3" ]]; then
    MISMATCHES=$((MISMATCHES + 1)); SVM_MISMATCHES=$((SVM_MISMATCHES + 1))
    printf 'svm  %-62s: %s!=%s\n' "$1" "$2" "$3"
  fi
}

svm_call="SELECT 'r:' || (public.save_tournament('$T_MAIN', current_setting('sv.ver')::integer, 'matrix', true, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '{}'::uuid[], '[]'::jsonb, '[]'::jsonb, '{}'::uuid[]) ->> 'status');"
svm_setup="SELECT set_config('sv.ver', (SELECT version::text FROM public.tournaments WHERE id = '$T_MAIN'), true);"

if [[ "$(docker exec "$CONTAINER_NAME" psql -U postgres -X -q -tA -c "SELECT count(*) FROM pg_proc WHERE proname = 'save_tournament'")" == "0" ]]; then
  echo "svm: save_tournament fehlt in diesem Modus (ohne die Migration) -- Spur uebersprungen"
else
  for svm_id in "${MATRIX_IDS[@]}"; do
    svm_uid="$(user_id_for_id "$svm_id")"
    svm_out="$(a27_sql authenticated "$svm_uid" "SELECT 'v:' || count(*) FROM public.tournaments WHERE id = '$T_MAIN'; $svm_call" "$svm_setup")"
    svm_vis="$( (grep -m1 '^v:' <<<"$svm_out" || echo 'v:?') | cut -c3-)"
    svm_got="$( (grep -m1 '^r:' <<<"$svm_out" || echo "r:fehler $(tr '\n' ' ' <<<"$svm_out" | cut -c1-120)") | cut -c3-)"
    if [[ "$(perm_expected "$(role_for_id "$svm_id")" tournamentSettings)" == "true" ]]; then
      svm_exp="ok"
    elif [[ "$svm_vis" -gt 0 ]]; then
      svm_exp="conflict"
    else
      svm_exp="gone"
    fi
    svm_cell "@FU-140 @FU-126 save_tournament $svm_id (Turnier sichtbar: $svm_vis)" "$svm_got" "$svm_exp"
  done
  svm_anon="$(a27_sql anon "" "$svm_call" "$svm_setup")"
  svm_cell "@FU-140 save_tournament Rolle anon ohne Sitzung: kein EXECUTE" "$(grep -qi 'permission denied' <<<"$svm_anon" && echo abgelehnt || echo "angenommen: $(tr '\n' ' ' <<<"$svm_anon" | cut -c1-80)")" "abgelehnt"
  echo "svm: $SVM_CELLS Zellen geprueft (${#MATRIX_IDS[@]} Identitaeten + anon), $SVM_MISMATCHES Abweichung(en)"
fi
