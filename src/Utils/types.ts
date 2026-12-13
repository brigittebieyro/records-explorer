export interface AgeGroup {
  id: string;
  name: string;
  usawDisplayKey: string;
  // How this group is named mid-sentence on a printed record certificate, where `name`'s
  // parenthetical age ranges read badly. Sent to the server as part of the composed certificate
  // wording; the server keeps no copy.
  certificateDisplayKey: string;
  minimum_lifter_age: string;
  maximum_lifter_age: string;
  disabled: boolean;
  customWeightClasses: boolean;
}

export interface WeightClassAnalog {
  name: string;
  sport80Id: number;
  gender: 'male' | 'female';
  start: string;
  end?: string;
}

export interface WeightClass {
  id: string;
  name: string;
  sport80Id: number; // We may sometimes not have these, but always ts-ignore the file for those specific cases.
  minBodyweight: string;
  maxBodyweight: string;
  gender: 'male' | 'female';
  start: string;
  end?: string;
  ageGroups?: string[]; // Simplifying historic
}

export interface LifterAction {
  url: string;
}

export interface LifterRankingData {
  name: string;
  total: number;
  lifter_age: string;
  lift_date: string;
  // The USAW membership number ('1068141'). It is how the adaptive roster identifies an
  // athlete, but the athlete-results endpoint will not accept it — only the sport80 member
  // id inside `action[0].url` works there.
  membership?: string;
  gender?: string;
  // Empty text columns come back as { type: 'unset' }, not as a string, so always narrow before rendering.
  club?: string | null | { type: string };
  action: LifterAction[];
  bodyweight?: number;
  classData?: WeightClassAnalog;
  wso?: string;
}

export interface MeetRecord {
  date: string;
  total: number;
  best_snatch?: number;
  'best_c&j'?: number;
  'body_weight_(kg)'?: string | number;
  meet?: string;
  // Empty text columns come back as { type: 'unset' }, not as a string, so always narrow before use.
  club?: string | null | { type: string };
}

export type CombinedLiftData = LifterRankingData & Partial<MeetRecord>;

export type SortKey = 'total' | 'best_snatch' | 'best_c&j' | 'lift_date';

export interface StandardRecord {
  weight: string;
  lifter: string;
  event: string | null;
  date: string | null;
}
export interface PriorRecord {
  ageGroup: string;
  gender: string;
  ageMin: number;
  ageMax: number;
  bodyWeightMin: number;
  bodyWeightMax: number;
  // The sheets write an open-ended top class as '>86'. bodyWeightMax holds the numeric
  // bound (86) for display; this flag says the class actually has no ceiling.
  bodyWeightMaxIsOpen: boolean;
  lift: string;
  weight: string;
  lifter: string;
  event: string | null;
  date: string | null;
  yearSpan: string;
}

export interface AgeGroupRecordSet {
  ageGroup: string;
  weightClass: string;
  records: Record<string, StandardRecord>;
}

export type StandardsResult = Record<string, AgeGroupRecordSet>;

export interface LocalMeetGeolocation {
  lat: number;
  lng: number;
}

export interface LocalMeetInfoItem {
  title: string;
  value: string;
}

export interface LocalMeet {
  id: string;
  is_event: boolean;
  name: string;
  subtitle: string;
  subtitle_icon: string;
  address: string;
  geolocation: LocalMeetGeolocation | null;
  telephone: string;
  email: string;
  info: LocalMeetInfoItem[];
  actions: unknown;
  img_url: string;
}

export interface MeetResult {
  age_category: string;
  'best_c&j': number;
  best_snatch: number;
  'body_weight_(kg)': number;
  'c&j_lift_1': number;
  'c&j_lift_2': number;
  'c&j_lift_3': number;
  date: string;
  lifter: string;
  meet: string;
  snatch_lift_1: number;
  snatch_lift_2: number;
  snatch_lift_3: number;
  total: number;
}

export interface AllCurrentRecordsGroup {
  ageGroup: AgeGroup;
  records: Record<string, StandardRecord>;
}

export interface AllCurrentRecordsEntry {
  weightClass: WeightClass;
  groups: AllCurrentRecordsGroup[];
}

// What a no-input script on the Scripts page returns: the CSV, plus an optional RTF summary.
export interface ScriptOutput {
  csv: string;
  summary?: string;
}
