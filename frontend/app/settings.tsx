import React, { useCallback, useState } from 'react';
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type SwitchProps,
  type TextProps,
  type ViewProps,
} from 'react-native';
import { Check, Download, RefreshCw, Upload } from 'lucide-react-native';
import {
  CometDivider,
  ShinkaiAmbientWash,
} from '../src/components/ShinkaiMotifs';
import {
  firstPlan, focusNames, missionLabels, preset, scripts, skills, type DailyPlan, type Focus,
} from '../src/engine/daily';
import { scenes } from '../src/components/Scenery';
import { ShinkaiPressable } from '../src/components/ShinkaiPressable';
import { testSyncConnection, validateSyncUrl } from '../src/storage/syncClient';
import type {
  DarkSceneId,
  LightSceneId,
  ThemePreference,
  UserSettings,
} from '../src/storage/types';
import { useApp } from '../src/state/AppContext';
import {
  cardShadowStyle,
  DARK_SCENES,
  FONTS,
  LIGHT_SCENES,
  SCENE_TAGLINES,
  type ThemePalette,
} from '../src/theme/tokens';

type FeedbackTone = 'info' | 'success' | 'danger';
interface StatusFeedback {
  tone: FeedbackTone;
  text: string;
}

const IS_WEB = Platform.OS === 'web';
const WEB_MAIN_PROPS = (IS_WEB ? { role: 'main' } : {}) as Partial<ViewProps>;
const WEB_JA_PROPS = (IS_WEB ? { lang: 'ja' } : {}) as Partial<TextProps>;
const DECORATIVE_PROPS = {
  accessible: false,
  importantForAccessibility: 'no-hide-descendants' as const,
  ...(IS_WEB ? { 'aria-hidden': true } : {}),
};

const THEME_MODES: readonly { id: ThemePreference; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

const INVALID_BACKUP_MSG =
  'Backup text is not valid Japun JSON. Export a fresh backup or check the pasted text and try again.';

function headingProps(level: 1 | 2): Partial<TextProps> {
  return {
    accessibilityRole: 'header',
    ...(IS_WEB ? ({ 'aria-level': level } as Partial<TextProps>) : {}),
  };
}

function getSyncUrlValidationError(raw: string): string | null {
  try {
    validateSyncUrl(raw);
    return null;
  } catch (err) {
    return err instanceof Error
      ? `${err.message}. Use https:// (or http://localhost) without credentials or query strings.`
      : 'Server URL is not valid. Use https:// (or http://localhost), then try again.';
  }
}

function mapSyncError(err: unknown): string {
  const message = err instanceof Error ? err.message : '';
  if (/empty|configure/i.test(message)) {
    return 'Enter a sync server URL (for example, https://sync.example.com:8787) and try again.';
  }
  const statusMatch = /\b([45]\d{2})\b/.exec(message);
  if (statusMatch) {
    const code = Number(statusMatch[1]);
    if (code === 401 || code === 403) {
      return `Sync server rejected the bearer token (${code}). Check the token and try again.`;
    }
    if (code === 404) {
      return 'Sync endpoint was not found (404). Verify the server URL points to your Japun sync server, then try again.';
    }
    if (code >= 500) {
      return `Sync server returned an error (${code}). Wait a moment or check the server logs, then try again.`;
    }
  }
  return 'Unable to reach sync server. Check the URL, network connection, and bearer token, then try again.';
}

function parseBackupEventCount(raw: string): number | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const record = parsed as { schemaVersion?: unknown; events?: unknown };
    if (record.schemaVersion !== 1 || !Array.isArray(record.events)) return null;
    return record.events.length;
  } catch {
    return null;
  }
}

function downloadWebJson(json: string): void {
  if (!IS_WEB || typeof document === 'undefined') return;
  try {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `japun-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.warn('[settings] Web file download failed:', err);
  }
}

function FeedbackBox({
  feedback,
  palette,
}: {
  feedback: StatusFeedback;
  palette: ThemePalette;
}): React.JSX.Element {
  const isError = feedback.tone === 'danger';
  const colors =
    feedback.tone === 'danger'
      ? { bg: palette.dangerSoft, border: palette.danger, fg: palette.danger }
      : feedback.tone === 'success'
        ? { bg: palette.successSoft, border: palette.success, fg: palette.success }
        : { bg: palette.surfaceAlt, border: palette.border, fg: palette.inkMuted };
  const webRole = IS_WEB ? ({ role: isError ? 'alert' : 'status' } as Partial<ViewProps>) : {};

  return (
    <View
      accessibilityLiveRegion={isError ? 'assertive' : 'polite'}
      {...webRole}
      style={[styles.feedbackBox, { backgroundColor: colors.bg, borderColor: colors.border }]}
    >
      <Text style={[styles.feedbackText, { color: colors.fg }]}>{feedback.text}</Text>
    </View>
  );
}

function ModeSegment({
  selectedMode,
  onSelect,
  palette,
}: {
  selectedMode: ThemePreference;
  onSelect: (mode: ThemePreference) => void;
  palette: ThemePalette;
}): React.JSX.Element {
  return (
    <View style={styles.fieldGroup}>
      <Text style={[styles.fieldLabel, { color: palette.inkMuted }]}>Mode</Text>
      <View style={styles.segmentRow}>
        {THEME_MODES.map((mode) => {
          const selected = selectedMode === mode.id;
          return (
            <ShinkaiPressable
              key={mode.id}
              onPress={() => onSelect(mode.id)}
              accessibilityState={{ selected }}
              accessibilityLabel={`${mode.label} appearance mode`}
              style={[
                styles.segmentBtn,
                {
                  backgroundColor: selected ? palette.primarySoft : palette.bg,
                  borderColor: selected ? palette.primary : palette.borderStrong,
                },
              ]}
            >
              <Text style={[styles.segmentText, { color: selected ? palette.primary : palette.ink }]}>
                {mode.label}
              </Text>
            </ShinkaiPressable>
          );
        })}
      </View>
    </View>
  );
}

function SceneCard({
  scene,
  selected,
  isActiveNow,
  polarityLabel,
  stacked,
  onSelect,
  palette,
}: {
  scene: ThemePalette;
  selected: boolean;
  isActiveNow: boolean;
  polarityLabel: string;
  stacked: boolean;
  onSelect: () => void;
  palette: ThemePalette;
}): React.JSX.Element {
  const badgeText = isActiveNow ? 'Active now' : selected ? polarityLabel : null;

  return (
    <ShinkaiPressable
      onPress={onSelect}
      accessibilityState={{ selected }}
      accessibilityLabel={`${scene.name}, ${scene.filmRef}, ${SCENE_TAGLINES[scene.id]}${badgeText ? `, ${badgeText}` : ''}`}
      style={[
        styles.sceneCard,
        stacked ? styles.sceneCardFull : styles.sceneCardHalf,
        {
          backgroundColor: selected ? palette.primarySoft : palette.bg,
          borderColor: selected ? palette.primary : palette.border,
          borderWidth: selected ? 1.5 : 1,
        },
      ]}
    >
      <Image source={scenes[scene.id]} style={styles.preview} />
      <View style={styles.sceneMeta}>
        <View style={styles.sceneTitleRow}>
          <View style={styles.sceneNameWrap}>
            {selected ? (
              <View {...DECORATIVE_PROPS}>
                <Check size={14} color={palette.primary} strokeWidth={2.2} />
              </View>
            ) : null}
            <Text
              style={[styles.sceneName, { color: selected ? palette.primary : palette.ink }]}
            >
              {scene.name}
            </Text>
          </View>
          <Text {...WEB_JA_PROPS} style={[styles.sceneJp, { color: palette.inkMuted }]}>
            {scene.jpName}
          </Text>
        </View>
        <Text style={[styles.sceneTagline, { color: palette.inkMuted }]}>
          {SCENE_TAGLINES[scene.id]}
        </Text>
        <View style={styles.sceneFooterRow}>
          <Text
            style={[styles.sceneFilm, { color: selected ? palette.inkMuted : palette.inkSubtle }]}
          >
            {scene.filmRef}
          </Text>
          {badgeText ? (
            <View
              style={[
                styles.sceneBadge,
                {
                  backgroundColor: palette.surface,
                  borderColor: isActiveNow ? palette.primary : palette.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.sceneBadgeText,
                  { color: isActiveNow ? palette.primary : palette.inkMuted },
                ]}
              >
                {badgeText}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </ShinkaiPressable>
  );
}

function ScenePickerGroup({
  title,
  scenes,
  selectedId,
  activePaletteId,
  polarityLabel,
  stacked,
  onSelect,
  palette,
}: {
  title: string;
  scenes: readonly ThemePalette[];
  selectedId: string;
  activePaletteId: string;
  polarityLabel: string;
  stacked: boolean;
  onSelect: (scene: ThemePalette) => void;
  palette: ThemePalette;
}): React.JSX.Element {
  return (
    <View style={styles.fieldGroup}>
      <Text style={[styles.fieldLabel, { color: palette.inkMuted }]}>{title}</Text>
      <View style={stacked ? styles.sceneCol : styles.sceneRow}>
        {scenes.map((scene) => (
          <SceneCard
            key={scene.id}
            scene={scene}
            selected={selectedId === scene.id}
            isActiveNow={activePaletteId === scene.id}
            polarityLabel={polarityLabel}
            stacked={stacked}
            onSelect={() => onSelect(scene)}
            palette={palette}
          />
        ))}
      </View>
    </View>
  );
}

function AppearanceSection({
  settings,
  palette,
  stacked,
  onSelectMode,
  onSelectLightScene,
  onSelectDarkScene,
}: {
  settings: UserSettings;
  palette: ThemePalette;
  stacked: boolean;
  onSelectMode: (mode: ThemePreference) => void;
  onSelectLightScene: (scene: LightSceneId) => void;
  onSelectDarkScene: (scene: DarkSceneId) => void;
}): React.JSX.Element {
  return (
    <View style={[styles.card, { backgroundColor: palette.surface }, cardShadowStyle(palette)]}>
      <Text {...headingProps(2)} style={[styles.sectionTitle, { color: palette.ink }]}>
        Appearance
      </Text>
      <ModeSegment selectedMode={settings.theme} onSelect={onSelectMode} palette={palette} />
      <CometDivider palette={palette} />
      <ScenePickerGroup
        title="Daylight scene"
        scenes={LIGHT_SCENES}
        selectedId={settings.lightScene}
        activePaletteId={palette.id}
        polarityLabel="Used in daylight"
        stacked={stacked}
        onSelect={(s) => onSelectLightScene(s.id as LightSceneId)}
        palette={palette}
      />
      <ScenePickerGroup
        title="Twilight scene"
        scenes={DARK_SCENES}
        selectedId={settings.darkScene}
        activePaletteId={palette.id}
        polarityLabel="Used in twilight"
        stacked={stacked}
        onSelect={(s) => onSelectDarkScene(s.id as DarkSceneId)}
        palette={palette}
      />
    </View>
  );
}

function StepperRow({
  label,
  hint,
  value,
  min,
  max,
  step,
  editable,
  onChange,
  palette,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  editable?: boolean;
  onChange: (next: number) => void;
  palette: ThemePalette;
}): React.JSX.Element {
  const stack = useWindowDimensions().width < 350 && editable;
  const atMin = value <= min;
  const atMax = value >= max;

  return (
    <View style={stack ? { gap: 6 } : styles.row}>
      <View style={stack ? undefined : styles.rowText}>
        <Text style={[styles.rowLabel, { color: palette.ink }]}>{label}</Text>
        <Text style={[styles.rowHint, { color: palette.inkMuted }]}>{hint}</Text>
      </View>
      <View style={styles.stepper}>
        <ShinkaiPressable
          disabled={atMin}
          onPress={() => onChange(Math.max(min, value - step))}
          accessibilityLabel={`Decrease ${label}`}
          style={[
            styles.stepBtn,
            { backgroundColor: palette.bg, borderColor: palette.borderStrong, opacity: atMin ? 0.45 : 1 },
          ]}
        >
          <Text style={[styles.stepBtnText, { color: palette.ink }]}>−</Text>
        </ShinkaiPressable>
        {editable ? (
          <TextInput accessibilityLabel={label + ' target'} keyboardType="number-pad" inputMode="numeric"
            selectTextOnFocus maxLength={3} value={String(value)}
            onChangeText={text => {
              if (/^\d*$/.test(text)) onChange(Math.max(min, Math.min(max, Number(text))));
            }}
            style={[styles.stepVal, { color: palette.ink, width: 44, minWidth: 0, minHeight: 44, backgroundColor: palette.bg, borderRadius: 8 }]} />
        ) : <Text style={[styles.stepVal, { color: palette.ink }]}>{value}</Text>}
        <ShinkaiPressable
          disabled={atMax}
          onPress={() => onChange(Math.min(max, value + step))}
          accessibilityLabel={`Increase ${label}`}
          style={[
            styles.stepBtn,
            { backgroundColor: palette.bg, borderColor: palette.borderStrong, opacity: atMax ? 0.45 : 1 },
          ]}
        >
          <Text style={[styles.stepBtnText, { color: palette.ink }]}>+</Text>
        </ShinkaiPressable>
      </View>
    </View>
  );
}

function SwitchRow({
  label,
  hint,
  value,
  onValueChange,
  palette,
}: {
  label: string;
  hint: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  palette: ThemePalette;
}): React.JSX.Element {
  // RNW Switch defaults to 20px height and Material teal activeThumbColor; override both on web.
  const webSwitchProps = IS_WEB
    ? ({ activeThumbColor: palette.surfaceElevated, style: styles.webSwitch } as Partial<SwitchProps>)
    : {};

  return (
    <View style={styles.switchRow}>
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: palette.ink }]}>{label}</Text>
        <Text style={[styles.rowHint, { color: palette.inkMuted }]}>{hint}</Text>
      </View>
      <View style={styles.switchHitArea}>
        <Switch
          value={value}
          onValueChange={onValueChange}
          accessibilityLabel={label}
          trackColor={{ false: palette.borderStrong, true: palette.primary }}
          thumbColor={palette.surfaceElevated}
          {...webSwitchProps}
        />
      </View>
    </View>
  );
}

function GoalOptions<T extends string>({ choices, value, onSelect }: {
  choices: Record<T, string>; value?: T; onSelect: (key: T) => void;
}) {
  const { palette: p } = useApp();
  return (
    <View style={[styles.segmentRow, { flexWrap: 'wrap' }]}>
      {(Object.keys(choices) as T[]).map(id => {
        const selected = id === value;
        return (
          <ShinkaiPressable key={id} onPress={() => onSelect(id)} accessibilityState={{ selected }}
            style={[styles.segmentBtn, { flexBasis: 114, backgroundColor: selected ? p.primary : p.bg,
              borderColor: selected ? p.primary : p.border }]}>
            <Text style={[styles.segmentText, { color: selected ? p.primaryInk : p.ink }]}>{choices[id]}</Text>
          </ShinkaiPressable>
        );
      })}
    </View>
  );
}

const targetHints = {
  recognition: 'Match highlighted kana to romaji',
  speaking: 'Read kana aloud',
  listening: 'Match sounds to kana',
  writing: 'Draw from memory',
  vocabulary: 'Words using familiar kana',
  mistakes: 'Previous misses in active skills',
};

function Targets({ plan, save }: { plan: DailyPlan; save: (value: DailyPlan) => void }) {
  const { palette } = useApp();
  const total = plan.recognition + plan.listening + plan.writing + plan.speaking;
  const focus = plan.focus;
  const breakdown = skills.filter(id => plan[id]).map(id => plan[id] + ' ' + missionLabels[id].toLowerCase()).join(' · ');
  const fields = [...(focus === 'custom' ? skills : []), 'mistakes', 'vocabulary'] as const;
  return (
    <>
      <GoalOptions choices={scripts} value={plan.script} onSelect={script => save({ ...plan, script })} />
      {focus !== 'custom' && <StepperRow editable label="Daily kana" hint={breakdown}
        value={total} min={1} max={100} step={1} palette={palette}
        onChange={n => save({ ...plan, ...preset(focus, n) })} />}
      {fields.map(id => (
        <StepperRow key={id} editable label={missionLabels[id]} hint={targetHints[id]}
          value={plan[id]} min={0} max={100} step={1} palette={palette}
          onChange={value => save({ ...plan, [id]: value })} />
      ))}
    </>
  );
}

function DailyFocus({ plan, save }: { plan?: DailyPlan; save: (value?: DailyPlan) => void }) {
  const { palette: p } = useApp();
  const choose = (focus: Focus) => {
    const base = plan ?? firstPlan;
    const count = Math.min(100, base.recognition + base.listening + base.writing + base.speaking) || 10;
    save(focus === 'custom' ? { ...base, focus } : { ...base, ...preset(focus, count) });
  };
  return (
    <View style={[styles.card, { backgroundColor: p.surface }, cardShadowStyle(p)]}>
      <Text {...headingProps(2)} style={[styles.sectionTitle, { color: p.ink }]}>Daily focus</Text>
      <Text style={[styles.rowHint, { color: p.inkMuted }]}>
        {plan ? 'Changes save immediately. Set any custom target to zero to turn it off.'
          : 'Your original study limits are active. Choose a focus to switch to kana missions.'}
      </Text>
      <GoalOptions choices={focusNames} value={plan?.focus} onSelect={choose} />
      {!!plan && <Targets plan={plan} save={save} />}
      {!!plan && <ShinkaiPressable onPress={() => save()} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={[styles.segmentText, { color: p.primary }]}>Use original Words and Writing goals</Text>
      </ShinkaiPressable>}
    </View>
  );
}

function DailyLimitsSection({
  settings,
  palette,
  onPatch,
}: {
  settings: UserSettings;
  palette: ThemePalette;
  onPatch: (patch: Partial<UserSettings>) => void;
}): React.JSX.Element {
  return (
    <View style={[styles.card, { backgroundColor: palette.surface }, cardShadowStyle(palette)]}>
      <Text {...headingProps(2)} style={[styles.sectionTitle, { color: palette.ink }]}>
        Original Words and Writing limits
      </Text>
      <Text style={[styles.rowHint, { color: palette.inkMuted }]}>
        These limits apply to the original Words and Writing queues. Kana missions use the targets above.
      </Text>
      <StepperRow
        label="New items per day"
        hint="Caps brand-new words and characters introduced each day"
        value={settings.dailyNewLimit}
        min={1}
        max={40}
        step={1}
        onChange={(dailyNewLimit) => onPatch({ dailyNewLimit })}
        palette={palette}
      />
      <StepperRow
        label="Reviews per day"
        hint="Prevents backlog overload after missed days"
        value={settings.dailyReviewLimit}
        min={5}
        max={150}
        step={5}
        onChange={(dailyReviewLimit) => onPatch({ dailyReviewLimit })}
        palette={palette}
      />
      <StepperRow
        label="Writing reps per item"
        hint="Times to write each word or character before rating"
        value={settings.writingRepsPerItem}
        min={1}
        max={10}
        step={1}
        onChange={(writingRepsPerItem) => onPatch({ writingRepsPerItem })}
        palette={palette}
      />
    </View>
  );
}

function StudyPreferencesSection({
  settings,
  palette,
  onPatch,
}: {
  settings: UserSettings;
  palette: ThemePalette;
  onPatch: (patch: Partial<UserSettings>) => void;
}): React.JSX.Element {
  return (
    <View style={[styles.card, { backgroundColor: palette.surface }, cardShadowStyle(palette)]}>
      <Text {...headingProps(2)} style={[styles.sectionTitle, { color: palette.ink }]}>
        Writing and study
      </Text>
      <SwitchRow
        label="Show furigana"
        hint="Displays hiragana readings above kanji across words, writing, stories, and library"
        value={settings.showFurigana}
        onValueChange={(showFurigana) => onPatch({ showFurigana })}
        palette={palette}
      />
      <SwitchRow
        label="Apple Pencil only"
        hint="Ignores palm and finger touches on the writing canvas"
        value={settings.pencilOnly}
        onValueChange={(pencilOnly) => onPatch({ pencilOnly })}
        palette={palette}
      />
      <SwitchRow
        label="Write full word"
        hint="Includes okurigana kana alongside kanji during writing practice"
        value={settings.writeFullWord}
        onValueChange={(writeFullWord) => onPatch({ writeFullWord })}
        palette={palette}
      />
      <SwitchRow
        label="Start Words with short prompts"
        hint="Use standalone cards in the original Words queue instead of reading in context"
        value={settings.quizModeDefault}
        onValueChange={(quizModeDefault) => onPatch({ quizModeDefault })}
        palette={palette}
      />
      <SwitchRow
        label="Left-handed split-view"
        hint="Places the writing canvas on the left in split-view"
        value={settings.leftHanded}
        onValueChange={(leftHanded) => onPatch({ leftHanded })}
        palette={palette}
      />
    </View>
  );
}

function SyncSection({
  settings,
  syncUrlInput,
  syncTokenInput,
  busySync,
  feedback,
  onChangeUrl,
  onChangeToken,
  onSync,
  palette,
}: {
  settings: UserSettings;
  syncUrlInput: string;
  syncTokenInput: string;
  busySync: boolean;
  feedback: StatusFeedback | null;
  onChangeUrl: (next: string) => void;
  onChangeToken: (next: string) => void;
  onSync: () => void;
  palette: ThemePalette;
}): React.JSX.Element {
  return (
    <View style={[styles.card, { backgroundColor: palette.surface }, cardShadowStyle(palette)]}>
      <Text {...headingProps(2)} style={[styles.sectionTitle, { color: palette.ink }]}>
        Sync server
      </Text>
      <Text style={[styles.metaCaption, { color: palette.inkSubtle }]}>
        Device {settings.deviceId} · Sequence {settings.lastSyncedSeq}
      </Text>

      <View style={styles.fieldGroup}>
        <Text style={[styles.fieldLabel, { color: palette.ink }]}>Server URL</Text>
        <TextInput
          value={syncUrlInput}
          onChangeText={onChangeUrl}
          placeholder="https://sync.example.com:8787"
          placeholderTextColor={palette.inkSubtle}
          accessibilityLabel="Server URL"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={[
            styles.input,
            { backgroundColor: palette.bg, borderColor: palette.borderStrong, color: palette.ink },
          ]}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.fieldLabel, { color: palette.ink }]}>Bearer token</Text>
        <TextInput
          value={syncTokenInput}
          onChangeText={onChangeToken}
          placeholder="Optional bearer token"
          placeholderTextColor={palette.inkSubtle}
          accessibilityLabel="Bearer token"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          style={[
            styles.input,
            { backgroundColor: palette.bg, borderColor: palette.borderStrong, color: palette.ink },
          ]}
        />
      </View>

      <ShinkaiPressable
        disabled={busySync}
        onPress={onSync}
        style={[
          styles.primaryBtn,
          { backgroundColor: palette.primary, opacity: busySync ? 0.65 : 1 },
        ]}
      >
        <View {...DECORATIVE_PROPS}>
          <RefreshCw size={16} color={palette.primaryInk} strokeWidth={1.75} />
        </View>
        <Text style={[styles.primaryBtnText, { color: palette.primaryInk }]}>
          {busySync ? 'Syncing…' : 'Test and sync'}
        </Text>
      </ShinkaiPressable>

      <Text style={[styles.metaCaption, { color: palette.inkMuted }]}>
        A token-protected server also syncs daily goals, bookmarks and kana mix-ups. The latest goal edit wins.
        Practice selections and device preferences stay local.
      </Text>
      {feedback ? <FeedbackBox feedback={feedback} palette={palette} /> : null}
    </View>
  );
}

function ImportConfirmBox({
  localEventCount,
  incomingCount,
  busyImport,
  onConfirm,
  onCancel,
  palette,
}: {
  localEventCount: number;
  incomingCount: number;
  busyImport: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  palette: ThemePalette;
}): React.JSX.Element {
  const alertRole = IS_WEB ? ({ role: 'alert' } as Partial<ViewProps>) : {};
  return (
    <View
      accessibilityLiveRegion="assertive"
      {...alertRole}
      style={[
        styles.dangerConfirmBox,
        { backgroundColor: palette.dangerSoft, borderColor: palette.danger },
      ]}
    >
      <Text style={[styles.dangerConfirmTitle, { color: palette.danger }]}>
        Replace {localEventCount} local reviews with this backup? This cannot be undone.
      </Text>
      <Text style={[styles.dangerConfirmSub, { color: palette.inkMuted }]}>
        This backup contains {incomingCount} review {incomingCount === 1 ? 'event' : 'events'}.
      </Text>
      <View style={styles.backupActions}>
        <ShinkaiPressable
          disabled={busyImport}
          onPress={onConfirm}
          style={[
            styles.dangerBtn,
            { backgroundColor: palette.danger, opacity: busyImport ? 0.65 : 1 },
          ]}
        >
          <Text style={[styles.dangerBtnText, { color: palette.dangerInk }]}>Replace history</Text>
        </ShinkaiPressable>
        <ShinkaiPressable
          disabled={busyImport}
          onPress={onCancel}
          style={[
            styles.outlineBtn,
            { borderColor: palette.borderStrong, backgroundColor: palette.surface },
          ]}
        >
          <Text style={[styles.outlineBtnText, { color: palette.ink }]}>Cancel</Text>
        </ShinkaiPressable>
      </View>
    </View>
  );
}

function BackupSection({
  datasetVersion,
  itemCount,
  localEventCount,
  backupText,
  pendingImportCount,
  busyImport,
  feedback,
  onChangeText,
  onExport,
  onRequestImport,
  onConfirmImport,
  onCancelImport,
  palette,
}: {
  datasetVersion: string;
  itemCount: number;
  localEventCount: number;
  backupText: string;
  pendingImportCount: number | null;
  busyImport: boolean;
  feedback: StatusFeedback | null;
  onChangeText: (next: string) => void;
  onExport: () => void;
  onRequestImport: () => void;
  onConfirmImport: () => void;
  onCancelImport: () => void;
  palette: ThemePalette;
}): React.JSX.Element {
  return (
    <View style={[styles.card, { backgroundColor: palette.surface }, cardShadowStyle(palette)]}>
      <Text {...headingProps(2)} style={[styles.sectionTitle, { color: palette.ink }]}>
        JSON backup
      </Text>
      <Text style={[styles.metaCaption, { color: palette.inkSubtle }]}>
        Dataset v{datasetVersion} · {itemCount} items · {localEventCount} local reviews
      </Text>
      <View style={styles.backupActions}>
        <ShinkaiPressable
          onPress={onExport}
          style={[styles.outlineBtn, { borderColor: palette.borderStrong, backgroundColor: palette.bg }]}
        >
          <View {...DECORATIVE_PROPS}>
            <Download size={16} color={palette.ink} strokeWidth={1.75} />
          </View>
          <Text style={[styles.outlineBtnText, { color: palette.ink }]}>Export JSON</Text>
        </ShinkaiPressable>
        <ShinkaiPressable
          disabled={busyImport}
          onPress={onRequestImport}
          style={[
            styles.outlineBtn,
            { borderColor: palette.borderStrong, backgroundColor: palette.bg, opacity: busyImport ? 0.65 : 1 },
          ]}
        >
          <View {...DECORATIVE_PROPS}>
            <Upload size={16} color={palette.ink} strokeWidth={1.75} />
          </View>
          <Text style={[styles.outlineBtnText, { color: palette.ink }]}>Import JSON</Text>
        </ShinkaiPressable>
      </View>
      {pendingImportCount !== null ? (
        <ImportConfirmBox
          localEventCount={localEventCount}
          incomingCount={pendingImportCount}
          busyImport={busyImport}
          onConfirm={onConfirmImport}
          onCancel={onCancelImport}
          palette={palette}
        />
      ) : null}
      <View style={styles.fieldGroup}>
        <Text style={[styles.fieldLabel, { color: palette.ink }]}>Backup JSON</Text>
        <TextInput
          value={backupText}
          onChangeText={onChangeText}
          multiline
          placeholder='{"schemaVersion": 1, "events": [...]}'
          placeholderTextColor={palette.inkSubtle}
          accessibilityLabel="Backup JSON"
          autoCapitalize="none"
          autoCorrect={false}
          style={[
            styles.textarea,
            { backgroundColor: palette.bg, borderColor: palette.borderStrong, color: palette.ink },
          ]}
        />
      </View>
      {feedback ? <FeedbackBox feedback={feedback} palette={palette} /> : null}
    </View>
  );
}

export default function SettingsScreen(): React.JSX.Element {
  const { width } = useWindowDimensions();
  const {
    palette,
    dataset,
    settings,
    events,
    updateSettings,
    syncNow,
    exportBackupJson,
    importBackupJson,
  } = useApp();

  const [syncUrlInput, setSyncUrlInput] = useState(settings.syncUrl);
  const [syncTokenInput, setSyncTokenInput] = useState(settings.syncToken);
  const [syncFeedback, setSyncFeedback] = useState<StatusFeedback | null>(null);
  const [busySync, setBusySync] = useState(false);
  const [backupText, setBackupText] = useState('');
  const [backupFeedback, setBackupFeedback] = useState<StatusFeedback | null>(null);
  const [pendingImportCount, setPendingImportCount] = useState<number | null>(null);
  const [busyImport, setBusyImport] = useState(false);

  const patchSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      void updateSettings(patch).catch((err) => {
        console.error('[settings] Failed to save setting:', err);
      });
    },
    [updateSettings],
  );

  // Instant visual preview rule: keep 'system' polarity intact; switch explicit mode to match chosen scene.
  const handleSelectLightScene = useCallback(
    (lightScene: LightSceneId) => {
      patchSettings(
        settings.theme === 'system' ? { lightScene } : { lightScene, theme: 'light' },
      );
    },
    [patchSettings, settings.theme],
  );

  const handleSelectDarkScene = useCallback(
    (darkScene: DarkSceneId) => {
      patchSettings(
        settings.theme === 'system' ? { darkScene } : { darkScene, theme: 'dark' },
      );
    },
    [patchSettings, settings.theme],
  );

  const handleSaveAndSync = useCallback(async () => {
    const nextUrl = syncUrlInput.trim();
    const nextToken = syncTokenInput.trim();
    if (!nextUrl) {
      if (settings.syncUrl.trim()) {
        await updateSettings({ syncUrl: '', syncToken: '' });
        setSyncFeedback({ tone: 'info', text: 'Sync server cleared. Study progress stays on this device.' });
      } else {
        setSyncFeedback({
          tone: 'danger',
          text: 'Enter a sync server URL (for example, https://sync.example.com:8787) and try again.',
        });
      }
      return;
    }
    const urlError = getSyncUrlValidationError(nextUrl);
    if (urlError) {
      setSyncFeedback({ tone: 'danger', text: urlError });
      return;
    }
    const normalizedUrl = validateSyncUrl(nextUrl);
    setBusySync(true);
    setSyncFeedback(null);
    try {
      await updateSettings({ syncUrl: normalizedUrl, syncToken: nextToken });
      const health = await testSyncConnection(normalizedUrl, nextToken);
      const res = await syncNow({ syncUrl: normalizedUrl, syncToken: nextToken });
      const connectedPrefix =
        typeof health.eventsCount === 'number'
          ? `Connected (${health.eventsCount} server events).`
          : 'Connected.';
      setSyncFeedback(
        res
          ? {
              tone: 'success',
              text: `${connectedPrefix} Pushed ${res.pushed}, pulled ${res.pulled}.`
                + (res.preferences ? ' Goals, bookmarks and mix-ups synced.' : ' Goals, bookmarks and mix-ups remain local.')
                + (res.deferred ? ` Update the server to sync pending reviews (${res.deferred}).` : ''),
            }
          : {
              tone: 'danger',
              text: 'Server responded to health check, but sync could not complete. Check the bearer token and server logs, then try again.',
            },
      );
    } catch (err) {
      setSyncFeedback({ tone: 'danger', text: mapSyncError(err) });
    } finally {
      setBusySync(false);
    }
  }, [settings.syncUrl, syncNow, syncTokenInput, syncUrlInput, updateSettings]);

  const handleExport = useCallback(() => {
    const json = exportBackupJson();
    setBackupText(json);
    setPendingImportCount(null);
    setBackupFeedback({
      tone: 'success',
      text: `Prepared backup with ${events.length} review ${events.length === 1 ? 'event' : 'events'}.`,
    });
    downloadWebJson(json);
  }, [events.length, exportBackupJson]);

  const handleRequestImport = useCallback(() => {
    if (!backupText.trim()) {
      setPendingImportCount(null);
      setBackupFeedback({ tone: 'danger', text: 'Paste a backup JSON below before importing, then try again.' });
      return;
    }
    const incomingCount = parseBackupEventCount(backupText);
    if (incomingCount === null) {
      setPendingImportCount(null);
      setBackupFeedback({ tone: 'danger', text: INVALID_BACKUP_MSG });
      return;
    }
    setBackupFeedback(null);
    setPendingImportCount(incomingCount);
  }, [backupText]);

  const handleConfirmImport = useCallback(async () => {
    setBusyImport(true);
    try {
      const { count, settings: imported } = await importBackupJson(backupText);
      setSyncUrlInput(imported.syncUrl);
      setSyncTokenInput(imported.syncToken);
      setPendingImportCount(null);
      setBackupFeedback({
        tone: 'success',
        text: `Imported ${count} review ${count === 1 ? 'event' : 'events'}.`,
      });
    } catch (err) {
      console.warn('[settings] Backup import failed:', err);
      setPendingImportCount(null);
      setBackupFeedback({ tone: 'danger', text: INVALID_BACKUP_MSG });
    } finally {
      setBusyImport(false);
    }
  }, [backupText, importBackupJson]);

  const handleBackupTextChange = useCallback((next: string) => {
    setBackupText(next);
    setPendingImportCount(null);
  }, []);

  return (
    <View {...WEB_MAIN_PROPS} style={[styles.root, { backgroundColor: palette.bg }]}>
      <ShinkaiAmbientWash palette={palette} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
        <Text {...headingProps(1)} style={[styles.heading, { color: palette.ink }]}>
          Settings
        </Text>
        <DailyFocus plan={settings.dailyPlan} save={dailyPlan => patchSettings({ dailyPlan })} />
        <AppearanceSection
          settings={settings}
          palette={palette}
          stacked={width < 520}
          onSelectMode={(theme) => patchSettings({ theme })}
          onSelectLightScene={handleSelectLightScene}
          onSelectDarkScene={handleSelectDarkScene}
        />
        <DailyLimitsSection settings={settings} palette={palette} onPatch={patchSettings} />
        <StudyPreferencesSection settings={settings} palette={palette} onPatch={patchSettings} />
        <SyncSection
          settings={settings}
          syncUrlInput={syncUrlInput}
          syncTokenInput={syncTokenInput}
          busySync={busySync}
          feedback={syncFeedback}
          onChangeUrl={setSyncUrlInput}
          onChangeToken={setSyncTokenInput}
          onSync={() => void handleSaveAndSync()}
          palette={palette}
        />
        <BackupSection
          datasetVersion={dataset.version}
          itemCount={dataset.items.length}
          localEventCount={events.length}
          backupText={backupText}
          pendingImportCount={pendingImportCount}
          busyImport={busyImport}
          feedback={backupFeedback}
          onChangeText={handleBackupTextChange}
          onExport={handleExport}
          onRequestImport={handleRequestImport}
          onConfirmImport={() => void handleConfirmImport()}
          onCancelImport={() => setPendingImportCount(null)}
          palette={palette}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
  },
  scroll: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 40,
    gap: 16,
    maxWidth: 740,
    width: '100%',
    alignSelf: 'center',
  },
  heading: {
    fontFamily: FONTS.serifBold,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.3,
  },
  card: {
    borderRadius: 14,
    padding: 18,
    gap: 14,
  },
  sectionTitle: {
    fontFamily: FONTS.serifBold,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.15,
  },
  metaCaption: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
    marginTop: -6,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 20,
  },
  sceneRow: {
    flexDirection: 'row',
    gap: 10,
  },
  sceneCol: {
    flexDirection: 'column',
    gap: 10,
  },
  preview: { width: '100%', height: 110, borderRadius: 9 },
  sceneCard: {
    borderRadius: 14,
    padding: 6,
    gap: 8,
  },
  sceneCardHalf: {
    flex: 1,
    minWidth: 0,
  },
  sceneCardFull: {
    width: '100%',
  },
  sceneMeta: {
    paddingHorizontal: 6,
    paddingBottom: 4,
    gap: 3,
  },
  sceneTitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  sceneNameWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  sceneName: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 20,
    flexShrink: 1,
  },
  sceneJp: {
    fontFamily: FONTS.serifRegular,
    fontSize: 12,
    lineHeight: 16,
  },
  sceneTagline: {
    fontFamily: FONTS.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  sceneFooterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 2,
  },
  sceneFilm: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
    lineHeight: 16,
    flexShrink: 1,
  },
  sceneBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  sceneBadgeText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 44,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 44,
    paddingVertical: 2,
  },
  switchHitArea: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  webSwitch: {
    width: 50,
    height: 26,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowLabel: {
    fontFamily: FONTS.sansMedium,
    fontSize: 15,
    lineHeight: 20,
  },
  rowHint: {
    fontFamily: FONTS.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBtn: {
    minWidth: 40,
    minHeight: 40,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 18,
    lineHeight: 22,
  },
  stepVal: {
    minWidth: 32,
    textAlign: 'center',
    fontFamily: FONTS.serifBold,
    fontSize: 16,
    lineHeight: 22,
    fontVariant: ['tabular-nums'],
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    fontFamily: FONTS.sansRegular,
    fontSize: 16,
    lineHeight: 22,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  primaryBtnText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 20,
  },
  backupActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  outlineBtn: {
    flex: 1,
    minWidth: 130,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  outlineBtnText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 20,
  },
  dangerConfirmBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 8,
  },
  dangerConfirmTitle: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 20,
    fontVariant: ['tabular-nums'],
  },
  dangerConfirmSub: {
    fontFamily: FONTS.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  dangerBtn: {
    flex: 1,
    minWidth: 130,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  dangerBtnText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 20,
  },
  textarea: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 112,
    textAlignVertical: 'top',
    fontFamily: FONTS.sansRegular,
    fontSize: 16,
    lineHeight: 22,
  },
  feedbackBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  feedbackText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 19,
  },
});
