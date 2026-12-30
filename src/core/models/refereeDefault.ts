/**
 * @W3-047: Vorgabe für die Zahl der gestellten Schiedsrichter – so viele wie Felder, mindestens 2. Rein (kein React).
 */
import type { RefereeConfig } from '../../types/tournament';

export const defaultRefereeCount = (numberOfFields = 1): number => Math.max(2, numberOfFields);

/**
 * Konfiguration nach einer geänderten Feldzahl: Entspricht die Zahl noch der bisherigen Vorgabe, zieht sie mit.
 * Eine geänderte Zahl bleibt. Ginge dabei ein eingetragener Name verloren, bleibt alles, wie es ist.
 */
export function followRefereeDefault(
  config: RefereeConfig | undefined,
  fieldsBefore: number | undefined,
  fieldsAfter: number,
): RefereeConfig | undefined {
  const before = defaultRefereeCount(fieldsBefore);
  const count = defaultRefereeCount(fieldsAfter);
  if (!config || before === count || config.numberOfReferees !== before) { return config; }
  const names = config.refereeNames;
  if (!names) { return { ...config, numberOfReferees: count }; }
  if (Object.entries(names).some(([nr, name]) => Number(nr) > count && name.trim() !== '')) { return config; }
  return {
    ...config,
    numberOfReferees: count,
    refereeNames: Object.fromEntries(Array.from({ length: count }, (_, i) => [i + 1, names[i + 1] ?? ''])),
  };
}
