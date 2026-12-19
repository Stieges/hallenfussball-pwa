/**
 * Simple goal flash overlay (alternative for performance-constrained devices)
 */
import type { CSSProperties } from 'react';

export interface GoalFlashProps {
  /** Whether to show the flash */
  show: boolean;
  /** Which side scored */
  side: 'home' | 'away';
}

export const GoalFlash: React.FC<GoalFlashProps> = ({ show, side }) => {
  if (!show) {return null;}

  const isHome = side === 'home';

  const flashStyle: CSSProperties = {
    position: 'fixed',
    top: 0,
    bottom: 0,
    left: isHome ? 0 : '50%',
    right: isHome ? '50%' : 0,
    background: `linear-gradient(${isHome ? '90deg' : '270deg'}, rgba(0, 230, 118, 0.4) 0%, transparent 100%)`,
    animation: 'goalFlash 0.5s ease-out forwards',
    pointerEvents: 'none',
    zIndex: 1500,
  };

  return (
    <>
      <div style={flashStyle} />
      <style>{`
        @keyframes goalFlash {
          0% { opacity: 0; }
          30% { opacity: 1; }
          100% { opacity: 0; }
        }
      `}</style>
    </>
  );
};
