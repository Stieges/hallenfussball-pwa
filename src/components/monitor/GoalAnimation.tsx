/**
 * GoalAnimation - Goal celebration overlay for monitor view
 *
 * Features:
 * - Triggered when a new goal event is detected
 * - Shows celebratory animation for 2.5 seconds
 * - Queue system for multiple rapid goals
 * - Positioned on the scoring team's side (left/right)
 * - Accessible: respects prefers-reduced-motion
 * - Auto-clears after animation completes
 */

import { useEffect, useState, useRef, useCallback } from 'react';
import { useZeitgeber } from '../../hooks/useZeitgeber';
import { GoalEventInfo } from '../../hooks/useLiveMatches';
import { useSportTerms } from '../../hooks/useSportTerms';
import { SportId } from '../../config/sports';
import { TorBallGrafik } from './TorBallGrafik';
import { monitorTeamName } from '../../core/models/teamNameAbbrev';
import { GoalConfetti } from './GoalConfetti';
import {
  GOAL_ANIMATION_CSS,
  goalCelebrationContainerStyle,
  goalIconStyle,
  goalOverlayStyle,
  goalScoreStyle,
  goalTeamNameStyle,
  goalTextStyle,
} from './goalAnimationStyles';

export { GoalFlash } from './GoalFlash';
export type { GoalFlashProps } from './GoalFlash';

export interface GoalAnimationProps {
  /** Goal event info (null if no goal to show) */
  goalEvent: GoalEventInfo | null;
  /** Callback to clear the goal event after animation */
  onAnimationComplete: () => void;
  /** Animation duration in ms (default: 2500) */
  animationDuration?: number;
  /** Sport of the tournament, resolves the term-of-the-goal text ("TOR!" / "KORB!" / ...) */
  sportId?: SportId;
}

export const GoalAnimation: React.FC<GoalAnimationProps> = ({
  goalEvent,
  onAnimationComplete,
  animationDuration = 2500,
  sportId,
}) => {
  const { term } = useSportTerms(sportId);
  const [isVisible, setIsVisible] = useState(false);
  const [currentEvent, setCurrentEvent] = useState<GoalEventInfo | null>(null);
  const [animationKey, setAnimationKey] = useState(0);

  // Queue for multiple goals
  const goalQueue = useRef<GoalEventInfo[]>([]);
  const isAnimating = useRef(false);
  const spaeter = useZeitgeber();
  const seenTimestamps = useRef<Set<number>>(new Set());

  // Ref to hold the processNextGoal function for recursive calls
  // eslint-disable-next-line @typescript-eslint/no-empty-function -- Initialized in useCallback below
  const processNextGoalRef = useRef<() => void>(() => {});

  /**
   * Process the next goal in queue
   */
  const processNextGoal = useCallback(() => {
    if (goalQueue.current.length === 0) {
      isAnimating.current = false;
      return;
    }

    isAnimating.current = true;
    const nextGoal = goalQueue.current.shift();
    if (!nextGoal) {return;} // Should never happen due to length check above
    setCurrentEvent(nextGoal);
    setAnimationKey(prev => prev + 1);
    setIsVisible(true);

    // Auto-hide after animation duration
    spaeter(() => {
      setIsVisible(false);
      // Short delay before processing next
      spaeter(() => {
        setCurrentEvent(null);
        onAnimationComplete();
        // Use ref for recursive call to avoid stale closure
        processNextGoalRef.current();
      }, 200);
    }, animationDuration);
  }, [animationDuration, onAnimationComplete, spaeter]);

  // Keep ref in sync with latest callback
  processNextGoalRef.current = processNextGoal;

  /**
   * Handle new goal event - add to queue
   */
  useEffect(() => {
    if (goalEvent && !seenTimestamps.current.has(goalEvent.timestamp)) {
      seenTimestamps.current.add(goalEvent.timestamp);
      goalQueue.current.push(goalEvent);

      // Start processing if not already animating
      if (!isAnimating.current) {
        processNextGoal();
      }
    }
  }, [goalEvent, processNextGoal]);

  // Cleanup old timestamps periodically
  useEffect(() => {
    if (seenTimestamps.current.size > 100) {
      const arr = Array.from(seenTimestamps.current);
      seenTimestamps.current = new Set(arr.slice(-50));
    }
  }, [goalEvent]);

  if (!isVisible || !currentEvent) {
    return null;
  }

  const isHomeSide = currentEvent.side === 'home';

  return (
    <>
      <div style={goalOverlayStyle(isHomeSide)} key={animationKey}>
        <div
          style={goalCelebrationContainerStyle(isHomeSide, animationDuration)}
          className="goal-celebration-box"
          data-testid="goal-celebration-box"
        >
          <div className="goal-icon" style={goalIconStyle} aria-hidden="true" data-testid="goal-icon"><TorBallGrafik /></div>
          <div style={goalTextStyle}>{term('terminology.goalAnimationText')}</div>
          <div data-teamname style={goalTeamNameStyle}>{monitorTeamName(currentEvent.teamName)}</div>
          <div style={goalScoreStyle}>
            {currentEvent.newScore.home} : {currentEvent.newScore.away}
          </div>
        </div>

        <GoalConfetti isHomeSide={isHomeSide} />
      </div>

      <style>{GOAL_ANIMATION_CSS}</style>
    </>
  );
};
