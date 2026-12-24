import { getNoPenaltyResults, isAccepted } from '../status';
import * as srk from '@algoux/standard-ranklist';
import {
  resolveText,
  formatTimeDuration,
  numberToAlphabet,
  getSortedCalculatedRawSolutions,
} from '@algoux/standard-ranklist-utils';
import { SrkConverter, SrkCodeforcesGymGhostDATConverter, CodeforcesGymGhostDATFileInfo } from '../types';

/** Filter before sorting so same-timestamp submissions after a solve cannot become penalties. */
function ghostStatus(status: srk.RankProblemStatus, noPenalty: ReadonlySet<string | null>): srk.RankProblemStatus {
  if (!status.solutions?.length) return status;
  const solutions: srk.Solution[] = [];
  const confirmed = status.result;
  const solved = isAccepted(confirmed);
  for (const solution of status.solutions) {
    const { result, time } = solution;
    if (!result) continue;
    if (isAccepted(result)) {
      if (solved) {
        solutions.push(solution);
        return { ...status, solutions };
      }
      break;
    }
    if (result === '?' && !solved) continue;
    // DAT supports CE. A penalty-bearing CE has to be encoded as a generic rejection.
    if (!noPenalty.has(result)) solutions.push({ result: 'RJ', time });
    else if (result === 'CE') solutions.push(solution);
  }
  if (solved && status.time) {
    solutions.push({ result: confirmed, time: status.time });
  }
  return { ...status, solutions };
}

export class CodeforcesGymGhostDATConverter implements SrkConverter, SrkCodeforcesGymGhostDATConverter {
  public convert(ranklist: srk.Ranklist): CodeforcesGymGhostDATFileInfo {
    return {
      type: 'string',
      content: this.convertToGymGhostLines(ranklist).join('\n'),
      encoding: 'utf8',
      ext: 'dat',
    };
  }

  private convertToGymGhostLines(ranklist: srk.Ranklist): string[] {
    const lns: string[] = [];
    this.appendLine(lns, 'contest', JSON.stringify(resolveText(ranklist.contest.title)));
    this.appendLine(
      lns,
      'contlen',
      formatTimeDuration(ranklist.contest.duration, 'min', (v) => Math.floor(v)),
    );
    this.appendLine(lns, 'problems', ranklist.problems.length);
    this.appendLine(lns, 'teams', ranklist.rows.length);
    const noPenalty = getNoPenaltyResults(ranklist.sorter);
    const solutions = getSortedCalculatedRawSolutions(
      ranklist.rows.map((row) => ({
        ...row,
        statuses: row.statuses.map((status) => ghostStatus(status, noPenalty)),
      })),
    );
    this.appendLine(lns, 'submissions', solutions.length);
    const configuredPenalty = ranklist.sorter?.algorithm === 'ICPC' ? ranklist.sorter.config?.penalty : undefined;
    const penalty = formatTimeDuration(configuredPenalty ?? [20, 'min'], 'min', Math.floor);
    ranklist.problems.forEach((p, index) => {
      const alias = p.alias || numberToAlphabet(index);
      this.appendLine(lns, 'p', alias, alias, penalty, 0);
    });
    const tempUserIdMap = new Map<string, number>();
    ranklist.rows.forEach((r, index) => {
      tempUserIdMap.set(r.user.id, index + 1);
      let name = resolveText(r.user.name);
      if (r.user.organization) {
        name += ` (${resolveText(r.user.organization)})`;
      }
      if (r.user.official === false) {
        name = '*' + name;
      }
      this.appendLine(lns, 't', index + 1, 0, 1, name);
    });
    const userSolutionStatusesMap = new Map<string, number>();
    solutions.forEach((s) => {
      const [userId, problemIndex, result, time] = s;
      const tempUserId = tempUserIdMap.get(userId)!;
      const problemAlias = ranklist.problems[problemIndex].alias || numberToAlphabet(problemIndex);
      const solutionStatusesKey = `${tempUserId}_${problemIndex}`;
      if (!userSolutionStatusesMap.has(solutionStatusesKey)) {
        userSolutionStatusesMap.set(solutionStatusesKey, 0);
      }
      const solutionStatusesCount = userSolutionStatusesMap.get(solutionStatusesKey)!;
      const timeSec = formatTimeDuration(time, 's', (v) => Math.floor(v));
      const resultStr = isAccepted(result) ? 'OK' : result;
      this.appendLine(lns, 's', tempUserId, problemAlias, solutionStatusesCount + 1, timeSec, resultStr);
      userSolutionStatusesMap.set(solutionStatusesKey, solutionStatusesCount + 1);
    });

    return lns;
  }

  private appendLine(lns: string[], type: string, ...items: (number | string)[]): void {
    lns.push(`@${type} ${items.join(',')}`);
  }
}
