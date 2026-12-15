import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Keyboard,
  Platform,
  TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView,
  type View,
} from 'react-native';
import { revealOffset } from '@/lib/keyboard-reveal';

/**
 * Keyboard handling that never resizes the screen. `overlap` is how much of the
 * scroll area the keyboard covers, to be added as padding inside the sheet, and
 * the focused field is scrolled into view only when it would be hidden.
 *
 * - `areaRef`: on a view wrapping the `ScrollView`.
 * - `buttonRef`: on a view wrapping the submit button.
 * - `focusField`: call on field focus; `isLast` keeps the button visible too.
 * - `reveal`: call when the content size changes.
 */
export function useKeyboardReveal() {
  const areaRef = useRef<ComponentRef<typeof View>>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const buttonRef = useRef<ComponentRef<typeof View>>(null);
  const lastField = useRef(false);
  const scrollY = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const [overlap, setOverlap] = useState(0);

  const reveal = useCallback(() => {
    // Wait a frame so focus and new sizes are applied before measuring.
    requestAnimationFrame(() => {
      const top = keyboardTop.current;
      // Web never reports a keyboard and lacks `currentlyFocusedInput`.
      if (top === null) return;
      const field = TextInput.State.currentlyFocusedInput();
      if (!field) return;
      field.measureInWindow((_x, fieldTop, _width, fieldHeight) => {
        areaRef.current?.measureInWindow((_areaX, areaTop) => {
          const scroll = (buttonBottom?: number) => {
            const frame = { scrollY: scrollY.current, fieldTop, fieldHeight, areaTop, keyboardTop: top, buttonBottom };
            const next = revealOffset(frame);
            if (next !== scrollY.current) scrollRef.current?.scrollTo({ y: next, animated: true });
          };
          const button = buttonRef.current;
          if (!lastField.current || !button) return scroll();
          button.measureInWindow((_buttonX, buttonTop, _w, buttonHeight) => scroll(buttonTop + buttonHeight));
        });
      });
    });
  }, []);

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    let release: ReturnType<typeof setTimeout> | undefined;

    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (event) => {
      clearTimeout(release);
      keyboardTop.current = event.endCoordinates.screenY;
      areaRef.current?.measureInWindow((_x, y, _width, height) => {
        setOverlap(Math.max(0, y + height - event.endCoordinates.screenY));
        reveal();
      });
    });
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      keyboardTop.current = null;
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      // Drop the padding after the scroll, so the content does not snap.
      release = setTimeout(() => setOverlap(0), 300);
    });

    return () => {
      clearTimeout(release);
      shown.remove();
      hidden.remove();
    };
  }, [reveal]);

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollY.current = event.nativeEvent.contentOffset.y;
  }, []);

  const focusField = useCallback(
    (isLast: boolean) => {
      lastField.current = isLast;
      reveal();
    },
    [reveal],
  );

  /**
   * Back to the top with no keyboard padding. For screens whose focused field
   * unmounts (a step change): the keyboard-hide event may then never arrive,
   * which would leave the sheet scrolled past its content.
   */
  const reset = useCallback(() => {
    keyboardTop.current = null;
    scrollY.current = 0;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setOverlap(0);
  }, []);

  return { areaRef, scrollRef, buttonRef, overlap, onScroll, reveal, focusField, reset };
}
