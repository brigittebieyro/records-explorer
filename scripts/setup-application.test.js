const test = require('node:test');
const assert = require('node:assert/strict');

const {
  REQUIRED_KEYS,
  buildConfig,
  checks,
  isoDateOneYearAgo,
  parseList,
  wsoSettingsFrom,
  adaptiveCategoryTabsFrom,
} = require('./lib/setupConfig');
const wsoDefaults = require('../src/Data/wsoDefaults.json');
const { hashPassword } = require('./lib/password');

test('answer checks look at shape only', () => {
  assert.equal(checks.sheetId('1ZAs27jQCPYTVgLuQ-feBHSO-BgGjGCewUs0djG23pXQ'), undefined);
  assert.ok(checks.sheetId('https://docs.google.com/spreadsheets/d/abc/edit'));
  assert.ok(checks.sheetId(''));
  assert.equal(checks.year('1998'), undefined);
  assert.ok(checks.year('98'));
  assert.ok(checks.year(''));
  assert.equal(checks.integer('21'), undefined);
  assert.ok(checks.integer('21.5'));
  assert.equal(checks.isoDate('1998-01-01'), undefined);
  assert.ok(checks.isoDate('1998-02-30'));
  assert.ok(checks.isoDate('01/01/1998'));
  assert.equal(checks.webUrl('https://example.org'), undefined);
  assert.ok(checks.webUrl('example.org'));
  assert.equal(checks.optionalWebUrl(''), undefined);
  assert.equal(checks.email('a@b.org'), undefined);
  assert.ok(checks.email('a.b.org'));
  assert.ok(checks.list(' , '));
  assert.deepEqual(parseList('66, 67,,'), ['66', '67']);
});

const required = {
  wsoId: 1,
  wsoOfficialName: 'Test WSO',
  wsoRegions: ['1'],
  wsoStateNames: ['Somewhere'],
  includeClubNameOnCertificate: false,
  currentRecordsSheetId: 'abc',
  currentRecordsSheetName: 'Records',
  standardKey: 'STANDARD',
  wsoInfoUSAWUrl: 'https://example.org',
  maintainerEmail: 'a@b.org',
  maintainerName: 'A',
  scriptsPassword: hashPassword('pw', 'Test WSO'),
};

test('without adaptive records the config holds only the required settings, in schema order', () => {
  const config = buildConfig(required);
  assert.deepEqual(Object.keys(config), REQUIRED_KEYS);
});

test('tracking adaptive records adds only showAdaptiveRecordsInMenu, in schema order', () => {
  const config = buildConfig(required, { trackAdaptiveRecords: true });
  assert.equal(config.showAdaptiveRecordsInMenu, true);
  assert.equal(Object.keys(config).filter((key) => key.startsWith('adaptive')).length, 0);
  const keys = Object.keys(config);
  assert.ok(keys.indexOf('standardKey') < keys.indexOf('showAdaptiveRecordsInMenu'));
  assert.ok(keys.indexOf('showAdaptiveRecordsInMenu') < keys.indexOf('wsoInfoUSAWUrl'));
});

test('localMeetStartDate, when given, is written in schema order after the identity settings', () => {
  const config = buildConfig({ ...required, localMeetStartDate: '2025-11-22' });
  assert.equal(config.localMeetStartDate, '2025-11-22');
  const keys = Object.keys(config);
  assert.ok(keys.indexOf('wsoStateNames') < keys.indexOf('localMeetStartDate'));
  assert.ok(keys.indexOf('localMeetStartDate') < keys.indexOf('includeClubNameOnCertificate'));
});

test('isoDateOneYearAgo is the same calendar day one year back', () => {
  assert.equal(isoDateOneYearAgo(new Date(2026, 10, 22)), '2025-11-22');
  assert.equal(isoDateOneYearAgo(new Date(2026, 0, 5)), '2025-01-05');
  assert.equal(isoDateOneYearAgo(new Date(2028, 1, 29)), '2027-03-01');
});

test('buildConfig refuses a config missing a required setting', () => {
  const { maintainerName, ...rest } = required;
  assert.throws(() => buildConfig(rest), /maintainerName/);
});

test('the password hash is sha256 hex of password---display name', () => {
  // Same hash as update-password and src/Utils/Utils.ts: sha256 of `${password}---${display name}`.
  assert.equal(
    hashPassword('x', 'California North Central'),
    '7ae0c121a72922df8d5134e8b81378e68c9df904ba226d21efb47bb368dad7de'
  );
});

test('every wsoDefaults entry has a name, id, matching state lists, a time zone, and a USAW page', () => {
  for (const wso of wsoDefaults) {
    assert.ok(wso.wsoName, JSON.stringify(wso));
    assert.ok(Number.isInteger(wso.id), wso.wsoName);
    assert.ok(wso.stateNames.length > 0, wso.wsoName);
    assert.equal(wso.stateIds.length, wso.stateNames.length, wso.wsoName);
    assert.ok(wso.stateIds.every(Number.isInteger), wso.wsoName);
    assert.equal(checks.webUrl(wso.wsoInfoUSAWUrl), undefined, wso.wsoName);
    assert.doesNotThrow(
      () => new Intl.DateTimeFormat('en-US', { timeZone: wso.recordTimeZone }),
      `${wso.wsoName} recordTimeZone ${wso.recordTimeZone}`
    );
    if (wso.wsoBoundary) {
      assert.ok(wso.wsoBoundary.north > wso.wsoBoundary.south, wso.wsoName);
      assert.ok(wso.wsoBoundary.east > wso.wsoBoundary.west, wso.wsoName);
    }
  }
});

test('wsoDefaults ids and names are unique, and each state id always has the same name', () => {
  assert.equal(new Set(wsoDefaults.map((wso) => wso.id)).size, wsoDefaults.length);
  assert.equal(new Set(wsoDefaults.map((wso) => wso.wsoName)).size, wsoDefaults.length);
  const nameById = new Map();
  for (const wso of wsoDefaults) {
    wso.stateIds.forEach((id, index) => {
      const name = wso.stateNames[index];
      if (nameById.has(id)) assert.equal(nameById.get(id), name, `state id ${id}`);
      nameById.set(id, name);
    });
  }
  const idByName = new Map([...nameById].map(([id, name]) => [name, id]));
  assert.equal(idByName.size, nameById.size, 'two state ids share a name');
});

test('wsoSettingsFrom writes region ids as strings and a boundary only when the WSO has one', () => {
  const norCal = wsoDefaults.find((wso) => wso.id === 21);
  const settings = wsoSettingsFrom(norCal);
  assert.equal(settings.wsoId, 21);
  assert.equal(settings.wsoOfficialName, 'California North Central');
  assert.deepEqual(settings.wsoRegions, ['66']);
  assert.deepEqual(settings.wsoStateNames, ['California']);
  assert.equal(settings.recordTimeZone, 'America/Los_Angeles');
  assert.equal(settings.wsoInfoUSAWUrl, norCal.wsoInfoUSAWUrl);
  assert.deepEqual(settings.wsoBoundary, norCal.wsoBoundary);

  const withBoundary = wsoDefaults.filter((wso) => wsoSettingsFrom(wso).wsoBoundary);
  assert.deepEqual(withBoundary.map((wso) => wso.id).sort((a, b) => a - b), [9, 21]);
  assert.ok(!('wsoBoundary' in wsoSettingsFrom(wsoDefaults.find((wso) => wso.id === 4))));
});

test('wsoBoundary, when given, is written after maintainerName and before scriptsPassword', () => {
  const config = buildConfig({ ...required, wsoBoundary: { north: 2, south: 1, west: -2, east: -1 } });
  const keys = Object.keys(config);
  assert.ok(keys.indexOf('maintainerName') < keys.indexOf('wsoBoundary'));
  assert.ok(keys.indexOf('wsoBoundary') < keys.indexOf('scriptsPassword'));
});

test('adaptiveCategoryTabsFrom keeps named categories in schema order and drops blank ones', () => {
  assert.deepEqual(
    adaptiveCategoryTabsFrom({ cognitive: 'Cog ', physical: 'Phys', hearing: '', vision: '  ' }),
    { physical: 'Phys', cognitive: 'Cog' }
  );
  assert.deepEqual(Object.keys(adaptiveCategoryTabsFrom({ vision: 'V', physical: 'P' })), [
    'physical',
    'vision',
  ]);
  assert.equal(adaptiveCategoryTabsFrom({ physical: '', hearing: '' }), undefined);
});

test('adaptive category tabs, when given, are written after standardKey', () => {
  const tabs = { physical: 'Adaptive_Physical' };
  const config = buildConfig(
    { ...required, adaptiveCategoryRecordsSheetNames: tabs },
    { trackAdaptiveRecords: true }
  );
  assert.deepEqual(config.adaptiveCategoryRecordsSheetNames, tabs);
  const keys = Object.keys(config);
  assert.ok(keys.indexOf('standardKey') < keys.indexOf('adaptiveCategoryRecordsSheetNames'));
  assert.ok(
    keys.indexOf('adaptiveCategoryRecordsSheetNames') < keys.indexOf('showAdaptiveRecordsInMenu')
  );
});

test('allTimeStartDate, when given, is written in schema order after recordTimeZone', () => {
  const config = buildConfig({
    ...required,
    recordTimeZone: 'America/Chicago',
    allTimeStartDate: '2005-01-01',
  });
  const keys = Object.keys(config);
  assert.ok(keys.indexOf('recordTimeZone') < keys.indexOf('allTimeStartDate'));
  assert.ok(keys.indexOf('allTimeStartDate') < keys.indexOf('includeClubNameOnCertificate'));
});

test('local links, when given, are written after showAdaptiveRecordsInMenu and before wsoInfoUSAWUrl', () => {
  const config = buildConfig(
    {
      ...required,
      localScheduleUrl: 'https://example.org/meets',
      localHomeUrl: 'https://example.org',
    },
    { trackAdaptiveRecords: true }
  );
  const keys = Object.keys(config);
  assert.ok(keys.indexOf('showAdaptiveRecordsInMenu') < keys.indexOf('localScheduleUrl'));
  assert.ok(keys.indexOf('localScheduleUrl') < keys.indexOf('localHomeUrl'));
  assert.ok(keys.indexOf('localHomeUrl') < keys.indexOf('wsoInfoUSAWUrl'));
});
