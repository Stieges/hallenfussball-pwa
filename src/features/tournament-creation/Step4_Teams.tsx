import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { TeamDetailsToggle } from '../../components/ui/molecules/TeamDetailsToggle';
import { Card, Button, Input, Icons, TeamAvatar, ColorPicker, LogoUploadDialog } from '../../components/ui';
import { Tournament, Team, TeamLogo } from '../../types/tournament';
import { cssVars } from '../../design-tokens'
import { generateGroupLabels } from '../../utils/groupHelpers';
import { getGroupDisplayName } from '../../utils/displayNames';
import { generateTeamId } from '../../utils/idGenerator';
import { sanitizeTeamName } from '../../core/utils/textSanitizer';
import { activeTeams } from './utils/replanTeams';
import { primaryColorOf, withPrimaryColor } from '../../core/models/teamColors';
import { BibColorsSettings } from './components/BibColorsSettings';
import { HostTeamToggle } from './components/HostTeamToggle';
import { HostOpeningChoice } from './components/HostOpeningChoice';
import { useHostSummary } from './hooks/useHostSummary';
import { toggleHostTeam } from './utils/hostOpeningSummary';
import { useTeamRemovalGuard } from '../../components/dialogs/useTeamRemovalGuard';
import styles from './Step4_Teams.module.css';

interface Step4Props {
  formData: Partial<Tournament>;
  onUpdate: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
  onAddTeam: () => void;
  onRemoveTeam: (id: string) => void;
  onUpdateTeam: (id: string, updates: Partial<Team>) => void;
}

interface GroupWarning {
  type: 'error' | 'warning' | 'info';
  message: string;
  action?: string;
}

/**
 * Analyze group distribution and return warnings
 */
function analyzeGroupDistribution(
  teams: Team[],
  groupLabels: string[]
): GroupWarning[] {
  const warnings: GroupWarning[] = [];

  // Count teams per group
  const groupCounts: Record<string, number> = {};
  groupLabels.forEach(label => { groupCounts[label] = 0; });

  let unassignedCount = 0;
  teams.forEach(team => {
    if (team.group && groupLabels.includes(team.group)) {
      groupCounts[team.group]++;
    } else {
      unassignedCount++;
    }
  });

  const counts = Object.values(groupCounts);
  const minCount = Math.min(...counts);
  const maxCount = Math.max(...counts);

  // Warning 1: Teams without group assignment
  if (unassignedCount > 0) {
    warnings.push({
      type: 'warning',
      message: i18n.t(unassignedCount > 1 ? 'wizard:step4.warnings.unassigned_other' : 'wizard:step4.warnings.unassigned_one', { count: unassignedCount, defaultValue: '' }),
      action: i18n.t('wizard:step4.warnings.unassignedAction', { defaultValue: '' }),
    });
  }

  // Warning 2: Empty groups
  const emptyGroups = groupLabels.filter(label => groupCounts[label] === 0);
  if (emptyGroups.length > 0 && teams.length > 0) {
    warnings.push({
      type: 'error',
      message: i18n.t(emptyGroups.length > 1 ? 'wizard:step4.warnings.emptyGroup_other' : 'wizard:step4.warnings.emptyGroup_one', { groups: emptyGroups.join(', '), defaultValue: '' }),
      action: i18n.t('wizard:step4.warnings.emptyGroupAction', { defaultValue: '' }),
    });
  }

  // Warning 3: Groups with only 1 team (can't play matches)
  const singleTeamGroups = groupLabels.filter(label => groupCounts[label] === 1);
  if (singleTeamGroups.length > 0) {
    warnings.push({
      type: 'error',
      message: i18n.t(singleTeamGroups.length > 1 ? 'wizard:step4.warnings.singleTeamGroup_other' : 'wizard:step4.warnings.singleTeamGroup_one', { groups: singleTeamGroups.join(', '), defaultValue: '' }),
    });
  }

  // Warning 4: Unbalanced groups (significant difference)
  if (minCount > 0 && maxCount - minCount >= 2) {
    const distribution = groupLabels.map(label => `${label}: ${groupCounts[label]}`).join(', ');
    warnings.push({
      type: 'warning',
      message: i18n.t('wizard:step4.warnings.unbalanced', { distribution, defaultValue: '' }),
      action: i18n.t('wizard:step4.warnings.unbalancedAction', { defaultValue: '' }),
    });
  } else if (minCount > 0 && maxCount - minCount === 1) {
    // Info: slight imbalance is okay but worth noting
    const distribution = groupLabels.map(label => `${label}: ${groupCounts[label]}`).join(', ');
    warnings.push({
      type: 'info',
      message: i18n.t('wizard:step4.warnings.distribution', { distribution, defaultValue: '' }),
    });
  }

  return warnings;
}

export const Step4_Teams: React.FC<Step4Props> = ({
  formData,
  onUpdate,
  onAddTeam,
  onRemoveTeam,
  onUpdateTeam,
}) => {
  const { t } = useTranslation('wizard');
  const [logoUploadTeamId, setLogoUploadTeamId] = useState<string | null>(null);
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);

  const teams = activeTeams(formData.teams ?? []);
  const hostSummary = useHostSummary(formData); // @W4-034
  const { guardRemoval, blockedDialog } = useTeamRemovalGuard(formData.matches ?? []); // @ET-073
  const canAssignGroups = formData.groupSystem === 'groupsAndFinals';
  const numberOfTeams = formData.numberOfTeams ?? 4;
  const numberOfGroups = formData.numberOfGroups ?? 2;
  const needsMoreTeams = teams.length < numberOfTeams;
  const groupLabels = generateGroupLabels(numberOfGroups);

  // Find team for logo upload dialog
  const logoUploadTeam = logoUploadTeamId
    ? teams.find(t => t.id === logoUploadTeamId)
    : null;

  // Handle logo save
  const handleLogoSave = (logo: TeamLogo) => {
    if (logoUploadTeamId) {
      onUpdateTeam(logoUploadTeamId, { logo });
      setLogoUploadTeamId(null);
    }
  };

  // Handle logo remove
  const handleLogoRemove = () => {
    if (logoUploadTeamId) {
      onUpdateTeam(logoUploadTeamId, { logo: undefined });
      setLogoUploadTeamId(null);
    }
  };

  // Handle color change
  const handleColorChange = (teamId: string, color: string | undefined) => {
    onUpdateTeam(teamId, { colors: withPrimaryColor(teams.find(t => t.id === teamId)?.colors, color) });
  };

  // Toggle expanded state
  const toggleExpanded = (teamId: string) => {
    setExpandedTeamId(prev => prev === teamId ? null : teamId);
  };

  // Analyze group distribution for warnings
  const groupWarnings = canAssignGroups && teams.length > 0
    ? analyzeGroupDistribution(teams, groupLabels)
    : [];

  // Prüft ob ein Team ein Duplikat ist (= ein vorheriges Team hat denselben Namen)
  const isTeamDuplicate = (teamId: string, teamName: string | undefined): boolean => {
    if (!teamName?.trim()) {return false;}
    const normalizedName = teamName.trim().toLowerCase();
    const teamIndex = teams.findIndex(t => t.id === teamId);
    return teams.slice(0, teamIndex).some(t =>
      t.name.trim().toLowerCase() === normalizedName
    );
  };

  // Prüft ob ein Team ein Original ist (= ein späteres Team hat denselben Namen)
  const isTeamOriginal = (teamId: string, teamName: string | undefined): boolean => {
    if (!teamName?.trim()) {return false;}
    const normalizedName = teamName.trim().toLowerCase();
    const teamIndex = teams.findIndex(t => t.id === teamId);
    return teams.slice(teamIndex + 1).some(t =>
      t.name.trim().toLowerCase() === normalizedName
    );
  };

  // @W1-014: aktive Teams ohne Gruppe bei Gruppen-Turnieren -- Angebot
  // „Gruppen automatisch zuweisen“ an derselben Stelle wie „Teamzahl anpassen“.
  const unassignedGroups = canAssignGroups
    ? teams.filter((team) => !team.group).length
    : 0;

  // Auto-Generierung: nur fehlende aktive Teams ergänzen (B-02 Paket B1).
  // isRemoved-Teams und vorhandene aktive Teams bleiben erhalten.
  const handleGenerateTeams = () => {
    const existing = formData.teams ?? [];
    const missing = Math.max(0, numberOfTeams - teams.length);
    const newTeams: Team[] = [];
    for (let i = 1; i <= missing; i++) {
      newTeams.push({
        id: generateTeamId(),
        name: `Team ${teams.length + i}`,
      });
    }
    onUpdate('teams', [...existing, ...newTeams]);
  };

  // @W1-014: Teamzahl an die tatsächlich eingetragenen Teams anpassen — kein
  // Rückschritt in einen früheren Schritt nötig, wenn die Zahl abweicht.
  const handleAdjustTeamCount = () => {
    onUpdate('numberOfTeams', teams.length);
  };

  // Auto-Zuweisung: Teams gleichmäßig auf Gruppen verteilen
  const handleAutoAssignGroups = () => {
    let activeIndex = 0;
    const updatedTeams = (formData.teams ?? []).map((team) => {
      if (team.isRemoved) { return team; }
      const group = groupLabels[activeIndex % numberOfGroups];
      activeIndex += 1;
      return { ...team, group };
    });

    onUpdate('teams', updatedTeams);
  };

  return (
    <Card>
      <h2 style={{ color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.xl, margin: '0 0 24px 0' }}>
        {t('step4.title')}
      </h2>

      <BibColorsSettings formData={formData} onUpdate={onUpdate} />
      {blockedDialog}

      <div className={styles.buttonRow}>
        <Button onClick={onAddTeam} icon={<Icons.Plus />} variant="secondary" data-testid="wizard-add-team">
          {t('step4.addTeam')}
        </Button>

        {needsMoreTeams && (
          <Button
            onClick={handleGenerateTeams}
            icon={<Icons.Plus />}
            variant="primary"
            data-testid="wizard-generate-teams"
          >
            {t('step4.generateTeams', { count: numberOfTeams })}
          </Button>
        )}

        {canAssignGroups && teams.length > 0 && (formData.numberOfGroups ?? 0) > 1 && unassignedGroups === 0 && (
          <Button
            onClick={handleAutoAssignGroups}
            variant="secondary"
            data-testid="wizard-auto-assign-groups"
          >
            {t('step4.autoAssignGroups')}
          </Button>
        )}
      </div>

      {teams.length === 0 ? (
        <div
          style={{
            padding: '40px 20px',
            textAlign: 'center',
            background: cssVars.colors.surfaceDarkMedium,
            borderRadius: cssVars.borderRadius.md,
            border: `1px dashed ${cssVars.colors.border}`,
          }}
        >
          <p style={{ color: cssVars.colors.textSecondary, margin: 0 }}>
            {t('step4.noTeams')}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {teams.map((team) => {
            const isDuplicate = isTeamDuplicate(team.id, team.name);
            const isOriginal = isTeamOriginal(team.id, team.name);
            const hasError = isDuplicate || isOriginal;
            const isEmpty = !team.name?.trim();
            const isExpanded = expandedTeamId === team.id;

            return (
              <div key={team.id} className={styles.teamRow}>
                {/* Main row: Avatar + Name + Expand + Delete */}
                <div className={styles.teamRowMain}>
                  {/* TeamAvatar instead of numbered badge */}
                  <button
                    type="button"
                    onClick={() => toggleExpanded(team.id)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      flexShrink: 0,
                      // @OB-022: Tippfläche mindestens 44 × 44 (der Avatar selbst ist 40)
                      minWidth: cssVars.touchTargets.minimum,
                      minHeight: cssVars.touchTargets.minimum,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    aria-label={t(isExpanded ? 'step4.avatarCollapse' : 'step4.avatarExpand', { name: team.name })}
                  >
                    <TeamAvatar
                      team={team}
                      size="md"
                      showColorRing={!!team.colors?.primary}
                    />
                  </button>

                  <div className={styles.teamNameInput}>
                    <Input
                      value={team.name}
                      onChange={(v) => onUpdateTeam(team.id, { name: sanitizeTeamName(v) })}
                      placeholder={t('step4.teamNamePlaceholder')}
                      error={hasError || isEmpty}
                    />
                    {hasError && (
                      <p style={{
                        margin: `${cssVars.spacing.xs} 0 0 0`,
                        color: cssVars.colors.error,
                        fontSize: cssVars.fontSizes.xs,
                      }}>
                        {t('step4.duplicateName')}
                      </p>
                    )}
                    {!hasError && isEmpty && (
                      <p style={{
                        margin: `${cssVars.spacing.xs} 0 0 0`,
                        color: cssVars.colors.error,
                        fontSize: cssVars.fontSizes.xs,
                      }}>
                        {t('step4.emptyName')}
                      </p>
                    )}
                  </div>

                  <div className={styles.teamRowActions}>
                    {/* @W3-039: beschrifteter Knopf „Farbe & Logo“ mit Farbpunkt statt nacktem Pfeil */}
                    <TeamDetailsToggle
                      label={t('step4.expandLabel')}
                      expanded={isExpanded}
                      onToggle={() => toggleExpanded(team.id)}
                      color={team.colors?.primary}
                      description={team.colors?.primary !== undefined ? t('step4.colorChosenFor', { name: team.name }) : t('step4.detailsFor', { name: team.name })}
                      data-testid={`wizard-team-details-${team.id}`}
                    />

                    <button
                      onClick={() => guardRemoval(team, () => onRemoveTeam(team.id))}
                      className={styles.deleteButton}
                      aria-label={t('step4.deleteTeam', { name: team.name })}
                      data-testid={`wizard-remove-team-${team.id}`}
                    >
                      <Icons.Trash size={18} />
                    </button>
                  </div>
                </div>

                {/* Expanded section: Logo & Color editing */}
                {isExpanded && (
                  <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: cssVars.spacing.md,
                    paddingTop: cssVars.spacing.md,
                    paddingLeft: '52px', // Align with input (40px avatar + 12px gap)
                    borderTop: `1px solid ${cssVars.colors.border}`,
                  }}>
                    <div style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: cssVars.spacing.lg,
                      alignItems: 'flex-start',
                    }}>
                      {/* Logo Section */}
                      <div style={{ minWidth: 120 }}>
                        <span style={{
                          display: 'block',
                          fontSize: cssVars.fontSizes.sm,
                          color: cssVars.colors.textSecondary,
                          marginBottom: cssVars.spacing.sm,
                        }}>
                          {t('step4.logo')}
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setLogoUploadTeamId(team.id)}
                        >
                          {team.logo ? t('step4.changeLogo') : t('step4.uploadLogo')}
                        </Button>
                      </div>

                      {/* Color Section */}
                      <ColorPicker
                        label={t('step4.jerseyColor')}
                        value={primaryColorOf(team.colors)}
                        onChange={(color) => handleColorChange(team.id, color)}
                        onUnknown={() => handleColorChange(team.id, undefined)}
                        showCustomPicker={false}
                      />
                    </div>
                  </div>
                )}

                <HostTeamToggle
                  teamId={team.id}
                  teamName={team.name}
                  marked={formData.hostTeamIds?.includes(team.id) === true}
                  onToggle={(id, marked) => onUpdate('hostTeamIds', toggleHostTeam(formData.hostTeamIds, id, marked))}
                />

                {/* Secondary row: Group selector (only on mobile, inline on desktop via CSS) */}
                {canAssignGroups && (
                  <div className={styles.teamRowSecondary}>
                    <span className={styles.groupLabel}>{t('step4.groupLabel')}</span>
                    <div className={styles.groupSelectWrapper}>
                      <select
                        value={team.group ?? ''}
                        onChange={(e) => onUpdateTeam(team.id, { group: e.target.value || undefined })}
                        className={styles.groupSelect}
                        aria-label={t('step4.groupAriaLabel', { name: team.name })}
                      >
                        <option value="">{t('step4.noGroup')}</option>
                        {(formData.groups ?? groupLabels.map(id => ({ id }))).map(group => (
                          <option key={group.id} value={group.id}>
                            {getGroupDisplayName(group)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {hostSummary && (
        <div style={{ marginTop: cssVars.spacing.md }}>
          <HostOpeningChoice summary={hostSummary} onChange={(mode) => onUpdate('openingMode', mode)} />
        </div>
      )}

      {/* Group Distribution Warnings */}
      {groupWarnings.length > 0 && (
        <div
          style={{
            marginTop: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
          role="region"
          aria-label={t('step4.groupWarningsAriaLabel')}
        >
          {groupWarnings.map((warning, index) => (
            <div
              key={index}
              style={{
                padding: '12px 16px',
                background: warning.type === 'error'
                  ? cssVars.colors.errorLight
                  : warning.type === 'warning'
                    ? cssVars.colors.warningLight
                    : cssVars.colors.infoLight,
                borderRadius: cssVars.borderRadius.md,
                border: `1px solid ${
                  warning.type === 'error'
                    ? cssVars.colors.errorBorder
                    : warning.type === 'warning'
                      ? cssVars.colors.warningBorder
                      : cssVars.colors.infoBorder
                }`,
                display: 'flex',
                alignItems: 'flex-start',
                gap: '12px',
              }}
              role={warning.type === 'error' ? 'alert' : 'status'}
            >
              <span style={{ fontSize: cssVars.fontSizes.lg, flexShrink: 0 }} aria-hidden="true">
                {warning.type === 'error' ? '❌' : warning.type === 'warning' ? '⚠️' : 'ℹ️'}
              </span>
              <div style={{ flex: 1 }}>
                <div style={{
                  color: warning.type === 'error'
                    ? cssVars.colors.error
                    : warning.type === 'warning'
                      ? cssVars.colors.warning
                      : cssVars.colors.textPrimary,
                  fontSize: cssVars.fontSizes.sm,
                  fontWeight: cssVars.fontWeights.medium,
                }}>
                  {warning.message}
                </div>
                {warning.action && (
                  <div style={{
                    color: cssVars.colors.textSecondary,
                    fontSize: cssVars.fontSizes.sm,
                    marginTop: '4px',
                  }}>
                    {warning.action}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {teams.length > 0 && teams.length !== numberOfTeams && (
        <div
          role="alert"
          data-testid="wizard-team-count-mismatch"
          style={{
            marginTop: '16px',
            padding: '12px',
            background: cssVars.colors.errorLight,
            borderRadius: cssVars.borderRadius.md,
            border: `1px solid ${cssVars.colors.errorBorder}`,
            color: cssVars.colors.error,
            fontSize: cssVars.fontSizes.sm,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: cssVars.spacing.sm,
          }}
        >
          {t('step4.countMismatch', { actual: teams.length, expected: numberOfTeams })}
          <Button
            onClick={handleAdjustTeamCount}
            variant="primary"
            data-testid="wizard-adjust-team-count"
          >
            {t('step4.adjustTeamCount')}
          </Button>
        </div>
      )}

      {unassignedGroups > 0 && (
        <div
          role="alert"
          data-testid="wizard-teams-without-group"
          style={{
            marginTop: cssVars.spacing.md,
            padding: cssVars.spacing.md,
            background: cssVars.colors.errorLight,
            borderRadius: cssVars.borderRadius.md,
            border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.errorBorder}`,
            color: cssVars.colors.error,
            fontSize: cssVars.fontSizes.sm,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: cssVars.spacing.sm,
          }}
        >
          {unassignedGroups > 1
            ? t('step4.warnings.unassigned_other', { count: unassignedGroups })
            : t('step4.warnings.unassigned_one', { count: unassignedGroups })}
          <Button
            onClick={handleAutoAssignGroups}
            variant="primary"
            data-testid="wizard-auto-assign-groups"
          >
            {t('step4.autoAssignGroups')}
          </Button>
        </div>
      )}

      {teams.length > 0 && (
        <div
          style={{
            marginTop: '16px',
            padding: '12px',
            background: cssVars.colors.secondaryLight,
            borderRadius: cssVars.borderRadius.md,
            border: `1px solid ${cssVars.colors.secondaryBorderActive}`,
          }}
        >
          <div style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary }}>
            {t('step4.teamsAdded', { count: teams.length })}
            {canAssignGroups && ` • ${t('step4.groupsCanBeAssigned')}`}
          </div>
        </div>
      )}

      {/* Logo Upload Dialog */}
      {logoUploadTeam && (
        <LogoUploadDialog
          teamName={logoUploadTeam.name}
          currentLogo={logoUploadTeam.logo}
          onSave={handleLogoSave}
          onCancel={() => setLogoUploadTeamId(null)}
          onRemove={logoUploadTeam.logo ? handleLogoRemove : undefined}
        />
      )}
    </Card>
  );
};
