import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { HomeGrid } from '@/components/home/HomeGrid';
import { colors, fontFamily, homeClassName, radius, spacing } from '@/constants/theme';
import type { HomeSection } from '@/hooks/useHomeData';
import { describeAppliance } from '@/lib/appliance-deletion';
import type { Appliance } from '@/types/home';

interface Props {
  section: HomeSection<Appliance>;
  deletingIds: ReadonlySet<string>;
  onAdd: () => void;
  onSeeAll: () => void;
  onRetry: () => void;
  onDelete: (appliance: Appliance) => void;
}

const VISIBLE_COUNT = 4;
const PLACEHOLDERS = [0, 1, 2, 3];

function displayName(appliance: Appliance): string {
  return appliance.nickname?.trim() || appliance.brand;
}

function displayModel(appliance: Appliance): string {
  const model = appliance.modelNumber?.trim();
  return model ? `Model ${model}` : 'Model not added';
}

interface CardProps {
  appliance: Appliance;
  deleting: boolean;
  onOpen: () => void;
  onDelete: (appliance: Appliance) => void;
}

function ApplianceCard({ appliance, deleting, onOpen, onDelete }: CardProps) {
  const label = describeAppliance(appliance);

  return (
    <View style={[styles.cardFrame, deleting && styles.cardDeleting]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${displayName(appliance)}, ${displayModel(appliance)}`}
        onPress={onOpen}
        disabled={deleting}
        className={homeClassName.gridCard}
        style={({ pressed }) => (pressed ? styles.cardPressed : undefined)}
      >
        <View style={styles.badge}>
          <MaterialCommunityIcons name="power-plug-outline" size={20} color={colors.forest} />
        </View>
        <View style={styles.copy}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {displayName(appliance)}
          </Text>
          <Text style={styles.cardSubtitle} numberOfLines={2}>
            {displayModel(appliance)}
          </Text>
        </View>
      </Pressable>

      {/* Sibling of the card (not nested) so screen readers expose both actions. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delete ${label}`}
        accessibilityHint="Asks for confirmation before deleting"
        accessibilityState={{ disabled: deleting, busy: deleting }}
        onPress={() => onDelete(appliance)}
        disabled={deleting}
        hitSlop={4}
        className={`${homeClassName.gridIconButton} absolute right-[6px] top-[6px]`}
        style={({ pressed }) => (pressed ? styles.deletePressed : undefined)}
      >
        {deleting ? (
          <ActivityIndicator size="small" color={colors.error} />
        ) : (
          <Ionicons name="trash-outline" size={18} color={colors.error} />
        )}
      </Pressable>
    </View>
  );
}

/** Saved appliances as a two-column grid; each card can be deleted in place. */
export function ApplianceSection({ section, deletingIds, onAdd, onSeeAll, onRetry, onDelete }: Props) {
  const visible = section.items.slice(0, VISIBLE_COUNT);

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Saved appliances</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="See all appliances"
          onPress={onSeeAll}
          hitSlop={8}
        >
          <Text style={styles.seeAll}>See all</Text>
        </Pressable>
      </View>

      {section.loading && (
        <HomeGrid
          items={PLACEHOLDERS}
          keyOf={(index) => `placeholder-${index}`}
          renderItem={() => (
            <View className={homeClassName.gridCard}>
              <View style={[styles.badge, styles.placeholder]} />
              <View style={styles.copy}>
                <View style={[styles.placeholderLine, styles.placeholderTitle]} />
                <View style={styles.placeholderLine} />
              </View>
            </View>
          )}
        />
      )}

      {!section.loading && section.error && (
        <View style={styles.messageCard}>
          <Text style={styles.messageTitle}>Couldn’t load appliances</Text>
          <Text style={styles.messageBody} numberOfLines={2}>
            {section.error}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry appliances"
            onPress={onRetry}
            hitSlop={8}
          >
            <Text style={styles.link}>Retry</Text>
          </Pressable>
        </View>
      )}

      {!section.loading && !section.error && visible.length === 0 && (
        <View style={styles.messageCard}>
          <Text style={styles.messageTitle}>No appliances saved yet</Text>
          <Text style={styles.messageBody}>
            Add one so diagnosis can start with the right appliance details.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Save appliance"
            onPress={onAdd}
            hitSlop={8}
          >
            <Text style={styles.link}>Save appliance</Text>
          </Pressable>
        </View>
      )}

      {!section.loading && !section.error && visible.length > 0 && (
        <HomeGrid
          items={visible}
          keyOf={(appliance) => appliance.id}
          renderItem={(appliance) => (
            <ApplianceCard
              appliance={appliance}
              deleting={deletingIds.has(appliance.id)}
              onOpen={onSeeAll}
              onDelete={onDelete}
            />
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md, marginBottom: spacing.xl },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontFamily: fontFamily.bold, fontSize: 17, lineHeight: 22, color: colors.ink },
  seeAll: { fontFamily: fontFamily.semiBold, fontSize: 13, color: colors.forest },
  cardFrame: { flex: 1 },
  cardDeleting: { opacity: 0.6 },
  badge: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.mist,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Pushes the text to the bottom so titles line up across a row.
  copy: { marginTop: 'auto', paddingTop: spacing.md, gap: 2 },
  cardTitle: { fontFamily: fontFamily.bold, fontSize: 15, lineHeight: 20, color: colors.ink },
  cardSubtitle: {
    fontFamily: fontFamily.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.bannerSubtitle,
  },
  cardPressed: { backgroundColor: colors.surfaceAlt },
  deletePressed: { backgroundColor: colors.errorSoft },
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
  placeholder: { backgroundColor: colors.mist },
  placeholderLine: { height: 8, borderRadius: radius.sm, backgroundColor: colors.mist },
  placeholderTitle: { width: '65%' },
});
