import { useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { HomeGrid } from '@/components/home/HomeGrid';
import { HomeMessageCard } from '@/components/home/HomeMessageCard';
import { Entrance, PressableScale } from '@/components/home/motion';
import { colors, homeMotion, shadows } from '@/constants/theme';
import type { HomeSection } from '@/hooks/useHomeData';
import { describeAppliance } from '@/lib/appliance-deletion';
import { getApplianceCardText, getApplianceIconKind, type ApplianceIconKind } from '@/lib/appliance-card';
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
const MENU_WIDTH = 188;
const MENU_MARGIN = 16;
const FILL = { flex: 1 } as const;

const ICON_NAMES = {
  washer: 'washing-machine',
  dishwasher: 'dishwasher',
  kettle: 'kettle-outline',
  fridge: 'fridge-outline',
  ac: 'air-conditioner',
  micro: 'microwave',
  tv: 'television',
  plug: 'power-plug-outline',
} as const satisfies Record<ApplianceIconKind, string>;

function displayName(appliance: Appliance): string {
  return appliance.nickname?.trim() || appliance.brand;
}

function displayModel(appliance: Appliance): string {
  const model = appliance.modelNumber?.trim();
  return model ? `Model ${model}` : 'Model not added';
}

interface MenuAnchor {
  appliance: Appliance;
  /** Window coordinates of the ⋯ button's bottom-right corner. */
  x: number;
  y: number;
}

interface CardProps {
  appliance: Appliance;
  deleting: boolean;
  onOpen: () => void;
  onOpenMenu: (anchor: MenuAnchor) => void;
}

function ApplianceCard({ appliance, deleting, onOpen, onOpenMenu }: CardProps) {
  const label = describeAppliance(appliance);
  const text = getApplianceCardText(appliance);
  const menuButton = useRef<ComponentRef<typeof Pressable>>(null);

  const openMenu = () => {
    menuButton.current?.measureInWindow((x, y, width, height) => {
      onOpenMenu({ appliance, x: x + width, y: y + height });
    });
  };

  return (
    <View className={`flex-1 ${deleting ? 'opacity-60' : ''}`}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${displayName(appliance)}, ${displayModel(appliance)}`}
        onPress={onOpen}
        disabled={deleting}
        containerStyle={FILL}
        className="min-h-[152px] min-w-0 flex-1 rounded-card border border-border bg-surface p-3"
        style={({ pressed }) =>
          pressed ? { backgroundColor: colors.surfaceAlt, borderColor: colors.brand } : shadows.card
        }
      >
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-brand-soft">
          <MaterialCommunityIcons
            name={ICON_NAMES[getApplianceIconKind(appliance)]}
            size={22}
            color={colors.brand}
          />
        </View>
        <View className="mt-auto gap-0.5 pt-3">
          <Text className="font-manrope-bold text-card-title text-primary" numberOfLines={1}>
            {text.title}
          </Text>
          <Text className="font-manrope text-body-sm text-secondary" numberOfLines={2}>
            {text.detail}
          </Text>
        </View>
        {text.added ? (
          <View className="mt-2 self-start rounded-pill border border-border bg-surface-alt px-2 py-0.5">
            <Text className="font-manrope-semibold text-status text-secondary">{text.added}</Text>
          </View>
        ) : null}
      </PressableScale>

      {/* Sibling of the card (not nested) so screen readers expose both actions. */}
      <Pressable
        ref={menuButton}
        accessibilityRole="button"
        accessibilityLabel={`More options for ${label}`}
        accessibilityState={{ disabled: deleting, busy: deleting }}
        onPress={openMenu}
        disabled={deleting}
        hitSlop={4}
        className="absolute right-1 top-1 h-11 w-11 items-center justify-center rounded-full"
        style={({ pressed }) => (pressed ? { backgroundColor: colors.brandSoft } : undefined)}
      >
        {deleting ? (
          <ActivityIndicator size="small" color={colors.error} />
        ) : (
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.textSecondary} />
        )}
      </Pressable>
    </View>
  );
}

/** Saved appliances as a two-column grid; each card's ⋯ menu leads to the delete confirmation. */
export function ApplianceSection({ section, deletingIds, onAdd, onSeeAll, onRetry, onDelete }: Props) {
  const visible = section.items.slice(0, VISIBLE_COUNT);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  // iOS cannot present an Alert while a Modal is dismissing: wait for onDismiss there.
  const pendingDelete = useRef<Appliance | null>(null);

  const flushPendingDelete = () => {
    const appliance = pendingDelete.current;
    pendingDelete.current = null;
    if (appliance) onDelete(appliance);
  };

  const chooseDelete = (appliance: Appliance) => {
    pendingDelete.current = appliance;
    setMenu(null);
    if (Platform.OS !== 'ios') flushPendingDelete();
  };

  return (
    <View>
      <View className="min-h-11 flex-row items-center justify-between">
        <Text className="font-manrope-bold text-section-title text-primary">Saved appliances</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="See all appliances"
          onPress={onSeeAll}
          hitSlop={8}
          className="min-h-11 min-w-11 items-end justify-center pl-4"
          style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
        >
          <Text className="font-manrope-semibold text-body-sm text-brand">See all</Text>
        </Pressable>
      </View>

      {section.loading && (
        <HomeGrid
          items={PLACEHOLDERS}
          keyOf={(index) => `placeholder-${index}`}
          renderItem={() => (
            <View className="min-h-[152px] min-w-0 flex-1 rounded-card border border-border bg-surface p-3">
              <View className="h-10 w-10 rounded-xl bg-border" />
              <View className="mt-auto gap-2 pt-3">
                <View className="h-2 w-2/3 rounded bg-border" />
                <View className="h-2 rounded bg-border" />
              </View>
            </View>
          )}
        />
      )}

      {!section.loading && section.error && (
        <HomeMessageCard
          title="Couldn’t load appliances"
          body={section.error}
          clampBody
          action={{
            label: 'Retry',
            accessibilityLabel: 'Retry appliances',
            onPress: onRetry,
            variant: 'link',
          }}
        />
      )}

      {!section.loading && !section.error && visible.length === 0 && (
        <HomeMessageCard
          title="No appliances saved yet"
          body="Add one so diagnosis can start with the right appliance details."
          icon={<MaterialCommunityIcons name="power-plug-outline" size={20} color={colors.brand} />}
          action={{
            label: 'Save appliance',
            accessibilityLabel: 'Save appliance',
            onPress: onAdd,
            variant: 'button',
          }}
        />
      )}

      {!section.loading && !section.error && visible.length > 0 && (
        <HomeGrid
          items={visible}
          keyOf={(appliance) => appliance.id}
          renderItem={(appliance) => (
            <Entrance spec={homeMotion.cardReveal} style={FILL}>
              <ApplianceCard
                appliance={appliance}
                deleting={deletingIds.has(appliance.id)}
                onOpen={onSeeAll}
                onOpenMenu={setMenu}
              />
            </Entrance>
          )}
        />
      )}

      <Modal
        transparent
        visible={menu !== null}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setMenu(null)}
        onDismiss={flushPendingDelete}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close menu"
          className="flex-1"
          onPress={() => setMenu(null)}
        >
          {menu && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Delete ${describeAppliance(menu.appliance)}`}
              accessibilityHint="Asks for confirmation before deleting"
              onPress={() => chooseDelete(menu.appliance)}
              className="absolute h-11 flex-row items-center gap-2.5 rounded-xl border border-border bg-surface pl-3.5 pr-4"
              style={{
                ...shadows.menu,
                width: MENU_WIDTH,
                left: Math.max(MENU_MARGIN, menu.x - MENU_WIDTH),
                top: menu.y,
              }}
            >
              <Ionicons name="trash-outline" size={18} color={colors.errorStrong} />
              <Text className="font-manrope-semibold text-body text-error-strong">Delete appliance</Text>
            </Pressable>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}
