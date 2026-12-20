export type CityId =
  | 'istanbul'
  | 'antalya'
  | 'kapadokya'
  | 'paris'
  | 'venedik'
  | 'tokyo'
  | 'newyork'
  | 'norvec';

export type Season = 'yaz' | 'kis';

export type TimeOfDay = 'dawn' | 'day' | 'sunset' | 'night';

export type CameraMode = 'third' | 'first';

export type ActivePanel = 'none' | 'map' | 'districts' | 'birds' | 'shop' | 'radio' | 'album';

export type OutfitSlot = 'hat' | 'scarf' | 'glasses' | 'back';

export type RadioStationId =
  | 'off'
  | 'lofi'
  | 'classical'
  | 'acoustic'
  | 'indie'
  | 'jazz'
  | 'nature'
  | 'custom';

export interface CitySeasonPalette {
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  groundColor: number;
  waterColor: number;
  accentColor: number;
  weather: 'pollen' | 'snow' | 'petals' | 'rain' | 'aurora';
  weatherColor: number;
  weatherLabel: string;
}

export interface CityDef {
  id: CityId;
  name: string;
  region: string;
  description: string;
  unlockCost: number;
  landmarks: string[];
  tokenHints: [string, string, string];
  seasons: Record<Season, CitySeasonPalette>;
}

export interface BirdSpeciesDef {
  id: string;
  name: string;
  scientificName: string;
  cityId: CityId;
  season: Season;
  description: string;
  bodyColor: number;
  bellyColor: number;
  wingColor: number;
  wingTipColor: number;
  headColor: number;
  beakColor: number;
  legColor: number;
  tailColor: number;
  accentMark?: 'robin' | 'gull' | 'puffin' | 'crane' | 'owl' | 'swallow' | 'bee-eater' | 'goldfinch' | 'stork' | 'eagle';
  scale: number;
  wingspan: number;
  beakLength: number;
  beakStyle: 'pointed' | 'hooked' | 'puffin' | 'long' | 'flat';
  tailStyle: 'fan' | 'forked' | 'short' | 'long';
  speed: number;
  glide: number;
  chirpBaseFreq: number;
}

export interface OutfitItemDef {
  id: string;
  name: string;
  slot: OutfitSlot;
  cost: number;
  color: number;
  secondaryColor?: number;
  description: string;
  style:
    | 'beret'
    | 'straw_hat'
    | 'captain_hat'
    | 'winter_beanie'
    | 'crown'
    | 'striped_scarf'
    | 'fluffy_scarf'
    | 'ribbon'
    | 'pilot_goggles'
    | 'sunglasses'
    | 'round_glasses'
    | 'mail_bag'
    | 'red_cape';
}

export interface RadioStationDef {
  id: Exclude<RadioStationId, 'off' | 'custom'>;
  frequency: string;
  name: string;
  genre: string;
  description: string;
  bpm: number;
  accentHex: string;
}

export interface EquippedOutfits {
  hat: string | null;
  scarf: string | null;
  glasses: string | null;
  back: string | null;
}

export interface PostcardItem {
  id: string;
  dataUrl: string;
  cityName: string;
  birdName: string;
  season: Season;
  timeOfDay: TimeOfDay;
  createdAt: string;
}

export interface DailyMomentProgress {
  dateKey: string;
  glideSeconds: number;
  ringsPassed: number;
  greetedToday: number;
  perchedToday: boolean;
  claimedIds: string[];
}

export interface SaveData {
  tokens: number;
  unlockedCities: CityId[];
  collectedTokens: Record<CityId, number[]>;
  cityDiscoveryBonus: CityId[];
  cityFriendBonus: CityId[];
  greetedBirds: Record<CityId, string[]>;
  ownedOutfits: string[];
  equippedOutfits: EquippedOutfits;
  selectedCity: CityId;
  selectedSeason: Season;
  selectedTimeOfDay: TimeOfDay;
  selectedBirdId: string;
  cameraMode: CameraMode;
  radioStation: RadioStationId;
  radioVolume: number;
  sfxEnabled: boolean;
  showTaskBar: boolean;
  showCompass: boolean;
  totalGreetings: number;
  postcards: PostcardItem[];
  daily: DailyMomentProgress;
}

export interface ControlInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  boost: boolean;
}

export interface CompassTarget {
  index: number;
  angleDeg: number;
  distance: number;
  collected: boolean;
}

export interface HudSnapshot {
  speed: number;
  altitude: number;
  isPerched: boolean;
  canPerch: boolean;
  nearbyBirdName: string | null;
  nearbyBirdId: string | null;
  nearbyBirdGreeted: boolean;
  waving: boolean;
  compassTargets: CompassTarget[];
  greetedCountInCity: number;
  totalFriendsInCity: number;
  activeDistrictName?: string | null;
}

export interface ToastMessage {
  id: number;
  title: string;
  detail?: string;
  tone: 'gold' | 'sky' | 'emerald' | 'rose';
}
