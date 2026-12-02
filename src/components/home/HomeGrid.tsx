import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { chunkIntoRows, getGridColumnCount } from '@/lib/home-grid';

interface Props<T> {
  items: readonly T[];
  keyOf: (item: T, index: number) => string;
  renderItem: (item: T) => ReactNode;
}

/** Equal-width card grid: two columns on phones, one on very narrow screens. */
export function HomeGrid<T>({ items, keyOf, renderItem }: Props<T>) {
  const { width } = useWindowDimensions();
  const rows = chunkIntoRows(items, getGridColumnCount(width));

  return (
    <View className="gap-3">
      {rows.map((row, rowIndex) => (
        <View key={row[0] !== null ? keyOf(row[0], rowIndex) : rowIndex} className="flex-row gap-3">
          {row.map((item, column) => (
            <View
              key={item !== null ? keyOf(item, rowIndex * row.length + column) : `empty-${column}`}
              className="min-w-0 flex-1"
            >
              {/* `null` is the row padding; a falsy item such as the placeholder 0 is real. */}
              {item !== null ? renderItem(item) : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
