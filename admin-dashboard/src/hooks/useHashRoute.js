import { useSyncExternalStore } from 'react';

const DETAIL_HASH = /^#\/reports\/([0-9a-f-]{36})$/i;

const subscribe = (onChange) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

const reportId = () => DETAIL_HASH.exec(location.hash)?.[1] ?? null;

// The open report's id, or null on the list.
export const useReportId = () => useSyncExternalStore(subscribe, reportId);
