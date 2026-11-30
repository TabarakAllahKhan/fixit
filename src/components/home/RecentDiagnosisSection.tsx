import { Pressable, StyleSheet, Text, View } from 'react-native';
import { HomeGrid } from '@/components/home/HomeGrid';
import { colors, fontFamily, homeClassName, radius, spacing } from '@/constants/theme';
import type { HomeSection } from '@/hooks/useHomeData';
import { getDiagnosisCardText } from '@/lib/home-presentation';
import type { DiagnosisSummary } from '@/types/home';

interface Props {
  section: HomeSection<DiagnosisSummary>;
  onSelect: (id: string) => void;
  onRetry: () => void;
}

const PLACEHOLDERS = [0, 1, 2, 3];

/** Diagnosis history as a two-column grid; tapping a card opens its chat. */
export function RecentDiagnosisSection({ section, onSelect, onRetry }: Props) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Recent diagnosis</Text>

      {section.loading && (
        <HomeGrid
          items={PLACEHOLDERS}
          keyOf={(index) => `placeholder-${index}`}
          renderItem={() => (
            <View className={homeClassName.diagnosisGridCard}>
              <View style={[styles.statusPill, styles.placeholderPill]} />
              <View style={styles.body}>
                <View style={[styles.placeholderLine, styles.placeholderTitle]} />
                <View style={styles.placeholderLine} />
              </View>
            </View>
          )}
        />
      )}

      {!section.loading && section.error && (
        <View style={styles.messageCard}>
          <Text style={styles.messageTitle}>Couldn’t load your history</Text>
          <Text style={styles.messageBody} numberOfLines={2}>
            {section.error}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry diagnosis history"
            onPress={onRetry}
            hitSlop={8}
          >
            <Text style={styles.link}>Retry</Text>
          </Pressable>
        </View>
      )}

      {!section.loading && !section.error && section.items.length === 0 && (
        <View style={styles.messageCard}>
          <Text style={styles.messageTitle}>No diagnosis history yet</Text>
          <Text style={styles.messageBody}>
            Completed and in-progress checks will be listed here.
          </Text>
        </View>
      )}

      {!section.loading && !section.error && section.items.length > 0 && (
        <HomeGrid
          items={section.items}
          keyOf={(item) => item.id}
          renderItem={(item) => {
            const text = getDiagnosisCardText(item);
            const open = item.status === 'OPEN';

            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={[text.title, text.status, text.meta, text.date].filter(Boolean).join(', ')}
                accessibilityHint="Opens this diagnosis chat"
                onPress={() => onSelect(item.id)}
                className={homeClassName.diagnosisGridCard}
                style={({ pressed }) => (pressed ? styles.cardPressed : undefined)}
              >
                <View style={styles.topRow}>
                  <View style={[styles.statusPill, open && styles.statusPillOpen]}>
                    <Text style={styles.statusText} numberOfLines={1}>
                      {text.status}
                    </Text>
                  </View>
                  {text.date ? (
                    <Text style={styles.date} numberOfLines={1}>
                      {text.date}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.body}>
                  <Text style={styles.cardTitle} numberOfLines={2}>
                    {text.title}
                  </Text>
                  {text.meta ? (
                    <Text style={styles.cardSubtitle} numberOfLines={1}>
                      {text.meta}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md, marginBottom: spacing.xl },
  sectionTitle: { fontFamily: fontFamily.bold, fontSize: 17, lineHeight: 22, color: colors.ink },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  statusPill: {
    backgroundColor: colors.mist,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexShrink: 1,
  },
  statusPillOpen: { backgroundColor: colors.lime },
  statusText: { fontFamily: fontFamily.bold, fontSize: 10, lineHeight: 13, color: colors.forest },
  date: { fontFamily: fontFamily.medium, fontSize: 12, lineHeight: 16, color: colors.bannerSubtitle, flexShrink: 0 },
  // Pushes the summary to the bottom so text lines up across a row.
  body: { marginTop: 'auto', paddingTop: spacing.md, gap: 4 },
  cardTitle: { fontFamily: fontFamily.bold, fontSize: 14, lineHeight: 19, color: colors.ink },
  cardSubtitle: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.bannerSubtitle,
  },
  cardPressed: { backgroundColor: colors.surfaceAlt },
  messageCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: radius.card,
    padding: 14,
    gap: 4,
  },
  messageTitle: { fontFamily: fontFamily.bold, fontSize: 15, lineHeight: 20, color: colors.ink },
  messageBody: {
    fontFamily: fontFamily.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.bannerSubtitle,
  },
  link: { marginTop: 4, fontFamily: fontFamily.bold, fontSize: 13, color: colors.forest },
  placeholderPill: { width: 72, height: 21 },
  placeholderLine: { height: 8, borderRadius: radius.sm, backgroundColor: colors.mist },
  placeholderTitle: { width: '65%' },
});
