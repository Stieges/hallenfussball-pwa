/** Symbole der Gruppe „Navigation, Konto und Ansichten“ (aus `Icons.tsx` aufgeteilt, Form und Name unverändert). */
import type { IconProps } from './iconProps';

export const iconsNavigation = {
  /** Klemmbrett mit Zeilen („Offene Punkte“, Mockup Variante A); bewusst keine drei Striche, die als Menü gelesen würden. */
  ClipboardList: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
      <rect x="9" y="3" width="6" height="4" rx="1" />
      <path d="M9 12h6M9 16h4" />
    </svg>
  ),

  /** Säulendiagramm (Lucide „chart-column“, ISC), 24er-Raster, Strich 2 (@OB-038). */
  BarChart: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-icon="chart">
      <path d="M3 3v16a2 2 0 0 0 2 2h16M18 17V9M13 17V5M8 17v-3" />
    </svg>
  ),

  /** Dokument mit Zeilen (Lucide „file-text“, ISC): Impressum (@OB-038). */
  FileText: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-icon="document">
      <path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" />
      <path d="M14 2v5a1 1 0 0 0 1 1h5M10 9H8M16 13H8M16 17H8" />
    </svg>
  ),

  /** Kalender mit Uhr (Lucide „calendar-clock“, ISC): „Nächste Spiele“ am Monitor, neben dem Kalender des Spielplans unterscheidbar. */
  CalendarClock: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 2v3M17 15.5v1.7l1 .625M21 8.936V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.935M3 9h9.873M8 2v3" />
      <circle cx="17" cy="17" r="5" />
    </svg>
  ),

  /** Haus (Lucide „house“, ISC): „Beide beginnen als Heim“ im Assistenten. */
  House: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
      <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  ),

  MoreHorizontal: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <circle cx="4" cy="10" r="2" fill={color} />
      <circle cx="10" cy="10" r="2" fill={color} />
      <circle cx="16" cy="10" r="2" fill={color} />
    </svg>
  ),

  MoreVertical: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <circle cx="10" cy="4" r="2" fill={color} />
      <circle cx="10" cy="10" r="2" fill={color} />
      <circle cx="10" cy="16" r="2" fill={color} />
    </svg>
  ),

  /** Zwei Personen (Lucide „users“, ISC): „Team & Helfer“ (@OB-038). */
  Users: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <path d="M16 3.128a4 4 0 0 1 0 7.744" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <circle cx="9" cy="7" r="4" />
    </svg>
  ),

  Monitor: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <rect x="2" y="3" width="16" height="11" rx="2" stroke={color} strokeWidth="2" />
      <path d="M7 17h6M10 14v3" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),

  User: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <circle cx="10" cy="6" r="4" stroke={color} strokeWidth="2" />
      <path d="M2 18c0-4 3-6 8-6s8 2 8 6" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),

  UserPlus: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <circle cx="8" cy="6" r="3" stroke={color} strokeWidth="2" />
      <path d="M1 18c0-4 3-5 7-5s7 1 7 5" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <path d="M16 5v4M14 7h4" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),

  LogOut: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <path d="M7 17H4a2 2 0 01-2-2V5a2 2 0 012-2h3M13 14l4-4-4-4M17 10H7" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),

  /** Kalender (Lucide „calendar“, ISC), 24er-Raster, Strich 2: Spielplan und Datum (@OB-038). */
  Calendar: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-icon="calendar">
      <path d="M8 2v3M16 2v3M3 9h18" />
      <rect x="3" y="3" width="18" height="18" rx="2" />
    </svg>
  ),

  QrCode: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <rect x="2" y="2" width="6" height="6" rx="1" stroke={color} strokeWidth="2" />
      <rect x="12" y="2" width="6" height="6" rx="1" stroke={color} strokeWidth="2" />
      <rect x="2" y="12" width="6" height="6" rx="1" stroke={color} strokeWidth="2" />
      <path d="M12 12h2v2h-2zM16 12h2v6h-4M12 16v2" stroke={color} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  ),

  Play: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <path d="M6 4l10 6-10 6V4z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),

  /** Pokal (Lucide „trophy“, wie im Mockup K5g); viewBox 24, Strichstärke 2 (Monitor-Pokal-Kreis: 2,4) */
  Trophy: ({ size = 20, color = 'currentColor', strokeWidth = 2 }: IconProps & { strokeWidth?: number }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" data-icon="trophy">
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),

  /** B-26: Uhr (Zeiten verschieben) */
  Clock: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <circle cx="10" cy="10" r="7.5" stroke={color} strokeWidth="2" />
      <path d="M10 6v4l2.5 2" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
};
