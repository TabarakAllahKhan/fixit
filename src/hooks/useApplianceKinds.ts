import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { getAppliance } from '@/lib/appliance-api';
import { getChatStamps, readApplianceKinds, withApplianceKinds, type KindCache } from '@/lib/appliance-kinds';
import type { Appliance, DiagnosisSession } from '@/types/home';

/** The listed appliances with the backend's picture guess, as Appliance details has it. */
export function useApplianceKinds(items: Appliance[], sessions: DiagnosisSession[] | null): Appliance[] {
  const { accessToken } = useAuth();
  const [kinds, setKinds] = useState<KindCache>(new Map());
  // Read by the effect without restarting it after every batch.
  const cacheRef = useRef<KindCache>(kinds);
  const stamps = useMemo(() => getChatStamps(sessions ?? []), [sessions]);

  useEffect(() => {
    let cancelled = false;
    void readApplianceKinds(
      items,
      stamps,
      cacheRef.current,
      (id) => getAppliance(accessToken, id),
      (entries) => {
        if (entries.length === 0) return;
        cacheRef.current = new Map([...cacheRef.current, ...entries]);
        setKinds(cacheRef.current);
      },
      () => cancelled,
    );
    return () => {
      cancelled = true;
    };
  }, [accessToken, items, stamps]);

  return useMemo(() => withApplianceKinds(items, stamps, kinds), [items, stamps, kinds]);
}
