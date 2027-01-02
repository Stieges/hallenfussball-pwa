import { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { cssVars } from '../../../design-tokens'
import { PlacementCriterion } from '../../../types/tournament';
import { PlacementAfterRow, PlacementBfvHelp } from './PlacementAfterRow';
import { PlacementLogicItem } from './PlacementLogicItem';
import styles from './PlacementLogicItem.module.css';

interface PlacementLogicEditorProps {
  placementLogic: PlacementCriterion[];
  onMove: (index: number, direction: number) => void;
  onToggle: (index: number) => void;
  onReorder?: (newOrder: PlacementCriterion[]) => void;
}

export const PlacementLogicEditor: React.FC<PlacementLogicEditorProps> = ({
  placementLogic,
  onMove,
  onToggle,
  onReorder,
}) => {
  const { t } = useTranslation('wizard');

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // Minimum drag distance before activation
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = placementLogic.findIndex((item) => item.id === active.id);
      const newIndex = placementLogic.findIndex((item) => item.id === over.id);

      if (onReorder) {
        const newOrder = arrayMove(placementLogic, oldIndex, newIndex);
        onReorder(newOrder);
      } else {
        // Fallback: use onMove multiple times
        const direction = newIndex > oldIndex ? 1 : -1;
        const steps = Math.abs(newIndex - oldIndex);
        for (let i = 0; i < steps; i++) {
          onMove(oldIndex + i * direction, direction);
        }
      }
    }
  };

  const containerStyle: CSSProperties = { marginTop: cssVars.spacing.lg };

  const headerStyle: CSSProperties = { color: cssVars.colors.primary, fontSize: cssVars.fontSizes.md, margin: `0 0 ${cssVars.spacing.sm} 0` };

  const helpTextStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textSecondary,
    marginBottom: '16px',
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
  };

  return (
    <div style={containerStyle}>
      <h3 style={headerStyle}>{t('placementLogic.title')}</h3>
      <p style={helpTextStyle}>
        <span>{t('placementLogic.helpText')}</span>
      </p>
      <PlacementBfvHelp style={{ ...helpTextStyle, marginTop: `-${cssVars.spacing.sm}` }} />
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={placementLogic.map((c) => c.id)}
          strategy={verticalListSortingStrategy}
        >
          <div
            className={styles.list}
            role="list"
            aria-label={t('placementLogic.listAriaLabel')}
          >
            {placementLogic.map((criterion, index) => (
              <PlacementLogicItem
                key={criterion.id}
                criterion={criterion}
                index={index}
                totalItems={placementLogic.length}
                onMove={onMove}
                onToggle={onToggle}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
      <PlacementAfterRow />
    </div>
  );
};
