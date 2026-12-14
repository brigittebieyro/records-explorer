import {
  buildCombinations,
  generateCsv,
  historicRecordsFileName,
  historicWeightClassSets,
  HistoricRecordRow,
  runHistoricRecords,
} from './historicRecords';
import { rateLimitedFetch } from '../Utils/Utils';
import { WeightClass } from '../Utils/types';

/**
 * rateLimitedFetch is mocked rather than global.fetch: the real one paces every request 100ms
 * apart. Everything else in Utils stays real.
 */
jest.mock('../Utils/Utils', () => ({
  ...jest.requireActual('../Utils/Utils'),
  rateLimitedFetch: jest.fn(),
}));

jest.mock('../Data/RoutesAndSettings', () => ({
  ...jest.requireActual('../Data/RoutesAndSettings'),
  ineligibleAthletes: ['Ineligible Lifter'],
}));

const fetchMock = rateLimitedFetch as jest.Mock;

const memberUrl = (id: string) =>
  `https://usaweightlifting.sport80.com/public/rankings/member/${id}`;

const women48: WeightClass = {
  id: 'W48',
  name: "Women's 48kg",
  ageGroups: ['OPEN', 'W35'],
  sport80Id: 11,
  minBodyweight: '0',
  maxBodyweight: '48',
  gender: 'female',
  start: '2018-01-01',
  end: '2019-12-31',
};

const menTop: WeightClass = {
  id: 'M109+',
  name: "Men's +109kg",
  ageGroups: ['OPEN'],
  sport80Id: 22,
  minBodyweight: '109.01',
  maxBodyweight: '999',
  gender: 'male',
  start: '2020-01-01',
  end: '2020-12-31',
};

const ok = (data: unknown) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  json: async () => ({ data }),
});

const rankingAthlete = (name: string, memberId: string, total = 150) => ({
  name,
  total,
  lifter_age: '30',
  lift_date: '2019-06-01',
  action: [{ url: memberUrl(memberId) }],
});

const meet = (overrides: Record<string, unknown>) => ({
  date: '2019-06-01',
  meet: 'Spring Open',
  club: 'Barbell Club',
  'body_weight_(kg)': 47,
  best_snatch: 60,
  'best_c&j': 80,
  total: 140,
  ...overrides,
});

/**
 * Answers rankings requests with `rankings` (by sport80 weight class id) and athlete requests with
 * `histories` (by member id). Anything unlisted comes back empty.
 */
const routeFetch = (rankings: Record<number, unknown[]>, histories: Record<string, unknown[]>) => {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.includes('/rankings/table/data')) {
      const body = JSON.parse(String(init?.body));
      return ok(rankings[body.filters.weight_class] ?? []);
    }
    const memberId = url.match(/athletes\/([^/]+)\//)?.[1] ?? '';
    return ok(histories[memberId] ?? []);
  });
};

const csvLines = (csv: string) => csv.trim().split('\n');

const row = (overrides: Partial<HistoricRecordRow> = {}): HistoricRecordRow => ({
  ageGroupId: 'OPEN',
  gender: 'F',
  ageMin: '0',
  ageMax: '1000',
  bodyWeightMin: 0,
  bodyWeightMax: '48',
  liftType: 'snatch',
  weight: 60,
  athlete: 'Jane Smith',
  date: '2019-06-01',
  event: 'Spring Open',
  clubName: 'Barbell Club',
  weightClassName: "Women's 48kg",
  startDate: '2018-01-01',
  endDate: '2019-12-31',
  ...overrides,
});

describe('historicRecords', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('offers each historic set by year and names the file after it', () => {
    expect(Object.keys(historicWeightClassSets)).toEqual(['1998', '2018', '2025', '2026']);
    expect(historicRecordsFileName('2018')).toBe('historic-records-2018.csv');
  });

  describe('buildCombinations', () => {
    test('maps W35/M35 onto the ageGroups ids and keeps the set spelling', () => {
      const combinations = buildCombinations([women48]);
      expect(combinations.map((combination) => combination.rawAgeGroupId)).toEqual(['OPEN', 'W35']);
      expect(combinations[1].ageGroup.id).toBe('35');
    });

    test('skips unknown age groups and classes without both dates', () => {
      const combinations = buildCombinations([
        { ...women48, ageGroups: ['OPEN', 'NOPE'] },
        { ...menTop, end: undefined },
      ]);
      expect(combinations).toHaveLength(1);
      expect(combinations[0].rawAgeGroupId).toBe('OPEN');
    });

    test('every class in the shipped sets resolves its age groups', () => {
      for (const weightClasses of Object.values(historicWeightClassSets)) {
        const expected = weightClasses.reduce(
          (sum, weightClass) => sum + (weightClass.ageGroups?.length ?? 0),
          0
        );
        expect(buildCombinations(weightClasses)).toHaveLength(expected);
      }
    });
  });

  describe('generateCsv', () => {
    test('writes the dates first and the readable class name last', () => {
      const [header, first] = csvLines(generateCsv([row()]));
      expect(header).toBe(
        'startDate,endDate,ageGroup,gender,ageMin,ageMax,bodyWeightMin,bodyWeightMax,lift,record,name,date,place,clubName,Weight Class'
      );
      expect(first).toBe(
        "2018-01-01,2019-12-31,OPEN,F,0,1000,0,48,Snatch,60,Jane Smith,2019-06-01,Spring Open,Barbell Club,Women's 48kg"
      );
    });

    test('writes the top class as >min', () => {
      const [, first] = csvLines(
        generateCsv([row({ gender: 'M', bodyWeightMin: 109, bodyWeightMax: '999' })])
      );
      expect(first.split(',')[7]).toBe('>109');
    });

    test('sorts OPEN first, then age, then women before men, then bodyweight, then lift', () => {
      const lines = csvLines(
        generateCsv([
          row({ ageGroupId: 'W35', ageMin: '35', ageMax: '39' }),
          row({ gender: 'M', bodyWeightMax: '55' }),
          row({ liftType: 'total' }),
          row({ bodyWeightMax: '53' }),
          row({ liftType: 'clean & jerk' }),
          row(),
        ])
      ).slice(1);
      expect(lines.map((line) => line.split(',').slice(2, 9).join('|'))).toEqual([
        'OPEN|F|0|1000|0|48|Snatch',
        'OPEN|F|0|1000|0|48|Clean & Jerk',
        'OPEN|F|0|1000|0|48|Total',
        'OPEN|F|0|1000|0|53|Snatch',
        'OPEN|M|0|1000|0|55|Snatch',
        'W35|F|35|39|0|48|Snatch',
      ]);
    });
  });

  describe('runHistoricRecords', () => {
    test('queries each class within its own dates', async () => {
      routeFetch({}, {});
      await runHistoricRecords([women48, menTop]);

      const rankingBodies = fetchMock.mock.calls
        .filter(([url]) => String(url).includes('/rankings/table/data'))
        .map(([, init]) => JSON.parse(init.body).filters);
      expect(rankingBodies).toEqual([
        expect.objectContaining({
          weight_class: 11,
          date_range_start: '2018-01-01',
          date_range_end: '2019-12-31',
        }),
        expect.objectContaining({
          weight_class: 11,
          date_range_start: '2018-01-01',
          date_range_end: '2019-12-31',
        }),
        expect.objectContaining({
          weight_class: 22,
          date_range_start: '2020-01-01',
          date_range_end: '2020-12-31',
        }),
      ]);
    });

    test('keeps the best lift per combination, the earlier date winning a tie', async () => {
      routeFetch(
        { 11: [rankingAthlete('Jane Smith', '1'), rankingAthlete('Ann Lee', '2')] },
        {
          '1': [meet({ best_snatch: 60, 'best_c&j': 80, total: 140, date: '2019-06-01' })],
          '2': [
            meet({
              best_snatch: 65,
              'best_c&j': 80,
              total: 145,
              date: '2019-03-01',
              meet: 'Winter Open',
            }),
          ],
        }
      );
      const csv = await runHistoricRecords([{ ...women48, ageGroups: ['OPEN'] }]);
      const lines = csvLines(csv).slice(1);

      expect(lines).toEqual([
        "2018-01-01,2019-12-31,OPEN,F,0,1000,0,48,Snatch,65,Ann Lee,2019-03-01,Winter Open,Barbell Club,Women's 48kg",
        "2018-01-01,2019-12-31,OPEN,F,0,1000,0,48,Clean & Jerk,80,Ann Lee,2019-03-01,Winter Open,Barbell Club,Women's 48kg",
        "2018-01-01,2019-12-31,OPEN,F,0,1000,0,48,Total,145,Ann Lee,2019-03-01,Winter Open,Barbell Club,Women's 48kg",
      ]);
    });

    test('ignores lifts outside the class dates', async () => {
      routeFetch(
        { 11: [rankingAthlete('Jane Smith', '1')] },
        { '1': [meet({ date: '2021-01-01', best_snatch: 99 })] }
      );
      const lines = csvLines(await runHistoricRecords([{ ...women48, ageGroups: ['OPEN'] }]));
      expect(lines[1].split(',')[9]).toBe('');
    });

    test('skips ineligible athletes', async () => {
      routeFetch(
        { 11: [rankingAthlete('Ineligible Lifter', '9')] },
        { '9': [meet({ best_snatch: 99 })] }
      );
      const csv = await runHistoricRecords([{ ...women48, ageGroups: ['OPEN'] }]);
      expect(csv).not.toContain('Ineligible Lifter');
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/athletes/9/'))).toBe(
        false
      );
    });

    test('a combination nobody lifted in gets blank rows for every lift', async () => {
      routeFetch({}, {});
      const lines = csvLines(await runHistoricRecords([menTop])).slice(1);
      expect(lines).toEqual([
        "2020-01-01,2020-12-31,OPEN,M,0,1000,109,>109,Snatch,,,,,,Men's +109kg",
        "2020-01-01,2020-12-31,OPEN,M,0,1000,109,>109,Clean & Jerk,,,,,,Men's +109kg",
        "2020-01-01,2020-12-31,OPEN,M,0,1000,109,>109,Total,,,,,,Men's +109kg",
      ]);
    });

    test('failed requests leave blank rows and the run still finishes', async () => {
      fetchMock.mockRejectedValue(new Error('proxy down'));
      const progress = jest.fn();

      const csv = await runHistoricRecords([women48, menTop], progress);

      // Two combinations for W48 (OPEN, W35) and one for the top class, three lifts each.
      expect(csvLines(csv)).toHaveLength(1 + 9);
      expect(progress).toHaveBeenLastCalledWith(3, 3);
    });

    test('a set with nothing to query still returns a header', async () => {
      await expect(runHistoricRecords([])).resolves.toMatch(/^startDate,endDate,/);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
