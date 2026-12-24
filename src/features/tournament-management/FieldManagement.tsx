/**
 * FieldManagement - Felder-Verwaltung (Bezeichnungen bearbeiten)
 *
 * MON-KONF-01: Strukturierte Feldkonfiguration
 *
 * Features:
 * - Liste aller Felder mit Anzeige von defaultName/customName
 * - Bearbeiten von customName und shortCode
 * - Keine Add/Delete (Felder werden im Wizard konfiguriert)
 * - Hinweis wenn Feld in Monitor-Slides verwendet wird
 *
 * @see MONITOR-KONFIGURATOR-UMSETZUNGSPLAN-v2.md P1-02
 */

import { useState, CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, Input, InlineNotice } from '../../components/ui';
import { cssVars, iconSizeValues } from '../../design-tokens';
import { Icons } from '../../components/ui/Icons';
import type { Tournament, TournamentField } from '../../types/tournament';
import { useFields } from '../../hooks';
import { effectiveFields } from '../../core/view';

// =============================================================================
// TYPES
// =============================================================================

interface FieldManagementProps {
  tournament: Tournament;
  onTournamentUpdate: (tournament: Tournament) => Promise<void>;
}

interface EditingState {
  fieldId: string;
  customName: string;
  shortCode: string;
}

// =============================================================================
// COMPONENT
// =============================================================================

export function FieldManagement({
  tournament,
  onTournamentUpdate,
}: FieldManagementProps) {
  const { t } = useTranslation('tournament');
  // State
  const [editing, setEditing] = useState<EditingState | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Hook
  const {
    fields,
    getFieldDisplayName,
    getFieldShortCode,
    updateField,
    isFieldUsedInSlides,
  } = useFields(tournament, onTournamentUpdate);

  // ==========================================================================
  // HANDLERS
  // ==========================================================================

  const handleStartEdit = (field: TournamentField) => {
    setEditing({
      fieldId: field.id,
      customName: field.customName ?? '',
      shortCode: field.shortCode ?? '',
    });
    setError(null);
  };

  const handleCancel = () => {
    setEditing(null);
    setError(null);
  };

  const handleSave = async () => {
    if (!editing) {return;}

    setIsLoading(true);
    setError(null);

    try {
      await updateField(editing.fieldId, {
        customName: editing.customName,
        shortCode: editing.shortCode,
      });

      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('field.saveError'));
    } finally {
      setIsLoading(false);
    }
  };

  // ==========================================================================
  // STYLES
  // ==========================================================================

  const containerStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.md,
  };

  const headerStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: cssVars.spacing.sm,
  };

  const titleStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.lg,
    fontWeight: cssVars.fontWeights.semibold,
    color: cssVars.colors.textPrimary,
    margin: 0,
  };

  const countBadgeStyle: CSSProperties = {
    padding: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`,
    background: cssVars.colors.surfaceLight,
    borderRadius: cssVars.borderRadius.sm,
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textSecondary,
  };

  const listStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.sm,
  };

  const fieldItemStyle = (isEditing: boolean): CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.md,
    padding: cssVars.spacing.md,
    background: isEditing ? cssVars.colors.surface : cssVars.colors.surface,
    borderRadius: cssVars.borderRadius.md,
    border: `1px solid ${isEditing ? cssVars.colors.primary : cssVars.colors.border}`,
    transition: 'border-color 0.2s ease',
  });

  const fieldIconStyle: CSSProperties = {
    width: '40px',
    height: '40px',
    borderRadius: cssVars.borderRadius.sm,
    background: cssVars.colors.primary,
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: cssVars.fontSizes.md,
    fontWeight: cssVars.fontWeights.bold,
    flexShrink: 0,
  };

  const fieldInfoStyle: CSSProperties = {
    flex: 1,
    minWidth: 0,
  };

  const fieldNameStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.md,
    fontWeight: cssVars.fontWeights.semibold,
    color: cssVars.colors.textPrimary,
    margin: 0,
  };

  const fieldDefaultStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.sm,
    color: cssVars.colors.textMuted,
    margin: '2px 0 0',
  };

  const actionButtonStyle: CSSProperties = {
    minWidth: '44px',
    minHeight: '44px',
    padding: cssVars.spacing.sm,
    borderRadius: cssVars.borderRadius.md,
    background: 'transparent',
    border: `1px solid ${cssVars.colors.borderControl}`,
    cursor: 'pointer',
    color: cssVars.colors.textPrimary,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
  };

  const editFormStyle: CSSProperties = {
    marginTop: cssVars.spacing.md,
    padding: cssVars.spacing.md,
    background: cssVars.colors.surfaceLight,
    borderRadius: cssVars.borderRadius.md,
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.md,
  };

  const formRowStyle: CSSProperties = {
    display: 'flex',
    gap: cssVars.spacing.md,
    flexWrap: 'wrap',
  };

  const buttonRowStyle: CSSProperties = {
    display: 'flex',
    gap: cssVars.spacing.sm,
    justifyContent: 'flex-end',
  };

  const cancelButtonStyle: CSSProperties = {
    minHeight: '44px',
    padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
    borderRadius: cssVars.borderRadius.md,
    background: 'transparent',
    border: `1px solid ${cssVars.colors.borderControl}`,
    color: cssVars.colors.textSecondary,
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.medium,
    cursor: 'pointer',
  };

  const saveButtonStyle: CSSProperties = {
    minHeight: '44px',
    padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
    borderRadius: cssVars.borderRadius.md,
    background: cssVars.colors.primary,
    border: 'none',
    color: 'white',
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.semibold,
    cursor: isLoading ? 'wait' : 'pointer',
    opacity: isLoading ? 0.7 : 1,
  };

  const errorWrapStyle: CSSProperties = { marginBottom: cssVars.spacing.md };

  const emptyStateStyle: CSSProperties = {
    padding: cssVars.spacing.xl,
    textAlign: 'center',
    color: cssVars.colors.textSecondary,
    background: cssVars.colors.surfaceLight,
    borderRadius: cssVars.borderRadius.md,
    border: `1px dashed ${cssVars.colors.border}`,
  };

  const usedBadgeStyle: CSSProperties = {
    padding: `2px 6px`,
    background: cssVars.colors.primaryLight,
    color: cssVars.colors.primary,
    borderRadius: cssVars.borderRadius.sm,
    fontSize: cssVars.fontSizes.xs,
    marginLeft: cssVars.spacing.sm,
  };

  // @W5-038: ohne gespeicherte Feldliste zeigt die Ansicht die Felder, auf denen die Spiele liegen (nur lesend)
  const derivedFields = fields.length === 0 ? effectiveFields(tournament) : [];
  const shownCount = fields.length > 0 ? fields.length : derivedFields.length;

  // ==========================================================================
  // RENDER
  // ==========================================================================

  return (
    <Card>
      <div style={containerStyle}>
        {/* Header */}
        <div style={headerStyle}>
          <h3 style={titleStyle}>{t('field.title')}</h3>
          <span style={countBadgeStyle}>
            {t('field.count', { count: shownCount })}
          </span>
        </div>

        {/* Error */}
        {error && (
          <div style={errorWrapStyle}>
            <InlineNotice tone="error">{error}</InlineNotice>
          </div>
        )}

        {/* List */}
        {fields.length === 0 && derivedFields.length > 0 ? (
          <div style={listStyle} data-testid="field-management-derived">
            {derivedFields.map((field) => (
              <div key={field.id} style={fieldItemStyle(false)}>
                <div style={fieldIconStyle}>{field.id.replace('field-', 'F')}</div>
                <div style={fieldInfoStyle}>
                  <h4 style={fieldNameStyle}>{t('field.defaultNumbered', { n: field.id.replace('field-', '') })}</h4>
                </div>
              </div>
            ))}
            <p style={{ margin: 0, color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.sm }}>
              {t('field.derivedInfo')}
            </p>
          </div>
        ) : fields.length === 0 ? (
          <div style={emptyStateStyle}>
            <p style={{ margin: 0, fontSize: cssVars.fontSizes.md }}>{t('field.noFields')}</p>
            <p style={{ margin: `${cssVars.spacing.sm} 0 0`, fontSize: cssVars.fontSizes.sm }}>
              {t('field.noFieldsInfo')}
            </p>
          </div>
        ) : (
          <div style={listStyle}>
            {fields.map((field) => {
              const isEditing = editing?.fieldId === field.id;
              const isUsed = isFieldUsedInSlides(field.id);
              const displayName = getFieldDisplayName(field.id);
              const shortCode = getFieldShortCode(field.id);

              return (
                <div key={field.id}>
                  <div style={fieldItemStyle(isEditing)}>
                    {/* Field Icon */}
                    <div style={fieldIconStyle}>
                      {shortCode}
                    </div>

                    {/* Info */}
                    <div style={fieldInfoStyle}>
                      <h4 style={fieldNameStyle}>
                        {displayName}
                        {isUsed && <span style={usedBadgeStyle}>{t('field.inSlides')}</span>}
                      </h4>
                      {field.customName && (
                        <p style={fieldDefaultStyle}>
                          {t('field.default')}: {field.defaultName}
                        </p>
                      )}
                    </div>

                    {/* Edit Button */}
                    {!editing && (
                      <button
                        style={actionButtonStyle}
                        onClick={() => handleStartEdit(field)}
                        title={t('field.editLabel')}
                        aria-label={`${t('field.editLabel')}: ${displayName}`}
                      >
                        <Icons.Edit size={iconSizeValues.md} />
                      </button>
                    )}
                  </div>

                  {/* Edit Form */}
                  {isEditing && (
                    <div style={editFormStyle}>
                      <div style={formRowStyle}>
                        <div style={{ flex: 2, minWidth: '150px' }}>
                          <Input
                            label={t('field.customName')}
                            value={editing.customName}
                            onChange={(v) => setEditing({ ...editing, customName: v })}
                            placeholder={field.defaultName}
                          />
                        </div>
                        <div style={{ flex: 1, minWidth: '80px', maxWidth: '120px' }}>
                          <Input
                            label={t('field.shortCode')}
                            value={editing.shortCode}
                            onChange={(v) => setEditing({ ...editing, shortCode: v.toUpperCase().substring(0, 3) })}
                            placeholder="z.B. HN"
                          />
                        </div>
                      </div>
                      <div style={buttonRowStyle}>
                        <button style={cancelButtonStyle} onClick={handleCancel}>
                          {t('common.cancel')}
                        </button>
                        <button style={saveButtonStyle} onClick={() => void handleSave()} disabled={isLoading}>
                          {isLoading ? t('common.saving') : t('common.save')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Info Hint */}
        {fields.length > 0 && (
          <p style={{
            margin: `${cssVars.spacing.md} 0 0`,
            fontSize: cssVars.fontSizes.sm,
            color: cssVars.colors.textMuted,
          }}>
            {t('field.customNameInfo')}
          </p>
        )}
      </div>
    </Card>
  );
}

export default FieldManagement;
