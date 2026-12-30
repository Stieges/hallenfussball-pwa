/** Offene Klärungen eines Turniers (@LZ-102, @TM-116): wie die Folgen-Hinweise (`useLeitungsListe`), nur für `manageLifecycle`. */
import { readClarifications, type OffeneKlaerung } from '../../core/repositories/clarificationsCloud';
import { useLeitungsListe } from '../folgenhinweise/useLeitungsListe';

export interface KlaerungenState {
  enabled: boolean;
  online: boolean;
  /** Nur offene. */
  alle: OffeneKlaerung[];
  standVom: Date | null;
  refresh: () => Promise<void>;
  verwerfe: (id: number) => void;
}

export function useKlaerungen(tournamentId: string, { aktiv = true }: { aktiv?: boolean } = {}): KlaerungenState {
  return useLeitungsListe<OffeneKlaerung>(tournamentId, readClarifications, aktiv);
}
