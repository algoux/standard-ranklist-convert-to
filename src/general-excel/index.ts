import { getExportSummary, getNoPenaltyResults, isAccepted } from '../status';
import { formatCellTime } from '../time';
import * as srk from '@algoux/standard-ranklist';
import {
  resolveText,
  numberToAlphabet,
  convertToStaticRanklist,
  resolveUserMarkers,
} from '@algoux/standard-ranklist-utils';
import * as XLSX from 'xlsx';
import { SrkConverter, SrkExcelConverter } from '../types';

export class GeneralExcelConverter implements SrkConverter, SrkExcelConverter {
  public convert(ranklist: srk.Ranklist): XLSX.WorkBook {
    const workbook = XLSX.utils.book_new();
    const aoa = this.convertToAoa(ranklist);
    const mainWorksheet = XLSX.utils.aoa_to_sheet(aoa);
    mainWorksheet['!cols'] = [
      ...ranklist.series.map((s) => ({ wch: 10 })),
      { wch: 10 }, // Markers
      { wch: 10 }, // Official
      { wch: 25 }, // Organization
      { wch: 40 }, // Name
      { wch: 25 }, // Team Members
      { wch: 10 }, // Score
      { wch: 10 }, // Time
      ...ranklist.problems.map((p) => ({ wch: 15 })),
    ];
    XLSX.utils.book_append_sheet(workbook, mainWorksheet, 'Main');

    const aoaHeader = aoa[0];
    const aoaBody = aoa.slice(1);
    // sub worksheet: official
    const officialWorksheet = XLSX.utils.aoa_to_sheet([
      aoaHeader,
      ...aoaBody.filter((_, index) => ranklist.rows[index].user.official !== false),
    ]);
    officialWorksheet['!cols'] = mainWorksheet['!cols'];
    XLSX.utils.book_append_sheet(workbook, officialWorksheet, 'Official');
    // sub worksheet: unofficial
    const unofficialWorksheet = XLSX.utils.aoa_to_sheet([
      aoaHeader,
      ...aoaBody.filter((_, index) => ranklist.rows[index].user.official === false),
    ]);
    unofficialWorksheet['!cols'] = mainWorksheet['!cols'];
    XLSX.utils.book_append_sheet(workbook, unofficialWorksheet, 'Unofficial');
    // sub worksheets: by marker
    const markers = (ranklist.markers || []).filter((m) =>
      ranklist.rows.some((r) => resolveUserMarkers(r.user, ranklist.markers).find((um) => um.id === m.id)),
    );
    for (const marker of markers) {
      const markerLabel = resolveText(marker.label || '--');
      const worksheet = XLSX.utils.aoa_to_sheet([
        aoaHeader,
        ...aoaBody.filter((_, index) =>
          resolveUserMarkers(ranklist.rows[index].user, ranklist.markers).find((um) => um.id === marker.id),
        ),
      ]);
      worksheet['!cols'] = mainWorksheet['!cols'];
      XLSX.utils.book_append_sheet(workbook, worksheet, markerLabel);
    }
    return workbook;
  }

  public convertAndWrite(ranklist: srk.Ranklist, filename: string): any {
    return XLSX.writeFile(this.convert(ranklist), filename, { compression: true });
  }

  private convertToAoa(originalRanklist: srk.Ranklist): string[][] {
    const ranklist = convertToStaticRanklist(originalRanklist);
    const noPenalty = getNoPenaltyResults(ranklist.sorter);
    const aoa: string[][] = [];
    aoa.push([
      ...ranklist.series.map((s) => s.title!),
      'Markers',
      'Official',
      'Organization',
      'Name',
      'Team Members',
      'Score',
      'Time',
      ...ranklist.problems.map((p, index) => {
        let str = `${p.alias || numberToAlphabet(index)}`;
        if (p.statistics) {
          str += ` (${p.statistics.accepted}/${p.statistics.submitted})`;
        }
        return str;
      }),
    ]);
    for (const row of ranklist.rows) {
      const arr: string[] = [];
      const { rankValues, user, score, statuses } = row;
      rankValues.forEach((v, index) => {
        if (v.rank === null) {
          arr.push(user.official === false ? '*' : '');
        } else if (typeof v.segmentIndex === 'number') {
          arr.push(`${v.rank} (${ranklist.series[index].segments?.[v.segmentIndex]?.title || '--'})`);
        } else {
          arr.push(`${v.rank}`);
        }
      });
      const userMarkers = resolveUserMarkers(user, ranklist.markers);
      arr.push(userMarkers.map((um) => resolveText(um.label)).join(', '));
      arr.push(user.official === false ? '*' : '');
      arr.push(resolveText(user.organization));
      arr.push(resolveText(user.name));
      arr.push(resolveText((user.teamMembers || []).map((tm) => resolveText(tm.name)).join(', ')));
      arr.push(`${score.value || 0}`);
      arr.push(formatCellTime(score.time ?? [0, 's']));
      for (const status of statuses) {
        const { result, time, tries } = getExportSummary(status, noPenalty);
        if (!result) {
          arr.push('');
          continue;
        }
        if (isAccepted(result)) {
          arr.push(`${result}/${tries ?? '--'}/${formatCellTime(time)}`);
          continue;
        }
        arr.push(`${result}/${tries ?? '--'}`);
      }
      aoa.push(arr);
    }
    return aoa;
  }
}
