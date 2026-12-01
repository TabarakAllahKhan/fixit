import { SafeAreaView } from 'react-native-safe-area-context';
import { cssInterop } from 'nativewind';

/**
 * safe-area-context `SafeAreaView` that accepts NativeWind `className`.
 *
 * Reanimated `Animated.View` is deliberately NOT registered: on native that
 * interop drops the view's own `style` (it hid the logo and the form sheet).
 * Auth screens instead nest a plain className `View` inside an
 * `Animated.View` that only carries the animated style.
 */
cssInterop(SafeAreaView, { className: 'style' });

export { SafeAreaView };
