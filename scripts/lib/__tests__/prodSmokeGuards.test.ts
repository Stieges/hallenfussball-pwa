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
});
