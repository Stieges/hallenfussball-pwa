/**
 * Freiwillige Entscheidung um Platz 1 (A5-2, @ET-068): Der Satz „per Strafstoßschießen“ steht im Abschluss-Dialog und auf
 * der Zuschauer-Seite (dort aus dem gespeicherten Endstand). Echte deutsche Texte.
 */
import { describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { render, screen } from '@testing-library/react';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { buildFinalStandingsSnapshot, type FinishReady } from '../../../core/services/finishPreparation';
import { expectedTournamentState } from '../../../core/services/lifecycle';
import { decide } from '../../../core/standings/finalStandings/__tests__/finalStandingsKit';
import { geteilterErster } from '../../../core/standings/finalStandings/__tests__/gruppenOhneFinalrundeKit';
import { H } from '../../../core/standings/finalStandings/__tests__/hallencupKit';

await initRealDeI18n();
const { FinishReadyBody } = await import('../components/FinishReadyBody');
const { FinalStandingsView } = await import('../components/FinalStandingsView');
const { shootoutNote } = await import('../model/finishSummary');

async function entschieden() {
  const t = await decide(geteilterErster(), {
    groupId: '', teamIds: [H.mitte, H.nord], order: [H.mitte, H.nord], kind: 'shootout', shootout: { winner: 4, loser: 3 },
  });
  const built = buildFinalStandingsSnapshot(t, { engineEventsById: new Map(), appVersion: 'test', computedAt: '2026-11-28T12:00:00.000+00:00' });
  if (!built.ok) { throw new Error(`Testlage: ${JSON.stringify(built.blocker)}`); }
  return { t, snapshot: built.snapshot };
}

const SATZ = 'Platz 1 per Strafstoßschießen entschieden: 4:3 gegen FC Nord';

describe('@ET-068 Ansichten', () => {
  it('@ET-068 Abschluss-Dialog: SG Mitte als Sieger mit dem Satz, kein geteilter Platz 1', async () => {
    const { t, snapshot } = await entschieden();
    const ready: FinishReady = { expectedState: expectedTournamentState(t), snapshot, warnings: [] };
    render(<FinishReadyBody ready={ready} tournament={t} />);
    const box = screen.getByTestId('finish-winner');
    expect(box).toHaveTextContent('Sieger');
    expect(box).toHaveTextContent('SG Mitte');
    expect(box.textContent?.replace(/\u00AD/g, '')).toContain(SATZ);
    expect(box).not.toHaveTextContent('geteilt');
  });

  it('@ET-081 nach einer Korrektur nennt kein Satz mehr das Strafstoßschießen; ohne Eintrag auch nicht', async () => {
    const { t, snapshot } = await entschieden();
    expect(shootoutNote(t, snapshot.ranking)).toEqual({ winner: 4, loser: 3, otherName: 'FC Nord' });
    const korrigiert = {
      ...t, matches: t.matches.map((m) => (m.slotA.kind === 'team' && m.slotA.teamId === H.nord && m.slotB.kind === 'team' && m.slotB.teamId === H.ost
        ? { ...m, scoreA: 5 } : m)),
    };
    expect(shootoutNote(korrigiert, snapshot.ranking)).toBeNull();
    expect(shootoutNote({ ...t, standingDecisions: [] }, snapshot.ranking)).toBeNull();
  });

  it('@ET-068 Zuschauer-Seite: der Satz steht an der Sieger-Karte des gespeicherten Endstands', async () => {
    const { t, snapshot } = await entschieden();
    render(<FinalStandingsView tournament={t} ranking={snapshot.ranking} provisional={false} variant="public" />);
    expect(screen.getByTestId('final-standings-winner')).toHaveTextContent(SATZ);
  });
});
