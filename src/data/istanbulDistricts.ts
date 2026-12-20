export type IstanbulSideGroup = 'europe_historic' | 'europe_central' | 'anatolia';

export interface IstanbulDistrictDef {
  id: string;
  name: string;
  group: IstanbulSideGroup;
  searchQuery: string;
  note: string;
}

export interface IstanbulTokenLandmarkDef {
  index: number;
  name: string;
  searchQuery: string;
  altitudeOffset: number;
}

export interface ResolvedGeoPlace {
  id: string;
  name: string;
  placeId?: string;
  lat: number;
  lng: number;
}

export const ISTANBUL_GROUP_META: Array<{ id: IstanbulSideGroup; label: string }> = [
  { id: 'europe_historic', label: 'Avrupa · Tarihi & Boğaz' },
  { id: 'europe_central', label: 'Avrupa · Merkez & Batı' },
  { id: 'anatolia', label: 'Anadolu Yakası' },
];

/**
 * 21 real Istanbul districts & neighborhoods requested by the user.
 * Exact coordinates are NEVER hardcoded — they are resolved live at runtime
 * via Google Maps Places API (New) (`Place.searchByText`).
 */
export const ISTANBUL_DISTRICTS: IstanbulDistrictDef[] = [
  // Avrupa · Tarihi & Boğaz
  { id: 'galata', name: 'Galata', group: 'europe_historic', searchQuery: 'Galata Kulesi, Beyoğlu, İstanbul, Türkiye', note: 'Tarihi kule & dar sokaklar' },
  { id: 'karakoy', name: 'Karaköy', group: 'europe_historic', searchQuery: 'Karaköy, Beyoğlu, İstanbul, Türkiye', note: 'Vapur iskelesi & liman' },
  { id: 'beyoglu', name: 'Beyoğlu', group: 'europe_historic', searchQuery: 'Beyoğlu, İstanbul, Türkiye', note: 'İstiklal & kültür kalbi' },
  { id: 'eminonu', name: 'Eminönü', group: 'europe_historic', searchQuery: 'Eminönü, Fatih, İstanbul, Türkiye', note: 'Haliç kıyısı & Mısır Çarşısı' },
  { id: 'sultanahmet', name: 'Sultanahmet', group: 'europe_historic', searchQuery: 'Sultanahmet Meydanı, Fatih, İstanbul, Türkiye', note: 'Tarihi yarımada & camiler' },
  { id: 'balat', name: 'Balat', group: 'europe_historic', searchQuery: 'Balat, Fatih, İstanbul, Türkiye', note: 'Renkli yamaç evleri' },
  { id: 'besiktas', name: 'Beşiktaş', group: 'europe_historic', searchQuery: 'Beşiktaş, İstanbul, Türkiye', note: 'Boğaz kıyısı & çarşı' },
  { id: 'ortakoy', name: 'Ortaköy', group: 'europe_historic', searchQuery: 'Ortaköy Meydanı, Beşiktaş, İstanbul, Türkiye', note: 'Köprü & sahil camii' },
  { id: 'bebek', name: 'Bebek', group: 'europe_historic', searchQuery: 'Bebek Sahili, Beşiktaş, İstanbul, Türkiye', note: 'Boğaz koyu & yürüyüş yolu' },
  { id: 'rumeli_hisari', name: 'Rumeli Hisarı', group: 'europe_historic', searchQuery: 'Rumeli Hisarı, Sarıyer, İstanbul, Türkiye', note: 'Tarihi boğaz kalesi' },
  { id: 'sariyer', name: 'Sarıyer', group: 'europe_historic', searchQuery: 'Sarıyer, İstanbul, Türkiye', note: 'Kuzey Boğaz & korular' },

  // Avrupa · Merkez & Batı
  { id: 'taksim', name: 'Taksim', group: 'europe_central', searchQuery: 'Taksim Meydanı, Beyoğlu, İstanbul, Türkiye', note: 'Meydan & nostaljik tramvay' },
  { id: 'sisli', name: 'Şişli', group: 'europe_central', searchQuery: 'Şişli, İstanbul, Türkiye', note: 'Canlı caddeler & tepeler' },
  { id: 'levent', name: 'Levent', group: 'europe_central', searchQuery: 'Levent, Beşiktaş, İstanbul, Türkiye', note: 'Modern gökdelen silueti' },
  { id: 'bakirkoy', name: 'Bakırköy', group: 'europe_central', searchQuery: 'Bakırköy, İstanbul, Türkiye', note: 'Marmara sahil şeridi' },
  { id: 'florya', name: 'Florya', group: 'europe_central', searchQuery: 'Florya Sahili, Bakırköy, İstanbul, Türkiye', note: 'Geniş deniz & parklar' },

  // Anadolu Yakası
  { id: 'kadikoy', name: 'Kadıköy', group: 'anatolia', searchQuery: 'Kadıköy İskelesi, İstanbul, Türkiye', note: 'Canlı sahil & vapurlar' },
  { id: 'moda', name: 'Moda', group: 'anatolia', searchQuery: 'Moda Sahili, Kadıköy, İstanbul, Türkiye', note: 'Huzurlu burun & gün batımı' },
  { id: 'uskudar', name: 'Üsküdar', group: 'anatolia', searchQuery: 'Üsküdar Meydanı, İstanbul, Türkiye', note: 'Tarihi Anadolu kıyısı' },
  { id: 'salacak', name: 'Salacak', group: 'anatolia', searchQuery: 'Salacak Sahili, Üsküdar, İstanbul, Türkiye', note: 'Kız Kulesi manzarası' },
  { id: 'kuzguncuk', name: 'Kuzguncuk', group: 'anatolia', searchQuery: 'Kuzguncuk, Üsküdar, İstanbul, Türkiye', note: 'Ahşap evler & bostan' },
];

export const ISTANBUL_TOKEN_LANDMARKS: IstanbulTokenLandmarkDef[] = [
  { index: 0, name: 'Galata Kulesi', searchQuery: 'Galata Kulesi, İstanbul, Türkiye', altitudeOffset: 85 },
  { index: 1, name: '15 Temmuz Şehitler Köprüsü', searchQuery: '15 Temmuz Şehitler Köprüsü, İstanbul, Türkiye', altitudeOffset: 95 },
  { index: 2, name: 'Kız Kulesi', searchQuery: 'Kız Kulesi, Üsküdar, İstanbul, Türkiye', altitudeOffset: 65 },
];

/** Default initial viewport center for launching the real 3D Istanbul scene */
export const ISTANBUL_DEFAULT_VIEWPORT = {
  lat: 41.0256,
  lng: 28.9744,
};

const EARTH_RADIUS_M = 6371000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/** Compass bearing in degrees [0, 360) from point 1 toward point 2 (0 = North, 90 = East) */
export function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Advances (lat, lng) by distanceMeters along compass headingDeg (0 = North, 90 = East) */
export function offsetLatLng(
  lat: number,
  lng: number,
  headingDeg: number,
  distanceMeters: number,
): { lat: number; lng: number } {
  const h = toRad(headingDeg);
  const north = Math.cos(h) * distanceMeters;
  const east = Math.sin(h) * distanceMeters;
  const dLat = toDeg(north / EARTH_RADIUS_M);
  const cosLat = Math.max(0.2, Math.cos(toRad(lat)));
  const dLng = toDeg(east / (EARTH_RADIUS_M * cosLat));
  return {
    lat: Math.max(-84, Math.min(84, lat + dLat)),
    lng: ((lng + dLng + 540) % 360) - 180,
  };
}

export function formatDistanceLabel(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function checkQuotaError(err: unknown): boolean {
  const text = String((err as { message?: string; status?: string; code?: number })?.message || err || '');
  const status = String((err as { status?: string; code?: number })?.status || '');
  return (
    status === 'RESOURCE_EXHAUSTED' ||
    status === 'OVER_QUERY_LIMIT' ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('429') ||
    text.includes('Quota')
  );
}
