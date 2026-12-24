import type { RankProblemStatus, Sorter, TimeDuration } from '@algoux/standard-ranklist';

/** Other sorter configurations have no ICPC penalty semantics. */
export function getNoPenaltyResults(sorter: Sorter | undefined): ReadonlySet<string | null> {
  if (sorter?.algorithm !== 'ICPC') return new Set(['?']);
  return new Set(sorter.config?.noPenaltyResults ?? ['FB', 'AC', '?', 'NOUT', 'CE', 'UKE', null]);
}

export function isAccepted(result: string | null): result is 'AC' | 'FB' {
  return result === 'AC' || result === 'FB';
}

/** Keep declared summaries. When fields are absent, use the history up to the first confirmed solve. */
export function getExportSummary(status: RankProblemStatus, noPenalty: ReadonlySet<string | null>) {
  const { result, time, tries } = status;
  const solved = isAccepted(result);
  if (!result || (typeof tries === 'number' && (!solved || time))) return { result, time, tries };

  let attempts = 0;
  let acceptedTime: TimeDuration | undefined;
  for (const solution of status.solutions ?? []) {
    if (isAccepted(solution.result)) {
      if (solved) acceptedTime = solution.time;
      break;
    }
    if (!noPenalty.has(solution.result) || (!solved && solution.result === '?')) attempts++;
  }
  if (solved) attempts++;
  const inferredTries = solved || status.solutions?.length ? attempts : undefined;
  return { result, time: time ?? acceptedTime, tries: tries ?? inferredTries };
}
