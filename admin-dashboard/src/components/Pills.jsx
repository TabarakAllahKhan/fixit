import { REASONS, STATUSES } from '../utils/format.js';
import { Icon } from './Icon.jsx';

export function StatusPill({ status, large }) {
  return (
    <span className={`st ${status}${large ? ' lg' : ''}`}>
      <i />
      {STATUSES[status]?.label ?? status}
    </span>
  );
}

export function ReasonChip({ reason, large }) {
  return (
    <span className={`rs ${reason}${large ? ' lg' : ''}`}>
      <Icon name={REASONS[reason]?.icon ?? 'note'} />
      {REASONS[reason]?.label ?? reason}
    </span>
  );
}
