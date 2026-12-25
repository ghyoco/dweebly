import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Download, RefreshCw, Upload } from 'lucide-react-native';
import { testSyncConnection } from '../src/storage/syncClient';
import type { ThemePreference } from '../src/storage/types';
import { useApp } from '../src/state/AppContext';
import { FONTS } from '../src/theme/tokens';

function StepperRow({
  label,
  hint,
  value,
  min,
  max,
  step,
  onChange,
  ink,
  inkMuted,
  border,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
  ink: string;
  inkMuted: string;
  border: string;
}): React.JSX.Element {
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: ink }]}>{label}</Text>
        <Text style={[styles.rowHint, { color: inkMuted }]}>{hint}</Text>
      </View>
      <View style={styles.stepper}>
        <Pressable
          onPress={() => onChange(Math.max(min, value - step))}
          style={[styles.stepBtn, { borderColor: border }]}
        >
          <Text style={[styles.stepBtnText, { color: ink }]}>−</Text>
        </Pressable>
        <Text style={[styles.stepVal, { color: ink }]}>{value}</Text>
        <Pressable
          onPress={() => onChange(Math.min(max, value + step))}
          style={[styles.stepBtn, { borderColor: border }]}
        >
          <Text style={[styles.stepBtnText, { color: ink }]}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function SettingsScreen(): React.JSX.Element {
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
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [busySync, setBusySync] = useState(false);
  const [backupText, setBackupText] = useState('');
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);

  const handleSaveAndSync = async () => {
    setBusySync(true);
    setSyncFeedback(null);
    const nextUrl = syncUrlInput.trim();
    const nextToken = syncTokenInput.trim();
    try {
      await updateSettings({ syncUrl: nextUrl, syncToken: nextToken });
      const health = await testSyncConnection(nextUrl, nextToken);
      const res = await syncNow({ syncUrl: nextUrl, syncToken: nextToken });
      if (res) {
        setSyncFeedback(
          `Connected (${health.eventsCount} server events). Pushed ${res.pushed}, pulled ${res.pulled}.`,
        );
      } else {
        setSyncFeedback('Server healthy, sync skipped.');
      }
    } catch (err) {
      setSyncFeedback(err instanceof Error ? err.message : 'Sync connection failed');
    } finally {
      setBusySync(false);
    }
  };

  const handleExport = () => {
    const json = exportBackupJson();
    setBackupText(json);
    setBackupFeedback(`Prepared backup with ${events.length} review events.`);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      try {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `japun-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        console.warn('[settings] Web file download failed:', err);
      }
    }
  };

  const handleImport = async () => {
    if (!backupText.trim()) {
      setBackupFeedback('Paste backup JSON above before importing.');
      return;
    }
    try {
      const { count, settings: imported } = await importBackupJson(backupText);
      setSyncUrlInput(imported.syncUrl);
      setSyncTokenInput(imported.syncToken);
      setBackupFeedback(`Imported ${count} review events.`);
    } catch (err) {
      setBackupFeedback(err instanceof Error ? err.message : 'Invalid backup JSON');
    }
  };

  const themes: { id: ThemePreference; label: string }[] = [
    { id: 'system', label: 'System' },
    { id: 'light', label: 'Washi Kinari' },
    { id: 'dark', label: 'Sumi Urushi' },
  ];

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: palette.bg }]}
      contentContainerStyle={styles.container}
    >
      <Text style={[styles.heading, { color: palette.ink }]}>設定 · Settings</Text>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.sectionTitle, { color: palette.ink }]}>Daily Study Limits</Text>
        <StepperRow
          label="New items per day"
          hint="Caps brand-new words & characters introduced each day"
          value={settings.dailyNewLimit}
          min={1}
          max={40}
          step={1}
          onChange={(v) => void updateSettings({ dailyNewLimit: v })}
          ink={palette.ink}
          inkMuted={palette.inkMuted}
          border={palette.borderStrong}
        />
        <StepperRow
          label="Reviews per day"
          hint="Prevents backlog overload after missed days"
          value={settings.dailyReviewLimit}
          min={5}
          max={150}
          step={5}
          onChange={(v) => void updateSettings({ dailyReviewLimit: v })}
          ink={palette.ink}
          inkMuted={palette.inkMuted}
          border={palette.borderStrong}
        />
        <StepperRow
          label="Writing reps per item"
          hint="Times to write each word or letter before rating"
          value={settings.writingRepsPerItem}
          min={1}
          max={10}
          step={1}
          onChange={(v) => void updateSettings({ writingRepsPerItem: v })}
          ink={palette.ink}
          inkMuted={palette.inkMuted}
          border={palette.borderStrong}
        />
      </View>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.sectionTitle, { color: palette.ink }]}>Appearance</Text>
        <View style={styles.segmentRow}>
          {themes.map((t) => {
            const active = settings.theme === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => void updateSettings({ theme: t.id })}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: active ? palette.indigoSoft : palette.bg,
                    borderColor: active ? palette.indigo : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    { color: active ? palette.indigo : palette.ink },
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.sectionTitle, { color: palette.ink }]}>Writing &amp; Study</Text>

        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={[styles.rowLabel, { color: palette.ink }]}>Left-handed layout</Text>
            <Text style={[styles.rowHint, { color: palette.inkMuted }]}>
              Places the writing canvas on the left in iPad split-view
            </Text>
          </View>
          <Switch
            value={settings.leftHanded}
            onValueChange={(v) => void updateSettings({ leftHanded: v })}
            trackColor={{ false: palette.borderStrong, true: palette.accent }}
          />
        </View>

        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={[styles.rowLabel, { color: palette.ink }]}>Apple Pencil only</Text>
            <Text style={[styles.rowHint, { color: palette.inkMuted }]}>
              Ignores palm and finger touches on the writing canvas
            </Text>
          </View>
          <Switch
            value={settings.pencilOnly}
            onValueChange={(v) => void updateSettings({ pencilOnly: v })}
            trackColor={{ false: palette.borderStrong, true: palette.accent }}
          />
        </View>

        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={[styles.rowLabel, { color: palette.ink }]}>Write full words</Text>
            <Text style={[styles.rowHint, { color: palette.inkMuted }]}>
              Include okurigana kana alongside kanji during vocab writing
            </Text>
          </View>
          <Switch
            value={settings.writeFullWord}
            onValueChange={(v) => void updateSettings({ writeFullWord: v })}
            trackColor={{ false: palette.borderStrong, true: palette.sage }}
          />
        </View>

        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={[styles.rowLabel, { color: palette.ink }]}>Default to Quiz Mode</Text>
            <Text style={[styles.rowHint, { color: palette.inkMuted }]}>
              Start Daily Words with 4-choice quiz instead of flashcards
            </Text>
          </View>
          <Switch
            value={settings.quizModeDefault}
            onValueChange={(v) => void updateSettings({ quizModeDefault: v })}
            trackColor={{ false: palette.borderStrong, true: palette.accent }}
          />
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.sectionTitle, { color: palette.ink }]}>Ubuntu Sync Server</Text>
        <Text style={[styles.rowHint, { color: palette.inkMuted }]}>
          Device: {settings.deviceId} · Seq: {settings.lastSyncedSeq}
        </Text>

        <TextInput
          value={syncUrlInput}
          onChangeText={setSyncUrlInput}
          placeholder="http://192.168.1.50:8787"
          placeholderTextColor={palette.inkFaint}
          autoCapitalize="none"
          autoCorrect={false}
          style={[
            styles.input,
            { backgroundColor: palette.bg, borderColor: palette.borderStrong, color: palette.ink },
          ]}
        />
        <TextInput
          value={syncTokenInput}
          onChangeText={setSyncTokenInput}
          placeholder="Optional Bearer token"
          placeholderTextColor={palette.inkFaint}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          style={[
            styles.input,
            { backgroundColor: palette.bg, borderColor: palette.borderStrong, color: palette.ink },
          ]}
        />

        <Pressable
          disabled={busySync}
          onPress={() => void handleSaveAndSync()}
          style={[
            styles.primaryBtn,
            { backgroundColor: palette.indigo, opacity: busySync ? 0.65 : 1 },
          ]}
        >
          <RefreshCw size={15} color={palette.indigoInk} />
          <Text style={[styles.primaryBtnText, { color: palette.indigoInk }]}>
            {busySync ? 'Syncing...' : 'Test & Sync Now'}
          </Text>
        </Pressable>

        {syncFeedback ? (
          <Text style={[styles.feedbackText, { color: palette.inkMuted }]}>{syncFeedback}</Text>
        ) : null}
      </View>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.sectionTitle, { color: palette.ink }]}>JSON Backup</Text>
        <Text style={[styles.rowHint, { color: palette.inkMuted }]}>
          Dataset v{dataset.version} · {dataset.items.length} items · {events.length} local events
        </Text>

        <View style={styles.backupActions}>
          <Pressable
            onPress={handleExport}
            style={[styles.outlineBtn, { borderColor: palette.borderStrong }]}
          >
            <Download size={14} color={palette.ink} />
            <Text style={[styles.outlineBtnText, { color: palette.ink }]}>Export JSON</Text>
          </Pressable>

          <Pressable
            onPress={() => void handleImport()}
            style={[styles.outlineBtn, { borderColor: palette.borderStrong }]}
          >
            <Upload size={14} color={palette.ink} />
            <Text style={[styles.outlineBtnText, { color: palette.ink }]}>Import JSON</Text>
          </Pressable>
        </View>

        <TextInput
          value={backupText}
          onChangeText={setBackupText}
          multiline
          placeholder="Exported JSON appears here, or paste a backup to restore..."
          placeholderTextColor={palette.inkFaint}
          style={[
            styles.textarea,
            { backgroundColor: palette.bg, borderColor: palette.borderStrong, color: palette.ink },
          ]}
        />

        {backupFeedback ? (
          <Text style={[styles.feedbackText, { color: palette.inkMuted }]}>{backupFeedback}</Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 40,
    gap: 16,
    maxWidth: 740,
    width: '100%',
    alignSelf: 'center',
  },
  heading: {
    fontFamily: FONTS.serifBold,
    fontSize: 25,
  },
  card: {
    borderRadius: 5,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  sectionTitle: {
    fontFamily: FONTS.serifBold,
    fontSize: 17,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
  },
  rowHint: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
    lineHeight: 17,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 18,
  },
  stepVal: {
    minWidth: 28,
    textAlign: 'center',
    fontFamily: FONTS.serifBold,
    fontSize: 16,
    fontVariant: ['tabular-nums'],
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: 'center',
  },
  segmentText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
  },
  input: {
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: FONTS.sansRegular,
    fontSize: 14,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 4,
  },
  primaryBtnText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
  },
  backupActions: {
    flexDirection: 'row',
    gap: 10,
  },
  outlineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 4,
    borderWidth: 1,
  },
  outlineBtnText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
  },
  textarea: {
    borderWidth: 1,
    borderRadius: 4,
    padding: 10,
    minHeight: 96,
    textAlignVertical: 'top',
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
  },
  feedbackText: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
    lineHeight: 17,
  },
});
