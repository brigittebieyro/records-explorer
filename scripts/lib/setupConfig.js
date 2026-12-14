/**
 * Answer checks and config assembly for scripts/setup-application.js. The checks look at shape
 * only (a whole number, a YYYY-MM-DD date, a web address), the same things configSchema in
 * src/Data/RoutesAndSettings.ts checks; whether a value is right is up to the person entering it.
 */

/** configSchema order, so the written file reads in the same order as CONFIG_README.md. */
const CONFIG_KEY_ORDER = [
  'wsoId',
  'wsoOfficialName',
  'wsoRegions',
  'wsoStateNames',
  'recordTimeZone',
  'allTimeStartDate',
  'localMeetStartDate',
  'includeClubNameOnCertificate',
  'currentRecordsSheetId',
  'currentRecordsSheetName',
  'standardKey',
  'adaptiveAllRecordsSheetName',
  'adaptiveCategoryRecordsSheetNames',
  'adaptiveLiftersListSheetId',
  'adaptiveLiftersListSheetName',
  'adaptiveOptInFormUrl',
  'showAdaptiveRecordsInMenu',
  'localScheduleUrl',
  'localHomeUrl',
  'wsoInfoUSAWUrl',
  'maintainerEmail',
  'maintainerName',
  'wsoBoundary',
  'scriptsPassword',
];

const REQUIRED_KEYS = [
  'wsoId',
  'wsoOfficialName',
  'wsoRegions',
  'wsoStateNames',
  'includeClubNameOnCertificate',
  'currentRecordsSheetId',
  'currentRecordsSheetName',
  'standardKey',
  'wsoInfoUSAWUrl',
  'maintainerEmail',
  'maintainerName',
  'scriptsPassword',
];

// The same charset server/certificate/sheet.js accepts.
const SHEET_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

/** "66, 67" -> ["66", "67"]. Blank items are dropped. */
function parseList(input) {
  return String(input ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

// Each check returns an error message, or undefined when the answer has the right shape.
const checks = {
  required: (value) => (value === '' ? 'This one is required.' : undefined),
  year: (value) => (/^\d{4}$/.test(value) ? undefined : 'Please enter a four-digit year, like 1998.'),
  integer: (value) => (/^\d+$/.test(value) ? undefined : 'Please enter a whole number, like 21.'),
  list: (value) =>
    parseList(value).length > 0 ? undefined : 'Please enter at least one, separated by commas.',
  isoDate: (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Please use the form YYYY-MM-DD, like 1998-01-01.';
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
      ? undefined
      : 'That is not a real calendar date.';
  },
  webUrl: (value) =>
    /^https?:\/\/\S+$/.test(value) ? undefined : 'Please enter a web address starting with https://',
  optionalWebUrl: (value) => (value === '' ? undefined : checks.webUrl(value)),
  email: (value) =>
    /^[^\s@]+@[^\s@]+$/.test(value) ? undefined : 'Please enter an email address, like name@example.org.',
  sheetId: (value) =>
    SHEET_ID_PATTERN.test(value)
      ? undefined
      : 'Please enter only the id: the part of the spreadsheet link shown here, ' +
        'https://docs.google.com/spreadsheets/d/<THIS PART>/edit',
};

/** The local calendar date one year before `today`, as YYYY-MM-DD. Feb 29 rolls over to Mar 1. */
function isoDateOneYearAgo(today = new Date()) {
  const date = new Date(today.getFullYear() - 1, today.getMonth(), today.getDate());
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The adaptiveCategoryRecordsSheetNames keys, in configSchema order. */
const ADAPTIVE_CATEGORIES = ['physical', 'hearing', 'vision', 'cognitive'];

/**
 * adaptiveCategoryRecordsSheetNames from a tab name per category. Blank names are left out, and
 * with no names at all the result is undefined, so the config leaves the field out.
 */
function adaptiveCategoryTabsFrom(tabNames) {
  const entries = ADAPTIVE_CATEGORIES.map((category) => [
    category,
    String(tabNames[category] ?? '').trim(),
  ]).filter(([, name]) => name !== '');
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/**
 * The config settings that come from one src/Data/wsoDefaults.json entry. Region ids are written
 * as strings, as configSchema expects. wsoBoundary is included only when the entry has one.
 */
function wsoSettingsFrom(entry) {
  const settings = {
    wsoId: entry.id,
    wsoOfficialName: entry.wsoName,
    wsoRegions: entry.stateIds.map(String),
    wsoStateNames: [...entry.stateNames],
    recordTimeZone: entry.recordTimeZone,
    wsoInfoUSAWUrl: entry.wsoInfoUSAWUrl,
  };
  if (entry.wsoBoundary) settings.wsoBoundary = { ...entry.wsoBoundary };
  return settings;
}

/**
 * The config file's contents: the required fields, in schema order, plus
 * showAdaptiveRecordsInMenu when `trackAdaptiveRecords` is true.
 *
 * @param {object} required every key in REQUIRED_KEYS
 * @param {{ trackAdaptiveRecords?: boolean }} [options]
 */
function buildConfig(required, { trackAdaptiveRecords = false } = {}) {
  const missing = REQUIRED_KEYS.filter((key) => required[key] === undefined);
  if (missing.length > 0) throw new Error(`buildConfig is missing ${missing.join(', ')}`);

  const values = { ...required };
  if (trackAdaptiveRecords) values.showAdaptiveRecordsInMenu = true;
  return Object.fromEntries(
    CONFIG_KEY_ORDER.filter((key) => values[key] !== undefined).map((key) => [key, values[key]])
  );
}

module.exports = {
  REQUIRED_KEYS,
  parseList,
  checks,
  buildConfig,
  isoDateOneYearAgo,
  wsoSettingsFrom,
  ADAPTIVE_CATEGORIES,
  adaptiveCategoryTabsFrom,
};
