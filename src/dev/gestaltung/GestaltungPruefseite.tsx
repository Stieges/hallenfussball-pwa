/**
 * Prüfseite „Gestaltung“ (Plan Schritt 3, @GS-006, @GS-007, @GS-008): zeigt jede Token-Klasse der Tailwind-Namensliste, schaltet die
 * drei Themen um und enthält die Kästen, an denen die Reihenfolge der Stile gemessen wird (Reset, Doppelweg R1, Fokus, Breakpoints).
 * Nur im Entwicklungs-Build erreichbar (Route in DEV_ONLY_ROUTES). Die Klassen kommen aus einer eigenen Tailwind-Datei, die erst
 * beim Öffnen der Seite geladen wird; die Haupt-Eintrittsdatei schließt src/dev aus (Produktions-CSS bleibt gleich).
 */
import { useEffect, useState } from 'react';
import { cssVars } from '../../design-tokens';
import { TOKEN_KLASSEN } from './tokenKlassen.generated';
import modul from './GestaltungPruefseite.module.css';

const THEMEN = ['light', 'dark', 'high-contrast'] as const;

/** Je Breakpoint ein Kasten: unter der Breite unsichtbar, ab der Breite sichtbar. Ganze Zeichenketten, sonst findet sie Tailwind nicht. */
const BREAKPOINT_KAESTEN = [
  { name: 'narrow-phone', klassen: 'hidden narrow-phone:block' },
  { name: 'compact-header', klassen: 'hidden compact-header:block' },
  { name: 'mobile', klassen: 'hidden mobile:block' },
  { name: 'sheet', klassen: 'hidden sheet:block' },
  { name: 'tablet', klassen: 'hidden tablet:block' },
  { name: 'desktop', klassen: 'hidden desktop:block' },
  { name: 'wide', klassen: 'hidden wide:block' },
  { name: 'ultrawide', klassen: 'hidden ultrawide:block' },
] as const;

/** Abschnittsüberschrift (nur Klassen aus der Namensliste). */
function Abschnitt({ titel, children }: { titel: string; children: React.ReactNode }): React.ReactElement {
  return (
    <section className="mb-lg" data-testid={`abschnitt-${titel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
      <h2 className="mb-sm text-title-md font-bold">{titel}</h2>
      {children}
    </section>
  );
}

/** Eine Reihe von Mustern: je Klasse ein beschrifteter Kasten. */
function Muster({ klassen, kasten }: { klassen: readonly string[]; kasten: (klasse: string) => React.ReactNode }): React.ReactElement {
  return (
    <ul className="flex flex-wrap gap-sm">
      {klassen.map((k) => (
        <li key={k} className="flex flex-col items-start gap-xs" data-klasse={k}>
          {kasten(k)}
          <code className="text-label-sm">{k}</code>
        </li>
      ))}
    </ul>
  );
}

export function GestaltungPruefseite(): React.ReactElement | null {
  const [bereit, setBereit] = useState(false);

  // Eigene Tailwind-Datei erst beim Öffnen der Seite laden (nie im Produktions-Bau)
  useEffect(() => {
    let aktiv = true;
    void import('./pruefseite.css').then(() => { if (aktiv) { setBereit(true); } });
    return () => { aktiv = false; };
  }, []);

  // Themenumschalter setzt data-theme am Wurzelelement, wie useTheme es tut; beim Verlassen der Seite wird der alte Wert zurückgesetzt
  useEffect(() => {
    const vorher = document.documentElement.getAttribute('data-theme');
    return () => { if (vorher === null) { document.documentElement.removeAttribute('data-theme'); } else { document.documentElement.setAttribute('data-theme', vorher); } };
  }, []);

  if (!bereit) { return null; }

  return (
    <main className="p-lg text-body-md" data-testid="gestaltung-pruefseite">
      <h1 className="mb-md text-headline-md font-bold">Gestaltung (Entwicklung)</h1>

      <Abschnitt titel="Themen">
        <div className="flex gap-sm">
          {THEMEN.map((t) => (
            <button
              key={t}
              type="button"
              data-testid={`thema-${t}`}
              className="min-h-(--touch-target-minimum) min-w-(--touch-target-minimum) px-md"
              onClick={() => { document.documentElement.setAttribute('data-theme', t); }}
            >
              {t}
            </button>
          ))}
        </div>
      </Abschnitt>

      <Abschnitt titel="Reihenfolge der Stile">
        <div className="flex flex-wrap items-start gap-md">
          <div data-testid="kasten-p-md" className="bg-surface p-md">p-md</div>
          <div data-testid="kasten-p-md-modul" className={`bg-surface p-md ${modul.doppelweg}`}>p-md + Modul-Klasse (R1)</div>
          <button data-testid="kasten-fokus" type="button" className="min-h-(--touch-target-minimum) rounded-md bg-surface p-md">rounded-md (Tastaturfokus)</button>
          <div data-testid="kasten-flaeche" className="bg-surface p-md shadow-md">bg-surface shadow-md</div>
          <div
            data-testid="ref-flaeche"
            className="p-md"
            style={{ backgroundColor: cssVars.colors.surface, boxShadow: cssVars.shadows.md }}
          >
            Bezug über Variable
          </div>
        </div>
      </Abschnitt>

      <Abschnitt titel="Breakpoints">
        <div className="flex flex-col gap-xs">
          {BREAKPOINT_KAESTEN.map((b) => (
            <div key={b.name} data-testid={`kasten-bp-${b.name}`} className={`${b.klassen} bg-surface p-xs`}>{b.name}</div>
          ))}
        </div>
      </Abschnitt>

      <Abschnitt titel="Farben"><Muster klassen={TOKEN_KLASSEN.farben} kasten={(k) => <div className={`${k} h-xxl w-xxl`} />} /></Abschnitt>
      <Abschnitt titel="Abstände"><Muster klassen={TOKEN_KLASSEN.abstaende} kasten={(k) => <div className={`${k} inline-block bg-primary`}><div className="size-xs bg-surface" /></div>} /></Abschnitt>
      <Abschnitt titel="Radien"><Muster klassen={TOKEN_KLASSEN.radien} kasten={(k) => <div className={`${k} h-xxl w-xxl bg-primary`} />} /></Abschnitt>
      <Abschnitt titel="Schatten"><Muster klassen={TOKEN_KLASSEN.schatten} kasten={(k) => <div className={`${k} h-xxl w-xxl bg-surface`} />} /></Abschnitt>
      <Abschnitt titel="Schriftgrößen"><Muster klassen={TOKEN_KLASSEN.schriftgroessen} kasten={(k) => <span className={k}>Abc 123</span>} /></Abschnitt>
      <Abschnitt titel="Schriftgewichte"><Muster klassen={TOKEN_KLASSEN.schriftgewichte} kasten={(k) => <span className={k}>Abc 123</span>} /></Abschnitt>
      <Abschnitt titel="Rahmenbreiten"><Muster klassen={TOKEN_KLASSEN.rahmenbreiten} kasten={(k) => <div className={`${k} h-xxl w-xxl border-solid`} />} /></Abschnitt>
    </main>
  );
}
