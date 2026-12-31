import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type TextProps,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Bookmark, Check, Eye, EyeOff, Grid2X2, PenTool, Search, Volume2, X } from 'lucide-react-native';
import {
  buildWordFurigana,
  cardKey,
  type CardState,
  type LearningItem,
  type PhaseId,
} from '../src/engine';
import { speakJapanese } from '../src/audio/speech';
import { FuriganaText } from '../src/components/FuriganaText';
import { CometDivider, ShinkaiAmbientWash } from '../src/components/ShinkaiMotifs';
import { ShinkaiPressable } from '../src/components/ShinkaiPressable';
import { StrokeOrderPreview } from '../src/components/StrokeOrderPreview';
import { useApp } from '../src/state/AppContext';
import {
  cardShadowStyle,
  FONTS,
  PHASE_META,
  PHASE_ORDER,
  type ThemePalette,
} from '../src/theme/tokens';

type PhaseFilter = 'all' | PhaseId;
type ItemStatus = 'new' | 'studied' | 'known';
interface Notice {
  tone: 'success' | 'danger';
  text: string;
}

const IS_WEB = Platform.OS === 'web';
const WEB_MAIN_PROPS = (IS_WEB ? { role: 'main' } : {}) as Partial<ViewProps>;
const WEB_JA_PROPS = (IS_WEB ? { lang: 'ja' } : {}) as Partial<TextProps>;
const WEB_STATUS_PROPS = (IS_WEB ? { role: 'status' } : {}) as Partial<ViewProps>;
const WEB_OVERSCROLL_CONTAIN = IS_WEB
  ? ({ overscrollBehavior: 'contain' } as ViewStyle)
  : undefined;
const DECORATIVE_PROPS = {
  accessible: false,
  importantForAccessibility: 'no-hide-descendants' as const,
  ...(IS_WEB ? { 'aria-hidden': true } : {}),
};

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function headingProps(level: 1 | 2): Partial<TextProps> {
  return {
    accessibilityRole: 'header',
    ...(IS_WEB ? ({ 'aria-level': level } as Partial<TextProps>) : {}),
  };
}

function asHtmlElement(node: unknown): HTMLElement | null {
  return typeof HTMLElement !== 'undefined' && node instanceof HTMLElement ? node : null;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      el.getAttribute('aria-hidden') !== 'true' &&
      el.getAttribute('aria-disabled') !== 'true' &&
      el.offsetParent !== null,
  );
}

function handleModalKeyDown(
  event: KeyboardEvent,
  dialog: HTMLElement | null,
  onClose: () => void,
): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    onClose();
    return;
  }
  if (event.key !== 'Tab' || !dialog) return;
  const focusables = getFocusableElements(dialog);
  if (focusables.length === 0) {
    event.preventDefault();
    dialog.focus();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (!dialog.contains(active) || (!event.shiftKey && active === last)) {
    event.preventDefault();
    first.focus();
  } else if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  }
}

// Moves web focus into the modal dialog, traps Tab navigation, and restores focus on close.
function useWebModalFocus(
  open: boolean,
  dialogRef: React.RefObject<View | null>,
  triggerRef: React.MutableRefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!IS_WEB || typeof document === 'undefined') return;
    if (!open) {
      if (!wasOpenRef.current) return;
      wasOpenRef.current = false;
      const target = triggerRef.current;
      triggerRef.current = null;
      if (target?.isConnected) window.requestAnimationFrame(() => target.focus());
      return;
    }

    wasOpenRef.current = true;
    const raf = window.requestAnimationFrame(() => {
      const dialog = asHtmlElement(dialogRef.current);
      if (!dialog) return;
      (getFocusableElements(dialog)[0] ?? dialog).focus();
    });
    const onKeyDown = (ev: KeyboardEvent) =>
      handleModalKeyDown(ev, asHtmlElement(dialogRef.current), onClose);

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [dialogRef, onClose, open, triggerRef]);
}

function getItemStatus(item: LearningItem, cardStates: ReadonlyMap<string, CardState>): ItemStatus {
  const rec = cardStates.get(cardKey(item.id, 'recognition'));
  const wr = cardStates.get(cardKey(item.id, 'writing'));
  if (rec?.knownSkipped || wr?.knownSkipped) return 'known';
  if (rec?.reps || wr?.reps || cardStates.get(cardKey(item.id, 'listening'))?.reps
    || cardStates.get(cardKey(item.id, 'speaking'))?.reps) return 'studied';
  return 'new';
}

function isSkippableInPhase(
  item: LearningItem,
  cardStates: ReadonlyMap<string, CardState>,
): boolean {
  return (['recognition', 'writing'] as const).some((mode) => {
    const st = cardStates.get(cardKey(item.id, mode));
    return !st || (!st.knownSkipped && st.reps === 0);
  });
}

async function speakSafely(text: string): Promise<void> {
  try {
    await speakJapanese(text);
  } catch (err) {
    console.warn('[library] Audio playback failed:', err);
  }
}

function StatusBadge({
  status,
  palette,
}: {
  status: ItemStatus;
  palette: ThemePalette;
}): React.JSX.Element {
  if (status === 'known') {
    return (
      <View style={[styles.statusBadge, { backgroundColor: palette.successSoft }]}>
        <View {...DECORATIVE_PROPS}>
          <Check size={12} color={palette.success} strokeWidth={2.2} />
        </View>
        <Text style={[styles.statusText, { color: palette.success }]}>Known</Text>
      </View>
    );
  }
  const bg = status === 'studied' ? palette.primarySoft : palette.surfaceAlt;
  const fg = status === 'studied' ? palette.primary : palette.inkSubtle;
  return (
    <View style={[styles.statusBadge, { backgroundColor: bg }]}>
      <Text style={[styles.statusText, { color: fg }]}>
        {status === 'studied' ? 'Studied' : 'New'}
      </Text>
    </View>
  );
}

function SearchField({
  query,
  onChange,
  palette,
}: {
  query: string;
  onChange: (next: string) => void;
  palette: ThemePalette;
}): React.JSX.Element {
  return (
    <View
      style={[
        styles.searchBox,
        { backgroundColor: palette.surface, borderColor: palette.borderStrong },
      ]}
    >
      <View {...DECORATIVE_PROPS}>
        <Search size={18} color={palette.inkMuted} strokeWidth={1.75} />
      </View>
      <TextInput
        value={query}
        onChangeText={onChange}
        placeholder="空, sora, or sky"
        placeholderTextColor={palette.inkSubtle}
        accessibilityLabel="Search vocabulary"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={[styles.searchInput, { color: palette.ink }]}
      />
      {query ? (
        <ShinkaiPressable
          onPress={() => onChange('')}
          accessibilityLabel="Clear search"
          style={styles.clearBtn}
        >
          <View {...DECORATIVE_PROPS}>
            <X size={16} color={palette.inkMuted} strokeWidth={1.75} />
          </View>
        </ShinkaiPressable>
      ) : null}
    </View>
  );
}

function PhaseChip({
  label,
  count,
  selected,
  onPress,
  palette,
}: {
  label: string;
  count: number;
  selected: boolean;
  onPress: () => void;
  palette: ThemePalette;
}): React.JSX.Element {
  return (
    <ShinkaiPressable
      onPress={onPress}
      scaleOnPress={false}
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}, ${count} items`}
      style={[
        styles.filterChip,
        {
          backgroundColor: selected ? palette.primarySoft : palette.surface,
          borderColor: selected ? palette.primary : palette.border,
        },
      ]}
    >
      <Text style={[styles.filterText, { color: selected ? palette.primary : palette.ink }]}>
        {label} ({count})
      </Text>
    </ShinkaiPressable>
  );
}

function RightEdgeFade({ palette }: { palette: ThemePalette }): React.JSX.Element {
  const fadeId = `phase-fade-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <View style={styles.filterFade} pointerEvents="none" {...DECORATIVE_PROPS}>
      <Svg width={40} height="100%" viewBox="0 0 40 44" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={fadeId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor={palette.bg} stopOpacity={0} />
            <Stop offset="68%" stopColor={palette.bg} stopOpacity={0.88} />
            <Stop offset="100%" stopColor={palette.bg} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={40} height={44} fill={`url(#${fadeId})`} />
      </Svg>
    </View>
  );
}

function PhaseFilterBar({
  phaseFilter,
  totalCount,
  phaseCounts,
  onSelect,
  palette,
}: {
  phaseFilter: PhaseFilter;
  totalCount: number;
  phaseCounts: ReadonlyMap<PhaseId, number>;
  onSelect: (next: PhaseFilter) => void;
  palette: ThemePalette;
}): React.JSX.Element {
  const [metrics, setMetrics] = useState({ container: 0, content: 0, scrollX: 0 });
  const showRightFade =
    metrics.content > metrics.container + 4 &&
    metrics.scrollX + metrics.container < metrics.content - 4;

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = event.nativeEvent.contentOffset.x;
    setMetrics((prev) => (Math.abs(prev.scrollX - x) > 2 ? { ...prev, scrollX: x } : prev));
  }, []);

  return (
    <View style={styles.filterWrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={handleScroll}
        onLayout={(e) => {
          const container = e.nativeEvent.layout.width;
          setMetrics((prev) => ({ ...prev, container }));
        }}
        onContentSizeChange={(content) => setMetrics((prev) => ({ ...prev, content }))}
        contentContainerStyle={styles.filterRow}
      >
        <PhaseChip
          label="All"
          count={totalCount}
          selected={phaseFilter === 'all'}
          onPress={() => onSelect('all')}
          palette={palette}
        />
        {PHASE_ORDER.map((phase) => (
          <PhaseChip
            key={phase}
            label={PHASE_META[phase].label}
            count={phaseCounts.get(phase) ?? 0}
            selected={phaseFilter === phase}
            onPress={() => onSelect(phase)}
            palette={palette}
          />
        ))}
      </ScrollView>
      {showRightFade ? <RightEdgeFade palette={palette} /> : null}
    </View>
  );
}

function PhaseBannerActions({
  label,
  skippableCount,
  confirming,
  busy,
  onStartConfirm,
  onCancelConfirm,
  onConfirmSkip,
  palette,
}: {
  label: string;
  skippableCount: number;
  confirming: boolean;
  busy: boolean;
  onStartConfirm: () => void;
  onCancelConfirm: () => void;
  onConfirmSkip: () => void;
  palette: ThemePalette;
}): React.JSX.Element {
  if (skippableCount === 0) {
    return (
      <View style={[styles.statusBadge, { backgroundColor: palette.successSoft }]}>
        <View {...DECORATIVE_PROPS}>
          <Check size={12} color={palette.success} strokeWidth={2.2} />
        </View>
        <Text style={[styles.statusText, { color: palette.success }]}>All known</Text>
      </View>
    );
  }
  if (!confirming) {
    return (
      <ShinkaiPressable
        onPress={onStartConfirm}
        style={[
          styles.outlineActionBtn,
          { borderColor: palette.borderStrong, backgroundColor: palette.surface },
        ]}
      >
        <View {...DECORATIVE_PROPS}>
          <Check size={14} color={palette.success} strokeWidth={2} />
        </View>
        <Text style={[styles.outlineActionText, { color: palette.ink }]}>Mark {label} known</Text>
      </ShinkaiPressable>
    );
  }
  return (
    <View style={styles.confirmRow}>
      <ShinkaiPressable
        disabled={busy}
        onPress={onConfirmSkip}
        style={[
          styles.confirmPrimaryBtn,
          { backgroundColor: palette.primary, opacity: busy ? 0.65 : 1 },
        ]}
      >
        <Text style={[styles.confirmPrimaryText, { color: palette.primaryInk }]}>
          Skip {skippableCount} {skippableCount === 1 ? 'item' : 'items'} in {label}
        </Text>
      </ShinkaiPressable>
      <ShinkaiPressable
        disabled={busy}
        onPress={onCancelConfirm}
        style={[
          styles.outlineActionBtn,
          { borderColor: palette.borderStrong, backgroundColor: palette.surface },
        ]}
      >
        <Text style={[styles.outlineActionText, { color: palette.ink }]}>Cancel</Text>
      </ShinkaiPressable>
    </View>
  );
}

function PhaseBanner({
  phase,
  shownCount,
  skippableCount,
  confirming,
  busy,
  notice,
  onStartConfirm,
  onCancelConfirm,
  onConfirmSkip,
  palette,
}: {
  phase: PhaseId;
  shownCount: number;
  skippableCount: number;
  confirming: boolean;
  busy: boolean;
  notice: Notice | null;
  onStartConfirm: () => void;
  onCancelConfirm: () => void;
  onConfirmSkip: () => void;
  palette: ThemePalette;
}): React.JSX.Element {
  const label = PHASE_META[phase].label;
  return (
    <View
      style={[
        styles.phaseBanner,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <View style={styles.phaseBannerMain}>
        <Text style={[styles.phaseBannerText, { color: palette.inkMuted }]}>
          {label} · {shownCount} {shownCount === 1 ? 'item' : 'items'}
        </Text>
        <PhaseBannerActions
          label={label}
          skippableCount={skippableCount}
          confirming={confirming}
          busy={busy}
          onStartConfirm={onStartConfirm}
          onCancelConfirm={onCancelConfirm}
          onConfirmSkip={onConfirmSkip}
          palette={palette}
        />
      </View>
      {notice ? (
        <Text
          accessibilityLiveRegion="polite"
          {...WEB_STATUS_PROPS}
          style={[
            styles.bannerNotice,
            { color: notice.tone === 'danger' ? palette.danger : palette.success },
          ]}
        >
          {notice.text}
        </Text>
      ) : null}
    </View>
  );
}

function LibraryRow({
  item,
  status,
  showFurigana,
  onOpen,
  palette,
}: {
  item: LearningItem;
  status: ItemStatus;
  showFurigana: boolean;
  onOpen: (item: LearningItem) => void;
  palette: ThemePalette;
}): React.JSX.Element {
  const surfaceSegments = useMemo(
    () => buildWordFurigana(item.surface, item.reading),
    [item.reading, item.surface],
  );
  return (
    <View style={[styles.rowCard, { backgroundColor: palette.surface }, cardShadowStyle(palette)]}>
      <ShinkaiPressable
        onPress={() => onOpen(item)}
        scaleOnPress={false}
        accessibilityLabel={`Open details for ${item.surface}, ${item.meaning}`}
        style={({ pressed }) => [styles.rowMainBtn, pressed ? styles.rowPressed : undefined]}
      >
        <FuriganaText
          segments={surfaceSegments}
          showFurigana={showFurigana}
          align="left"
          textStyle={[styles.rowSurfaceText, { color: palette.ink }]}
          furiganaColor={palette.inkMuted}
          furiganaSize={10}
          style={styles.rowSurface}
        />
        <View style={styles.rowCenter}>
          <Text style={[styles.rowMeaning, { color: palette.ink }]} numberOfLines={1}>
            {item.meaning}
          </Text>
          <Text style={[styles.rowReading, { color: palette.inkMuted }]} numberOfLines={1}>
            <Text {...WEB_JA_PROPS}>{item.reading}</Text>
            {item.romaji ? `  ${item.romaji}` : ''}
          </Text>
        </View>
        <StatusBadge status={status} palette={palette} />
      </ShinkaiPressable>

      <ShinkaiPressable
        onPress={() => void speakSafely(item.reading || item.surface)}
        accessibilityLabel={`Pronounce ${item.reading || item.surface}`}
        style={styles.audioBtn}
      >
        <View {...DECORATIVE_PROPS}>
          <Volume2 size={18} color={palette.inkMuted} strokeWidth={1.75} />
        </View>
      </ShinkaiPressable>
    </View>
  );
}

function LibraryEmptyState({
  bookmarks,
  query,
  phaseFilter,
  onReset,
  palette,
}: {
  bookmarks: boolean;
  query: string;
  phaseFilter: PhaseFilter;
  onReset: () => void;
  palette: ThemePalette;
}): React.JSX.Element {
  const trimmed = query.trim();
  const title = trimmed ? `No matches for "${trimmed}"` : bookmarks ? 'No saved items here' : 'No items in this phase';
  const ctaLabel = trimmed && phaseFilter === 'all' ? 'Clear search' : 'Reset filters';

  return (
    <View style={[styles.emptyCard, { backgroundColor: palette.surface }, cardShadowStyle(palette)]}>
      <Text {...headingProps(2)} style={[styles.emptyTitle, { color: palette.ink }]}>
        {title}
      </Text>
      <Text style={[styles.emptyBody, { color: palette.inkMuted }]}>
        {bookmarks ? 'Open an item and choose Save to keep it here.' : 'Try kanji, kana, romaji, or an English meaning.'}
      </Text>
      <ShinkaiPressable
        onPress={onReset}
        style={[styles.emptyBtn, { backgroundColor: palette.primary }]}
      >
        <Text style={[styles.emptyBtnText, { color: palette.primaryInk }]}>{ctaLabel}</Text>
      </ShinkaiPressable>
    </View>
  );
}

function CometAccentBar({ palette }: { palette: ThemePalette }): React.JSX.Element {
  const gradId = `modal-comet-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <View style={styles.cometBarWrap} pointerEvents="none" {...DECORATIVE_PROPS}>
      <Svg width="100%" height={2} viewBox="0 0 100 2" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor={palette.cometStart} />
            <Stop offset="100%" stopColor={palette.cometEnd} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={100} height={2} fill={`url(#${gradId})`} />
      </Svg>
    </View>
  );
}

function FuriganaChip({
  showFurigana,
  onToggle,
  palette,
}: {
  showFurigana: boolean;
  onToggle: () => void;
  palette: ThemePalette;
}): React.JSX.Element {
  const Icon = showFurigana ? Eye : EyeOff;
  const fg = showFurigana ? palette.primary : palette.ink;
  return (
    <ShinkaiPressable
      onPress={onToggle}
      accessibilityState={{ selected: showFurigana }}
      accessibilityLabel="Toggle furigana"
      style={[
        styles.outlineActionBtn,
        {
          backgroundColor: showFurigana ? palette.primarySoft : palette.surface,
          borderColor: showFurigana ? palette.primary : palette.borderStrong,
        },
      ]}
    >
      <View {...DECORATIVE_PROPS}>
        <Icon size={14} color={fg} strokeWidth={1.75} />
      </View>
      <Text style={[styles.outlineActionText, { color: fg }]}>Furigana</Text>
    </ShinkaiPressable>
  );
}

function ModalHeader({
  item,
  showFurigana,
  onToggleFurigana,
  onClose,
  palette,
}: {
  item: LearningItem;
  showFurigana: boolean;
  onToggleFurigana: () => void;
  onClose: () => void;
  palette: ThemePalette;
}): React.JSX.Element {
  const surfaceSegments = useMemo(
    () => buildWordFurigana(item.surface, item.reading),
    [item.reading, item.surface],
  );
  return (
    <View style={styles.modalHeader}>
      <View style={styles.modalTitleCol}>
        <FuriganaText
          segments={surfaceSegments}
          showFurigana={showFurigana}
          align="left"
          selectable
          textStyle={[styles.modalSurface, { color: palette.ink }]}
          furiganaColor={palette.inkMuted}
          furiganaSize={12}
        />
        <View style={styles.modalReadingRow}>
          <Text selectable style={[styles.modalReading, { color: palette.inkMuted }]}>
            <Text {...WEB_JA_PROPS}>{item.reading}</Text>
            {item.romaji ? `  ${item.romaji}` : ''}
          </Text>
          <ShinkaiPressable
            onPress={() => void speakSafely(item.reading || item.surface)}
            accessibilityLabel={`Pronounce ${item.reading || item.surface}`}
            style={styles.modalAudioBtn}
          >
            <View {...DECORATIVE_PROPS}>
              <Volume2 size={16} color={palette.inkMuted} strokeWidth={1.75} />
            </View>
          </ShinkaiPressable>
        </View>
      </View>
      <View style={styles.modalHeaderActions}>
        <FuriganaChip showFurigana={showFurigana} onToggle={onToggleFurigana} palette={palette} />
        <ShinkaiPressable
          onPress={onClose}
          accessibilityLabel="Close details"
          style={styles.modalCloseBtn}
        >
          <View {...DECORATIVE_PROPS}>
            <X size={20} color={palette.inkMuted} strokeWidth={1.75} />
          </View>
        </ShinkaiPressable>
      </View>
    </View>
  );
}

function ModalCharTabs({
  chars,
  activeIdx,
  onSelect,
  palette,
}: {
  chars: readonly string[];
  activeIdx: number;
  onSelect: (idx: number) => void;
  palette: ThemePalette;
}): React.JSX.Element {
  return (
    <View style={styles.charTabs}>
      {chars.map((ch, idx) => {
        const selected = idx === activeIdx;
        return (
          <ShinkaiPressable
            key={`${ch}-${idx}`}
            onPress={() => onSelect(idx)}
            accessibilityState={{ selected }}
            accessibilityLabel={`Inspect stroke order for ${ch}`}
            style={[
              styles.charTab,
              {
                backgroundColor: selected ? palette.primarySoft : palette.bg,
                borderColor: selected ? palette.primary : palette.border,
              },
            ]}
          >
            <Text
              {...WEB_JA_PROPS}
              style={[styles.charTabText, { color: selected ? palette.primary : palette.ink }]}
            >
              {ch}
            </Text>
          </ShinkaiPressable>
        );
      })}
    </View>
  );
}

function BookmarkButton({ itemId }: { itemId: string }) {
  const { palette: p, settings, updateSettings } = useApp();
  const ids = settings.savedItems ?? [];
  const saved = ids.includes(itemId);
  const [failed, setFailed] = useState(false);
  const toggle = async () => {
    setFailed(false);
    try {
      await updateSettings({ savedItems: saved ? ids.filter(id => id !== itemId) : [...ids, itemId] });
    } catch (err) {
      console.error('[library] Saving bookmark failed', err);
      setFailed(true);
    }
  };
  return (
    <ShinkaiPressable accessibilityState={{ selected: saved }} onPress={toggle} style={styles.shortcut}>
      <Bookmark color={p.primary} fill={saved ? p.primary : 'none'} size={17} />
      <Text style={[styles.filterText, { color: p.primary }]}>{saved ? 'Remove from saved' : 'Save'}</Text>
      {failed && <Text accessibilityRole="alert" style={{ color: p.danger }}>Could not save</Text>}
    </ShinkaiPressable>
  );
}

function ModalFooter({
  itemId,
  status,
  notice,
  onMarkKnown,
  onPractice,
  palette,
}: {
  itemId: string;
  status: ItemStatus;
  notice: Notice | null;
  onMarkKnown: (id: string) => void;
  onPractice: (id: string) => void;
  palette: ThemePalette;
}): React.JSX.Element {
  return (
    <View style={styles.modalFooter}>
      {notice ? (
        <Text
          accessibilityLiveRegion="polite"
          {...WEB_STATUS_PROPS}
          style={[
            styles.modalStatusText,
            { color: notice.tone === 'danger' ? palette.danger : palette.success },
          ]}
        >
          {notice.text}
        </Text>
      ) : null}
      <View style={styles.modalActions}>
        <ShinkaiPressable
          onPress={() => onMarkKnown(itemId)}
          style={[
            styles.modalBtnOutline,
            { borderColor: palette.borderStrong, backgroundColor: palette.surface },
          ]}
        >
          <View {...DECORATIVE_PROPS}>
            <Check size={16} color={palette.success} strokeWidth={2} />
          </View>
          <Text style={[styles.modalBtnOutlineText, { color: palette.ink }]}>
            {status === 'known' ? 'Marked known' : 'Mark known'}
          </Text>
        </ShinkaiPressable>
        <ShinkaiPressable
          onPress={() => onPractice(itemId)}
          style={[styles.modalBtnPrimary, { backgroundColor: palette.primary }]}
        >
          <View {...DECORATIVE_PROPS}>
            <PenTool size={16} color={palette.primaryInk} strokeWidth={1.75} />
          </View>
          <Text style={[styles.modalBtnPrimaryText, { color: palette.primaryInk }]}>
            Practice writing
          </Text>
        </ShinkaiPressable>
      </View>
    </View>
  );
}

function ItemDetailModal({
  item,
  status,
  showFurigana,
  inspectCharIdx,
  knownNotice,
  strokes,
  triggerRef,
  onSelectChar,
  onToggleFurigana,
  onMarkKnown,
  onPractice,
  onClose,
  palette,
}: {
  item: LearningItem | null;
  status: ItemStatus;
  showFurigana: boolean;
  inspectCharIdx: number;
  knownNotice: Notice | null;
  strokes: ReturnType<typeof useApp>['dataset']['strokes'];
  triggerRef: React.MutableRefObject<HTMLElement | null>;
  onSelectChar: (idx: number) => void;
  onToggleFurigana: () => void;
  onMarkKnown: (itemId: string) => void;
  onPractice: (itemId: string) => void;
  onClose: () => void;
  palette: ThemePalette;
}): React.JSX.Element {
  const dialogRef = useRef<View | null>(null);
  useWebModalFocus(item !== null, dialogRef, triggerRef, onClose);
  const exampleSegments = useMemo(
    () => (item?.exampleJp ? buildWordFurigana(item.exampleJp, item.exampleReading ?? '') : []),
    [item],
  );

  const chars = item?.allChars.length ? item.allChars : item ? [item.surface] : [];
  const activeChar = chars[inspectCharIdx] ?? chars[0] ?? '';
  const dialogWebProps = IS_WEB
    ? ({
        role: 'dialog',
        'aria-modal': true,
        'aria-label': item ? `${item.surface} details` : 'Vocabulary details',
        tabIndex: -1,
      } as Partial<ViewProps>)
    : {};
  const backdropWebProps = IS_WEB ? ({ tabIndex: -1 } as Partial<ViewProps>) : {};

  return (
    <Modal visible={item !== null} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.modalBackdrop, { backgroundColor: palette.backdropScrim }]}>
        <Pressable
          onPress={onClose}
          accessible={false}
          {...backdropWebProps}
          style={StyleSheet.absoluteFill}
        />
        {item ? (
          <View
            ref={dialogRef}
            {...dialogWebProps}
            style={[
              styles.modalCard,
              { backgroundColor: palette.surfaceElevated },
              cardShadowStyle(palette),
            ]}
          >
            <CometAccentBar palette={palette} />
            <ScrollView
              style={[styles.modalScroll, WEB_OVERSCROLL_CONTAIN]}
              contentContainerStyle={styles.modalBody}
              showsVerticalScrollIndicator={false}
            >
              <ModalHeader
                item={item}
                showFurigana={showFurigana}
                onToggleFurigana={onToggleFurigana}
                onClose={onClose}
                palette={palette}
              />
              <Text selectable style={[styles.modalMeaning, { color: palette.ink }]}>
                {item.meaning}
              </Text>
              <BookmarkButton itemId={item.id} />
              {chars.length > 1 ? (
                <ModalCharTabs
                  chars={chars}
                  activeIdx={inspectCharIdx}
                  onSelect={onSelectChar}
                  palette={palette}
                />
              ) : null}
              <StrokeOrderPreview strokes={strokes[activeChar]} palette={palette} size={184} />
              {item.exampleJp ? (
                <>
                  <CometDivider palette={palette} />
                  <View
                    style={[
                      styles.exampleBox,
                      { backgroundColor: palette.bg, borderColor: palette.border },
                    ]}
                  >
                    <FuriganaText
                      segments={exampleSegments}
                      showFurigana={showFurigana}
                      align="left"
                      selectable
                      textStyle={[styles.exampleJp, { color: palette.ink }]}
                      furiganaColor={palette.inkMuted}
                      furiganaSize={11}
                    />
                    {item.exampleEn ? (
                      <Text selectable style={[styles.exampleEn, { color: palette.inkMuted }]}>
                        {item.exampleEn}
                      </Text>
                    ) : null}
                  </View>
                </>
              ) : null}
              <ModalFooter
                itemId={item.id}
                status={status}
                notice={knownNotice}
                onMarkKnown={onMarkKnown}
                onPractice={onPractice}
                palette={palette}
              />
            </ScrollView>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

export default function LibraryScreen(): React.JSX.Element {
  const { phase, visit } = useLocalSearchParams<{ phase?: string; visit?: string }>();
  const selected = PHASE_ORDER.find(id => id === phase) ?? 'all';
  return <LibraryBrowser key={visit ?? selected} initialPhase={selected} />;
}

function LibraryBrowser({ initialPhase }: { initialPhase: PhaseFilter }) {
  const router = useRouter();
  const {
    palette,
    dataset,
    settings,
    cardStates,
    markItemKnown,
    markPhaseKnown,
    updateSettings,
  } = useApp();
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>(initialPhase);
  const [bookmarks, setBookmarks] = useState(false);
  const saved = useMemo(() => new Set(settings.savedItems), [settings.savedItems]);
  const [query, setQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<LearningItem | null>(null);
  const [inspectCharIdx, setInspectCharIdx] = useState(0);
  const [knownNotice, setKnownNotice] = useState<Notice | null>(null);
  const [confirmingPhase, setConfirmingPhase] = useState(false);
  const [busyPhase, setBusyPhase] = useState(false);
  const [phaseNotice, setPhaseNotice] = useState<Notice | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  const phaseCounts = useMemo(() => {
    const counts = new Map<PhaseId, number>();
    for (const item of dataset.items) {
      counts.set(item.phase, (counts.get(item.phase) ?? 0) + 1);
    }
    return counts;
  }, [dataset.items]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dataset.items.filter((item) => {
      if (bookmarks && !saved.has(item.id)) return false;
      if (phaseFilter !== 'all' && item.phase !== phaseFilter) return false;
      if (!q) return true;
      return (
        item.surface.toLowerCase().includes(q) ||
        item.reading.toLowerCase().includes(q) ||
        item.romaji.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q)
      );
    });
  }, [dataset.items, phaseFilter, query, bookmarks, saved]);

  const skippableInPhase = useMemo(() => {
    if (phaseFilter === 'all') return 0;
    return dataset.items.reduce(
      (sum, item) =>
        item.phase === phaseFilter && isSkippableInPhase(item, cardStates) ? sum + 1 : sum,
      0,
    );
  }, [cardStates, dataset.items, phaseFilter]);

  const handleSelectPhase = useCallback((next: PhaseFilter) => {
    setPhaseFilter(next);
    setConfirmingPhase(false);
    setPhaseNotice(null);
  }, []);

  const handleConfirmSkipPhase = useCallback(async () => {
    if (phaseFilter === 'all' || busyPhase) return;
    setBusyPhase(true);
    try {
      await markPhaseKnown(phaseFilter);
      setConfirmingPhase(false);
      setPhaseNotice({ tone: 'success', text: `Marked ${PHASE_META[phaseFilter].label} as known.` });
    } catch (err) {
      console.error('[library] Failed to mark phase known:', err);
      setPhaseNotice({ tone: 'danger', text: 'Could not update phase progress. Try again.' });
    } finally {
      setBusyPhase(false);
    }
  }, [busyPhase, markPhaseKnown, phaseFilter]);

  const handleOpenItem = useCallback((item: LearningItem) => {
    if (IS_WEB && typeof document !== 'undefined') {
      triggerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    setSelectedItem(item);
    setInspectCharIdx(0);
    setKnownNotice(null);
  }, []);

  const handleCloseModal = useCallback(() => {
    setSelectedItem(null);
    setKnownNotice(null);
  }, []);

  const handleMarkItemKnown = useCallback(
    async (itemId: string) => {
      try {
        await markItemKnown(itemId);
        setKnownNotice({ tone: 'success', text: 'Marked as known' });
      } catch (err) {
        console.error('[library] Failed to mark item known:', err);
        setKnownNotice({ tone: 'danger', text: 'Could not save status. Try again.' });
      }
    },
    [markItemKnown],
  );

  const handlePracticeItem = useCallback(
    (itemId: string) => {
      triggerRef.current = null;
      setSelectedItem(null);
      setKnownNotice(null);
      router.push({ pathname: '/write', params: { itemId } });
    },
    [router],
  );

  const handleResetFilters = useCallback(() => {
    setBookmarks(false);
    setQuery('');
    if (phaseFilter !== 'all') handleSelectPhase('all');
  }, [handleSelectPhase, phaseFilter]);

  const handleToggleFurigana = useCallback(() => {
    void updateSettings({ showFurigana: !settings.showFurigana }).catch((err) => {
      console.error('[library] Failed to save furigana setting:', err);
    });
  }, [settings.showFurigana, updateSettings]);

  return (
    <View {...WEB_MAIN_PROPS} style={[styles.root, { backgroundColor: palette.bg }]}>
      <ShinkaiAmbientWash palette={palette} />
      <View style={styles.headerBlock}>
        <View style={styles.titleRow}>
          <Text {...headingProps(1)} style={[styles.screenTitle, { color: palette.ink }]}>
            Library
          </Text>
          <View style={styles.titleMeta}>
            <Text style={[styles.totalCount, { color: palette.inkMuted }]}>
              {filteredItems.length} of {dataset.items.length}
            </Text>
            <FuriganaChip
              showFurigana={settings.showFurigana}
              onToggle={handleToggleFurigana}
              palette={palette}
            />
          </View>
        </View>
        <View style={[styles.titleRow, { flexWrap: 'wrap' }]}>
          <ShinkaiPressable style={styles.shortcut} onPress={() => router.navigate({
            pathname: '/kana-table', params: { script: phaseFilter === 'katakana' ? 'katakana' : 'hiragana' },
          })}>
            <Grid2X2 size={17} color={palette.primary} />
            <Text style={[styles.filterText, { color: palette.primary }]}>Kana tables</Text>
          </ShinkaiPressable>
          <ShinkaiPressable style={styles.shortcut} accessibilityState={{ selected: bookmarks }}
            onPress={() => setBookmarks(!bookmarks)}>
            <Bookmark size={17} color={palette.primary} fill={bookmarks ? palette.primary : 'none'} />
            <Text style={[styles.filterText, { color: palette.primary }]}>{bookmarks ? 'Show all' : 'Saved'} ({saved.size})</Text>
          </ShinkaiPressable>
        </View>
        <SearchField query={query} onChange={setQuery} palette={palette} />
        <PhaseFilterBar
          phaseFilter={phaseFilter}
          totalCount={dataset.items.length}
          phaseCounts={phaseCounts}
          onSelect={handleSelectPhase}
          palette={palette}
        />
        {!bookmarks && phaseFilter !== 'all' ? (
          <PhaseBanner
            phase={phaseFilter}
            shownCount={filteredItems.length}
            skippableCount={skippableInPhase}
            confirming={confirmingPhase}
            busy={busyPhase}
            notice={phaseNotice}
            onStartConfirm={() => {
              setPhaseNotice(null);
              setConfirmingPhase(true);
            }}
            onCancelConfirm={() => setConfirmingPhase(false)}
            onConfirmSkip={() => void handleConfirmSkipPhase()}
            palette={palette}
          />
        ) : null}
      </View>

      <FlatList
        key={phaseFilter}
        data={filteredItems}
        extraData={settings.showFurigana}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        initialNumToRender={20}
        maxToRenderPerBatch={24}
        ListEmptyComponent={
          <LibraryEmptyState
            bookmarks={bookmarks}
            query={query}
            phaseFilter={phaseFilter}
            onReset={handleResetFilters}
            palette={palette}
          />
        }
        renderItem={({ item }) => (
          <LibraryRow
            item={item}
            status={getItemStatus(item, cardStates)}
            showFurigana={settings.showFurigana}
            onOpen={handleOpenItem}
            palette={palette}
          />
        )}
      />

      <ItemDetailModal
        item={selectedItem}
        status={selectedItem ? getItemStatus(selectedItem, cardStates) : 'new'}
        showFurigana={settings.showFurigana}
        inspectCharIdx={inspectCharIdx}
        knownNotice={knownNotice}
        strokes={dataset.strokes}
        triggerRef={triggerRef}
        onSelectChar={setInspectCharIdx}
        onToggleFurigana={handleToggleFurigana}
        onMarkKnown={(id) => void handleMarkItemKnown(id)}
        onPractice={handlePracticeItem}
        onClose={handleCloseModal}
        palette={palette}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
  },
  headerBlock: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 10,
    gap: 10,
    maxWidth: 940,
    width: '100%',
    alignSelf: 'center',
  },
  shortcut: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44 },
  titleRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  screenTitle: {
    fontFamily: FONTS.serifBold,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.3,
  },
  totalCount: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 8,
    paddingLeft: 12,
    paddingRight: 4,
    minHeight: 44,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONTS.sansRegular,
    fontSize: 16,
    lineHeight: 22,
    minHeight: 44,
    paddingVertical: 8,
  },
  clearBtn: {
    minWidth: 40,
    minHeight: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterWrap: {
    position: 'relative',
  },
  filterRow: {
    gap: 8,
    paddingVertical: 2,
    paddingRight: 36,
  },
  filterChip: {
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
  },
  filterText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  filterFade: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: 40,
  },
  phaseBanner: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  phaseBannerMain: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  phaseBannerText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  confirmRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  confirmPrimaryBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmPrimaryText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  outlineActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  outlineActionText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  bannerNotice: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 32,
    gap: 8,
    maxWidth: 940,
    width: '100%',
    alignSelf: 'center',
    flexGrow: 1,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingRight: 6,
  },
  rowMainBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 12,
    minHeight: 60,
  },
  rowPressed: {
    opacity: 0.78,
  },
  rowSurface: {
    minWidth: 56,
    maxWidth: '38%',
  },
  rowSurfaceText: {
    fontFamily: FONTS.serifRegular,
    fontSize: 24,
    lineHeight: 30,
  },
  rowCenter: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowMeaning: {
    fontFamily: FONTS.sansMedium,
    fontSize: 15,
    lineHeight: 20,
  },
  rowReading: {
    fontFamily: FONTS.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 16,
  },
  audioBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    marginTop: 12,
    borderRadius: 14,
    paddingHorizontal: 24,
    paddingVertical: 32,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    fontFamily: FONTS.serifSemiBold,
    fontSize: 18,
    lineHeight: 24,
    textAlign: 'center',
  },
  emptyBody: {
    fontFamily: FONTS.sansRegular,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    maxWidth: 360,
  },
  emptyBtn: {
    marginTop: 6,
    minHeight: 44,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBtnText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 20,
  },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '88%',
    borderRadius: 16,
    overflow: 'hidden',
  },
  cometBarWrap: {
    width: '100%',
    height: 2,
  },
  modalScroll: {
    width: '100%',
  },
  modalBody: {
    padding: 20,
    gap: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  modalTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  modalSurface: {
    fontFamily: FONTS.serifSemiBold,
    fontSize: 34,
    lineHeight: 42,
  },
  modalReadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  modalReading: {
    fontFamily: FONTS.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  modalAudioBtn: {
    minWidth: 40,
    minHeight: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modalCloseBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -6,
    marginRight: -8,
  },
  modalMeaning: {
    fontFamily: FONTS.serifSemiBold,
    fontSize: 18,
    lineHeight: 24,
  },
  charTabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  charTab: {
    minWidth: 40,
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  charTabText: {
    fontFamily: FONTS.jpSemiBold,
    fontSize: 18,
    lineHeight: 24,
  },
  exampleBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  exampleJp: {
    fontFamily: FONTS.serifRegular,
    fontSize: 16,
    lineHeight: 26,
  },
  exampleEn: {
    fontFamily: FONTS.sansRegular,
    fontSize: 13,
    lineHeight: 19,
  },
  modalFooter: {
    gap: 10,
    paddingTop: 2,
  },
  modalStatusText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalBtnOutline: {
    flex: 1,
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
  modalBtnOutlineText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 20,
  },
  modalBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  modalBtnPrimaryText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 20,
  },
});
