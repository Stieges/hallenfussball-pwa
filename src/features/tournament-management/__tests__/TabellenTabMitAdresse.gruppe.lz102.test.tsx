/** @LZ-102: „Zur Tabelle“ einer Klärung landet bei der genannten Gruppe (`?gruppe=B`), nicht irgendwo in der Liste. */
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { klaerungTurnier } from '../../klaerungen/__tests__/klaerungKit';

vi.mock('../TabellenTab', () => ({
  TabellenTab: () => <><span data-testid="group-state-A">A</span><span data-testid="group-state-B">B</span><span data-testid="group-head-all">alle</span></>,
}));
const { TabellenTabMitAdresse } = await import('../TabellenTabMitAdresse');

const zeige = (suche: string) => {
  const ziele: string[] = [];
  Element.prototype.scrollIntoView = function (this: Element) { ziele.push(this.getAttribute('data-testid') ?? ''); };
  render(<MemoryRouter initialEntries={[`/tournament/x/standings${suche}`]}><TabellenTabMitAdresse tournament={klaerungTurnier()} schedule={{} as never} currentStandings={[]} /></MemoryRouter>);
  return ziele;
};

describe('@LZ-102 Sprung zur Tabelle der Gruppe', () => {
  it('?gruppe=B rollt zu Gruppe B', () => { expect(zeige('?ansicht=tabelle&gruppe=B')).toEqual(['group-state-B']); });
  it('?gruppe=all rollt zum Kopf der einen Tabelle', () => { expect(zeige('?ansicht=platzierung&gruppe=all')).toEqual(['group-head-all']); });
  it('ohne ?gruppe rollt nichts', () => { expect(zeige('?ansicht=tabelle')).toEqual([]); });
});
