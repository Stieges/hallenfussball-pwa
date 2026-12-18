/**
 * @SL-103, @SL-104, @OB-009 (Befund C-KO-ENTSCHEIDUNG-HAENGT), Ebene [App]: Umbau des Strafstoß-Dialogs nach Mockup A „Aufgabe zuerst“
 * (Daniel 18.12.): Aufgabe oben, Punktreihe je Team, nur SVG-Symbole, Farbe nie allein, Rundenzahl aus der Einstellung,
 * Sudden Death danach, kein Verlaufskasten, Schließen-X, ein Tipp auf die Abdunkelung schließt nicht.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { PenaltyShootoutDialog, type PenaltyShot } from '../components/Tiebreaker/PenaltyShootoutDialog';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const schuss = (round: number, team: 'home' | 'away', scored: boolean, shooterNumber?: number): PenaltyShot => ({ round, team, scored, ...(shooterNumber !== undefined ? { shooterNumber } : {}) });

function zeige(shots: PenaltyShot[], extra: { rounds?: number; entschieden?: boolean } = {}) {
  const onCancel = vi.fn();
  const onRecordShot = vi.fn();
  const onFinish = vi.fn();
  render(
    <PenaltyShootoutDialog
      homeTeamName="FC Nord" awayTeamName="SC Ost" shots={shots} entschieden={extra.entschieden ?? false} rounds={extra.rounds}
      onRecordShot={onRecordShot} onFinish={onFinish} onCancel={onCancel} onUndoShot={vi.fn()}
    />,
  );
  return { onCancel, onRecordShot, onFinish };
}

describe('@SL-103 [App] Dialog „Aufgabe zuerst“: Punktreihe statt Tabelle, keine Textliste', () => {
  it('Treffer, Daneben, offen und am Schuss haben je ein eigenes Symbol (Farbe nie allein) und eine Beschriftung', () => {
    zeige([schuss(1, 'home', true, 7), schuss(1, 'away', false)]);
    const treffer = screen.getByTestId('penalty-shot-1-home');
    const daneben = screen.getByTestId('penalty-shot-1-away');
    const jetzt = screen.getByTestId('penalty-shot-2-home');
    const offen = screen.getByTestId('penalty-shot-2-away');
    expect([treffer, daneben, jetzt, offen].map((m) => m.getAttribute('data-state'))).toEqual(['scored', 'missed', 'current', 'open']);
    expect(treffer.querySelector('svg')).not.toBeNull();
    expect(daneben.querySelector('svg')).not.toBeNull();
    expect(jetzt.querySelector('svg')).not.toBeNull();
    expect(offen.querySelector('svg')).toBeNull();
    expect(treffer).toHaveAccessibleName('Treffer FC Nord, #7');
    expect(daneben).toHaveAccessibleName('Fehlschuss SC Ost');
    expect(jetzt).toHaveAccessibleName('FC Nord, Runde 2: am Schuss');
    expect(offen).toHaveAccessibleName('SC Ost, Runde 2: offen');
  });

  it('Keine Emoji und keine Sonderzeichen als Symbol im ganzen Dialog', () => {
    zeige([schuss(1, 'home', true), schuss(1, 'away', false)]);
    expect(screen.getByTestId('penalty-shootout-dialog').textContent).not.toMatch(/[⚽✖✓✔↶✗×]/u);
  });

  it('Kein Verlaufskasten: keine Textliste „Treffer FC Nord, #7“ mehr im Dialog', () => {
    zeige([schuss(1, 'home', true, 7), schuss(1, 'away', false)]);
    expect(screen.queryByTestId('penalty-log')).toBeNull();
    expect(screen.queryByTestId('penalty-log-eintrag')).toBeNull();
  });

  it('Die Schützennummer steht klein unter dem Punkt des Schusses, nur wenn sie eingetragen ist', () => {
    zeige([schuss(1, 'home', true, 7), schuss(1, 'away', false)]);
    expect(screen.getByTestId('penalty-shot-1-home-nr')).toHaveTextContent('7');
    expect(screen.queryByTestId('penalty-shot-1-away-nr')).toBeNull();
  });

  it('Der Stand steht kompakt neben dem Teamnamen; die Legende erklärt alle Zeichen', () => {
    zeige([schuss(1, 'home', true), schuss(1, 'away', false)]);
    expect(within(screen.getByTestId('penalty-row-home')).getByText('FC Nord')).toBeInTheDocument();
    expect(screen.getByTestId('penalty-score-home')).toHaveTextContent('1');
    expect(screen.getByTestId('penalty-score-away')).toHaveTextContent('0');
    const legende = screen.getByTestId('penalty-legend');
    ['Treffer', 'Daneben', 'offen', 'am Schuss'].forEach((w) => { expect(legende).toHaveTextContent(w); });
  });

  it('Die Ansage steht groß oben („Runde 2 · FC Nord schießt“) und wird höflich vorgelesen', () => {
    zeige([schuss(1, 'home', true), schuss(1, 'away', false)]);
    const ansage = screen.getByTestId('penalty-prompt');
    expect(ansage).toHaveTextContent('Runde 2 · FC Nord schießt');
    expect(ansage).toHaveAttribute('aria-live', 'polite');
  });

  it('Der Fokus liegt beim Öffnen auf TOR, nicht auf dem Nummernfeld und nicht auf dem Schließen-X', () => {
    zeige([]);
    expect(screen.getByTestId('penalty-shot-scored')).toHaveFocus();
  });
});

describe('@SL-103 [App] Rundenzahl und Sudden Death richten sich nach der Einstellung (1 bis 5)', () => {
  it.each([1, 3, 5])('%i Runden eingestellt: die Punktreihe zeigt genau %i Runden je Team', (n) => {
    zeige([], { rounds: n });
    for (let r = 1; r <= n; r += 1) { expect(screen.getByTestId(`penalty-shot-${r}-home`)).toBeInTheDocument(); }
    expect(screen.queryByTestId(`penalty-shot-${n + 1}-home`)).toBeNull();
    expect(screen.queryByTestId('penalty-sudden-death')).toBeNull();
  });

  it('1 Runde eingestellt, 1:1 nach beiden Schüssen: es geht in Runde 2 weiter (Sudden Death, gekennzeichnet)', () => {
    zeige([schuss(1, 'home', true), schuss(1, 'away', true)], { rounds: 1 });
    expect(screen.getByTestId('penalty-prompt')).toHaveTextContent('Runde 2 · FC Nord schießt');
    expect(screen.getByTestId('penalty-sudden-death')).toHaveTextContent('Sudden Death');
    expect(screen.getByTestId('penalty-shot-2-home')).toHaveAttribute('data-state', 'current');
    expect(screen.getByTestId('penalty-shot-scored')).toBeInTheDocument();
    expect(screen.getByTestId('penalty-legend')).toHaveTextContent('ab 2: Sudden Death');
  });

  it('3 Runden eingestellt, 3:3: Sudden Death ab Runde 4, die Reihe wächst', () => {
    const s = [1, 2, 3].flatMap((r) => [schuss(r, 'home', true), schuss(r, 'away', true)]);
    zeige(s, { rounds: 3 });
    expect(screen.getByTestId('penalty-shot-4-home')).toHaveAttribute('data-state', 'current');
    expect(screen.getByTestId('penalty-sudden-death')).toBeInTheDocument();
  });

  it('Ungesteuerter Betrieb mit 1 Runde: Treffer und Fehlschuss entscheiden sofort, bei 1:1 geht es weiter', async () => {
    const onRecordShot = vi.fn();
    render(<PenaltyShootoutDialog homeTeamName="FC Nord" awayTeamName="SC Ost" rounds={1} onRecordShot={onRecordShot} onFinish={vi.fn()} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByTestId('penalty-shot-scored'));
    await userEvent.click(screen.getByTestId('penalty-shot-scored'));
    expect(screen.queryByTestId('penalty-finish')).toBeNull();
    expect(screen.getByTestId('penalty-prompt')).toHaveTextContent('Runde 2');
  });

  it('Ungesteuerter Betrieb mit 1 Runde: 1:0 nach beiden Schüssen steht der Sieger fest', async () => {
    render(<PenaltyShootoutDialog homeTeamName="FC Nord" awayTeamName="SC Ost" rounds={1} onRecordShot={vi.fn()} onFinish={vi.fn()} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByTestId('penalty-shot-scored'));
    await userEvent.click(screen.getByTestId('penalty-shot-missed'));
    expect(screen.getByTestId('penalty-finish')).toBeInTheDocument();
  });
});

describe('@SL-103 [App] Schließen: X im Kopf wie „Abbrechen“, die Abdunkelung schließt nicht', () => {
  it('Das Schließen-X im Kopf tut dasselbe wie „Abbrechen“', async () => {
    const { onCancel } = zeige([schuss(1, 'home', true)]);
    await userEvent.click(screen.getByTestId('penalty-close'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByTestId('penalty-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('Ein Tipp auf die dunkle Fläche schließt das Blatt nicht', () => {
    const { onCancel } = zeige([schuss(1, 'home', true)]);
    const scrim = screen.getByTestId('penalty-shootout-dialog').parentElement!;
    fireEvent.click(scrim);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('Bei feststehendem Sieger gibt es die Siegerzeile und „Strafstoßschießen beenden“ statt TOR/DANEBEN', () => {
    zeige([schuss(1, 'home', true), schuss(1, 'away', false)], { rounds: 1, entschieden: true });
    expect(screen.getByTestId('penalty-winner')).toHaveTextContent('FC Nord gewinnt das Strafstoßschießen!');
    expect(screen.queryByTestId('penalty-shot-scored')).toBeNull();
    expect(screen.getByTestId('penalty-finish')).toHaveTextContent('Strafstoßschießen beenden');
  });
});
