// @TA-048: Die Nikolaus-Schritte schließen die Browser-Kontexte, die sie selbst öffnen. Offene Seiten aus früheren
// Schritten bremsten den Seitenaufbau im Durchstich bis über seine Ankerzeit.
import type { Browser, BrowserContext } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { mitEigenenKontexten } from '../turniertag/steps/eigeneKontexte';
import type { StepContext } from '../turniertag/steps/types';

function fake(closeFehler?: Error) {
  const zustand: { offen: boolean }[] = [];
  const browser = {
    newContext: () => {
      const k = { offen: true };
      zustand.push(k);
      return Promise.resolve({
        pages: () => [],
        close: () => {
          k.offen = false;
          return closeFehler ? Promise.reject(closeFehler) : Promise.resolve();
        },
      } as unknown as BrowserContext);
    },
  } as unknown as Browser;
  const ctx = { browser } as StepContext;
  return { ctx, zustand };
}

describe('@TA-048 mitEigenenKontexten', () => {
  it('schließt nach dem Schritt alle selbst geöffneten Kontexte', async () => {
    const { ctx, zustand } = fake();
    await mitEigenenKontexten(async ({ browser }) => {
      await browser.newContext();
      await browser.newContext();
      expect(zustand.map((k) => k.offen)).toEqual([true, true]); // während des Schritts offen
    })(ctx);
    expect(zustand.map((k) => k.offen)).toEqual([false, false]);
  });

  it('schließt auch beim Scheitern und reicht den Fehler des Schritts durch, nicht den vom Schließen', async () => {
    const { ctx, zustand } = fake(new Error('Schließen kaputt'));
    const lauf = mitEigenenKontexten(async ({ browser }) => {
      await browser.newContext();
      throw new Error('eigentlicher Testfehler');
    })(ctx);
    await expect(lauf).rejects.toThrow('eigentlicher Testfehler');
    expect(zustand.map((k) => k.offen)).toEqual([false]);
  });

  it('Gegenbeispiel: asRole und anonPage werden unverändert durchgereicht', async () => {
    const { ctx } = fake();
    const asRole = (() => Promise.resolve(null)) as unknown as StepContext['asRole'];
    const anonPage = {} as StepContext['anonPage'];
    await mitEigenenKontexten((innen) => {
      expect(innen.asRole).toBe(asRole);
      expect(innen.anonPage).toBe(anonPage);
      return Promise.resolve();
    })({ ...ctx, asRole, anonPage });
  });
});
