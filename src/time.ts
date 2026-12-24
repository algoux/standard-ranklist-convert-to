import type { TimeDuration } from '@algoux/standard-ranklist';
import { formatTimeDuration, secToTimeStr } from '@algoux/standard-ranklist-utils';

/** Excel keeps the original precision. VJudge replay cells require whole seconds. */
export function formatCellTime(time: TimeDuration | undefined, wholeSeconds = false): string {
  if (!time) return '--';
  const ns = formatTimeDuration(time, 'ns');
  const seconds = Math.floor(Math.abs(ns) / 1e9);
  const fraction = wholeSeconds
    ? ''
    : String(Math.trunc(Math.abs(ns) % 1e9))
        .padStart(9, '0')
        .replace(/(?:000)+$/, '');
  const sign = ns < 0 && (seconds || fraction) ? '-' : '';
  return sign + secToTimeStr(seconds) + (fraction ? '.' + fraction : '');
}
