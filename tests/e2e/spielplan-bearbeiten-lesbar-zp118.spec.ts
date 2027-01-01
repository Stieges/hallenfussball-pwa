/**
 * @ZP-118 „Im Bearbeiten-Modus am PC sind Feld und Schiedsrichter jedes Spiels lesbar“, Ebene Browser (offline).
 * Gemessen wird in jeder sichtbaren Auswahl für Feld und Schiedsrichter: Der gewählte Wert passt samt Pfeil hinein
 * (Gruppenphase und Finalrunde, 1024/1280/1440, hell und dunkel, auch mit langen Namen und zweistelligen Feldern),
 * jede Auswahl nennt Zweck und Spiel. Dazu: keine Leerfläche über der Bearbeiten-Leiste, beide Tasten der Rückfrage
 * „Konflikte gefunden“ gleich breit nebeneinander oder in voller Breite, Umschalter „Raster“.
 * Bilder nach ZP118_BILDER (sonst keine). Läuft nur im Projekt `desktop` (setzt die Fenstergröße selbst).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { buildVisualTournament, freezeClock } from './visual/helpers';

const ID = 'zp118-bearbeiten';
const teamId = (n: number): string => `00000000-0000-4000-8000-0000000118a${n}`;
const matchId = (n: number): string => `00000000-0000-4000-8000-000000118b${String(n).padStart(2, '0')}`;

const KURZ = ['FC Nordstadt', 'SV Südpark', 'TSV Westtal', 'BSC Ostring', 'SG Hafen', 'VfL Mitte'];
/** Je 50 Zeichen */
const LANG = [
  'Spielgemeinschaft Nordstadt-Hinterweidach Juniors1',
  'Sportfreunde Südpark an der Alten Ziegelei Blau 22',
  'Turnerschaft Westtal-Oberbergkirchen Nachwuchs III',
  'Ballsportclub Ostring Unterweidenbach Grün Weiß 04',
  'Spielvereinigung Hafenviertel-Speicherstadt Rot 25',
  'Verein für Leibesübungen Mittelangerdorf Gelb 1911',
];

/** Verschieden lange Namen; `gemischt`: benannte Schiedsrichter und zwei Spiele ohne, `pfeifen`: Teams pfeifen */
const GEMISCHT = ['FC Nord', LANG[1], 'SG Hafen', LANG[3], 'VfL Mitte', 'TSV Westtal'];

/** `offen`: Finalteams stehen noch nicht fest (niedrige Zeilen), letzte Zeile ohne Schiedsrichter */
type Variante = 'kurz' | 'lang' | 'gemischt' | 'pfeifen' | 'offen';

function turnier(variante: Variante, mehr: Record<string, unknown> = {}): Record<string, unknown> {
  const namen = variante === 'lang' ? LANG : variante === 'kurz' || variante === 'offen' ? KURZ : GEMISCHT;
  const ohneSr = (n: number): boolean => (variante === 'gemischt' && (n === 3 || n === 8)) || (variante === 'offen' && (n === 3 || n === 8 || n === 10));
  const [f1, f2] = variante === 'lang' ? [11, 12] : [1, 2];
  const uhr = (slot: number): string => `2026-03-14T${String(9 + Math.floor(slot / 4)).padStart(2, '0')}:${String((slot % 4) * 15).padStart(2, '0')}:00.000Z`;
  const basis = (n: number, slot: number, feld: number) => ({
    id: matchId(n), matchNumber: n, round: slot + 1, slot, field: feld, scheduledTime: uhr(slot), time: uhr(slot).slice(11, 16),
    matchStatus: 'scheduled', status: 'SCHEDULED', referee: ohneSr(n) ? undefined : variante === 'pfeifen' ? (n % 4) + 1 : (n % 2) + 1,
  });
  const team = (i: number) => ({ kind: 'team', teamId: teamId(i) });
  const gruppe = (n: number, slot: number, feld: number, g: 'A' | 'B', a: number, b: number) => ({ ...basis(n, slot, feld), phase: 'groupStage', group: g, slotA: team(a), slotB: team(b) });
  const runde = (n: number, slot: number, feld: number, phase: string, label: string, a: number, b: number) => ({ ...basis(n, slot, feld), isFinal: true, phase, label, slotA: team(a), slotB: team(b) });
  const rang = (group: string, rank: number) => ({ kind: 'pending', source: { kind: 'groupRank', group, rank } });
  const aus = (n: number, role: 'winner' | 'loser') => ({ kind: 'pending', source: { kind: 'matchResult', matchId: matchId(n), role } });
  const offen = (spiel: Record<string, unknown>, slotA: unknown, slotB: unknown) => (variante === 'offen' ? { ...spiel, slotA, slotB } : spiel);
  return buildVisualTournament({
    id: ID, title: 'Nordstadt Hallencup',
    extra: {
      groupSystem: 'groupsAndFinals', numberOfTeams: 6, numberOfGroups: 2, finals: { enabled: true },
      numberOfFields: f2,
      fields: Array.from({ length: f2 }, (_, i) => ({ id: `field-${i + 1}`, defaultName: `Feld ${i + 1}` })),
      refereeConfig: variante === 'pfeifen' ? { mode: 'teams' } : {
        mode: 'organizer', numberOfReferees: 2,
        ...(variante === 'lang' ? { refereeNames: { 1: 'Spielleitung Weißenberger-Unterholzner Nachwuchs', 2: 'Spielleitung Oberbergkirchen-Hinterweidach Zwei' } } : {}),
        ...(variante === 'gemischt' || variante === 'offen' ? { refereeNames: { 1: 'Ida', 2: 'Spielleitung Weißenberger-Unterholzner Nachwuchs' } } : {}),
      },
      teams: namen.map((name, i) => ({ id: teamId(i + 1), name, group: i < 3 ? 'A' : 'B' })),
      matches: [
        gruppe(1, 0, f1, 'A', 1, 2), gruppe(2, 0, f2, 'B', 4, 5), gruppe(3, 1, f1, 'A', 3, 1), gruppe(4, 1, f2, 'B', 6, 4),
        gruppe(5, 2, f1, 'A', 2, 3), gruppe(6, 2, f2, 'B', 5, 6),
        offen(runde(7, 3, f1, 'semifinal', '1. Halbfinale', 1, 5), rang('A', 1), rang('B', 2)),
        offen(runde(8, 3, f2, 'semifinal', '2. Halbfinale', 4, 2), rang('B', 1), rang('A', 2)),
        offen(runde(9, 4, f1, 'thirdPlace', 'Spiel um Platz 3', 5, 2), aus(7, 'loser'), aus(8, 'loser')),
        offen(runde(10, 5, f2, 'final', 'Finale', 1, 4), aus(7, 'winner'), aus(8, 'winner')),
      ],
      ...mehr,
    },
  });
}

type Seed = (d: Record<string, unknown>) => Promise<void>;
type Thema = 'light' | 'dark';

async function bearbeiten(page: Page, seed: Seed, o: { breite: number; hoehe?: number; variante?: Variante; thema?: Thema; mehr?: Record<string, unknown> }): Promise<void> {
  await freezeClock(page);
  await page.setViewportSize({ width: o.breite, height: o.hoehe ?? 900 });
  await page.addInitScript((thema) => {
    localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' }));
    localStorage.setItem('hallenfussball-theme', JSON.stringify(thema));
  }, o.thema ?? 'light');
  await seed({ tournaments: [turnier(o.variante ?? 'kurz', o.mehr)] });
  await page.goto(`/#/tournament/${ID}/schedule`);
  await page.getByTestId('schedule-edit-start').click();
  await expect(page.getByTestId('schedule-edit-save')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

interface Auswahl { name: string; wert: string; gruppe: 'gruppenphase' | 'finalrunde'; fehler: string[] }

/**
 * Misst jede sichtbare Feld-/Schiedsrichter-Auswahl der Spielliste. Zwei Bauformen: eigene Anzeige neben einer
 * durchsichtigen Auswahl (`data-select-value`) oder die Auswahl zeichnet den Wert selbst (Textbreite gegen Innenmaß).
 */
const messeAuswahlen = (page: Page): Promise<Auswahl[]> => page.evaluate(() => {
  const liste = [...document.querySelectorAll<HTMLSelectElement>('.group-stage-schedule select, .final-stage-schedule select')];
  return liste.filter((s) => s.getBoundingClientRect().width > 0).map((s) => {
    const fehler: string[] = [];
    const wert = s.selectedOptions[0]?.textContent?.trim() ?? '';
    const anzeige = s.parentElement?.querySelector<HTMLElement>('[data-select-value]');
    const huelle = (anzeige ? s.parentElement : s)!;
    const r = huelle.getBoundingClientRect();
    if (anzeige) {
      const text = anzeige.getBoundingClientRect();
      const pfeil = s.parentElement?.querySelector('svg')?.getBoundingClientRect();
      if (pfeil && (pfeil.left < r.left || pfeil.right > r.right || pfeil.top < r.top || pfeil.bottom > r.bottom)) {fehler.push('Pfeil abgeschnitten');}
      if (anzeige.textContent?.replace(/\u00a0/g, ' ').trim() !== wert) {fehler.push(`Anzeige „${anzeige.textContent}“ statt „${wert}“`);}
      if (anzeige.scrollWidth > anzeige.clientWidth + 1 || anzeige.scrollHeight > anzeige.clientHeight + 1) {fehler.push('Text abgeschnitten');}
      if (text.left < r.left - 0.5 || text.right > r.right + 0.5 || text.top < r.top - 0.5 || text.bottom > r.bottom + 0.5) {fehler.push('Text ragt heraus');}
      if (!pfeil || pfeil.width === 0) {fehler.push('kein Pfeil');} else if (text.right > pfeil.left + 0.5) {fehler.push('Pfeil verdeckt Text');}
    } else {
      const cs = getComputedStyle(s);
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const breite = ctx.measureText(wert).width;
      const links = parseFloat(cs.paddingLeft);
      const rechts = parseFloat(cs.paddingRight);
      const platz = s.clientWidth - links - rechts;
      if (breite > platz + 0.5) {fehler.push(`Text ${Math.round(breite)} px in ${Math.round(platz)} px`);}
      if (cs.backgroundImage !== 'none') {
        const versatz = /calc\(100% - ([\d.]+)px\)|right ([\d.]+)px/.exec(cs.backgroundPosition);
        const abstand = Number(versatz?.[1] ?? versatz?.[2] ?? 0);
        const pfeilLinks = s.clientWidth - abstand - parseFloat(cs.backgroundSize);
        const textEnde = cs.textAlign === 'center' ? links + (platz + Math.min(breite, platz)) / 2 : links + Math.min(breite, platz);
        if (textEnde > pfeilLinks + 0.5) {fehler.push('Pfeil verdeckt Text');}
      }
    }
    if (r.height < 44 || r.width < 44) {fehler.push(`Ziel ${Math.round(r.width)}x${Math.round(r.height)}`);}
    return { name: s.getAttribute('aria-label') ?? '', wert, gruppe: s.closest('.final-stage-schedule') ? 'finalrunde' : 'gruppenphase', fehler } as const;
  });
});

/** Seite und Tabellen laufen nicht über; Teamnamen in der Finalrunde behalten Platz für ein Wort. */
const messeBreite = (page: Page) => page.evaluate(() => ({
  seite: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  // Scrollbereich um die Finaltabelle: nichts darf seitlich gescrollt werden müssen
  tabellen: [...document.querySelectorAll<HTMLElement>('.final-stage-schedule .desktop-view')]
    .filter((v) => v.getBoundingClientRect().width > 0)
    .map((v) => v.scrollWidth - v.clientWidth),
}));

/** Seitlicher und senkrechter Überstand des Scrollbereichs um die Finaltabelle */
const messeRollbereich = (page: Page) => page.locator('.final-stage-schedule .desktop-view').evaluate((v) => ({ quer: v.scrollWidth - v.clientWidth, hoch: v.scrollHeight - v.clientHeight }));

/** Abstände der Gruppenkarte: zwischen Auswahl und Uhrzeit und um das Wort „gegen“ */
const messeAbstaende = (page: Page) => page.locator('.group-stage-schedule [data-match-card] [data-teamname]').first().evaluate((heim) => {
  const zeit = heim.previousElementSibling!;
  return {
    vorZeit: Math.round(zeit.getBoundingClientRect().left - zeit.previousElementSibling!.getBoundingClientRect().right),
    gegen: getComputedStyle(heim.nextElementSibling!).paddingLeft,
  };
});

/** Linke Kanten von Uhrzeit, Heim, Gast und Feld je Zeile (Gruppenkarten und Finaltabelle) */
const messeKanten = (page: Page) => page.evaluate(() => {
  const links = (e: Element) => Math.round(e.getBoundingClientRect().left * 2) / 2;
  const karten = [...document.querySelectorAll('.group-stage-schedule [data-match-card]')].filter((k) => k.getBoundingClientRect().width > 0).map((k) => {
    const [heim, gast] = [...k.querySelectorAll('[data-teamname]')];
    const feld = [...k.querySelectorAll('select')].at(-1)!.parentElement!;
    return [links(heim.previousElementSibling!), links(heim), links(gast), links(feld)];
  });
  const zeilen = [...document.querySelectorAll('.final-stage-schedule table tbody tr')].filter((z) => z.querySelectorAll('[data-teamname]').length === 2 && z.getBoundingClientRect().width > 0).map((z) => {
    const [heim, gast] = [...z.querySelectorAll('[data-teamname]')];
    const feld = [...z.querySelectorAll('select')].at(-1)!.parentElement!;
    return [links(heim), links(gast), links(feld)];
  });
  return { karten, zeilen };
});

async function bild(page: Page, name: string, bereich?: string): Promise<void> {
  const ordner = process.env.ZP118_BILDER;
  if (!ordner) {return;}
  mkdirSync(ordner, { recursive: true });
  const path = join(ordner, `${process.env.ZP118_STAND ?? 'nachher'}-${name}.png`);
  if (bereich) {
    await page.locator(bereich).filter({ visible: true }).first().screenshot({ path, animations: 'disabled' });
  } else {
    await page.screenshot({ path, animations: 'disabled' });
  }
}

/** Wörter ohne Bindestrich, die in einem Teamnamen auf zwei Zeilen stehen */
const geteilteWoerter = (page: Page) => page.evaluate(() => {
  const funde: string[] = [];
  for (const name of document.querySelectorAll('.group-stage-schedule [data-teamname], .final-stage-schedule [data-teamname]')) {
    if (name.getBoundingClientRect().width === 0) {continue;}
    const lauf = document.createTreeWalker(name, NodeFilter.SHOW_TEXT);
    for (let n = lauf.nextNode(); n; n = lauf.nextNode()) {
      for (const wort of (n.textContent ?? '').matchAll(/\S+/g)) {
        const bereich = document.createRange();
        bereich.setStart(n, wort.index); bereich.setEnd(n, wort.index + wort[0].length);
        if (!wort[0].includes('-') && new Set([...bereich.getClientRects()].map((r) => Math.round(r.top))).size > 1) {funde.push(wort[0]);}
      }
    }
  }
  return funde;
});

/** Auswahlkästen, die mehr als eine Zeile höher sind, als ihr eigener Wert braucht */
const ueberhoheKaesten = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.group-stage-schedule [data-select-value], .final-stage-schedule [data-select-value]')]
  .filter((w) => w.getBoundingClientRect().width > 0)
  .map((w) => ({ wert: w.textContent, ueber: Math.round(w.parentElement!.parentElement!.getBoundingClientRect().height - Math.max(44, w.getBoundingClientRect().height + 10)) }))
  .filter((k) => k.ueber > 14));

// Feste Zeitzone: die Uhrzeiten der Zeilen passen auf jedem Rechner zum Turnierbeginn im Kopf (Vorher/Nachher-Bilder)
test.use({ timezoneId: 'UTC' });

test.describe('@ZP-118 Bearbeiten-Modus: Feld und Schiedsrichter lesbar', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
  });

  test('Bilder', async ({ page, seedIndexedDB }) => {
    test.skip(!process.env.ZP118_BILDER, 'nur für die Bildseite');
    for (const [name, breite, hoehe, thema] of [['1440', 1440, 900, 'light'], ['1024', 1024, 768, 'light'], ['1440-dunkel', 1440, 900, 'dark'], ['390', 390, 844, 'light']] as const) {
      await page.context().clearCookies();
      await bearbeiten(page, seedIndexedDB, { breite, hoehe, thema });
      await bild(page, `${name}-oben`);
      await bild(page, `${name}-finalrunde`, '.final-stage-schedule');
      await bild(page, `${name}-gruppenphase`, '.group-stage-schedule');
      // Rückfrage: Spiel 2 auf das Feld von Spiel 1 legen (ohne Namen der Auswahl, damit „vorher“ dieselben Schritte geht)
      if (name === '1440' || name === '390') {
        await page.locator('.group-stage-schedule [data-match-number="2"]').filter({ visible: true }).first().locator('select').last().selectOption('1');
        await page.getByTestId('schedule-edit-save').click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
        await bild(page, `${name}-konflikt`);
      }
    }
    for (const breite of [1024, 1440]) {
      await bearbeiten(page, seedIndexedDB, { breite, variante: 'gemischt' });
      await bild(page, `${breite}-namen-finalrunde`, '.final-stage-schedule');
      await bild(page, `${breite}-namen-gruppenphase`, '.group-stage-schedule');
    }
    await bearbeiten(page, seedIndexedDB, { breite: 1440, variante: 'offen' });
    await bild(page, '1440-offen-finalrunde', '.final-stage-schedule');
    // Rückfrage nur mit Warnungen: kurze Pausen unter der Mindestpause, keine Überschneidung
    await bearbeiten(page, seedIndexedDB, { breite: 1440, mehr: { groupPhaseBreakDuration: 10 } });
    // Spiel 1 und 5 tauschen: neue kurze Pausen, aber keine Doppelbelegung
    await page.getByTestId(`swap-with-${matchId(1)}`).filter({ visible: true }).first().click();
    await page.getByTestId('swap-with-select').selectOption(matchId(5));
    await page.getByTestId('confirm-dialog-confirm').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByTestId('schedule-edit-save').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    await bild(page, '1440-warnung-konflikt');
  });

  for (const variante of ['kurz', 'lang'] as const) {
    for (const breite of [1024, 1280, 1440]) {
      for (const thema of ['light', 'dark'] as const) {
        test(`Wert samt Pfeil passt · ${variante} · ${breite} · ${thema}`, async ({ page, seedIndexedDB }) => {
          await bearbeiten(page, seedIndexedDB, { breite, variante, thema });
          const auswahlen = await messeAuswahlen(page);
          expect(auswahlen.filter((a) => a.gruppe === 'finalrunde')).toHaveLength(8);
          expect(auswahlen.filter((a) => a.gruppe === 'gruppenphase')).toHaveLength(12);
          expect(auswahlen.filter((a) => a.fehler.length > 0).map((a) => `${a.gruppe} ${a.name} „${a.wert}“: ${a.fehler.join(', ')}`)).toEqual([]);
          const masse = await messeBreite(page);
          expect(masse.seite).toBeLessThanOrEqual(0);
          for (const ueber of masse.tabellen) {expect(ueber).toBeLessThanOrEqual(0);}
        });
      }
    }
  }

  for (const breite of [390, 1440]) {
    test(`jede Auswahl nennt Zweck und Spiel · ${breite}`, async ({ page, seedIndexedDB }) => {
      await bearbeiten(page, seedIndexedDB, { breite });
      for (let n = 1; n <= 10; n++) {
        await expect(page.getByRole('combobox', { name: `Feld, Spiel ${n}`, exact: true }).filter({ visible: true })).toHaveCount(1);
      }
      // Am Handy wählt die Gruppenphase den Schiedsrichter über eine eigene Taste, nicht über eine Auswahl
      for (let n = breite < 768 ? 7 : 1; n <= 10; n++) {
        await expect(page.getByRole('combobox', { name: `Schiedsrichter, Spiel ${n}`, exact: true }).filter({ visible: true })).toHaveCount(1);
      }
    });
  }

  /** Freie Höhe zwischen dem, was über der Leiste steht (Kartenrand bzw. Phasen-Marken), und ihrem ersten Eintrag */
  const luftUeberLeiste = (page: Page) => page.evaluate(() => {
    const karte = document.querySelector<HTMLElement>('.schedule-tab-card')!;
    const stil = getComputedStyle(karte);
    const kartenInnen = karte.getBoundingClientRect().top + parseFloat(stil.paddingTop) + parseFloat(stil.borderTopWidth);
    const marken = document.querySelector<HTMLElement>('[data-testid="group-completion-top"]');
    const oberkante = marken && marken.getBoundingClientRect().height > 0 ? marken.getBoundingClientRect().bottom : kartenInnen;
    return (document.querySelector<HTMLElement>('[data-testid="schedule-unsaved-count"]')!).getBoundingClientRect().top - oberkante;
  });

  for (const breite of [1024, 1440]) {
    test(`keine Leerfläche über der Bearbeiten-Leiste, mit Phasen-Marken · ${breite}`, async ({ page, seedIndexedDB }) => {
      await bearbeiten(page, seedIndexedDB, { breite });
      // Abstand unter den Marken (16) plus Zentrierung der Zeile zur 44-px-Taste
      expect(await luftUeberLeiste(page)).toBeLessThanOrEqual(32);
    });

    test(`keine Leerfläche über der Bearbeiten-Leiste, ohne Finalrunde · ${breite}`, async ({ page, seedIndexedDB }) => {
      await page.setViewportSize({ width: breite, height: 900 });
      await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' })));
      await seedIndexedDB({ tournaments: [buildVisualTournament({ id: ID, title: 'Nordstadt Hallencup' })] });
      await page.goto(`/#/tournament/${ID}/schedule`);
      await page.getByTestId('schedule-edit-start').click();
      await expect(page.getByTestId('schedule-edit-save')).toBeVisible();
      expect(await luftUeberLeiste(page)).toBeLessThanOrEqual(16);
    });
  }

  for (const variante of ['gemischt', 'pfeifen'] as const) {
    for (const breite of [1024, 1025, 1100, 1440]) {
      test(`Uhrzeit, Teams und Feld stehen in allen Zeilen untereinander · ${variante} · ${breite}`, async ({ page, seedIndexedDB }) => {
        await bearbeiten(page, seedIndexedDB, { breite, variante });
        const { karten, zeilen } = await messeKanten(page);
        expect(karten).toHaveLength(6);
        expect(zeilen).toHaveLength(4);
        for (const liste of [karten, zeilen]) {
          for (const zeile of liste) {expect(zeile).toEqual(liste[0]);}
        }
        expect((await messeAuswahlen(page)).flatMap((a) => a.fehler)).toEqual([]);
        const masse = await messeBreite(page);
        for (const ueber of masse.tabellen) {expect(ueber).toBeLessThanOrEqual(0);}
        // @ZM-207: kein Teamname bricht mitten im Wort
        expect(await geteilteWoerter(page)).toEqual([]);
        // die Höhe eines Kastens richtet sich nach seinem eigenen Wert, nicht nach dem längsten Eintrag
        expect(await ueberhoheKaesten(page)).toEqual([]);
      });
    }
  }

  // Finalteams noch offen: niedrige Zeilen, die unsichtbaren Einträge dürfen keinen Rollbalken erzeugen
  for (const breite of [1024, 1440]) {
    test(`offene Finalteams: kein zusätzlicher Rollbalken in der Finaltabelle · ${breite}`, async ({ page, seedIndexedDB }) => {
      await bearbeiten(page, seedIndexedDB, { breite, variante: 'offen' });
      const finale = (await messeAuswahlen(page)).filter((a) => a.gruppe === 'finalrunde');
      expect(finale).toHaveLength(8);
      expect(finale.flatMap((a) => a.fehler)).toEqual([]);
      const rollen = await messeRollbereich(page);
      expect(rollen.hoch).toBeLessThanOrEqual(0);
      expect(rollen.quer).toBeLessThanOrEqual(0);
    });
  }

  // Enge Abstände bis 1024 px, darüber wachsend, ab 1088 px wie gewohnt (1025 px: Wortprüfung unten)
  for (const [breite, vorZeit, gegen] of [[1024, 8, '0px'], [1100, 16, '8px'], [1440, 16, '8px']] as const) {
    test(`Abstände in der Gruppenphase · ${breite}`, async ({ page, seedIndexedDB }) => {
      await bearbeiten(page, seedIndexedDB, { breite });
      expect(await messeAbstaende(page)).toEqual({ vorZeit, gegen });
    });
  }

  for (const breite of [360, 390]) {
    test(`Auswahl am Handy: sichtbarer Text groß, „Schiedsrichter 2“ einzeilig · ${breite}`, async ({ page, seedIndexedDB }) => {
      await bearbeiten(page, seedIndexedDB, { breite, hoehe: 844 });
      expect((await messeAuswahlen(page)).flatMap((a) => a.fehler)).toEqual([]);
      const werte = await page.locator('.final-stage-schedule .mobile-view [data-select-value]').evaluateAll((liste) => liste.map((w) => {
        const bereich = document.createRange();
        bereich.selectNodeContents(w);
        return { schrift: parseFloat(getComputedStyle(w).fontSize), zeilen: new Set([...bereich.getClientRects()].map((r) => Math.round(r.top))).size };
      }));
      expect(werte).toHaveLength(8);
      expect(werte.filter((w) => w.schrift < 16 || w.zeilen !== 1)).toEqual([]);
    });
  }

  for (const breite of [360, 390]) {
    test(`Auswahl am Handy: Schrift mindestens 16 px und Wert ganz lesbar · ${breite}`, async ({ page, seedIndexedDB }) => {
      await bearbeiten(page, seedIndexedDB, { breite, hoehe: 844, variante: 'lang' });
      const karten = (await messeAuswahlen(page)).filter((a) => a.gruppe === 'finalrunde');
      expect(karten).toHaveLength(8);
      expect(karten.filter((a) => a.fehler.length > 0).map((a) => `${a.name} „${a.wert}“: ${a.fehler.join(', ')}`)).toEqual([]);
      const schrift = await page.locator('.final-stage-schedule .mobile-view select').evaluateAll((s) => s.map((e) => parseFloat(getComputedStyle(e).fontSize)));
      expect(schrift).toHaveLength(8);
      expect(Math.min(...schrift)).toBeGreaterThanOrEqual(16);
    });
  }

  test('Tastatur: die Auswahl ist erreichbar, der Fokus sichtbar, Tippen ändert den Wert', async ({ page, seedIndexedDB }) => {
    await bearbeiten(page, seedIndexedDB, { breite: 1440 });
    const feld = page.getByRole('combobox', { name: 'Feld, Spiel 7', exact: true }).filter({ visible: true });
    const sr = page.getByRole('combobox', { name: 'Schiedsrichter, Spiel 7', exact: true }).filter({ visible: true });
    await sr.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(sr).toBeFocused();
    const rahmen = () => sr.evaluate((s) => { const c = getComputedStyle(s.parentElement!); return `${c.outlineStyle} ${c.outlineWidth}`; });
    expect(await rahmen()).toBe('solid 2px');
    await page.keyboard.press('Tab');
    await expect(sr).not.toBeFocused();
    expect(await rahmen()).not.toBe('solid 2px');
    await feld.focus();
    await page.keyboard.press('2');
    await expect(feld).toHaveValue('2');
    await expect(feld.locator('xpath=..').locator('[data-select-value]')).toHaveText('2');
  });

  for (const [breite, hoehe] of [[1440, 900], [360, 640]] as const) {
    test(`Rückfrage „Konflikte gefunden“: Tasten gleich geordnet, Haupttaste zuletzt · ${breite}`, async ({ page, seedIndexedDB }) => {
      await bearbeiten(page, seedIndexedDB, { breite, hoehe });
      await page.getByRole('combobox', { name: 'Feld, Spiel 2', exact: true }).filter({ visible: true }).selectOption('1');
      await page.getByTestId('schedule-edit-save').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      const zurueck = page.getByTestId('confirm-dialog-cancel');
      const trotzdem = page.getByTestId('confirm-dialog-confirm');
      await expect(zurueck).toBeFocused();
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      const [a, b, fuss] = await Promise.all([zurueck.boundingBox(), trotzdem.boundingBox(), page.getByTestId('schedule-conflict-actions').boundingBox()]);
      // Baustein DialogActions: nebeneinander füllen beide die Zeile, sonst je volle Breite; Haupttaste rechts bzw. unten
      expect(b!.x + b!.width).toBeCloseTo(fuss!.x + fuss!.width, 0);
      expect(a!.x).toBeCloseTo(fuss!.x, 0);
      if (Math.abs(a!.y - b!.y) < 8) {
        expect(b!.x).toBeGreaterThan(a!.x + a!.width);
      } else {
        expect(b!.y).toBeGreaterThan(a!.y);
        expect(Math.abs(a!.width - b!.width)).toBeLessThanOrEqual(1);
      }
    });
  }

  for (const breite of [360, 390, 1440]) {
    test(`Rückfrage „Konflikte gefunden“: Symbol, Kasten und Tasten auf einer Kante · ${breite}`, async ({ page, seedIndexedDB }) => {
      await bearbeiten(page, seedIndexedDB, { breite, hoehe: 844 });
      await page.getByRole('combobox', { name: 'Feld, Spiel 2', exact: true }).filter({ visible: true }).selectOption('1');
      await page.getByTestId('schedule-edit-save').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      const kanten = await page.getByTestId('schedule-conflict-dialog').evaluate((d) => {
        const r = (auswahl: string) => d.querySelector(auswahl)!.getBoundingClientRect();
        const symbol = r('[data-testid="dialog-surface-header"] span[aria-hidden]');
        const kasten = r('[data-testid="dialog-surface-body"] > div > div > div');
        const taste = r('[data-testid="confirm-dialog-confirm"]');
        return { symbol: symbol.left, kasten: kasten.left, taste: taste.left, kastenRechts: kasten.right, tasteRechts: taste.right };
      });
      expect(Math.abs(kanten.symbol - kanten.taste)).toBeLessThanOrEqual(1);
      expect(Math.abs(kanten.kasten - kanten.taste)).toBeLessThanOrEqual(1);
      expect(Math.abs(kanten.kastenRechts - kanten.tasteRechts)).toBeLessThanOrEqual(1);
    });
  }

  test('Umschalter heißt „Raster“', async ({ page, seedIndexedDB }) => {
    await bearbeiten(page, seedIndexedDB, { breite: 1440 });
    await expect(page.getByTestId('schedule-view-grid')).toHaveText('Raster');
  });
});
