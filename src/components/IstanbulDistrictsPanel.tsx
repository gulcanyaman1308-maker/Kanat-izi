import { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Coins,
  Compass,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  checkQuotaError,
  formatDistanceLabel,
  haversineDistanceMeters,
  ISTANBUL_DEFAULT_VIEWPORT,
  ISTANBUL_DISTRICTS,
  ISTANBUL_GROUP_META,
  IstanbulDistrictDef,
  ResolvedGeoPlace,
} from '../data/istanbulDistricts';

interface SuggestionItem {
  id: string;
  text: string;
  secondary?: string;
  placePrediction: google.maps.places.PlacePrediction;
}

interface IstanbulDistrictsPanelProps {
  open: boolean;
  mode: 'animated3d' | 'satellite3d';
  resolvedDistricts: Record<string, ResolvedGeoPlace>;
  resolvedTokens: ResolvedGeoPlace[];
  collectedTokens: number[];
  activeDistrictName: string;
  currentGeo: { lat: number; lng: number };
  onClose: () => void;
  onSelectAnimatedDistrict: (districtId: string, name: string) => void;
  onFlyToPlace: (target: { lat: number; lng: number; name: string }) => void;
  onDistrictResolved: (place: ResolvedGeoPlace) => void;
  onSwitchMode: () => void;
}

export function IstanbulDistrictsPanel({
  open,
  mode,
  resolvedDistricts,
  resolvedTokens,
  collectedTokens,
  activeDistrictName,
  currentGeo,
  onClose,
  onSelectAnimatedDistrict,
  onFlyToPlace,
  onDistrictResolved,
  onSwitchMode,
}: IstanbulDistrictsPanelProps) {
  const placesLib = useMapsLibrary('places');
  const [tab, setTab] = useState<'list' | 'map'>('list');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [loadingDistrictId, setLoadingDistrictId] = useState<string | null>(null);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastSearchKeyRef = useRef('');

  // Debounced Places API (New) AutocompleteSuggestion search (zero legacy services!)
  useEffect(() => {
    if (!open || !placesLib?.AutocompleteSuggestion) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      lastSearchKeyRef.current = '';
      setSuggestions([]);
      setSearchError(null);
      return;
    }
    const key = trimmed.toLowerCase();
    if (lastSearchKeyRef.current === key) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        if (!sessionTokenRef.current && placesLib.AutocompleteSessionToken) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const req: google.maps.places.AutocompleteRequest = {
          input: trimmed,
          includedRegionCodes: ['tr'],
          language: 'tr',
          region: 'tr',
          locationBias: {
            center: ISTANBUL_DEFAULT_VIEWPORT,
            radius: 45000,
          },
          sessionToken: sessionTokenRef.current ?? undefined,
        };
        const { suggestions: res } = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(req);
        if (cancelled) return;
        lastSearchKeyRef.current = key;
        const mapped: SuggestionItem[] = (res || [])
          .filter((s) => Boolean(s.placePrediction))
          .slice(0, 6)
          .map((s) => {
            const pred = s.placePrediction!;
            return {
              id: pred.placeId || pred.text.toString(),
              text: pred.mainText?.toString() || pred.text.toString(),
              secondary: pred.secondaryText?.toString(),
              placePrediction: pred,
            };
          });
        setSuggestions(mapped);
      } catch (err) {
        if (cancelled) return;
        lastSearchKeyRef.current = key; // latch to prevent auto-retry loop
        if (checkQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setSearchError('Günlük arama kotası doldu.');
        } else {
          setSearchError('Arama şu anda yapılamıyor.');
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, placesLib]);

  const handleSelectSuggestion = async (item: SuggestionItem) => {
    try {
      setSearching(true);
      const place = item.placePrediction.toPlace();
      await place.fetchFields({ fields: ['displayName', 'location'] });
      sessionTokenRef.current = null; // Reset billing session token after selection
      const loc = place.location;
      if (loc) {
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        const name = place.displayName || item.text;
        onFlyToPlace({ lat, lng, name });
        setQuery('');
        setSuggestions([]);
        onClose();
      }
    } catch (err) {
      if (checkQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        setSearchError('Günlük arama kotası doldu.');
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSelectDistrict = async (d: IstanbulDistrictDef) => {
    if (mode === 'animated3d') {
      onSelectAnimatedDistrict(d.id, d.name);
      onClose();
      return;
    }
    const existing = resolvedDistricts[d.id];
    if (existing) {
      onFlyToPlace({ lat: existing.lat, lng: existing.lng, name: d.name });
      onClose();
      return;
    }
    if (!placesLib?.Place) return;
    setLoadingDistrictId(d.id);
    try {
      const { places } = await placesLib.Place.searchByText({
        textQuery: d.searchQuery,
        fields: ['id', 'displayName', 'location'],
        language: 'tr',
        region: 'tr',
        maxResultCount: 1,
      });
      const p = places?.[0];
      const loc = p?.location;
      if (loc) {
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        const resolved: ResolvedGeoPlace = { id: d.id, name: d.name, placeId: p.id, lat, lng };
        onDistrictResolved(resolved);
        onFlyToPlace({ lat, lng, name: d.name });
        onClose();
      }
    } catch (err) {
      if (checkQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    } finally {
      setLoadingDistrictId(null);
    }
  };

  if (!open) return null;

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex justify-end bg-sky-950/20">
      <div className="flex flex-col w-full max-w-xl h-full bg-white border-l border-sky-200 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-sky-100 bg-sky-50/70">
          <div>
            <h2 className="font-display text-lg font-bold text-sky-950 flex items-center gap-2">
              <Compass className="w-5 h-5 text-sky-500" />
              İstanbul Mahalleleri
            </h2>
            <p className="text-xs text-slate-600">
              21 gerçek semt · İstediğin mahalleye veya sokağa tıkla ve uç
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white border border-sky-200 text-slate-600 hover:bg-sky-50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-2 px-5 pt-3 pb-2 border-b border-sky-100">
          <button
            type="button"
            onClick={() => setTab('list')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer border transition-colors ${
              tab === 'list'
                ? 'bg-sky-500 text-white border-sky-400 shadow-sm'
                : 'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Mahalle Listesi & Arama</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('map')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer border transition-colors ${
              tab === 'map'
                ? 'bg-sky-500 text-white border-sky-400 shadow-sm'
                : 'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span>2D Canlı Harita</span>
          </button>
        </div>

        {/* Content */}
        {tab === 'list' ? (
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {/* Live Places API (New) Search */}
            <div className="relative">
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-sky-50 border border-sky-200 focus-within:border-sky-400 focus-within:bg-white">
                <Search className="w-4 h-4 text-sky-500 shrink-0" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Herhangi bir mahalle, cadde veya mekan ara..."
                  className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none"
                />
                {searching && <Loader2 className="w-4 h-4 text-sky-500 animate-spin shrink-0" />}
              </div>
              {searchError && <p className="text-[11px] text-rose-600 mt-1">{searchError}</p>}
              {suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-20 rounded-xl bg-white border border-sky-200 shadow-xl overflow-hidden">
                  {suggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleSelectSuggestion(item)}
                      className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-sky-50 border-b border-sky-50 last:border-b-0 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{item.text}</p>
                        {item.secondary && <p className="text-[11px] text-slate-500 truncate">{item.secondary}</p>}
                      </div>
                      <Navigation className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 21 Real Istanbul Districts Grouped */}
            {ISTANBUL_GROUP_META.map((grp) => {
              const items = ISTANBUL_DISTRICTS.filter((d) => d.group === grp.id);
              return (
                <div key={grp.id}>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-sky-800 mb-2">
                    {grp.label}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {items.map((d) => {
                      const geo = resolvedDistricts[d.id];
                      const isActive = activeDistrictName === d.name;
                      const distLabel =
                        mode === 'animated3d'
                          ? 'Uç →'
                          : geo
                            ? formatDistanceLabel(haversineDistanceMeters(currentGeo.lat, currentGeo.lng, geo.lat, geo.lng))
                            : 'Hazırlanıyor';
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => void handleSelectDistrict(d)}
                          className={`flex items-center justify-between gap-2 p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-sky-500 border-sky-400 text-white shadow-sm'
                              : 'bg-white border-sky-100 hover:border-sky-300 hover:bg-sky-50 text-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className={`text-sm font-bold truncate ${isActive ? 'text-white' : 'text-sky-950'}`}>
                              {d.name}
                            </p>
                            <p className={`text-[11px] truncate ${isActive ? 'text-sky-100' : 'text-slate-500'}`}>
                              {d.note}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {loadingDistrictId === d.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <span
                                className={`font-mono-num text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                                  isActive ? 'bg-white/20 text-white' : 'bg-sky-50 text-sky-700'
                                }`}
                              >
                                {distLabel}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex-1 flex flex-col">
            <div className="px-5 py-2 bg-sky-50/70 border-b border-sky-100 text-[11px] text-slate-600">
              Haritada herhangi bir mahalleye veya noktaya tıklayarak kuşu doğrudan oraya uçurabilirsiniz.
            </div>
            <div className="relative flex-1 min-h-[300px]">
              <GoogleMap
                style={{ width: '100%', height: '100%' }}
                defaultCenter={currentGeo}
                defaultZoom={12}
                mapId="DEMO_MAP_ID"
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                onClick={(ev) => {
                  const ll = ev.detail.latLng;
                  if (!ll) return;
                  onFlyToPlace({ lat: ll.lat, lng: ll.lng, name: 'Seçilen Nokta' });
                  onClose();
                }}
              >
                {/* Live Bird Pin */}
                <AdvancedMarker position={currentGeo} title="Kuşun konumu">
                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-sky-500 border-2 border-white shadow-lg text-white">
                    <Navigation className="w-4 h-4" />
                  </div>
                </AdvancedMarker>

                {/* 3 Golden Token Pins */}
                {resolvedTokens.map((t) => {
                  const tokenIdx = Number(t.id.replace('token-', ''));
                  if (collectedTokens.includes(tokenIdx)) return null;
                  return (
                    <AdvancedMarker
                      key={t.id}
                      position={{ lat: t.lat, lng: t.lng }}
                      title={`Altın Jeton · ${t.name}`}
                      onClick={() => {
                        onFlyToPlace({ lat: t.lat, lng: t.lng, name: t.name });
                        onClose();
                      }}
                    >
                      <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-400 border-2 border-white shadow-md text-amber-950 text-[10px] font-bold cursor-pointer">
                        <Coins className="w-3 h-3" />
                        <span>{t.name.split(' ')[0]}</span>
                      </div>
                    </AdvancedMarker>
                  );
                })}

                {/* Resolved District Pins */}
                {Object.values(resolvedDistricts).map((d) => {
                  const isActive = activeDistrictName === d.name;
                  return (
                    <AdvancedMarker
                      key={d.id}
                      position={{ lat: d.lat, lng: d.lng }}
                      title={d.name}
                      onClick={() => {
                        onFlyToPlace({ lat: d.lat, lng: d.lng, name: d.name });
                        onClose();
                      }}
                    >
                      <div
                        className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold shadow cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-sky-600 border-white text-white'
                            : 'bg-white border-sky-300 text-sky-900 hover:bg-sky-50'
                        }`}
                      >
                        {d.name}
                      </div>
                    </AdvancedMarker>
                  );
                })}
              </GoogleMap>
            </div>
          </div>
        )}

        {/* Footer switch between Animated 3D & Real Google Maps Satellite 3D */}
        <div className="px-5 py-3 border-t border-sky-100 bg-sky-50/60 flex items-center justify-between gap-2">
          <p className="text-[11px] text-slate-500">
            Şu anki bölge: <strong className="text-sky-900">{activeDistrictName}</strong>
          </p>
          <button
            type="button"
            onClick={onSwitchMode}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-sky-200 text-xs font-semibold text-sky-800 hover:bg-sky-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-teal-500" />
            <span>{mode === 'animated3d' ? "Uydu 3D'ye Geç" : "Animasyon 3D'ye Geç"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
