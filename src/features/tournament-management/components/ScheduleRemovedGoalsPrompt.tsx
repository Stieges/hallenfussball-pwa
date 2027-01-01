/**
 * „Welches Tor entfällt?“ / „… zählt wieder?“ (hf-9ld9, @EK-011, @EK-039, @EK-075): der dritte Schritt der Korrektur, nur
 * wenn es etwas zu wählen gibt. Je Team eine Liste; gespeichert wird erst, wenn je Team genug gewählt ist. Beim
 * Zurückholen ist „Tor ohne Nummer“ eine eigene Wahl. Die längere Liste scrollt, Titel und Tasten bleiben stehen.
 */
import { useId, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { ChoiceRow } from '../../../components/ui/molecules/ChoiceRow';
import { DialogActions } from '../../../components/ui/molecules/DialogActions';
import { DialogSurface } from '../../../components/ui/molecules/DialogSurface';
import { cssVars, dialogWidths, mediaQueries } from '../../../design-tokens';
import type { GoalPromptData } from '../hooks/scheduleCorrection';
import { antwortDerAuswahl, type TorWahl } from '../hooks/scheduleCorrectionTore';
import { torName, torZeile } from './torTexte';

const headerStyle: CSSProperties = { padding: `${cssVars.spacing.lg} ${cssVars.spacing.xl} ${cssVars.spacing.sm}`, display: 'flex', flexDirection: 'column', gap: cssVars.spacing.xs };
const titleStyle: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.lg, fontWeight: cssVars.fontWeights.bold, color: cssVars.colors.textPrimary };
const textStyle: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.md, color: cssVars.colors.textSecondary };
const bodyStyle: CSSProperties = { padding: `${cssVars.spacing.sm} ${cssVars.spacing.xl} ${cssVars.spacing.md}`, display: 'flex', flexDirection: 'column', gap: cssVars.spacing.lg };
const groupStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm, margin: 0, padding: 0, border: 0, minWidth: 0 };
const legendStyle: CSSProperties = { padding: 0, margin: `0 0 ${cssVars.spacing.sm}`, fontSize: cssVars.fontSizes.md, fontWeight: cssVars.fontWeights.semibold, color: cssVars.colors.textPrimary };
const hintStyle: CSSProperties = { margin: `0 0 ${cssVars.spacing.sm}`, fontSize: cssVars.fontSizes.md, color: cssVars.colors.textSecondary };

// Kopf und Liste stehen auf derselben Kante wie der Fuß von `DialogSurface`, der am Handy enger ist.
const kanten = `${mediaQueries.tabletDown} { .torwahl-kante { padding-left: ${cssVars.spacing.md} !important; padding-right: ${cssVars.spacing.md} !important; } }`;

interface Stand { tore: string[]; ohneNummer: boolean }
const keyOf = (wahl: TorWahl): string => `${wahl.teamId}-${wahl.art}`;
const genug = (wahl: TorWahl, stand: Stand): boolean => (stand.ohneNummer ? stand.tore.length <= wahl.anzahl : stand.tore.length === wahl.anzahl);

export function ScheduleRemovedGoalsPrompt({ prompt, answerPrompt }: { prompt: GoalPromptData; answerPrompt: (answer: string | null) => void }) {
  const { t } = useTranslation('tournament');
  const hintId = useId();
  const [staende, setStaende] = useState<Record<string, Stand>>({});
  const standOf = (wahl: TorWahl): Stand => staende[keyOf(wahl)] ?? { tore: [], ohneNummer: false };
  const set = (wahl: TorWahl, stand: Stand) => setStaende((bisher) => ({ ...bisher, [keyOf(wahl)]: stand }));

  // Ein weiterer Tipp verdrängt die älteste Wahl; bei einem Tor verhält sich die Liste so wie eine Einzelauswahl.
  const toggleTor = (wahl: TorWahl, id: string) => {
    const stand = standOf(wahl);
    const tore = stand.tore.includes(id) ? stand.tore.filter((other) => other !== id) : [...stand.tore, id].slice(-wahl.anzahl);
    set(wahl, { tore, ohneNummer: stand.ohneNummer && tore.length < wahl.anzahl });
  };
  const toggleOhne = (wahl: TorWahl) => {
    const stand = standOf(wahl);
    // „ohne Nummer“ braucht mindestens einen freien Platz: nach voller Wahl weicht das älteste Tor.
    const tore = stand.ohneNummer ? stand.tore : stand.tore.slice(Math.max(0, stand.tore.length - wahl.anzahl + 1));
    set(wahl, { ohneNummer: !stand.ohneNummer, tore });
  };

  const fertig = prompt.wahl.every((wahl) => genug(wahl, standOf(wahl)));
  const speichern = () => {
    const ids = (art: TorWahl['art']) => prompt.wahl.filter((wahl) => wahl.art === art).flatMap((wahl) => standOf(wahl).tore);
    answerPrompt(antwortDerAuswahl({ remove: ids('entfaellt'), restore: ids('zaehlt') }));
  };
  const arten = new Set(prompt.wahl.map((wahl) => wahl.art));
  const titel = arten.size > 1 ? 'titleBoth' : arten.has('entfaellt') ? 'titleRemove' : 'titleRestore';
  const offen = prompt.wahl.reduce((sum, wahl) => sum + (genug(wahl, standOf(wahl)) ? 0 : wahl.anzahl - standOf(wahl).tore.length), 0);

  return (
    <DialogSurface
      isOpen onClose={() => answerPrompt(null)} maxWidth={dialogWidths.md} accent={cssVars.colors.warning} labelledBy="result-entry-goals-title"
      testId="result-entry-goals-dialog" moreBelowHint
      header={(
        <div style={headerStyle} className="torwahl-kante">
          <style>{kanten}</style>
          <h2 id="result-entry-goals-title" style={titleStyle}>{t(`schedule.resultEntry.goals.${titel}`, { number: prompt.matchNumber })}</h2>
          <p style={textStyle}>{t('schedule.resultEntry.beforeAfter', { before: prompt.before, after: prompt.after })}</p>
        </div>
      )}
      footer={(
        // data-overlap-ok: der feste Fuß steht unter dem Scrollbereich; was die Messung darunter sieht, ist vom Scrollbereich abgeschnitten
        <div data-overlap-ok="Fester Fuß unter dem scrollenden Inhalt des Dialogs, keine Überdeckung (Scroll-Bereich schneidet ab)">
          {!fertig && <p id={hintId} role="status" data-testid="result-entry-goals-hint" style={hintStyle}>{t('schedule.resultEntry.goals.chooseMore', { count: offen })}</p>}
          <DialogActions
            secondary={[{ label: t('schedule.resultEntry.cancel'), onClick: () => answerPrompt(null), 'data-testid': 'result-entry-goals-cancel' }]}
            primary={{ label: t('schedule.resultEntry.save'), onClick: speichern, disabled: !fertig, describedBy: fertig ? undefined : hintId, 'data-testid': 'result-entry-goals-save' }}
          />
        </div>
      )}
    >
      <div style={bodyStyle} className="torwahl-kante">
        {prompt.wahl.map((wahl) => {
          const stand = standOf(wahl);
          return (
            <fieldset key={keyOf(wahl)} style={groupStyle} data-testid={`result-entry-goals-${wahl.art}`}>
              <legend style={legendStyle}>{t(`schedule.resultEntry.goals.${wahl.art === 'entfaellt' ? 'sectionRemove' : 'sectionRestore'}`, { team: wahl.teamName, count: wahl.anzahl })}</legend>
              {wahl.gebucht !== undefined && (
                <p style={hintStyle} data-testid="result-entry-goals-booked">
                  {t('schedule.resultEntry.goals.booked', { booked: wahl.gebucht.gebucht, count: wahl.gebucht.bleibt })}
                </p>
              )}
              {wahl.kandidaten.map((tor) => (
                <ChoiceRow
                  key={tor.id} data-testid="result-entry-goal-choice" label={torZeile(tor, t)} selected={stand.tore.includes(tor.id)}
                  accessibleName={torName(tor, wahl.teamName, t)} onToggle={() => toggleTor(wahl, tor.id)}
                  {...(tor.minute === undefined ? {} : { detail: t('schedule.resultEntry.goals.minute', { minute: tor.minute }) })}
                />
              ))}
              {wahl.art === 'zaehlt' && (
                <ChoiceRow data-testid="result-entry-goal-unnumbered" label={t('schedule.resultEntry.goals.unnumberedChoice')} selected={stand.ohneNummer} onToggle={() => toggleOhne(wahl)} />
              )}
            </fieldset>
          );
        })}
      </div>
    </DialogSurface>
  );
}
