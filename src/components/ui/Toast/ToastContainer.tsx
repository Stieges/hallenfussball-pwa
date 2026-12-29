/**
 * ToastContainer Component
 *
 * Fixed container that displays all active toasts.
 * Positioned at bottom-right of the screen.
 */

import { CSSProperties } from 'react';
import { cssVars, zIndex } from '../../../design-tokens';
import { Toast, ToastProps } from './Toast';
import { ueberBalken } from '../../offlineBalken';

interface ToastContainerProps {
  toasts: Omit<ToastProps, 'onDismiss' | 'onExit'>[];
  onDismiss: (id: string) => void;
  onExit?: (id: string) => void;
}

const containerStyle: CSSProperties = {
  position: 'fixed',
  bottom: ueberBalken(cssVars.spacing.lg),
  right: cssVars.spacing.lg,
  zIndex: zIndex.banner,
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  pointerEvents: 'none',
};

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
  onExit,
}) => {
  if (toasts.length === 0) {return null;}

  return (
    <div style={containerStyle} aria-live="polite" aria-label="Benachrichtigungen">
      {toasts.map((toast) => (
        <Toast key={`${toast.id}:${toast.erneuert ?? 0}`} {...toast} onDismiss={onDismiss} onExit={onExit} />
      ))}
    </div>
  );
};
