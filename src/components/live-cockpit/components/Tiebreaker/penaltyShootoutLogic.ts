/** Reine Rechenhilfen des Strafstoßschießens für den Dialog (eigener Zustand, ohne Engine). */

export interface PenaltyShot {
  round: number;
  team: 'home' | 'away';
  scored: boolean;
  /** Schützennummer, wenn eingetragen (optional). */
  shooterNumber?: number;
}

export const calculateScore = (shots: PenaltyShot[], team: 'home' | 'away'): number => {
  return shots.filter(s => s.team === team && s.scored).length;
};

/** Steht der Sieger fest? `rounds` = Schützen je Team laut Einstellung (1 bis 5); danach Sudden Death, Runde für Runde. */
export const isShootoutDecided = (shots: PenaltyShot[], rounds = 5): boolean => {
  const homeScore = calculateScore(shots, 'home');
  const awayScore = calculateScore(shots, 'away');
  const homeShots = shots.filter(s => s.team === 'home').length;
  const awayShots = shots.filter(s => s.team === 'away').length;

  if (homeShots < rounds || awayShots < rounds) {
    // Eine Seite ist nicht mehr einzuholen, auch wenn sie alle übrigen Schüsse trifft
    const remainingHome = Math.max(0, rounds - homeShots);
    const remainingAway = Math.max(0, rounds - awayShots);
    return homeScore + remainingHome < awayScore || awayScore + remainingAway < homeScore;
  }

  // Sudden Death: entschieden, wenn nach gleich vielen Schüssen die Tore verschieden sind
  return homeShots === awayShots && homeScore !== awayScore;
};

export const getNextTeam = (shots: PenaltyShot[]): 'home' | 'away' => {
  const homeShots = shots.filter(s => s.team === 'home').length;
  const awayShots = shots.filter(s => s.team === 'away').length;

  // Home shoots first, then alternate
  if (homeShots <= awayShots) {
    return 'home';
  }
  return 'away';
};

export const getCurrentRound = (shots: PenaltyShot[]): number => {
  const homeShots = shots.filter(s => s.team === 'home').length;
  const awayShots = shots.filter(s => s.team === 'away').length;
  return Math.max(1, Math.min(homeShots, awayShots) + 1);
};
