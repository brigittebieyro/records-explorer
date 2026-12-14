#!/usr/bin/env node

/**
 * Interactive first-time setup: asks which WSO you represent (filled in from
 * src/Data/wsoDefaults.json), each remaining required setting one at a time, the records
 * spreadsheet, whether to track adaptive records (and if so, each category's tab), and writes src/Data/wsoConfig.json.
 *
 * The config file is written only at the very end; quitting early makes no changes.
 *
 * Usage: npm run setup-application
 */

const fs = require('fs');
const path = require('path');
const { createPrompter, promptHidden } = require('./lib/prompts');
const { displayNameOf, hashPassword } = require('./lib/password');
const {
  ADAPTIVE_CATEGORIES,
  adaptiveCategoryTabsFrom,
  buildConfig,
  checks,
  isoDateOneYearAgo,
  wsoSettingsFrom,
} = require('./lib/setupConfig');

const projectRoot = path.join(__dirname, '..');
const configPath = path.join(projectRoot, 'src', 'Data', 'wsoConfig.json');
const wsoDefaults = require(path.join(projectRoot, 'src', 'Data', 'wsoDefaults.json'));
const relative = (file) => path.relative(process.cwd(), file) || file;

const DEFAULT_STANDARD_KEY = 'STANDARD';
const DEFAULT_ALL_TIME_START_YEAR = '1998';

let prompter;

function heading(text) {
  console.log(`\n=== ${text} ===\n`);
}

function sheetUrl(sheetId) {
  return `https://docs.google.com/spreadsheets/d/${sheetId}`;
}

// ------------------------------------------------------------------------------------------------
// Questions
// ------------------------------------------------------------------------------------------------

async function askRequiredValues() {
  heading('About your WSO');
  console.log(
    'Each question has an example. CONFIG_README.md explains every setting in more detail.\n'
  );
  const chosen = await prompter.askChoice(
    'Which USAW WSO do you represent?',
    wsoDefaults.map((wso) => wso.wsoName)
  );
  const answers = wsoSettingsFrom(wsoDefaults[chosen]);
  // No defaultValue, so the question ends with the sentence below instead of a [1998] suffix.
  const allTimeStartYear =
    (await prompter.ask(
      'What year should all-time records begin? ' +
      `Just press enter to keep the default start date in ${DEFAULT_ALL_TIME_START_YEAR}.`,
      { validate: (value) => (value === '' ? undefined : checks.year(value)) }
    )) || DEFAULT_ALL_TIME_START_YEAR;
  answers.allTimeStartDate = `${allTimeStartYear}-01-01`;
  answers.includeClubNameOnCertificate = await prompter.askYesNo(
    "Print the record holder's club on certificates?"
  );
  const localScheduleUrl = await prompter.ask(
    "Is there a meet schedule or signup page you'd like to link to? (Just press enter to skip)",
    { validate: checks.optionalWebUrl }
  );
  if (localScheduleUrl) answers.localScheduleUrl = localScheduleUrl;
  const localHomeUrl = await prompter.ask(
    "Is there an official WSO website you'd like to link to? (Just press enter to skip)",
    { validate: checks.optionalWebUrl }
  );
  if (localHomeUrl) answers.localHomeUrl = localHomeUrl;
  answers.maintainerName = await prompter.ask(
    'The name of the person to contact about the site (shown publicly)',
    { validate: checks.required }
  );
  answers.maintainerEmail = await prompter.ask(
    "That person's email address (shown publicly)",
    { validate: checks.email }
  );
  return answers;
}

/** @returns {Promise<{ sheetId, sheetName, standardKey }>} */
async function askRecordsSpreadsheet() {
  heading('Records spreadsheet');
  console.log(
    'Records Explorer reads your recognized records from a Google spreadsheet. Its id can be found in the page URL when viewing it in a browser.\n' +
    ' https://docs.google.com/spreadsheets/d/<SHEET-ID>/edit\n'
  );
  const sheetId = await prompter.ask('The spreadsheet id', { validate: checks.sheetId });
  const sheetName = await prompter.ask(
    'The name of the tab with your current records, as shown at the bottom of the spreadsheet',
    { validate: checks.required }
  );
  // No defaultValue, so the question ends with the sentence below instead of a [STANDARD] suffix.
  const standardKey =
    (await prompter.ask(
      'The text in the lifter column that marks a record standard nobody has reached yet. ' +
      `Just press enter to accept the default "${DEFAULT_STANDARD_KEY}".`
    )) || DEFAULT_STANDARD_KEY;
  return { sheetId, sheetName, standardKey };
}

async function askTrackAdaptiveRecords() {
  heading('Adaptive records');
  return prompter.askYesNo('Do you want to track adaptive records?');
}

/** @returns {Promise<object | undefined>} adaptiveCategoryRecordsSheetNames, or undefined for none */
async function askAdaptiveCategoryTabs() {
  console.log(
    '\nFor each adaptive category, the name of the tab in your records spreadsheet that holds ' +
    "its records. Leave it blank if you don't track that category.\n"
  );
  const tabNames = {};
  for (const category of ADAPTIVE_CATEGORIES) {
    tabNames[category] = await prompter.ask(`The ${category} adaptive records tab`);
  }
  return adaptiveCategoryTabsFrom(tabNames);
}

async function askPassword(displayName) {
  heading('Scripts page password');
  console.log(
    'The /scripts page does not show in the menu because it\'s just for you ' +
    'and your committee members. It will also be protected with a password of your ' +
    'choosing. Select a password now. You can update this at any time.\n'
  );
  for (; ;) {
    const password = await promptHidden('Choose a password: ');
    if (!password) {
      console.log('  The password cannot be empty.');
      continue;
    }
    const again = await promptHidden('Type it again: ');
    if (password === again) return hashPassword(password, displayName);
    console.log("  Those didn't match. Let's try again.");
  }
}

// ------------------------------------------------------------------------------------------------

async function main() {
  if (!process.stdin.isTTY) {
    console.error('Please run this in a terminal: it asks questions as it goes.');
    process.exit(1);
  }
  prompter = createPrompter(() => {
    console.log('\n\nSetup cancelled. The config file was not changed.');
    process.exit(130);
  });

  console.log(
    '\nWelcome to Records Explorer setup. This asks for the settings your site needs and writes\n' +
    `them to ${relative(configPath)}. Nothing is saved until the end. Press Ctrl+C to quit.`
  );

  if (fs.existsSync(configPath)) {
    let current = '';
    try {
      current = JSON.parse(fs.readFileSync(configPath, 'utf8')).wsoOfficialName ?? '';
    } catch {
      // An unreadable file is replaced the same way.
    }
    const replace = await prompter.askYesNo(
      `\nThere is already a config file${current ? ` for ${current}` : ''}. Setup will replace it ` +
      'when it finishes. Continue?'
    );
    if (!replace) {
      console.log('Nothing was changed.');
      prompter.close();
      return;
    }
  }

  const required = await askRequiredValues();

  const records = await askRecordsSpreadsheet();
  Object.assign(required, {
    currentRecordsSheetId: records.sheetId,
    currentRecordsSheetName: records.sheetName,
    standardKey: records.standardKey,
  });

  const trackAdaptiveRecords = await askTrackAdaptiveRecords();
  if (trackAdaptiveRecords) {
    const categoryTabs = await askAdaptiveCategoryTabs();
    if (categoryTabs) required.adaptiveCategoryRecordsSheetNames = categoryTabs;
  }

  prompter.close();
  // The config the setup writes has no wsoDisplayName, so the hash uses wsoOfficialName.
  required.scriptsPassword = await askPassword(displayNameOf(required));

  // Local meets are listed from one year back.
  required.localMeetStartDate = isoDateOneYearAgo();

  const config = buildConfig(required, { trackAdaptiveRecords });
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

  heading('All set!');
  console.log(
    '\nSuccessful site configuration! You now have all the most basic features in place.\n' +
    'If you haven\'t already, follow instructions from the Readme ' +
    '(README.md, "Set your API credentials") to place your API tokens where the app can use them.\n'
  );
}

main().catch((error) => {
  console.error(`\nSetup stopped: ${error.message}\nThe config file was not changed.`);
  process.exit(1);
});
