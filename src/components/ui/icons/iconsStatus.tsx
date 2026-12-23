/** Symbole der Gruppe „Zustand und Hinweis“ (aus `Icons.tsx` aufgeteilt, Form und Name unverändert). */
import type { IconProps } from './iconProps';

export const iconsStatus = {
  /** Warndreieck (Lucide „triangle-alert“, ISC; Motiv aus Feather) (@OB-038). */
  AlertTriangle: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  ),

  Info: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <circle cx="10" cy="10" r="8" stroke={color} strokeWidth="2" />
      <path d="M10 9v5M10 6v1" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),

  WifiOff: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <path d="M2 2l16 16M5 8.5a8 8 0 013-1.8M15 8.5a8 8 0 00-3.5-2M7.5 12a4 4 0 015 0" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <circle cx="10" cy="16" r="1" fill={color} />
    </svg>
  ),
};
