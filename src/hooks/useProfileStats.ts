import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { countDiagnosisSessions } from '@/lib/account-api';
import { listAppliances } from '@/lib/appliance-api';

/** Null means "not known" (loading or failed), which the UI never shows as 0. */
export interface ProfileStats {
  appliances: number | null;
  diagnoses: number | null;
}

/** Server totals for the signed-in user, reloaded whenever Profile gains focus. */
export function useProfileStats(): ProfileStats {
  const { accessToken } = useAuth();
  const [stats, setStats] = useState<ProfileStats>({ appliances: null, diagnoses: null });

  useFocusEffect(
    useCallback(() => {
      let active = true;

      void (async () => {
        const [appliances, diagnoses] = await Promise.allSettled([
          listAppliances(accessToken, 1),
          countDiagnosisSessions(accessToken),
        ]);
        if (!active) return;
        // The UI shows "—" for a failed count; say why during development.
        if (__DEV__) {
          if (appliances.status === 'rejected') console.warn('Appliance count failed:', appliances.reason);
          if (diagnoses.status === 'rejected') console.warn('Diagnosis count failed:', diagnoses.reason);
        }
        setStats({
          appliances: appliances.status === 'fulfilled' ? appliances.value.total : null,
          diagnoses: diagnoses.status === 'fulfilled' ? diagnoses.value : null,
        });
      })();

      return () => {
        active = false;
      };
    }, [accessToken]),
  );

  return stats;
}
