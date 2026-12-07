import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { Toast } from '@/components/diagnosis/Toast';
import { toastMotion } from '@/constants/theme';

interface ToastApi {
  showToast: (message: string) => void;
}

const ToastContext = createContext<ToastApi>({ showToast: () => undefined });

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

/** Holds the toast above the stack, so it survives leaving the screen that raised it. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);

  const showToast = useCallback((message: string) => {
    setToast((previous) => ({ id: (previous?.id ?? 0) + 1, message }));
    // Android announces through the toast's live region.
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), toastMotion.visible);
    return () => clearTimeout(timer);
  }, [toast]);

  const api = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={api}>
      <View className="flex-1">
        {children}
        {toast ? <Toast key={toast.id} message={toast.message} /> : null}
      </View>
    </ToastContext.Provider>
  );
}
