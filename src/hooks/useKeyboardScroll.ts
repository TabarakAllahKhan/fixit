import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Dimensions, Keyboard, type ScrollView, type View } from 'react-native';

/**
 * Keeps the last field of a form (and what follows it) above the keyboard.
 *
 * - `containerRef` / `measureOffset`: put on a view wrapping the
 *   `KeyboardAvoidingView`; `offset` is its distance from the top of the window
 *   (native header included), for `keyboardVerticalOffset`.
 * - `scrollRef` / `scrollToField`: call `scrollToField` when the `ScrollView`
 *   or its content changes size. It does nothing unless the field has focus.
 */
export function useKeyboardScroll() {
  const containerRef = useRef<ComponentRef<typeof View>>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const focused = useRef(false);
  const [offset, setOffset] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  // Top edge of the keyboard in screen coordinates, or null while it is hidden.
  const keyboardTop = useRef<number | null>(null);
  const [keyboardOverlap, setKeyboardOverlap] = useState(0);

  const measureOffset = useCallback(() => {
    containerRef.current?.measureInWindow((_x, y, _w, height) => {
      if (Number.isFinite(y)) setOffset(y);
      // How far the keyboard still covers the container. Zero when the window
      // already shrank for the keyboard, so Android never pads twice.
      const top = keyboardTop.current;
      const covered = top === null || !Number.isFinite(height) ? 0 : Math.max(0, Math.round(y + height - top));
      setKeyboardOverlap(covered);
    });
  }, []);

  const scrollToField = useCallback(() => {
    if (!focused.current) return;
    // Wait a frame so the new sizes are applied before scrolling.
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, []);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (event) => {
      // Derive the top from the keyboard height: `screenY` is unreliable on
      // Android edge-to-edge, where it can ignore the keyboard's suggestion bar.
      const { height, screenY } = event.endCoordinates;
      const screenHeight = Dimensions.get('screen').height;
      keyboardTop.current = height > 0 ? Math.min(screenHeight - height, screenY || screenHeight) : screenY;
      measureOffset();
      // Measure again once the keyboard animation and any resize have settled.
      setTimeout(measureOffset, 150);
      setKeyboardVisible(true);
      scrollToField();
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTop.current = null;
      setKeyboardOverlap(0);
      setKeyboardVisible(false);
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [measureOffset, scrollToField]);

  const onFieldFocus = useCallback(() => {
    focused.current = true;
    scrollToField();
  }, [scrollToField]);

  const onFieldBlur = useCallback(() => {
    focused.current = false;
  }, []);

  return { containerRef, scrollRef, offset, measureOffset, keyboardVisible, keyboardOverlap, scrollToField, onFieldFocus, onFieldBlur };
}
