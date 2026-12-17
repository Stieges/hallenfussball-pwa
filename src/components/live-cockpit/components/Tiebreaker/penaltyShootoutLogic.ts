/** Reine Rechenhilfen des Strafstoßschießens für den Dialog (eigener Zustand, ohne Engine). */

export interface PenaltyShot {
  round: number;
  team: 'home' | 'away';
  scored: boolean;
}

export const calculateScore = (shots: PenaltyShot[], team: 'home' | 'away'): number => {
  return shots.filter(s => s.team === team && s.scored).length;
};

export const isShootoutDecided = (shots: PenaltyShot[]): boolean => {
  const homeScore = calculateScore(shots, 'home');
  const awayScore = calculateScore(shots, 'away');
  const homeShots = shots.filter(s => s.team === 'home').length;
  const awayShots = shots.filter(s => s.team === 'away').length;

  // Minimum 5 rounds each (if still tied, continue)
  if (homeShots < 5 || awayShots < 5) {
    // Check if one team can't catch up
    const remainingHome = 5 - homeShots;
    const remainingAway = 5 - awayShots;

    // If team is behind and can't catch up even if they score all remaining
    if (homeScore + remainingHome < awayScore && awayShots >= homeShots) {
      return true;
    }
    if (awayScore + remainingAway < homeScore && homeShots >= awayShots) {
      return true;
    }
    return false;
  }

  // After 5 rounds, sudden death - decided when scores differ after equal shots
  if (homeShots === awayShots && homeScore !== awayScore) {
    return true;
  }

  return false;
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
