/**
 * Konfetti der Tor-Einblendung (@ZM-083): feste, vorab berechnete Stücke auf der Seite des Torschützen.
 */
// eslint-disable-next-line local-rules/prefer-css-vars -- confettiColors is an array, not CSS var compatible
import { colors } from '../../design-tokens';

const CONFETTI_COUNT = 12;
const preGeneratedConfetti = Array.from({ length: CONFETTI_COUNT }, (_, i) => ({
  id: i,
  leftPercent: (i * 8.3) + (i % 3) * 2, // Distributed evenly
  delay: (i % 4) * 0.1,
  duration: 1.2 + (i % 3) * 0.3,
  colorIndex: i % 4,
  size: 8 + (i % 3) * 4,
  isCircle: i % 2 === 0,
}));

// Use design tokens for confetti colors (array - not CSS variable compatible)
const CONFETTI_COLORS = colors.confettiColors;

export interface GoalConfettiProps {
  isHomeSide: boolean;
}

export const GoalConfetti: React.FC<GoalConfettiProps> = ({ isHomeSide }) => (
  <div
    className="confetti-container"
    style={{
      position: 'absolute',
      top: 0,
      left: isHomeSide ? 0 : 'auto',
      right: isHomeSide ? 'auto' : 0,
      width: '50%',
      height: '100%',
      overflow: 'hidden',
      pointerEvents: 'none',
    }}
  >
    {preGeneratedConfetti.map((confetti) => (
      <div
        key={confetti.id}
        className="confetti-piece"
        style={{
          position: 'absolute',
          left: `${confetti.leftPercent}%`,
          top: '-20px',
          width: `${confetti.size}px`,
          height: `${confetti.size}px`,
          backgroundColor: CONFETTI_COLORS[confetti.colorIndex],
          borderRadius: confetti.isCircle ? '50%' : '2px',
          animationDelay: `${confetti.delay}s`,
          animationDuration: `${confetti.duration}s`,
        }}
      />
    ))}
  </div>
);
