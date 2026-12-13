/**
 * Sprungziel einer Zeile von „Was fehlt noch“ (@VS-028, rein, ohne React): die Bestandsadresse der Lösung (Plan PR-2: die Punkte-Seiten
 * der Übersicht kommen erst später). Der Rückweg steht im Parameter `von`; die Bestandsseiten zeigen dann einen Tipp „Zurück zur Liste“.
 */
import { buildTournamentTabPath } from '../../tournament-management/utils/tournamentTabUtils';
import type { ZielPunkt, ZielRef } from '../../../core/vorbereiten/checkliste/zeile';

/** Wert des Parameters `von`, wenn man aus der Liste kommt. */
export const VON_WAS_FEHLT_NOCH = 'was-fehlt-noch';

const admin = (turnierId: string, kategorie: string): string => `/tournament/${turnierId}/admin/${kategorie}`;

function basisPfad(punkt: ZielPunkt, turnierId: string): string {
  switch (punkt) {
    case 'grunddaten': return admin(turnierId, 'metadata');
    case 'teams': return buildTournamentTabPath(turnierId, 'teams');
    case 'spielplan': return buildTournamentTabPath(turnierId, 'schedule');
    case 'regelnUndZeiten': return buildTournamentTabPath(turnierId, 'settings');
    case 'sichtbarkeit': return admin(turnierId, 'visibility');
    case 'erscheinungUndSponsoren': return admin(turnierId, 'sponsors');
    case 'personen': return admin(turnierId, 'team-helpers');
    case 'gefahrenbereich': return admin(turnierId, 'danger-zone');
    case 'turniertagBildschirme': return buildTournamentTabPath(turnierId, 'monitor');
    case 'turniertagTon': return admin(turnierId, 'hallenton');
    case 'turniertagHelfer': return admin(turnierId, 'team-helpers');
    case 'geraet': return `/tournament/${turnierId}/admin`;
  }
}

/** Adresse der Lösung einer Zeile, mit dem Rückweg zur Liste. */
export function sprungPfad(ziel: ZielRef, turnierId: string): string {
  return `${basisPfad(ziel.punkt, turnierId)}?von=${VON_WAS_FEHLT_NOCH}`;
}

/** Adresse der Seite „Was fehlt noch“. */
export function wasFehltNochPfad(turnierId: string): string {
  return `/tournament/${turnierId}/vorbereiten/was-fehlt-noch`;
}
