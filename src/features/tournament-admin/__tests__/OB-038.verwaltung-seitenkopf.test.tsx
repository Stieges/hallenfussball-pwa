/**
 * @OB-038 „den Seitenkopf eines Bereichs der Verwaltung → dasselbe Symbol wie im Menü“: die Überschrift zeigt das Symbol als Zeichnung, und jede Bereichsseite gibt ihrem Kopf
 * den Symbol-Baustein mit der eigenen Kennung (dieselbe Angabe wie das Menü), nie ein Zeichen als Text.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AdminCategoryIcon } from '../components/AdminCategoryIcon';
import { CategoryPage } from '../categories/shared/CategoryPage';
import { OHNE_EMOJI } from '../../../test/symbolText';
import type { AdminCategoryId } from '../types/admin.types';

const SEITEN: ReadonlyArray<[string, AdminCategoryId]> = [
  ['Dashboard', 'dashboard'], ['ActivityLog', 'activity-log'], ['Exports', 'exports'], ['TeamHelpers', 'team-helpers'],
  ['Sponsors', 'sponsors'], ['Settings', 'settings'], ['MatchCockpit', 'match-cockpit'], ['Hallenton', 'hallenton'],
  ['Visibility', 'visibility'], ['Metadata', 'metadata'], ['DangerZone', 'danger-zone'],
];

describe('@OB-038 Seitenköpfe der Verwaltung', () => {
  it.each(SEITEN)('%s: die Überschrift zeichnet das Symbol als Bild vor dem Wort', (ordner, id) => {
    render(<MemoryRouter><CategoryPage icon={<AdminCategoryIcon id={id} />} title={ordner}>Inhalt</CategoryPage></MemoryRouter>);
    const kopf = screen.getByRole('heading', { level: 1 });
    expect(kopf.querySelector('svg')).not.toBeNull();
    expect(kopf.firstElementChild?.querySelector('svg')).not.toBeNull();
    expect(kopf.textContent).toBe(ordner);
    expect(kopf.textContent).not.toMatch(OHNE_EMOJI);
  });

  it.each(SEITEN)('%s trägt im Kopf das Symbol des Bereichs „%s“', (ordner, id) => {
    const quelle = readFileSync(resolve(__dirname, `../categories/${ordner}/index.tsx`), 'utf8');
    expect(quelle).toMatch(new RegExp(`icon(=\\{|: )<AdminCategoryIcon id="${id}" />`));
  });
});
