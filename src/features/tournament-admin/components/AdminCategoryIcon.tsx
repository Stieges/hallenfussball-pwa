/**
 * Symbol eines Bereichs der Verwaltung (@OB-038): Menü (Seitenleiste, Handy-Liste) und Seitenkopf zeichnen es
 * über diesen Baustein aus derselben Angabe in `ADMIN_CATEGORIES`. Die Farbe folgt dem Text, nur der
 * Gefahrenbereich trägt die Gefahr-Farbe. Dekorativ: das Wort steht immer daneben.
 */
import { cssVars, iconSizeValues } from '../../../design-tokens';
import { getAdminCategory } from '../constants/admin.constants';
import type { AdminCategoryId } from '../types/admin.types';

interface AdminCategoryIconProps {
  id: AdminCategoryId;
  size?: number;
}

export function AdminCategoryIcon({ id, size = iconSizeValues.md }: AdminCategoryIconProps) {
  const kategorie = getAdminCategory(id);
  if (!kategorie) {
    return null;
  }
  const Symbol = kategorie.icon;
  return (
    <span
      aria-hidden="true"
      data-testid={`admin-symbol-${id}`}
      style={{ display: 'flex', flexShrink: 0, color: id === 'danger-zone' ? cssVars.colors.error : undefined }}
    >
      <Symbol size={size} />
    </span>
  );
}
