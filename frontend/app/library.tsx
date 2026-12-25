import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Check, PenTool, Search, Volume2, X } from 'lucide-react-native';
import { cardKey, type LearningItem, type PhaseId } from '../src/engine';
import { speakJapanese } from '../src/audio/speech';
import { StrokeOrderPreview } from '../src/components/StrokeOrderPreview';
import { useApp } from '../src/state/AppContext';
import { FONTS, PHASE_META, PHASE_ORDER } from '../src/theme/tokens';

type PhaseFilter = 'all' | PhaseId;

export default function LibraryScreen(): React.JSX.Element {
  const router = useRouter();
  const { palette, dataset, cardStates, markItemKnown, markPhaseKnown } = useApp();

  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<LearningItem | null>(null);
  const [inspectCharIdx, setInspectCharIdx] = useState(0);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dataset.items.filter((item) => {
      if (phaseFilter !== 'all' && item.phase !== phaseFilter) return false;
      if (!q) return true;
      return (
        item.surface.toLowerCase().includes(q) ||
        item.reading.toLowerCase().includes(q) ||
        item.romaji.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q)
      );
    });
  }, [dataset.items, phaseFilter, query]);

  const statusForItem = (item: LearningItem): { label: string; known: boolean } => {
    const rec = cardStates.get(cardKey(item.id, 'recognition'));
    const wr = cardStates.get(cardKey(item.id, 'writing'));
    if (rec?.knownSkipped || wr?.knownSkipped) return { label: 'Known', known: true };
    if ((rec?.reps ?? 0) > 0 || (wr?.reps ?? 0) > 0) return { label: 'Studied', known: false };
    return { label: 'New', known: false };
  };

  const inspectChars = selectedItem?.allChars.length
    ? selectedItem.allChars
    : selectedItem
      ? [selectedItem.surface]
      : [];
  const inspectedChar = inspectChars[inspectCharIdx] ?? inspectChars[0] ?? '';

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <View style={styles.headerBlock}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: palette.surface, borderColor: palette.borderStrong },
          ]}
        >
          <Search size={16} color={palette.inkMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search kanji, kana, romaji, meaning..."
            placeholderTextColor={palette.inkFaint}
            style={[styles.searchInput, { color: palette.ink }]}
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <X size={16} color={palette.inkMuted} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <Pressable
            onPress={() => setPhaseFilter('all')}
            style={[
              styles.filterChip,
              {
                backgroundColor: phaseFilter === 'all' ? palette.indigoSoft : palette.surface,
                borderColor: phaseFilter === 'all' ? palette.indigo : palette.border,
              },
            ]}
          >
            <Text
              style={[
                styles.filterText,
                { color: phaseFilter === 'all' ? palette.indigo : palette.ink },
              ]}
            >
              All ({dataset.items.length})
            </Text>
          </Pressable>

          {PHASE_ORDER.map((phase) => {
            const active = phaseFilter === phase;
            const count = dataset.items.filter((i) => i.phase === phase).length;
            return (
              <Pressable
                key={phase}
                onPress={() => setPhaseFilter(phase)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? palette.indigoSoft : palette.surface,
                    borderColor: active ? palette.indigo : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: active ? palette.indigo : palette.ink },
                  ]}
                >
                  {PHASE_META[phase].label} ({count})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {phaseFilter !== 'all' ? (
          <View
            style={[
              styles.phaseBanner,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.phaseBannerText, { color: palette.inkMuted }]}>
              {PHASE_META[phaseFilter].label} · {filteredItems.length} items
            </Text>
            <Pressable
              onPress={() => void markPhaseKnown(phaseFilter)}
              style={[styles.markPhaseBtn, { borderColor: palette.borderStrong }]}
            >
              <Check size={13} color={palette.sage} />
              <Text style={[styles.markPhaseText, { color: palette.sage }]}>
                Mark {PHASE_META[phaseFilter].shortLabel} Known
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <FlatList
        data={filteredItems}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        initialNumToRender={20}
        maxToRenderPerBatch={24}
        renderItem={({ item }) => {
          const st = statusForItem(item);
          return (
            <Pressable
              onPress={() => {
                setSelectedItem(item);
                setInspectCharIdx(0);
              }}
              style={({ pressed }) => [
                styles.rowCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text style={[styles.rowSurface, { color: palette.ink }]}>{item.surface}</Text>
              <View style={styles.rowCenter}>
                <Text style={[styles.rowMeaning, { color: palette.ink }]} numberOfLines={1}>
                  {item.meaning}
                </Text>
                <Text style={[styles.rowReading, { color: palette.inkMuted }]} numberOfLines={1}>
                  {item.reading} · {item.romaji}
                </Text>
              </View>

              <View style={styles.rowRight}>
                <View
                  style={[
                    styles.statusBadge,
                    {
                      backgroundColor: st.known ? palette.sageSoft : palette.surfaceAlt,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusText,
                      { color: st.known ? palette.sage : palette.inkMuted },
                    ]}
                  >
                    {st.label}
                  </Text>
                </View>
                <Pressable
                  onPress={() => void speakJapanese(item.reading || item.surface)}
                  hitSlop={8}
                >
                  <Volume2 size={16} color={palette.inkMuted} />
                </Pressable>
              </View>
            </Pressable>
          );
        }}
      />

      <Modal
        visible={selectedItem !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedItem(null)}
      >
        <View style={styles.modalBackdrop}>
          {selectedItem ? (
            <View
              style={[
                styles.modalCard,
                { backgroundColor: palette.surface, borderColor: palette.borderStrong },
              ]}
            >
              <View style={styles.modalHeader}>
                <View>
                  <Text style={[styles.modalSurface, { color: palette.ink }]}>
                    {selectedItem.surface}
                  </Text>
                  <Text style={[styles.modalReading, { color: palette.inkMuted }]}>
                    {selectedItem.reading} · {selectedItem.romaji}
                  </Text>
                </View>
                <Pressable onPress={() => setSelectedItem(null)} hitSlop={10}>
                  <X size={20} color={palette.inkMuted} />
                </Pressable>
              </View>

              <Text style={[styles.modalMeaning, { color: palette.ink }]}>
                {selectedItem.meaning}
              </Text>

              {inspectChars.length > 1 ? (
                <View style={styles.charTabs}>
                  {inspectChars.map((ch, idx) => (
                    <Pressable
                      key={`${ch}-${idx}`}
                      onPress={() => setInspectCharIdx(idx)}
                      style={[
                        styles.charTab,
                        {
                          backgroundColor:
                            idx === inspectCharIdx ? palette.accentSoft : palette.bg,
                          borderColor:
                            idx === inspectCharIdx ? palette.accent : palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.charTabText,
                          {
                            color: idx === inspectCharIdx ? palette.accent : palette.ink,
                          },
                        ]}
                      >
                        {ch}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <StrokeOrderPreview
                strokes={dataset.strokes[inspectedChar]}
                palette={palette}
                size={184}
              />

              {selectedItem.exampleJp ? (
                <View
                  style={[
                    styles.exampleBox,
                    { backgroundColor: palette.bg, borderColor: palette.border },
                  ]}
                >
                  <Text style={[styles.exampleJp, { color: palette.ink }]}>
                    {selectedItem.exampleJp}
                  </Text>
                  {selectedItem.exampleEn ? (
                    <Text style={[styles.exampleEn, { color: palette.inkMuted }]}>
                      {selectedItem.exampleEn}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable
                  onPress={() => void markItemKnown(selectedItem.id)}
                  style={[styles.modalBtnOutline, { borderColor: palette.borderStrong }]}
                >
                  <Check size={15} color={palette.sage} />
                  <Text style={[styles.modalBtnOutlineText, { color: palette.ink }]}>
                    Mark Known
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    const id = selectedItem.id;
                    setSelectedItem(null);
                    router.push({ pathname: '/write', params: { itemId: id } });
                  }}
                  style={[styles.modalBtnPrimary, { backgroundColor: palette.indigo }]}
                >
                  <PenTool size={15} color={palette.accentInk} />
                  <Text style={[styles.modalBtnPrimaryText, { color: palette.accentInk }]}>
                    Practice Writing
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerBlock: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 10,
    gap: 10,
    maxWidth: 920,
    width: '100%',
    alignSelf: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONTS.sansRegular,
    fontSize: 14,
  },
  filterRow: {
    gap: 8,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 4,
    borderWidth: 1,
  },
  filterText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  phaseBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  phaseBannerText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
  },
  markPhaseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
  },
  markPhaseText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 30,
    gap: 8,
    maxWidth: 920,
    width: '100%',
    alignSelf: 'center',
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 4,
    borderWidth: 1,
  },
  rowSurface: {
    fontFamily: FONTS.serifRegular,
    fontSize: 25,
    minWidth: 56,
  },
  rowCenter: {
    flex: 1,
    gap: 2,
  },
  rowMeaning: {
    fontFamily: FONTS.sansMedium,
    fontSize: 15,
  },
  rowReading: {
    fontFamily: FONTS.serifRegular,
    fontSize: 13,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  statusText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 11,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 17, 15, 0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 5,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  modalSurface: {
    fontFamily: FONTS.serifSemiBold,
    fontSize: 34,
  },
  modalReading: {
    fontFamily: FONTS.serifRegular,
    fontSize: 14,
  },
  modalMeaning: {
    fontFamily: FONTS.serifSemiBold,
    fontSize: 18,
  },
  charTabs: {
    flexDirection: 'row',
    gap: 8,
  },
  charTab: {
    width: 38,
    height: 38,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  charTabText: {
    fontFamily: FONTS.jpSemiBold,
    fontSize: 18,
  },
  exampleBox: {
    borderRadius: 4,
    borderWidth: 1,
    padding: 10,
    gap: 3,
  },
  exampleJp: {
    fontFamily: FONTS.serifRegular,
    fontSize: 14,
  },
  exampleEn: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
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
    paddingVertical: 11,
    borderRadius: 4,
    borderWidth: 1,
  },
  modalBtnOutlineText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
  },
  modalBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 4,
  },
  modalBtnPrimaryText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
  },
});
