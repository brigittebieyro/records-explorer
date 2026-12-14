import { AgeGroup, WeightClass } from '../Utils/types';
import { ageGroups } from '../Data/ageGroups';
import { defaultWeightClasses } from '../Data/defaultWeightClasses';
import {
  defaultMensAgeGroups,
  defaultWomensAgeGroups,
  weightClasses1998,
  weightClasses2018,
  weightClasses2025,
} from '../Data/historicWeightClasses';
import {
  u11WeightClasses,
  u13WeightClasses,
  u15WeightClasses,
  u17WeightClasses,
} from '../Data/youthWeightClasses';
import { ineligibleAthletes, toRecordDate } from '../Data/RoutesAndSettings';
import { csvField } from '../Utils/Utils';
import { BestLifts, extractBestLifts, fetchAthleteLifts, fetchTopAthletes } from './analyzeRecords';

// ─── Weight class sets ────────────────────────────────────────────────────────

/**
 * The current classes in the historic sets' shape: each class carries the age groups it applies
 * to, and the set ends on today's record date, since it has no end of its own yet.
 */
const tagCurrentClasses = (
  weightClasses: WeightClass[],
  ageGroupsFor: (weightClass: WeightClass) => string[]
): WeightClass[] => {
  const end = toRecordDate();
  return weightClasses.map((weightClass) => ({
    ...weightClass,
    end: weightClass.end ?? end,
    ageGroups: ageGroupsFor(weightClass),
  }));
};

export const weightClasses2026: WeightClass[] = [
  ...tagCurrentClasses(defaultWeightClasses, (weightClass) =>
    weightClass.gender === 'female' ? defaultWomensAgeGroups : defaultMensAgeGroups
  ),
  ...tagCurrentClasses(u11WeightClasses, () => ['U11']),
  ...tagCurrentClasses(u13WeightClasses, () => ['U13']),
  ...tagCurrentClasses(u15WeightClasses, () => ['U15']),
  ...tagCurrentClasses(u17WeightClasses, () => ['U17']),
];

/** The historic weight class sets the operator can choose from, keyed by the year each began. */
export const historicWeightClassSets: Record<string, WeightClass[]> = {
  '1998': weightClasses1998,
  '2018': weightClasses2018,
  '2025': weightClasses2025,
  '2026': weightClasses2026,
};

export const historicRecordsFileName = (year: string): string => `historic-records-${year}.csv`;

// ─── Helpers ─────────────────────────────────────────────────────────────────

type LiftType = keyof BestLifts;

const liftTypes: LiftType[] = ['snatch', 'clean & jerk', 'total'];

const liftOrder: Record<LiftType, number> = { snatch: 0, 'clean & jerk': 1, total: 2 };

const liftLabel: Record<LiftType, string> = {
  snatch: 'Snatch',
  'clean & jerk': 'Clean & Jerk',
  total: 'Total',
};

/**
 * The historic sets name masters groups with a gender prefix ('W35', 'M35'); ageGroups.ts names
 * them by starting age alone ('35'). Every other id (OPEN, JR, U13) is the same in both.
 */
const normalizeAgeGroupId = (id: string): string => (/^[WM]\d+$/.test(id) ? id.slice(1) : id);

interface Combination {
  weightClass: WeightClass;
  ageGroup: AgeGroup;
  /** The id as the historic set spells it, which is how the CSV writes it. */
  rawAgeGroupId: string;
}

/**
 * Every age group / weight class pairing in the set. Age group ids not found in ageGroups.ts and
 * classes without both a start and an end date are left out, since neither can be queried.
 */
export function buildCombinations(weightClasses: WeightClass[]): Combination[] {
  const ageGroupsById = new Map(ageGroups.map((ageGroup) => [ageGroup.id, ageGroup]));
  const combinations: Combination[] = [];
  for (const weightClass of weightClasses) {
    if (!weightClass.start || !weightClass.end) continue;
    for (const rawAgeGroupId of weightClass.ageGroups ?? []) {
      const ageGroup = ageGroupsById.get(normalizeAgeGroupId(rawAgeGroupId));
      if (!ageGroup) continue;
      combinations.push({ weightClass, ageGroup, rawAgeGroupId });
    }
  }
  return combinations;
}

export interface HistoricRecordRow {
  ageGroupId: string;
  gender: 'F' | 'M';
  ageMin: string;
  ageMax: string;
  bodyWeightMin: number;
  bodyWeightMax: string;
  liftType: LiftType;
  /** Blank fields mean nobody in the WSO lifted in this combination during the set's dates. */
  weight: number | '';
  athlete: string;
  date: string;
  event: string;
  clubName: string;
  weightClassName: string;
  startDate: string;
  endDate: string;
}

const emptyRow = (
  { weightClass, ageGroup, rawAgeGroupId }: Combination,
  liftType: LiftType
): HistoricRecordRow => ({
  ageGroupId: rawAgeGroupId,
  gender: weightClass.gender === 'female' ? 'F' : 'M',
  ageMin: ageGroup.minimum_lifter_age,
  ageMax: ageGroup.maximum_lifter_age,
  bodyWeightMin: Math.round(parseFloat(weightClass.minBodyweight)),
  bodyWeightMax: weightClass.maxBodyweight,
  liftType,
  weight: '',
  athlete: '',
  date: '',
  event: '',
  clubName: '',
  weightClassName: weightClass.name,
  startDate: weightClass.start,
  endDate: weightClass.end ?? '',
});

// ─── CSV ──────────────────────────────────────────────────────────────────────

/**
 * One row per age group, weight class and lift. Rows are sorted OPEN first, then by the age
 * group's upper age, then women before men, then by bodyweight, then snatch, clean & jerk, total.
 */
export function generateCsv(rows: HistoricRecordRow[]): string {
  const ageKey = (row: HistoricRecordRow) =>
    row.ageGroupId === 'OPEN' ? -1 : parseInt(row.ageMax);

  const sorted = [...rows].sort((rowA, rowB) => {
    const ageDiff = ageKey(rowA) - ageKey(rowB);
    if (ageDiff !== 0) return ageDiff;
    if (rowA.gender !== rowB.gender) return rowA.gender < rowB.gender ? -1 : 1;
    const bodyWeightDiff = parseFloat(rowA.bodyWeightMax) - parseFloat(rowB.bodyWeightMax);
    if (bodyWeightDiff !== 0) return bodyWeightDiff;
    return liftOrder[rowA.liftType] - liftOrder[rowB.liftType];
  });

  const table = [
    [
      'startDate',
      'endDate',
      'ageGroup',
      'gender',
      'ageMin',
      'ageMax',
      'bodyWeightMin',
      'bodyWeightMax',
      'lift',
      'record',
      'name',
      'date',
      'place',
      'clubName',
      'Weight Class',
    ],
    ...sorted.map((row) => [
      row.startDate,
      row.endDate,
      row.ageGroupId,
      row.gender,
      row.ageMin,
      row.ageMax,
      row.bodyWeightMin,
      parseFloat(row.bodyWeightMax) >= 999 ? `>${row.bodyWeightMin}` : row.bodyWeightMax,
      liftLabel[row.liftType],
      row.weight,
      row.athlete,
      row.date,
      row.event,
      row.clubName,
      row.weightClassName,
    ]),
  ];

  return table.map((row) => row.map(csvField).join(',')).join('\n') + '\n';
}

// ─── Exported entry point ─────────────────────────────────────────────────────

const ineligibleSet = new Set(ineligibleAthletes);

/**
 * The best snatch, clean & jerk and total in the WSO for every age group / weight class in
 * `weightClasses`, each searched only within its own class's start and end dates. Nothing is
 * compared against current records.
 *
 * A combination with no lifts, including one whose requests failed, gets blank rows rather than
 * stopping the run.
 */
export async function runHistoricRecords(
  weightClasses: WeightClass[],
  onProgress?: (completed: number, total: number) => void
): Promise<string> {
  const combinations = buildCombinations(weightClasses);
  const rows: HistoricRecordRow[] = [];

  for (const [index, combination] of combinations.entries()) {
    const { weightClass, ageGroup } = combination;
    const startDate = weightClass.start;
    const endDate = weightClass.end ?? '';
    const best: Record<LiftType, HistoricRecordRow> = {
      snatch: emptyRow(combination, 'snatch'),
      'clean & jerk': emptyRow(combination, 'clean & jerk'),
      total: emptyRow(combination, 'total'),
    };

    const athletes = await fetchTopAthletes(weightClass, ageGroup, startDate, endDate);
    for (const athlete of athletes) {
      if (!athlete.action || athlete.action.length === 0) continue;
      if (ineligibleSet.has(athlete.name)) continue;
      if (athlete.total > 550) continue;

      const actionUrl = athlete.action[0].url ?? '';
      const lifterId = actionUrl.split(
        'https://usaweightlifting.sport80.com/public/rankings/member/'
      )[1];
      if (!lifterId) continue;

      const lifts = await fetchAthleteLifts(lifterId, startDate, endDate);
      if (lifts.length === 0) continue;

      const bestLifts = extractBestLifts(lifts, weightClass, ageGroup, athlete);
      for (const liftType of liftTypes) {
        const lift = bestLifts[liftType];
        if (!lift) continue;
        const current = best[liftType];
        const isBetter =
          current.weight === '' ||
          lift.weight > current.weight ||
          (lift.weight === current.weight && lift.date < current.date);
        if (isBetter) {
          best[liftType] = {
            ...current,
            weight: lift.weight,
            athlete: athlete.name || 'Unknown',
            date: lift.date || '',
            event: lift.event || '',
            clubName: lift.club,
          };
        }
      }
    }

    rows.push(...liftTypes.map((liftType) => best[liftType]));
    onProgress?.(index + 1, combinations.length);
  }

  return generateCsv(rows);
}
