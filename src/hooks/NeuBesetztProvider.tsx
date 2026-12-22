/** Anbieter der Marke „neu besetzt“ (@TM-165), nur im Bereich der Turnierleitung; siehe `neuBesetztContext.ts`. */
import { useMemo, type ReactNode } from 'react';
import { istNeuBesetztMarkiert } from '../core/models/neuBesetzt';
import type { Match } from '../types/tournament';
import { NeuBesetztContext } from './neuBesetztContext';

export function NeuBesetztProvider({ matches, children }: { matches: readonly Pick<Match, 'id' | 'reassignedAt' | 'matchStatus'>[]; children: ReactNode }): ReactNode {
  const markiert = useMemo(() => new Set(matches.filter(istNeuBesetztMarkiert).map((m) => m.id)), [matches]);
  return <NeuBesetztContext.Provider value={markiert}>{children}</NeuBesetztContext.Provider>;
}
