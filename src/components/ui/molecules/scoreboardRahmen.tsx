/**
 * Klassen des Rahmens der angehaltenen Uhr (@AP-018): gestrichelter Umriss in `border-control` (3 : 1, WCAG 1.4.11), ein Umriss statt Rand,
 * damit die Tafel nicht springt (B1). Der Name endet auf „Klassen“ und liegt in einer .tsx, damit der Wächter die Klassen prüft (E-10);
 * eine ganze Zeichenkette, damit Tailwind sie im Quelltext findet (@GS-003, @GS-004).
 */
export const rahmenAngehaltenKlassen = 'rounded-md outline-dashed outline-w-medium outline-border-control outline-offset-thin';
