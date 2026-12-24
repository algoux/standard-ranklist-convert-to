# standard-ranklist-convert-to

Convert from standard ranklist to other ranklist.

## Usage

The converters accept SRK 0.3.x and 0.4.x data. TypeScript consumers need the 0.4.x type definitions.

```shell
npm i -D @algoux/standard-ranklist@^0.4.0
npm i -S @algoux/standard-ranklist-convert-to
```

## Converters

- [x] `GeneralExcelConverter`: Convert to general excel file.
- [x] `VJudgeReplayConverter`: Convert to VJudge replay xlsx. It's useful to create a replay contest on [Virtual Judge](https://vjudge.net).
- [x] `CodeforcesGymGhostDATConverter`: Convert to Codeforces Gym Ghost file.

General Excel keeps fractional seconds in groups of three, six or nine digits. VJudge and Gym use whole seconds.
For ICPC rank columns, the default tie breakers in 0.3.x are score and total penalty. SRK 0.4.x also compares
the last effective acceptance unless `sortCriteria` overrides the default. Ranking precision does not round displayed times.

## How to use

Import the specified converter and call `convert`:

```typescript
import { GeneralExcelConverter } from '@algoux/standard-ranklist-convert-to';

const ranklist = ...; // your srk object

const converter = new GeneralExcelConverter();
const result = converter.convert(ranklist);
```

For more details, see the declaration of the converter (refer to `index.d.ts`).
