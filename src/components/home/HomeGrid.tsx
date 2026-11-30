import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { spacing } from '@/constants/theme';
import { chunkIntoRows, getGridColumnCount } from '@/lib/home-grid';

interface Props<T> {
  items: readonly T[];
  keyOf: (item: T, index: number) => string;
  renderItem: (item: T) => ReactNode;
}

const GAP = spacing.md;

/** Equal-width card grid: two columns on phones, one on very narrow screens. */
export function HomeGrid<T>({ items, keyOf, renderItem }: Props<T>) {
  const { width } = useWindowDimensions();
  const rows = chunkIntoRows(items, getGridColumnCount(width));

  return (
    <View style={styles.grid}>
      {rows.map((row, rowIndex) => (
        <View key={row[0] ? keyOf(row[0], rowIndex) : rowIndex} style={styles.row}>
          {row.map((item, column) => (
            <View key={item ? keyOf(item, rowIndex * row.length + column) : `empty-${column}`} style={styles.cell}>
              {item ? renderItem(item) : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: GAP },
  row: { flexDirection: 'row', gap: GAP },
  cell: { flex: 1, minWidth: 0 },
});
