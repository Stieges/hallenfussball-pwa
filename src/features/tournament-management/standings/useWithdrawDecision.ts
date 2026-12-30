/**
 * „Zurücknehmen“ einer Gleichstands-Entscheidung, gleich für die Gruppentabelle und den Endstand: ein Tipp, nie ein
 * stiller Fehler (Netz, Server, Ablehnung), Meldung je Entscheidung.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStandingTie } from './standingTieContext';

export function useWithdrawDecision(tournamentId: string) {
  const { t } = useTranslation('tournament');
  const tie = useStandingTie();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failed, setFailed] = useState<Record<string, string>>({});

  const withdraw = async (decisionId: string): Promise<void> => {
    if (tie === null) {
      return;
    }
    setBusyId(decisionId);
    setFailed(({ [decisionId]: _drop, ...rest }) => rest);
    try {
      const result = await tie.service.withdraw(tournamentId, decisionId);
      if (result.ok) {
        void tie.onChanged();
      } else {
        const message = result.code === 'OFFLINE' ? t('standingsTie.decided.withdrawOffline') : t('standingsTie.decided.withdrawFailed');
        setFailed((current) => ({ ...current, [decisionId]: message }));
      }
    } catch {
      setFailed((current) => ({ ...current, [decisionId]: t('standingsTie.decided.withdrawFailed') })); // Netz- oder Serverfehler: nie still
    } finally {
      setBusyId(null);
    }
  };

  return { busyId, failed, withdraw };
}
