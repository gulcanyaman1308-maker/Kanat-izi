import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { Eye, MapPin, Play, RotateCw, Snowflake, Sun } from 'lucide-react';
import { audioEngine } from './audio/audioEngine';
import { FlightControls } from './components/FlightControls';
import { IstanbulDistrictsPanel } from './components/IstanbulDistrictsPanel';
import { OverlayPanels } from './components/OverlayPanels';
import { TaskBar } from './components/TaskBar';
import { TopBar } from './components/TopBar';
import {
  getBirdById,
  getBirdsForCitySeason,
  getCityById,
  getOutfitById,
  TIME_OF_DAY_META,
} from './data/catalog';
import { ISTANBUL_DEFAULT_VIEWPORT, ResolvedGeoPlace } from './data/istanbulDistricts';
import { FlightCanvas, FlightCanvasHandle } from './scene/FlightCanvas';
import { IstanbulFlightHandle, IstanbulRealMapCanvas } from './scene/IstanbulRealMapCanvas';
import {
  ActivePanel,
  CityId,
  ControlInputState,
  HudSnapshot,
  OutfitSlot,
  PostcardItem,
  RadioStationId,
  SaveData,
  Season,
  TimeOfDay,
  ToastMessage,
} from './types/game';
import { loadSaveData, persistSaveData } from './utils/storage';

const INITIAL_HUD: HudSnapshot = {
  speed: 0,
  altitude: 44,
  isPerched: false,
  canPerch: false,
  nearbyBirdName: null,
  nearbyBirdId: null,
  nearbyBirdGreeted: false,
  waving: false,
  compassTargets: [],
  greetedCountInCity: 0,
  totalFriendsInCity: 6,
};

const TIME_ORDER: TimeOfDay[] = ['dawn', 'day', 'sunset', 'night'];
const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

export default function App() {
  const [save, setSave] = useState<SaveData>(() => loadSaveData());
  const [isPlaying, setIsPlaying] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [activePanel, setActivePanel] = useState<ActivePanel>('none');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [customTrackLabel, setCustomTrackLabel] = useState<string | null>(null);
  const [radioError, setRadioError] = useState<string | null>(null);
  const [dismissRotateHint, setDismissRotateHint] = useState(false);

  // Istanbul mode: animated 3D world by default (flying low between all 21 districts & houses)
  // Optional Google Maps Photorealistic 3D ("Uydu 3D") available with 1 click when API key exists
  const [useRealIstanbul, setUseRealIstanbul] = useState<boolean>(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [resolvedDistricts, setResolvedDistricts] = useState<Record<string, ResolvedGeoPlace>>({});
  const [resolvedTokens, setResolvedTokens] = useState<ResolvedGeoPlace[]>([]);
  const [activeDistrictName, setActiveDistrictName] = useState<string>('Galata');

  const isIstanbul = save.selectedCity === 'istanbul';
  const isRealIstanbulActive =
    isIstanbul && useRealIstanbul && Boolean(GOOGLE_MAPS_API_KEY);

  const canvasRef = useRef<FlightCanvasHandle | null>(null);
  const istanbulCanvasRef = useRef<IstanbulFlightHandle | null>(null);
  const toastSeqRef = useRef(0);
  const inputRef = useRef<ControlInputState>({
    forward: false,
    backward: false,
    left: false,
    right: false,
    up: false,
    down: false,
    boost: false,
  });

  const showToast = useCallback((title: string, detail?: string, tone: ToastMessage['tone'] = 'sky') => {
    toastSeqRef.current += 1;
    const id = toastSeqRef.current;
    setToast({ id, title, detail, tone });
  }, []);

  useEffect(() => {
    persistSaveData(save);
  }, [save]);

  useEffect(() => {
    audioEngine.setVolume(save.radioVolume);
    audioEngine.setSfxEnabled(save.sfxEnabled);
    audioEngine.setCustomErrorHandler((msg) => setRadioError(msg));
    return () => {
      audioEngine.dispose();
    };
  }, []);

  // Listen for Demo Key quota/auth events from main.tsx or Places API calls
  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const activeFlightHandle = useCallback(
    () => (isRealIstanbulActive ? istanbulCanvasRef.current : canvasRef.current),
    [isRealIstanbulActive],
  );

  const currentCity = useMemo(() => getCityById(save.selectedCity), [save.selectedCity]);
  const currentBird = useMemo(() => getBirdById(save.selectedBirdId), [save.selectedBirdId]);
  const currentTimeMeta = useMemo(
    () => TIME_OF_DAY_META.find((t) => t.id === save.selectedTimeOfDay) || TIME_OF_DAY_META[1],
    [save.selectedTimeOfDay],
  );

  const handleStartFlight = () => {
    audioEngine.unlock();
    if (save.radioStation !== 'off' && save.radioStation !== 'custom') {
      audioEngine.setStation(save.radioStation);
    }
    setIsPlaying(true);
    setActivePanel('none');
  };

  const handleTogglePanel = (panel: Exclude<ActivePanel, 'none'>) => {
    audioEngine.unlock();
    setActivePanel((prev) => (prev === panel ? 'none' : panel));
  };

  const handleToggleCamera = useCallback(() => {
    setSave((prev) => {
      const next = prev.cameraMode === 'third' ? 'first' : 'third';
      showToast(next === 'first' ? 'Kuş Gözü Görünümü' : 'Takip Kamerası', undefined, 'sky');
      return { ...prev, cameraMode: next };
    });
  }, [showToast]);

  const handleSelectTimeOfDay = (timeOfDay: TimeOfDay) => {
    setSave((prev) => ({ ...prev, selectedTimeOfDay: timeOfDay }));
    const meta = TIME_OF_DAY_META.find((t) => t.id === timeOfDay);
    if (meta) showToast(meta.label, undefined, 'sky');
  };

  const handleCycleTimeOfDay = useCallback(() => {
    setSave((prev) => {
      const idx = TIME_ORDER.indexOf(prev.selectedTimeOfDay);
      const next = TIME_ORDER[(idx + 1) % TIME_ORDER.length];
      const meta = TIME_OF_DAY_META.find((t) => t.id === next);
      if (meta) showToast(meta.label, undefined, 'sky');
      return { ...prev, selectedTimeOfDay: next };
    });
  }, [showToast]);

  const handleCapturePostcard = useCallback(() => {
    const cityLabel = currentCity.name;
    const birdLabel = currentBird.name;
    const seasonLabel = save.selectedSeason === 'yaz' ? 'Yaz' : 'Kış';
    const timeLabel = currentTimeMeta.label;
    const dataUrl = activeFlightHandle()?.capturePostcard(cityLabel, birdLabel, seasonLabel, timeLabel);
    if (!dataUrl) return;

    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 180);
    audioEngine.playPerch();

    const now = new Date();
    const createdAt = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const card: PostcardItem = {
      id: `${Date.now()}`,
      dataUrl,
      cityName: cityLabel,
      birdName: birdLabel,
      season: save.selectedSeason,
      timeOfDay: save.selectedTimeOfDay,
      createdAt,
    };

    setSave((prev) => ({
      ...prev,
      postcards: [card, ...prev.postcards].slice(0, 8),
    }));
    showToast('Kartpostal Albüme Kaydedildi', `${cityLabel} · ${timeLabel}`, 'emerald');
  }, [activeFlightHandle, currentCity.name, currentBird.name, save.selectedSeason, save.selectedTimeOfDay, currentTimeMeta.label, showToast]);

  const handleDeletePostcard = (id: string) => {
    setSave((prev) => ({
      ...prev,
      postcards: prev.postcards.filter((p) => p.id !== id),
    }));
  };

  const handleSelectSeason = (season: Season) => {
    setSave((prev) => {
      if (prev.selectedSeason === season) return prev;
      const seasonalBirds = getBirdsForCitySeason(prev.selectedCity, season);
      const nextBird = seasonalBirds[0]?.id ?? prev.selectedBirdId;
      return { ...prev, selectedSeason: season, selectedBirdId: nextBird };
    });
    showToast(
      season === 'yaz' ? 'Yaz havasına geçildi' : 'Kış havasına geçildi',
      season === 'yaz' ? 'Yazın uçan kuşlar hazır' : 'Kışın uçan kuşlar hazır',
      'sky',
    );
  };

  const handleSelectCity = (cityId: CityId) => {
    setSave((prev) => {
      const seasonalBirds = getBirdsForCitySeason(cityId, prev.selectedSeason);
      return {
        ...prev,
        selectedCity: cityId,
        selectedBirdId: seasonalBirds[0]?.id ?? prev.selectedBirdId,
      };
    });
    setActivePanel('none');
    const c = getCityById(cityId);
    showToast(`${c.name} semalarındasın`, 'Özgürce uç, rüzgarı hisset.', 'sky');
  };

  const handleUnlockCity = (cityId: CityId) => {
    const city = getCityById(cityId);
    if (save.tokens < city.unlockCost) return;
    audioEngine.playPurchase();
    setSave((prev) => {
      const seasonalBirds = getBirdsForCitySeason(cityId, prev.selectedSeason);
      return {
        ...prev,
        tokens: prev.tokens - city.unlockCost,
        unlockedCities: Array.from(new Set([...prev.unlockedCities, cityId])),
        selectedCity: cityId,
        selectedBirdId: seasonalBirds[0]?.id ?? prev.selectedBirdId,
      };
    });
    setActivePanel('none');
    showToast(`${city.name} açıldı!`, 'İyi uçuşlar!', 'emerald');
  };

  const handleSelectBird = (birdId: string) => {
    const bird = getBirdById(birdId);
    audioEngine.playChirp(bird.chirpBaseFreq, false);
    setSave((prev) => ({ ...prev, selectedBirdId: birdId }));
    showToast(`${bird.name} seçildi`, bird.season === 'yaz' ? 'Yazın görülür' : 'Kışın görülür', 'sky');
  };

  const handleBuyOrEquipOutfit = (outfitId: string) => {
    const item = getOutfitById(outfitId);
    if (!item) return;

    setSave((prev) => {
      const alreadyOwned = prev.ownedOutfits.includes(outfitId);
      if (alreadyOwned) {
        audioEngine.playPerch();
        return {
          ...prev,
          equippedOutfits: {
            ...prev.equippedOutfits,
            [item.slot]: prev.equippedOutfits[item.slot] === outfitId ? null : outfitId,
          },
        };
      }
      if (prev.tokens < item.cost) return prev;
      audioEngine.playPurchase();
      showToast(`${item.name} alındı!`, 'Kuşunun üzerinde giyili görünüyor.', 'emerald');
      return {
        ...prev,
        tokens: prev.tokens - item.cost,
        ownedOutfits: [...prev.ownedOutfits, outfitId],
        equippedOutfits: {
          ...prev.equippedOutfits,
          [item.slot]: outfitId,
        },
      };
    });
  };

  const handleUnequipSlot = (slot: OutfitSlot) => {
    setSave((prev) => ({
      ...prev,
      equippedOutfits: { ...prev.equippedOutfits, [slot]: null },
    }));
  };

  const handleSelectRadioStation = (station: RadioStationId) => {
    audioEngine.unlock();
    setRadioError(null);
    audioEngine.setStation(station);
    setSave((prev) => ({ ...prev, radioStation: station }));
  };

  const handleVolumeChange = (vol: number) => {
    audioEngine.setVolume(vol);
    setSave((prev) => ({ ...prev, radioVolume: vol }));
  };

  const handleToggleSfx = () => {
    setSave((prev) => {
      const next = !prev.sfxEnabled;
      audioEngine.setSfxEnabled(next);
      return { ...prev, sfxEnabled: next };
    });
  };

  const handleToggleTaskBar = () => {
    setSave((prev) => ({ ...prev, showTaskBar: !prev.showTaskBar }));
  };

  const handleToggleCompass = () => {
    setSave((prev) => ({ ...prev, showCompass: !prev.showCompass }));
  };

  const handleClaimDaily = (momentId: string) => {
    setSave((prev) => {
      if (prev.daily.claimedIds.includes(momentId)) return prev;
      audioEngine.playTokenCollect();
      showToast('Görev Tamamlandı!', '+1 Jeton kazandın.', 'emerald');
      return {
        ...prev,
        tokens: prev.tokens + 1,
        daily: {
          ...prev.daily,
          claimedIds: [...prev.daily.claimedIds, momentId],
        },
      };
    });
  };

  const handlePlayCustomUrl = (url: string) => {
    setRadioError(null);
    audioEngine.unlock();
    audioEngine.playCustomUrl(url);
    setCustomTrackLabel('Özel Radyo Akışı');
    setSave((prev) => ({ ...prev, radioStation: 'custom' }));
  };

  const handleUploadCustomFile = (file: File) => {
    setRadioError(null);
    audioEngine.unlock();
    const label = audioEngine.playCustomFile(file);
    setCustomTrackLabel(label);
    setSave((prev) => ({ ...prev, radioStation: 'custom' }));
  };

  const handleCollectToken = useCallback(
    (tokenIndex: number) => {
      setSave((prev) => {
        const cId = prev.selectedCity;
        const existing = prev.collectedTokens[cId] || [];
        if (existing.includes(tokenIndex)) return prev;
        const nextCityTokens = [...existing, tokenIndex];
        let bonus = 0;
        const nextDiscoveryBonus = [...prev.cityDiscoveryBonus];

        if (nextCityTokens.length === 3 && !prev.cityDiscoveryBonus.includes(cId)) {
          bonus = 2;
          nextDiscoveryBonus.push(cId);
          showToast('Tüm Jetonlar Bulundu!', '+1 Jeton ve +2 Keşif Bonusu kazandın!', 'emerald');
        } else {
          showToast('Gizli Jeton Bulundu! (+1)', `${getCityById(cId).name} · ${nextCityTokens.length}/3`, 'gold');
        }

        return {
          ...prev,
          tokens: prev.tokens + 1 + bonus,
          collectedTokens: {
            ...prev.collectedTokens,
            [cId]: nextCityTokens,
          },
          cityDiscoveryBonus: nextDiscoveryBonus,
        };
      });
    },
    [showToast],
  );

  const handleGreetFriend = useCallback(
    (friendId: string, friendName: string, isFirstTime: boolean) => {
      setSave((prev) => {
        const cId = prev.selectedCity;
        const existing = prev.greetedBirds[cId] || [];
        const nextList = isFirstTime && !existing.includes(friendId) ? [...existing, friendId] : existing;
        let bonus = 0;
        const nextFriendBonus = [...prev.cityFriendBonus];

        if (nextList.length >= 3 && !prev.cityFriendBonus.includes(cId)) {
          bonus = 1;
          nextFriendBonus.push(cId);
          showToast('Dostluk Ödülü! (+1 Jeton)', `${friendName} de sana kanat salladı!`, 'emerald');
        } else {
          showToast(`${friendName.split(' (')[0]} selamını aldı!`, 'Kanadını sallayarak karşılık verdi.', 'sky');
        }

        return {
          ...prev,
          tokens: prev.tokens + bonus,
          greetedBirds: {
            ...prev.greetedBirds,
            [cId]: nextList,
          },
          cityFriendBonus: nextFriendBonus,
          totalGreetings: prev.totalGreetings + 1,
          daily: {
            ...prev.daily,
            greetedToday: prev.daily.greetedToday + 1,
          },
        };
      });
    },
    [showToast],
  );

  const handlePassWindRing = useCallback(() => {
    setSave((prev) => ({
      ...prev,
      daily: {
        ...prev.daily,
        ringsPassed: prev.daily.ringsPassed + 1,
      },
    }));
    showToast('Rüzgar Akımı!', 'Hızlandın ve hafifçe yükseldin.', 'sky');
  }, [showToast]);

  const handleGlideProgress = useCallback((secondsDelta: number) => {
    setSave((prev) => ({
      ...prev,
      daily: {
        ...prev.daily,
        glideSeconds: Math.min(20, prev.daily.glideSeconds + secondsDelta),
      },
    }));
  }, []);

  const handlePerchAchieved = useCallback(() => {
    setSave((prev) => ({
      ...prev,
      daily: {
        ...prev.daily,
        perchedToday: true,
      },
    }));
  }, []);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const code = e.code;
      if (code === 'ArrowUp' || code === 'KeyW') inputRef.current.forward = true;
      if (code === 'ArrowDown' || code === 'KeyS') inputRef.current.backward = true;
      if (code === 'ArrowLeft' || code === 'KeyA') inputRef.current.left = true;
      if (code === 'ArrowRight' || code === 'KeyD') inputRef.current.right = true;
      if (code === 'Space' || code === 'KeyE') inputRef.current.up = true;
      if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyQ') inputRef.current.down = true;
      if (code === 'KeyB') inputRef.current.boost = true;

      if (code === 'KeyC' && isPlaying) activeFlightHandle()?.triggerPerchToggle();
      if (code === 'KeyF' && isPlaying) activeFlightHandle()?.triggerWave();
      if (code === 'KeyV') handleToggleCamera();
      if (code === 'KeyH') setZenMode((z) => !z);
      if (code === 'KeyP') handleCapturePostcard();
      if (code === 'KeyM') {
        audioEngine.unlock();
        setSave((prev) => {
          const next = prev.radioStation === 'off' ? 'indie' : 'off';
          audioEngine.setStation(next);
          return { ...prev, radioStation: next };
        });
      }
      if (code === 'Escape') {
        setActivePanel('none');
        setZenMode(false);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'ArrowUp' || code === 'KeyW') inputRef.current.forward = false;
      if (code === 'ArrowDown' || code === 'KeyS') inputRef.current.backward = false;
      if (code === 'ArrowLeft' || code === 'KeyA') inputRef.current.left = false;
      if (code === 'ArrowRight' || code === 'KeyD') inputRef.current.right = false;
      if (code === 'Space' || code === 'KeyE') inputRef.current.up = false;
      if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyQ') inputRef.current.down = false;
      if (code === 'KeyB') inputRef.current.boost = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isPlaying, activeFlightHandle, handleToggleCamera, handleCapturePostcard]);

  const handleFlyToAnimatedDistrict = useCallback(
    (districtId: string, name: string) => {
      setIsPlaying(true);
      setActiveDistrictName(name);
      canvasRef.current?.flyToDistrict?.(districtId);
      showToast(`${name} mahallesine uçuluyor`, 'Evlerin arasından özgürce süzül.', 'sky');
    },
    [showToast],
  );

  const handleFlyToIstanbulPlace = useCallback(
    (target: { lat: number; lng: number; name: string }) => {
      setIsPlaying(true);
      if (!useRealIstanbul && GOOGLE_MAPS_API_KEY) {
        setUseRealIstanbul(true);
        window.setTimeout(() => {
          istanbulCanvasRef.current?.flyToPlace(target);
        }, 300);
      } else {
        istanbulCanvasRef.current?.flyToPlace(target);
      }
      showToast(`${target.name} semalarına uçuluyor`, 'Yön tuşlarıyla istediğin an kontrolü alabilirsin.', 'sky');
    },
    [showToast, useRealIstanbul],
  );

  const appShell = (
    <div className="relative w-full h-full overflow-hidden bg-sky-100">
      {/* Case A Demo Key Quota Banner (non-blocking sticky top strip) */}
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm flex flex-wrap items-center justify-center gap-3">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          {save.selectedCity === 'istanbul' && useRealIstanbul && (
            <button
              type="button"
              onClick={() => setUseRealIstanbul(false)}
              className="px-2.5 py-1 rounded-lg bg-amber-200 hover:bg-amber-300 text-amber-950 text-xs font-semibold cursor-pointer"
            >
              Stilize 3D İstanbul&apos;a Geç
            </button>
          )}
        </div>
      )}

      {/* 100% Full-Viewport World: Real Google Maps 3D for İstanbul, Stylized Three.js for other 7 cities */}
      {isRealIstanbulActive ? (
        <IstanbulRealMapCanvas
          ref={istanbulCanvasRef}
          season={save.selectedSeason}
          timeOfDay={save.selectedTimeOfDay}
          birdId={save.selectedBirdId}
          equippedOutfits={save.equippedOutfits}
          collectedTokens={save.collectedTokens.istanbul || []}
          greetedBirdIds={save.greetedBirds.istanbul || []}
          cameraMode={save.cameraMode}
          isPlaying={isPlaying}
          activePanel={activePanel}
          inputRef={inputRef}
          onCollectToken={handleCollectToken}
          onGreetFriend={handleGreetFriend}
          onGlideProgress={handleGlideProgress}
          onPerchAchieved={handlePerchAchieved}
          onHudUpdate={setHud}
          onDistrictsResolved={setResolvedDistricts}
          onTokensResolved={setResolvedTokens}
          onActiveDistrictChange={setActiveDistrictName}
          onFallbackToStylized={() => setUseRealIstanbul(false)}
        />
      ) : (
        <FlightCanvas
          ref={canvasRef}
          cityId={save.selectedCity}
          season={save.selectedSeason}
          timeOfDay={save.selectedTimeOfDay}
          birdId={save.selectedBirdId}
          equippedOutfits={save.equippedOutfits}
          collectedTokens={save.collectedTokens[save.selectedCity] || []}
          greetedBirdIds={save.greetedBirds[save.selectedCity] || []}
          cameraMode={save.cameraMode}
          isPlaying={isPlaying}
          activePanel={activePanel}
          inputRef={inputRef}
          onCollectToken={handleCollectToken}
          onGreetFriend={handleGreetFriend}
          onPassWindRing={handlePassWindRing}
          onGlideProgress={handleGlideProgress}
          onPerchAchieved={handlePerchAchieved}
          onHudUpdate={setHud}
          onActiveDistrictChange={setActiveDistrictName}
        />
      )}

      {/* Soft peripheral vignette for "Kuş Gözü" immersion */}
      {isPlaying && save.cameraMode === 'first' && activePanel === 'none' && (
        <div
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            background:
              'radial-gradient(ellipse at center, transparent 60%, rgba(14,165,233,0.16) 100%)',
          }}
        />
      )}

      {/* Postcard shutter flash */}
      {shutterFlash && (
        <div className="pointer-events-none fixed inset-0 z-40 bg-white/75 transition-opacity duration-150" />
      )}

      {/* Zen Mode Minimal Restore Trigger */}
      {zenMode && (
        <button
          type="button"
          onClick={() => setZenMode(false)}
          className="pointer-events-auto fixed top-4 right-4 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/88 border border-sky-200 text-xs font-semibold text-sky-900 shadow-md hover:bg-white cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5 text-sky-600" />
          <span>Kontrolleri Göster (H)</span>
        </button>
      )}

      {/* Bright Light Top HUD Bar */}
      {!zenMode && (
        <TopBar
          cityId={save.selectedCity}
          season={save.selectedSeason}
          timeOfDay={save.selectedTimeOfDay}
          tokens={save.tokens}
          cameraMode={save.cameraMode}
          activePanel={activePanel}
          radioStation={save.radioStation}
          postcardCount={save.postcards.length}
          showTaskBar={save.showTaskBar}
          showIstanbulDistricts={isIstanbul}
          activeDistrictName={activeDistrictName}
          onTogglePanel={handleTogglePanel}
          onToggleCamera={handleToggleCamera}
          onCycleTimeOfDay={handleCycleTimeOfDay}
          onCapturePostcard={handleCapturePostcard}
          onToggleTaskBar={handleToggleTaskBar}
          onEnterZenMode={() => {
            setActivePanel('none');
            setZenMode(true);
          }}
        />
      )}

      {/* Live Active District Badge for İstanbul (both Animated 3D & Satellite 3D) */}
      {!zenMode && isIstanbul && isPlaying && activePanel === 'none' && (
        <button
          type="button"
          onClick={() => setActivePanel('districts')}
          className="pointer-events-auto absolute top-14 left-1/2 -translate-x-1/2 z-15 flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/92 border border-sky-200 shadow-md text-xs font-bold text-sky-900 hover:bg-sky-50 cursor-pointer whitespace-nowrap"
        >
          <MapPin className="w-3.5 h-3.5 text-rose-500" />
          <span>İstanbul · {activeDistrictName}</span>
        </button>
      )}

      {/* Clean 1-click toggle between Animated 3D & Real Google Maps Satellite 3D */}
      {!zenMode && isIstanbul && Boolean(GOOGLE_MAPS_API_KEY) && activePanel === 'none' && (
        <button
          type="button"
          onClick={() => setUseRealIstanbul((prev) => !prev)}
          className="pointer-events-auto absolute top-14 right-4 z-15 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/92 hover:bg-sky-50 border border-sky-200 text-sky-900 shadow-md text-xs font-bold cursor-pointer"
        >
          <MapPin className="w-3.5 h-3.5 text-sky-500" />
          <span>{useRealIstanbul ? 'Animasyon 3D' : 'Uydu 3D'}</span>
        </button>
      )}

      {/* Dedicated Separate Task & Token Compass Bar ("Görev çubuğu") */}
      {!zenMode && isPlaying && save.showTaskBar && activePanel === 'none' && (
        <TaskBar
          save={save}
          cityName={currentCity.name}
          hud={hud}
          onToggleCompass={handleToggleCompass}
          onClaimDaily={handleClaimDaily}
          onHide={() => setSave((prev) => ({ ...prev, showTaskBar: false }))}
        />
      )}

      {/* Bright Light Toast Notification */}
      {!zenMode && toast && (
        <div
          key={toast.id}
          className={`toast-anim pointer-events-none fixed top-20 left-1/2 z-30 px-4 py-2 rounded-2xl border shadow-lg text-center ${
            toast.tone === 'emerald'
              ? 'bg-emerald-50/95 border-emerald-300 text-emerald-900'
              : toast.tone === 'gold'
                ? 'bg-white/95 border-teal-300 text-teal-900'
                : 'bg-white/95 border-sky-300 text-sky-900'
          }`}
        >
          <p className="text-xs sm:text-sm font-bold whitespace-nowrap">{toast.title}</p>
          {toast.detail && <p className="text-[11px] text-slate-600 mt-0.5 whitespace-nowrap">{toast.detail}</p>}
        </div>
      )}

      {/* Bright, Airy Title Overlay floating cleanly over endless sunlit city */}
      {!zenMode && !isPlaying && activePanel === 'none' && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-end items-center pb-10 sm:pb-14 px-5 bg-gradient-to-t from-sky-900/30 via-transparent to-transparent">
          <div className="pointer-events-auto text-center max-w-xl px-6 py-5 rounded-3xl bg-white/84 border border-white/90 shadow-xl">
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-sky-950">
              Kanat İzi
            </h1>
            <p className="text-sm sm:text-base text-slate-700 font-medium mt-1.5">
              {currentCity.name} · {save.selectedSeason === 'yaz' ? 'Yaz' : 'Kış'} · {currentTimeMeta.label} · {currentBird.name}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartFlight}
                className="flex items-center gap-2 px-7 py-3 rounded-2xl bg-sky-500 hover:bg-sky-600 text-white font-display font-bold text-sm sm:text-base shadow-md cursor-pointer transition-colors"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Uçuşa Başla</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectSeason(save.selectedSeason === 'yaz' ? 'kis' : 'yaz')}
                className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-white hover:bg-sky-50 border border-sky-200 text-sky-900 text-sm font-semibold shadow-sm cursor-pointer transition-colors"
              >
                {save.selectedSeason === 'yaz' ? (
                  <>
                    <Snowflake className="w-4 h-4 text-teal-500" />
                    <span>Kışa Geç</span>
                  </>
                ) : (
                  <>
                    <Sun className="w-4 h-4 text-sky-500" />
                    <span>Yaza Geç</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-slate-600 mt-3">
              WASD / Ok yönlendir · Boşluk/Shift yüksel-alçal · C tele kon · F selam ver · V kuş gözü · B hızlan
            </p>
          </div>
        </div>
      )}

      {/* Dual-Side Landscape Controls */}
      {!zenMode && isPlaying && activePanel === 'none' && (
        <FlightControls
          inputRef={inputRef}
          hud={hud}
          onPerchToggle={() => activeFlightHandle()?.triggerPerchToggle()}
          onWave={() => activeFlightHandle()?.triggerWave()}
        />
      )}

      {/* Interactive Drawers / Panels */}
      {!zenMode && (
        <OverlayPanels
          activePanel={activePanel}
          save={save}
          customTrackLabel={customTrackLabel}
          radioError={radioError}
          onClose={() => setActivePanel('none')}
          onSelectCity={handleSelectCity}
          onUnlockCity={handleUnlockCity}
          onSelectSeason={handleSelectSeason}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onSelectBird={handleSelectBird}
          onBuyOrEquipOutfit={handleBuyOrEquipOutfit}
          onUnequipSlot={handleUnequipSlot}
          onSelectRadioStation={handleSelectRadioStation}
          onVolumeChange={handleVolumeChange}
          onToggleSfx={handleToggleSfx}
          onPlayCustomUrl={handlePlayCustomUrl}
          onUploadCustomFile={handleUploadCustomFile}
          onDeletePostcard={handleDeletePostcard}
        />
      )}

      {/* Interactive Istanbul 21-District Explorer & 2D Live Map (both Animated 3D & Satellite 3D) */}
      {!zenMode && isIstanbul && (
        <IstanbulDistrictsPanel
          open={activePanel === 'districts'}
          mode={isRealIstanbulActive ? 'satellite3d' : 'animated3d'}
          resolvedDistricts={resolvedDistricts}
          resolvedTokens={resolvedTokens}
          collectedTokens={save.collectedTokens.istanbul || []}
          activeDistrictName={activeDistrictName}
          currentGeo={istanbulCanvasRef.current?.getCurrentGeoPosition() || ISTANBUL_DEFAULT_VIEWPORT}
          onClose={() => setActivePanel('none')}
          onSelectAnimatedDistrict={handleFlyToAnimatedDistrict}
          onFlyToPlace={handleFlyToIstanbulPlace}
          onDistrictResolved={(place) =>
            setResolvedDistricts((prev) => ({ ...prev, [place.id]: place }))
          }
          onSwitchMode={() => {
            if (GOOGLE_MAPS_API_KEY) {
              setUseRealIstanbul((prev) => !prev);
            }
            setActivePanel('none');
          }}
        />
      )}

      {/* Mobile portrait hint */}
      {!zenMode && !dismissRotateHint && (
        <div className="sm:hidden portrait:flex hidden fixed bottom-20 left-1/2 -translate-x-1/2 z-30 items-center gap-2 px-3.5 py-2 rounded-xl bg-white/92 border border-sky-200 shadow-lg text-xs font-medium text-sky-950 whitespace-nowrap">
          <RotateCw className="w-3.5 h-3.5 text-sky-500" />
          <span>Daha rahat uçuş için telefonunu yatay çevir</span>
          <button
            type="button"
            onClick={() => setDismissRotateHint(true)}
            className="ml-1 text-sky-600 font-semibold hover:text-sky-900 cursor-pointer"
          >
            Tamam
          </button>
        </div>
      )}
    </div>
  );

  if (!GOOGLE_MAPS_API_KEY) {
    return appShell;
  }

  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY} language="tr" region="TR">
      {appShell}
    </APIProvider>
  );
}
