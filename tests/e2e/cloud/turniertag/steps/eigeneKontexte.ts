/**
 * Schließt nach einem Durchstich-Schritt die Browser-Kontexte, die er selbst geöffnet hat (@TA-048). Playwright schließt
 * von Hand geöffnete Kontexte erst mit dem Worker; im Nikolaus-Durchstich standen beim Schritt N4e zwölf Seiten offen,
 * und der Seitenaufbau überschritt unter Last seine Ankerzeit. Fehlerbild und Trace sichert Playwright beim Schließen.
 * `asRole`-Seiten und `anonPage` gehören den Fixtures und bleiben unberührt.
 */
import type { Browser, BrowserContext } from '@playwright/test';
import type { StepContext, TurniertagStep } from './types';

export function mitEigenenKontexten(schritt: TurniertagStep['run']): TurniertagStep['run'] {
  return async (ctx: StepContext) => {
    const offen: BrowserContext[] = [];
    const browser = {
      newContext: async (optionen?: Parameters<Browser['newContext']>[0]) => {
        const kontext = await ctx.browser.newContext(optionen);
        offen.push(kontext);
        return kontext;
      },
    } as Browser; // die Schritte rufen an `browser` nur `newContext` auf
    try {
      await schritt({ ...ctx, browser });
    } finally {
      // `allSettled`: Ein Fehler beim Schließen darf den Fehler des Schritts nicht ersetzen. Laufende Routen (Serveruhr
      // des Monitors) vorher lösen, sonst meldet ihr Rest nach dem Schließen einen zweiten Fehler.
      await Promise.allSettled(
        offen.map(async (kontext) => {
          await Promise.allSettled(kontext.pages().map((seite) => seite.unrouteAll({ behavior: 'ignoreErrors' })));
          await kontext.close();
        }),
      );
    }
  };
}
