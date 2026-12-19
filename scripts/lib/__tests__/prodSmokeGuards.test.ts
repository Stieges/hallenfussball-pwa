import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ABGELAUFEN_MELDUNG, FREIGABE_BIS_UTC, pruefeAdresse, pruefeFrist } from '../prodSmokeGuards';

describe('Frist des Produktions-Rauchtests', () => {
  it('@RT-007 am 31.01.2027 (UTC, letzter Tag) läuft er noch', () => {
    expect(() => { pruefeFrist(new Date('2027-01-31T23:59:59Z')); }).not.toThrow();
  });

  it('@RT-007 ab dem 01.02.2027 scheitert er mit der Abgelaufen-Meldung', () => {
    expect(() => { pruefeFrist(new Date('2027-02-01T00:00:00Z')); }).toThrow(ABGELAUFEN_MELDUNG);
  });
});

describe('Adress-Erlaubnisliste des Produktions-Rauchtests', () => {
  it('@RT-008 die Produktion und ihre Vorschauen sind erlaubt', () => {
    expect(() => { pruefeAdresse('https://hallenfussball-pwa.vercel.app'); }).not.toThrow();
    expect(() => { pruefeAdresse('https://hallenfussball-pwa-git-main-x.vercel.app/'); }).not.toThrow();
  });

  it.each([
    'https://evil.example',
    'https://hallenfussball-pwa.vercel.app.evil.example',
    'http://hallenfussball-pwa.vercel.app',
    'https://hallenfussball-pwa.vercel.app@evil.example',
    '',
  ])('@RT-008 %j bekommt keine Zugangsdaten', (adresse) => {
    expect(() => { pruefeAdresse(adresse); }).toThrow();
  });
});

describe('Workflow des Produktions-Rauchtests', () => {
  const workflow = readFileSync(path.join(__dirname, '..', '..', '..', '.github', 'workflows', 'prod-smoke.yml'), 'utf8');

  it('@RT-004 ein Deploy startet den Kurzlauf, der Volllauf kommt nur von Hand, nie von einem Zeitplan', () => {
    expect(workflow).toContain("github.event_name == 'workflow_dispatch' && github.event.inputs.mode || 'kurz'");
    expect(workflow).not.toMatch(/^\s*schedule:/m);
    expect(workflow).not.toContain('cron:');
  });

  it('@RT-006 hochgeladen werden nur Bilder und die Fehlerbeschreibung, nie Spur, Video oder der ganze Ordner', () => {
    const upload = workflow.slice(workflow.indexOf('actions/upload-artifact'));
    expect(upload).toContain('test-results/prod-smoke/**/*.png');
    expect(upload).toContain('test-results/prod-smoke/**/error-context.md');
    expect(upload).not.toMatch(/path:\s*test-results\/prod-smoke\/?\s*$/m);
    expect(upload).not.toMatch(/\.zip|\.webm/);
    const config = readFileSync(path.join(__dirname, '..', '..', '..', 'playwright.prod-smoke.config.ts'), 'utf8');
    expect(config).toContain("trace: 'off'");
    expect(config).toContain("video: 'off'");
  });

  it('@RT-007 der Fristriegel ist der erste Schritt und bricht rot ab', () => {
    expect(workflow.indexOf('20270131')).toBeLessThan(workflow.indexOf('PROD_SMOKE_EMAIL" ]'));
    expect(workflow).toContain('Rauchtest gegen Produktion abgelaufen (Freigabe bis 31.01.2027)');
  });

  it('@RT-007 Workflow und Skript führen dieselbe Frist und dieselbe Meldung', () => {
    const schluessel = FREIGABE_BIS_UTC.replaceAll('-', '');
    expect(workflow).toContain(`-gt ${schluessel}`);
    expect(workflow).toContain(ABGELAUFEN_MELDUNG);
    const skript = readFileSync(path.join(__dirname, '..', '..', 'prod-smoke.sh'), 'utf8');
    expect(skript).toContain(`-gt ${schluessel}`);
    expect(skript).toContain(ABGELAUFEN_MELDUNG);
  });

  it('@RT-004 Hand-Start ist standardmäßig der Kurzlauf; „voll“ ist als Ausnahme beschrieben', () => {
    const eingabe = workflow.slice(workflow.indexOf('mode:'), workflow.indexOf('base_url:'));
    expect(eingabe).toContain("default: 'kurz'");
    expect(eingabe).not.toContain("default: 'voll'");
    expect(eingabe).toContain('ausdrücklichen Zuruf');
  });
});

describe('Spec des Produktions-Rauchtests', () => {
  const spec = readFileSync(path.join(__dirname, '..', '..', '..', 'tests', 'e2e', 'prod-smoke', 'prod-smoke.spec.ts'), 'utf8');

  it('@RT-001 die Zuschauer-Zählung wird im Zuschauer-Kontext vor dem Öffnen abgefangen (Kurz- und Volllauf)', () => {
    const zuschauer = spec.slice(spec.indexOf('async function pruefeZuschauer'));
    expect(spec).toContain("route('**/rest/v1/rpc/count_public_view'");
    expect(zuschauer.indexOf('sperreZuschauerZaehlung(zuschauer)')).toBeGreaterThan(-1);
    expect(zuschauer.indexOf('sperreZuschauerZaehlung(zuschauer)')).toBeLessThan(zuschauer.indexOf('seite.goto'));
  });

  it('@RT-001 der Zuschauer-Kontext sperrt Service Worker und belegt per Poll, dass mindestens ein Zähl-Aufruf abgefangen wurde', () => {
    const zuschauer = spec.slice(spec.indexOf('async function pruefeZuschauer'));
    expect(zuschauer).toContain("browser.newContext({ serviceWorkers: 'block' })");
    expect(zuschauer).toContain('expect.poll(() => zaehlung.abgefangen()');
    expect(zuschauer).toContain('toBeGreaterThanOrEqual(1)');
  });

  it('@RT-001 @RT-002 das Cockpit gilt als geladen über die sichtbare Tafel, nie über ein scoreboard-state-Sichtbarkeitsprüfung mit .first()', () => {
    expect(spec).not.toMatch(/getByTestId\('scoreboard-state'\)[^;]*\.first\(\)/);
    expect(spec).not.toMatch(/\.or\(page\.getByTestId\('scoreboard-state'\)\)/);
    expect(spec).not.toMatch(/scoreboard-state'\)\)\.toBeVisible/);
    expect(spec).toContain("getByTestId('scoreboard-state')).toBeAttached()");
    expect(spec).toContain("expect(page.getByTestId('scoreboard')).toBeVisible");
  });

  it('@RT-005 der Name des Test-Blocks sagt nicht „übersprungen“, obwohl getestet wird', () => {
    expect(spec).toContain("test.describe('Rauchtest Produktion', ");
  });

  it('@RT-001 der Kurzlauf legt nichts an: kein schedule, keine Anlage- und Anpfiff-Schritte im Kurzlauf', () => {
    const kurz = spec.slice(spec.indexOf('@RT-001 @RT-002'), spec.indexOf('@RT-003 Volllauf'));
    expect(kurz).not.toMatch(/turnierAnlegen|match-start-button'\)\.click|tippeTor|abpfiffHalten|loeschenWennMoeglich/);
  });

  it('@RT-001 Wartezeiten wirken: kein isVisible mit timeout (wird von Playwright ignoriert)', () => {
    expect(spec).not.toMatch(/isVisible\(\{\s*timeout/);
  });

  it('@RT-001 das Dauer-Turnier wird per exaktem Titel gesucht, nicht per Teiltext', () => {
    expect(spec).toContain('getByText(DAUER_TITEL, { exact: true })');
    expect(spec).not.toMatch(/hasText:\s*DAUER_TITEL/);
    expect(spec).toContain('mehr als ein Dauer-Turnier');
  });
});
