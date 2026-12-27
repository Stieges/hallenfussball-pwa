/** Uhrzeit (HH:MM) eines Plan-Zeitpunkts. Eine Quelle für den Turnierkopf und die Vorschau im Assistenten (@W4-001). */
export function formatScheduleClock(date: Date): string {
  return date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}
