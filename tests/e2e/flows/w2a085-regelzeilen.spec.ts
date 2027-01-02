/**
 * @W2A-085 Die Platzierungsregeln lassen sich auf jedem Gerät ganz lesen und bedienen: gemessene Kästen (jedes Element
 * innerhalb seiner Zeile, mindestens 44 × 44), kein seitliches Verschieben, Antippen von Schalter und Pfeil, Ziehen mit der
 * Maus, ausgeschaltete Regeln mit Kontrast ≥ 4,5:1 hell und dunkel. Lokaler Dev-Server ohne Supabase; nie Produktion.
 */
import type { Locator, Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';

const WIDTHS = [360, 390, 768, 1440] as const;
const LANGUAGES = [
  { locale: 'de-DE', section: /Tabellenregeln/, list: 'Platzierungskriterien, sortierbar', off: /Kriterium deaktivieren/, on: /Kriterium aktivieren/, down: 'Nach unten verschieben' },
  { locale: 'en-US', section: /Table rules/i, list: 'Placement criteria, sortable', off: /deactivate criterion/i, on: /– activate criterion/i, down: 'Move down' },
] as const;
type Language = (typeof LANGUAGES)[number];

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
});

async function openRules(page: Page, width: number, lang: Language): Promise<Locator> {
  await page.setViewportSize({ width, height: 844 });
  await page.goto('/#/tournament/new?step=3');
  await page.getByRole('button', { name: lang.section }).click();
  const list = page.getByRole('list', { name: lang.list });
  await expect(list.getByRole('listitem')).toHaveCount(4);
  // Der Abschnitt blendet ein; erst danach ist die Deckkraft der Zeilen die, die man sieht
  await expect.poll(() => list.evaluate((el) => {
    let opacity = 1;
    for (let node: Element | null = el; node; node = node.parentElement) { opacity *= Number(getComputedStyle(node).opacity); }
    return opacity;
  })).toBe(1);
  return list;
}

/** Alles, was in einer Zeile steht, liegt ganz in ihr; Tasten sind mindestens 44 × 44; nichts läuft seitlich über. */
async function expectRowsComplete(list: Locator): Promise<void> {
  const problems = await list.evaluate((root) => {
    const out: string[] = [];
    const rows = Array.from(root.querySelectorAll('[role="listitem"]'));
    const after = document.querySelector('[data-testid="placement-after-row"]');
    for (const row of [...rows, ...(after ? [after] : [])]) {
      const frame = row.getBoundingClientRect();
      const name = row.getAttribute('aria-label') ?? 'letzte Zeile';
      if (frame.right > document.documentElement.clientWidth) { out.push(`${name}: Zeile ragt aus dem Fenster`); }
      for (const el of Array.from(row.querySelectorAll('*'))) {
        const box = el.getBoundingClientRect();
        if (box.width === 0) { continue; }
        const inside = box.left >= frame.left - 0.5 && box.right <= frame.right + 0.5 && box.top >= frame.top - 0.5 && box.bottom <= frame.bottom + 0.5;
        if (!inside) { out.push(`${name}: <${el.tagName}> "${el.textContent ?? ''}" liegt außerhalb`); }
        if (el instanceof HTMLElement && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') {
          out.push(`${name}: <${el.tagName}> "${el.textContent ?? ''}" wird abgeschnitten`);
        }
        if (el.matches('button, [role="button"]') && (box.width < 43.5 || box.height < 43.5)) { out.push(`${name}: Taste ${String(box.width)} × ${String(box.height)}`); }
      }
    }
    // Auch die Karten darum dürfen nichts verstecken
    for (let el = root.parentElement; el; el = el.parentElement) {
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible') { out.push(`seitlich verschiebbar: ${el.className}`); }
    }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) { out.push('Seite seitlich verschiebbar'); }
    return out;
  });
  expect(problems).toEqual([]);
}

const ruleNames = (list: Locator) => list.getByRole('listitem').evaluateAll((els) => els.map((el) => (el.getAttribute('aria-label') ?? '').replace(/, Position.*$/, '')));
const scrollTop = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

for (const lang of LANGUAGES) {
  test.describe(lang.locale, () => {
    test.use({ locale: lang.locale, hasTouch: true });

    for (const width of WIDTHS) {
      test(`@W2A-085 ${lang.locale} ${String(width)} px: alles in der Zeile, Schalter und Pfeil antippen`, async ({ page }) => {
        const list = await openRules(page, width, lang);
        await expectRowsComplete(list);

        // Gleiche Kanten in allen Zeilen: Griff, Pfeile links, Schalter rechts
        const edges = await list.getByRole('listitem').evaluateAll((rows) => rows.map((row) => {
          const boxes = Array.from(row.querySelectorAll('button, [role="button"]'), (b) => b.getBoundingClientRect());
          return { left: boxes.slice(0, 3).map((b) => Math.round(b.left)).join(' '), toggle: boxes.length > 3 ? Math.round(boxes[3].right) : null };
        }));
        expect(new Set(edges.map((e) => e.left)).size).toBe(1);
        // „Punkte“ hat keinen Schalter (@W2A-084); die übrigen Schalter schließen an derselben Kante ab
        expect(new Set(edges.flatMap((e) => (e.toggle === null ? [] : [e.toggle]))).size).toBe(1);

        const off = list.getByRole('button', { name: lang.off });
        for (let left = 3; left > 0; left -= 1) {
          await off.first().tap();
          await expect(off).toHaveCount(left - 1);
        }
        await expectRowsComplete(list);
        const on = list.getByRole('button', { name: lang.on });
        await expect(on).toHaveCount(3);
        await on.last().tap();
        await expect(on).toHaveCount(2);

        const names = () => list.getByRole('listitem').evaluateAll((els) => els.map((el) => (el.getAttribute('aria-label') ?? '').replace(/, [Pp]osition.*$/, '')));
        const before = await names();
        await list.getByRole('listitem').nth(1).getByRole('button', { name: lang.down }).tap();
        await expect.poll(names).toEqual([before[0], before[2], before[1], before[3]]);
      });
    }
  });
}

for (const width of [360, 1440] as const) {
  test(`@W2A-085 ${String(width)} px: Ziehen mit der Maus ordnet um`, async ({ page }) => {
    const list = await openRules(page, width, LANGUAGES[0]);
    const grip = list.getByRole('listitem').nth(0).getByRole('button', { name: 'Ziehen zum Neuordnen' });
    const target = list.getByRole('listitem').nth(1);
    // Liste in die Fenstermitte, sonst rollt dnd-kit beim Ziehen am Rand selbst
    await list.evaluate((el) => { el.scrollIntoView({ block: 'center' }); });
    const from = await grip.boundingBox();
    const to = await target.boundingBox();
    const own = await list.getByRole('listitem').nth(0).boundingBox();
    if (!from || !to || !own) { throw new Error('Element ohne Fläche'); }
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + (to.y - own.y), { steps: 12 });
    await page.mouse.up();
    await expect(list.getByRole('listitem').nth(1)).toHaveAccessibleName(/^Punkte,/);
  });
}

// Echte Berührung über CDP: nur so gilt `touch-action` (synthetische Maus-Ereignisse kennen es nicht)
test.describe('Wischen und Ziehen mit dem Finger', () => {
  test.use({ hasTouch: true });

  test('@W2A-085 390 px: nur der Griff sperrt das Rollen und zieht mit dem Finger um', async ({ page }) => {
    const list = await openRules(page, 390, LANGUAGES[0]);
    const grips = list.getByRole('button', { name: 'Ziehen zum Neuordnen' });

    // Vom Text bis zur Seite sperrt nichts das Wischen; `none` und die Greifhand hat nur der Griff
    const locked = await list.getByText('Tordifferenz').evaluate((el) => {
      const out: string[] = [];
      for (let node: Element | null = el; node; node = node.parentElement) {
        if (getComputedStyle(node).touchAction !== 'auto') { out.push(`${node.tagName} ${getComputedStyle(node).touchAction}`); }
      }
      return out;
    });
    expect(locked).toEqual([]);
    await expect(grips.first()).toHaveCSS('touch-action', 'none');
    await expect(grips.first()).toHaveCSS('cursor', 'grab');
    await expect(list.getByRole('listitem').nth(0)).toHaveCSS('cursor', 'auto');

    await list.evaluate((el) => { el.scrollIntoView({ block: 'center' }); });
    const before = await ruleNames(list);
    const grip = await grips.nth(1).boundingBox();
    const own = await list.getByRole('listitem').nth(1).boundingBox();
    const target = await list.getByRole('listitem').nth(2).boundingBox();
    if (!grip || !own || !target) { throw new Error('Element ohne Fläche'); }
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    const distance = target.y - own.y;
    const held = await scrollTop(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 12; step += 1) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (distance * step) / 12 }] });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => ruleNames(list)).toEqual([before[0], before[2], before[1], before[3]]);
    expect(await scrollTop(page)).toBe(held);
  });

  test('@W2A-085 390 px: Wischen auf dem Text einer Zeile rollt die Seite', async ({ page }) => {
    // Chromium ohne Fenster führt die nachgestellte Wischgeste nur auf macOS aus; unter Linux (CI) bewegt sich nichts
    test.skip(process.platform !== 'darwin', 'Wischgeste lässt sich nur auf macOS nachstellen; in CI gilt der Stil-Test darüber');
    const list = await openRules(page, 390, LANGUAGES[0]);
    await list.evaluate((el) => { el.scrollIntoView({ block: 'center' }); });
    const before = await ruleNames(list);
    const text = await list.getByText('Tordifferenz').boundingBox();
    if (!text) { throw new Error('Element ohne Fläche'); }
    const start = await scrollTop(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.synthesizeScrollGesture', { x: text.x + text.width / 2, y: text.y + text.height / 2, yDistance: -200, gestureSourceType: 'touch', speed: 600 });
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(start + 100);
    expect(await ruleNames(list)).toEqual(before);
  });
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    test(`@W2A-085 ${colorScheme}: ausgeschaltete Regeln sind mit mindestens 4,5:1 lesbar und nicht halb durchsichtig`, async ({ page }) => {
      const list = await openRules(page, 390, LANGUAGES[0]);
      const off = list.getByRole('button', { name: /Kriterium deaktivieren/ });
      for (let left = 3; left > 0; left -= 1) {
        await off.first().click();
        await expect(off).toHaveCount(left - 1);
      }
      await page.mouse.move(0, 0);
      const measured = await list.getByRole('listitem').evaluateAll((rows) => {
        type Rgba = [number, number, number, number];
        const parse = (value: string): Rgba => {
          const parts = (value.match(/[\d.]+/g) ?? []).map(Number);
          return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
        };
        const over = (top: Rgba, base: Rgba): Rgba => [0, 1, 2].map((i) => top[i] * top[3] + base[i] * (1 - top[3])).concat(1) as Rgba;
        const background = (el: Element): Rgba => {
          const layers: Rgba[] = [];
          for (let node: Element | null = el; node; node = node.parentElement) { layers.push(parse(getComputedStyle(node).backgroundColor)); }
          const page = parse(getComputedStyle(document.body).backgroundColor);
          return layers.reverse().reduce((base, layer) => over(layer, base), over(page, [255, 255, 255, 1]));
        };
        const luminance = (c: Rgba) => {
          const [r, g, b] = [0, 1, 2].map((i) => { const s = c[i] / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const result: { text: string; ratio: number; opacity: number }[] = [];
        for (const row of rows.slice(1)) {
          for (const el of Array.from(row.querySelectorAll('*'))) {
            const text = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? '').join('').trim();
            if (text === '') { continue; }
            const bg = background(el);
            const fg = over(parse(getComputedStyle(el).color), bg);
            const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
            let opacity = 1;
            for (let node: Element | null = el; node; node = node.parentElement) { opacity *= Number(getComputedStyle(node).opacity); }
            result.push({ text, ratio: (hi + 0.05) / (lo + 0.05), opacity });
          }
        }
        return result;
      });
      expect(measured.length).toBeGreaterThanOrEqual(10);
      expect(measured.filter((m) => m.ratio < 4.5 || m.opacity < 1)).toEqual([]);
    });
  });
}
