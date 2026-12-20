import { CityId, DailyMomentProgress, SaveData } from '../types/game';

const STORAGE_KEY = 'kanat_izi_save_v2';

const ALL_CITIES: CityId[] = [
  'istanbul',
  'antalya',
  'kapadokya',
  'paris',
  'venedik',
  'tokyo',
  'newyork',
  'norvec',
];

export function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function createEmptyDaily(): DailyMomentProgress {
  return {
    dateKey: getTodayKey(),
    glideSeconds: 0,
    ringsPassed: 0,
    greetedToday: 0,
    perchedToday: false,
    claimedIds: [],
  };
}

function emptyCityRecord<T>(): Record<CityId, T[]> {
  return {
    istanbul: [],
    antalya: [],
    kapadokya: [],
    paris: [],
    venedik: [],
    tokyo: [],
    newyork: [],
    norvec: [],
  };
}

export const DEFAULT_SAVE: SaveData = {
  tokens: 2,
  unlockedCities: ['istanbul', 'antalya'],
  collectedTokens: emptyCityRecord<number>(),
  cityDiscoveryBonus: [],
  cityFriendBonus: [],
  greetedBirds: emptyCityRecord<string>(),
  ownedOutfits: [],
  equippedOutfits: {
    hat: null,
    scarf: null,
    glasses: null,
    back: null,
  },
  selectedCity: 'istanbul',
  selectedSeason: 'yaz',
  selectedTimeOfDay: 'day',
  selectedBirdId: 'gumus-marti',
  cameraMode: 'third',
  radioStation: 'indie',
  radioVolume: 0.45,
  sfxEnabled: true,
  showTaskBar: true,
  showCompass: true,
  totalGreetings: 0,
  postcards: [],
  daily: createEmptyDaily(),
};

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, daily: createEmptyDaily() };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const collectedTokens = emptyCityRecord<number>();
    const greetedBirds = emptyCityRecord<string>();

    for (const k of ALL_CITIES) {
      if (Array.isArray(parsed.collectedTokens?.[k])) {
        collectedTokens[k] = parsed.collectedTokens[k].filter(
          (n): n is number => typeof n === 'number' && n >= 0 && n <= 2,
        );
      }
      if (Array.isArray(parsed.greetedBirds?.[k])) {
        greetedBirds[k] = parsed.greetedBirds[k].filter((s): s is string => typeof s === 'string');
      }
    }

    const today = getTodayKey();
    const daily =
      parsed.daily && parsed.daily.dateKey === today
        ? { ...createEmptyDaily(), ...parsed.daily }
        : createEmptyDaily();

    return {
      ...DEFAULT_SAVE,
      ...parsed,
      unlockedCities:
        Array.isArray(parsed.unlockedCities) && parsed.unlockedCities.length > 0
          ? (Array.from(new Set(['istanbul', 'antalya', ...parsed.unlockedCities])) as CityId[])
          : ['istanbul', 'antalya'],
      collectedTokens,
      greetedBirds,
      equippedOutfits: {
        ...DEFAULT_SAVE.equippedOutfits,
        ...(parsed.equippedOutfits || {}),
      },
      ownedOutfits: Array.isArray(parsed.ownedOutfits) ? parsed.ownedOutfits : [],
      cityDiscoveryBonus: Array.isArray(parsed.cityDiscoveryBonus) ? parsed.cityDiscoveryBonus : [],
      cityFriendBonus: Array.isArray(parsed.cityFriendBonus) ? parsed.cityFriendBonus : [],
      postcards: Array.isArray(parsed.postcards) ? parsed.postcards.slice(0, 8) : [],
      daily,
    };
  } catch {
    return { ...DEFAULT_SAVE, daily: createEmptyDaily() };
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    try {
      const trimmed: SaveData = { ...data, postcards: data.postcards.slice(0, 3) };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore storage quota errors
    }
  }
}
