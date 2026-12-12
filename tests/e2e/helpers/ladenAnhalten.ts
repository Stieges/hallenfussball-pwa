/**
 * Hält das Laden des Geräts an (nur Tests): Erfolgsmeldungen beim Öffnen der lokalen Datenbank (IndexedDB) kommen erst, wenn der Test
 * `freigeben` aufruft. So bleibt der Ladezustand der Seite so lange stehen, wie der Test ihn prüft (@AB-046 Zeile 2). Kein Netz,
 * kein Eingriff in den Produktivcode.
 */
import type { Page } from '@playwright/test';

export interface LadenAnhalten {
  freigeben: () => Promise<void>;
}

export async function ladenAnhalten(page: Page): Promise<LadenAnhalten> {
  await page.addInitScript(() => {
    const w = window as unknown as { __ladenFrei?: boolean };
    w.__ladenFrei = false;
    const spaeter = (aufruf: () => void): void => {
      const pruefe = (): void => { if (w.__ladenFrei === true) { aufruf(); } else { setTimeout(pruefe, 20); } };
      pruefe();
    };
    const original = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (this: IDBFactory, ...args: [string, number?]): IDBOpenDBRequest {
      const anfrage = original.apply(this, args);
      const addOrig = anfrage.addEventListener.bind(anfrage);
      anfrage.addEventListener = ((typ: string, fn: EventListenerOrEventListenerObject, opt?: boolean | AddEventListenerOptions) => {
        addOrig(typ, (ev: Event) => {
          const rufe = (): void => { if (typeof fn === 'function') { fn.call(anfrage, ev); } else { fn.handleEvent(ev); } };
          if (typ === 'success') { spaeter(rufe); } else { rufe(); }
        }, opt);
      }) as typeof anfrage.addEventListener;
      let handler: ((this: IDBRequest, ev: Event) => unknown) | null = null;
      Object.defineProperty(anfrage, 'onsuccess', {
        configurable: true,
        get: () => handler,
        set: (f: ((this: IDBRequest, ev: Event) => unknown) | null) => {
          handler = f;
          addOrig('success', (ev: Event) => { spaeter(() => { handler?.call(anfrage, ev); }); });
        },
      });
      return anfrage;
    };
  });
  return {
    freigeben: async () => { await page.evaluate(() => { (window as unknown as { __ladenFrei: boolean }).__ladenFrei = true; }); },
  };
}
