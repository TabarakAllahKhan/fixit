import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, type ScrollView, type View } from 'react-native';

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

  const measureOffset = useCallback(() => {
    containerRef.current?.measureInWindow((_x, y) => {
      if (Number.isFinite(y)) setOffset(y);
    });
  }, []);

  const scrollToField = useCallback(() => {
    if (!focused.current) return;
    // Wait a frame so the new sizes are applied before scrolling.
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, []);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      measureOffset();
      setKeyboardVisible(true);
      scrollToField();
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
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

  return { containerRef, scrollRef, offset, measureOffset, keyboardVisible, scrollToField, onFieldFocus, onFieldBlur };
}
