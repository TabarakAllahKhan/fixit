import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { getAppliance } from '@/lib/appliance-api';
import { appendSessionPage, hasMoreSessions } from '@/lib/appliance-diagnoses';
import { APPLIANCE_HISTORY_PAGE_SIZE, listApplianceDiagnoses } from '@/lib/diagnosis-api';
import { getErrorMessage } from '@/lib/home-presentation';
import { isApplianceGone } from '@/hooks/useApplianceDetails';
import type { Appliance, DiagnosisSession } from '@/types/home';

export interface ApplianceHistoryState {
  items: DiagnosisSession[];
  total: number;
  page: number;
  /** First page in flight (skeleton). */
  loading: boolean;
  /** Pull-to-refresh in flight. */
  refreshing: boolean;
  /** Next page in flight (footer spinner). */
  loadingMore: boolean;
  hasMore: boolean;
  unavailable: boolean;
  /** First page failed. */
  error: string | null;
  /** A later page failed; the loaded items stay and the footer offers a retry. */
  moreError: string | null;
}

const INITIAL: ApplianceHistoryState = {
  items: [],
  total: 0,
  page: 0,
  loading: true,
  refreshing: false,
  loadingMore: false,
  hasMore: false,
  unavailable: false,
  error: null,
  moreError: null,
};

/**
 * All sessions of one appliance, 20 at a time, most recent activity first.
 * Summaries only (no messages). The first page reloads on focus; further pages
 * append and are de-duplicated by id because offset paging over `updatedAt` can
 * shift while the user scrolls.
 */
export function useApplianceHistory(applianceId: string | undefined) {
  const { accessToken } = useAuth();
  const [state, setState] = useState<ApplianceHistoryState>(INITIAL);
  const [attempt, setAttempt] = useState(0);
  const loadingMoreRef = useRef(false);
  const generation = useRef(0);

  const loadFirst = useCallback(
    async (kind: 'initial' | 'refresh', isCurrent: () => boolean) => {
      if (!applianceId) {
        setState({ ...INITIAL, loading: false, unavailable: true });
        return;
      }
      setState((previous) =>
        kind === 'refresh' || previous.items.length > 0
          ? { ...previous, refreshing: kind === 'refresh', error: null }
          : { ...INITIAL, loading: true },
      );
      try {
        const result = await listApplianceDiagnoses(accessToken, applianceId, {
          page: 1,
          limit: APPLIANCE_HISTORY_PAGE_SIZE,
        });
        if (!isCurrent()) return;
        // A fresh first page replaces the list so it reflects the new order.
        setState({
          ...INITIAL,
          items: result.items,
          total: result.total,
          page: result.page,
          loading: false,
          hasMore: hasMoreSessions(result),
        });
      } catch (error) {
        if (!isCurrent()) return;
        if (isApplianceGone(error)) {
          setState({ ...INITIAL, loading: false, unavailable: true });
          return;
        }
        setState((previous) => ({
          ...previous,
          loading: false,
          refreshing: false,
          error: getErrorMessage(error),
        }));
      }
    },
    [accessToken, applianceId],
  );

  useFocusEffect(
    useCallback(() => {
      void attempt;
      generation.current += 1;
      const mine = generation.current;
      loadingMoreRef.current = false;
      void loadFirst('initial', () => generation.current === mine);
      return () => {
        generation.current += 1;
      };
    }, [attempt, loadFirst]),
  );

  const loadMore = useCallback(async () => {
    if (!applianceId || loadingMoreRef.current) return;
    const current = state;
    if (!current.hasMore || current.loading || current.refreshing || current.error) return;

    loadingMoreRef.current = true;
    const mine = generation.current;
    setState((previous) => ({ ...previous, loadingMore: true, moreError: null }));
    try {
      const result = await listApplianceDiagnoses(accessToken, applianceId, {
        page: current.page + 1,
        limit: APPLIANCE_HISTORY_PAGE_SIZE,
      });
      if (generation.current !== mine) return;
      setState((previous) => ({
        ...previous,
        items: appendSessionPage(previous.items, result.items),
        total: result.total,
        page: result.page,
        loadingMore: false,
        hasMore: hasMoreSessions(result),
      }));
    } catch (error) {
      if (generation.current !== mine) return;
      setState((previous) => ({ ...previous, loadingMore: false, moreError: getErrorMessage(error) }));
    } finally {
      loadingMoreRef.current = false;
    }
  }, [accessToken, applianceId, state]);

  const refresh = useCallback(() => {
    generation.current += 1;
    const mine = generation.current;
    loadingMoreRef.current = false;
    void loadFirst('refresh', () => generation.current === mine);
  }, [loadFirst]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  // The header name is decoration: a failed lookup only hides it.
  const [appliance, setAppliance] = useState<Appliance | null>(null);
  useEffect(() => {
    if (!applianceId) return undefined;
    let active = true;
    getAppliance(accessToken, applianceId)
      .then((value) => active && setAppliance(value))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [accessToken, applianceId]);

  return { state, appliance, loadMore, refresh, retry };
}
