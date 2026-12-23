/** Symbole der Gruppe „Aktionen und Bearbeiten“ (aus `Icons.tsx` aufgeteilt, Form und Name unverändert). */
import type { IconProps } from './iconProps';

export const iconsAktion = {
  Plus: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <path d="M10 4v12m-6-6h12" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),

  /** Stift (Lucide „pencil“, ISC) (@OB-038). */
  Edit: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
      <path d="m15 5 4 4" />
    </svg>
  ),

  /** Papierkorb (Lucide „trash-2“, ISC) (@OB-038). */
  Trash: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  ),

  /** Haken (Lucide „check“, ISC) (@OB-038). */
  Check: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  ),

  /** B-26: Minus (eine Minute weniger) */
  Minus: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <path d="M4 10h12" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),

  /** Kreuz zum Schließen und Entfernen (Lucide „x“, ISC) (@OB-038). */
  X: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  ),

  /** Zwei Blätter (Lucide „copy“, ISC) (@OB-038). */
  Copy: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  ),

  Save: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <path d="M5 2h8l4 4v11a1 1 0 01-1 1H5a1 1 0 01-1-1V3a1 1 0 011-1z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7 2v5h6V2M7 18v-5h6v5" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),

  /** Pfeil in die Ablage (Lucide „download“, ISC) (@OB-038). */
  Download: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 15V3" />
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5" />
    </svg>
  ),

  /** Pfeil aus der Ablage (Lucide „upload“, ISC) (@OB-038). */
  Upload: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12" />
      <path d="m17 8-5-5-5 5" />
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    </svg>
  ),

  /** Teilen (Lucide „share-2“, ISC) (@OB-038). */
  Share: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.59 13.51 6.83 3.98" />
      <path d="m15.41 6.51-6.82 3.98" />
    </svg>
  ),

  /** Aktualisieren: offener Kreisbogen mit Pfeilspitze am Ende (Form wie „rotate-cw“ aus Feather, MIT); ersetzt die frühere Uhr (@OB-038). */
  Refresh: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
      <path d="M23 4v6h-6" />
    </svg>
  ),

  /** Wiederherstellen und Rückgängig (Lucide „rotate-ccw“, ISC) (@OB-038). */
  Restore: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  ),

  Archive: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <rect x="2" y="3" width="16" height="4" rx="1" stroke={color} strokeWidth="2" />
      <path d="M3 7v9a1 1 0 001 1h12a1 1 0 001-1V7" stroke={color} strokeWidth="2" />
      <path d="M8 11h4" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),

  /** B-26: Drucker (Neu drucken) */
  Printer: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <path d="M6 7V3h8v4M6 14H4a1 1 0 01-1-1V8a1 1 0 011-1h12a1 1 0 011 1v5a1 1 0 01-1 1h-2M6 12h8v5H6z" stroke={color} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  ),

  /** Lupe (Lucide „search“, ISC; aus Feather) (@OB-038). */
  Search: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m21 21-4.34-4.34" />
      <circle cx="11" cy="11" r="8" />
    </svg>
  ),

  Filter: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <path d="M2 4h16M5 10h10M8 16h4" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),

  /** Einstellungen: Zahnrad mit 8 breiten, flachen Zähnen und Loch in der Mitte (ersetzt den Strahlenkranz, der wie eine Sonne wirkte, @OB-038). */
  Settings: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.47 5.37L10.56 2.91L13.44 2.91L13.53 5.37L15.60 6.23L17.41 4.56L19.44 6.59L17.77 8.40L18.63 10.47L21.09 10.56L21.09 13.44L18.63 13.53L17.77 15.60L19.44 17.41L17.41 19.44L15.60 17.77L13.53 18.63L13.44 21.09L10.56 21.09L10.47 18.63L8.40 17.77L6.59 19.44L4.56 17.41L6.23 15.60L5.37 13.53L2.91 13.44L2.91 10.56L5.37 10.47L6.23 8.40L4.56 6.59L6.59 4.56L8.40 6.23z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  ),

  /** Auge (Lucide „eye“, ISC): Sichtbarkeit und „Nur ansehen“ (@OB-038). */
  Eye: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),

  /** Schloss: gesperrt (Lucide „lock“, ISC) (@OB-038, @ZP-095). */
  Lock: ({ size = 20, color = 'currentColor' }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  ),
};
