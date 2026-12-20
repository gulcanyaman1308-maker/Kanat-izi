import { useState } from 'react';
import {
  Coins,
  Download,
  Lock,
  Moon,
  Music,
  Snowflake,
  Sun,
  Sunrise,
  Sunset,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CITIES,
  getAllBirdsForCity,
  getBirdsForCitySeason,
  getCityById,
  OUTFIT_ITEMS,
  OUTFIT_SLOT_LABELS,
  RADIO_STATIONS,
  TIME_OF_DAY_META,
} from '../data/catalog';
import {
  ActivePanel,
  CityId,
  OutfitSlot,
  RadioStationId,
  SaveData,
  Season,
  TimeOfDay,
} from '../types/game';

interface OverlayPanelsProps {
  activePanel: ActivePanel;
  save: SaveData;
  customTrackLabel: string | null;
  radioError: string | null;
  onClose: () => void;
  onSelectCity: (cityId: CityId) => void;
  onUnlockCity: (cityId: CityId) => void;
  onSelectSeason: (season: Season) => void;
  onSelectTimeOfDay: (timeOfDay: TimeOfDay) => void;
  onSelectBird: (birdId: string) => void;
  onBuyOrEquipOutfit: (outfitId: string) => void;
  onUnequipSlot: (slot: OutfitSlot) => void;
  onSelectRadioStation: (station: RadioStationId) => void;
  onVolumeChange: (vol: number) => void;
  onToggleSfx: () => void;
  onPlayCustomUrl: (url: string) => void;
  onUploadCustomFile: (file: File) => void;
  onDeletePostcard: (id: string) => void;
}

export function OverlayPanels({
  activePanel,
  save,
  customTrackLabel,
  radioError,
  onClose,
  onSelectCity,
  onUnlockCity,
  onSelectSeason,
  onSelectTimeOfDay,
  onSelectBird,
  onBuyOrEquipOutfit,
  onUnequipSlot,
  onSelectRadioStation,
  onVolumeChange,
  onToggleSfx,
  onPlayCustomUrl,
  onUploadCustomFile,
  onDeletePostcard,
}: OverlayPanelsProps) {
  const [selectedSlot, setSelectedSlot] = useState<OutfitSlot>('hat');
  const [showAllCityBirds, setShowAllCityBirds] = useState(false);
  const [customUrlInput, setCustomUrlInput] = useState('');

  if (activePanel === 'none') return null;

  const isShowcaseDrawer = activePanel === 'shop' || activePanel === 'birds';
  const currentCity = getCityById(save.selectedCity);
  const visibleBirds = showAllCityBirds
    ? getAllBirdsForCity(save.selectedCity)
    : getBirdsForCitySeason(save.selectedCity, save.selectedSeason);
  const slotItems = OUTFIT_ITEMS.filter((item) => item.slot === selectedSlot);

  return (
    <div
      className={`pointer-events-auto absolute z-20 flex flex-col bg-white/95 border border-sky-200 rounded-2xl shadow-2xl overflow-hidden text-slate-800 ${
        isShowcaseDrawer
          ? 'right-3 sm:right-5 top-16 bottom-4 w-[min(390px,92vw)]'
          : 'left-1/2 -translate-x-1/2 top-16 max-h-[calc(100vh-5.5rem)] w-[min(740px,94vw)]'
      }`}
    >
      <div className="flex items-center justify-between px-4 py-3 bg-sky-50/90 border-b border-sky-200/80 shrink-0">
        <div>
          <h2 className="font-display text-base font-bold text-sky-950">
            {activePanel === 'map' && 'Şehirler & Hava Durumu'}
            {activePanel === 'birds' && 'Kuş Seçimi'}
            {activePanel === 'shop' && 'Kıyafet Mağazası'}
            {activePanel === 'radio' && 'Uçuş Radyosu'}
            {activePanel === 'album' && 'Kartpostal Albümü'}
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {activePanel === 'map' && 'İstediğin şehre ve mevsimin havasına hemen geçebilirsin.'}
            {activePanel === 'birds' && `${currentCity.name} semalarında ${save.selectedSeason === 'yaz' ? 'yazın' : 'kışın'} uçan kuşlar`}
            {activePanel === 'shop' && 'Aldığın kıyafetler kuşunun üzerinde anında görünür.'}
            {activePanel === 'radio' && 'Klasik, pop, sakin kanallar veya kendi sevdiğin müzik.'}
            {activePanel === 'album' && 'Gökyüzünden çektiğin en güzel anılar.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Paneli kapat"
          className="p-2 rounded-xl text-slate-500 hover:text-sky-900 hover:bg-sky-200/60 cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto custom-scroll p-4 space-y-4">
        {/* ─── MAP / CITIES, SEASON & TIME ─── */}
        {activePanel === 'map' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-sky-100">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-sky-50 border border-sky-200/80">
                <button
                  type="button"
                  onClick={() => onSelectSeason('yaz')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    save.selectedSeason === 'yaz' ? 'bg-sky-500 text-white shadow-sm' : 'text-slate-600 hover:text-sky-900'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Yaz</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectSeason('kis')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    save.selectedSeason === 'kis' ? 'bg-teal-500 text-white shadow-sm' : 'text-slate-600 hover:text-sky-900'
                  }`}
                >
                  <Snowflake className="w-3.5 h-3.5" />
                  <span>Kış</span>
                </button>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-sky-50 border border-sky-200/80">
                {TIME_OF_DAY_META.map((t) => {
                  const Icon = t.id === 'dawn' ? Sunrise : t.id === 'sunset' ? Sunset : t.id === 'night' ? Moon : Sun;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTimeOfDay(t.id)}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                        save.selectedTimeOfDay === t.id
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-sky-900'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span className="hidden sm:inline">{t.short}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CITIES.map((city) => {
                const unlocked = save.unlockedCities.includes(city.id);
                const selected = save.selectedCity === city.id;
                const found = save.collectedTokens[city.id]?.length || 0;
                const seaInfo = city.seasons[save.selectedSeason];
                const canAfford = save.tokens >= city.unlockCost;

                return (
                  <div
                    key={city.id}
                    className={`flex flex-col justify-between p-3.5 rounded-xl border transition-colors ${
                      selected
                        ? 'bg-sky-50 border-sky-400 shadow-sm'
                        : 'bg-slate-50/75 border-slate-200 hover:border-sky-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-display text-sm font-bold text-slate-900">{city.name}</h3>
                          <p className="text-[11px] text-slate-500">
                            {city.region} · {seaInfo.weatherLabel}
                          </p>
                        </div>
                        <span className="font-mono-num text-[11px] font-bold text-emerald-600 shrink-0">{found}/3</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-2 leading-relaxed">{city.description}</p>
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-slate-200/80">
                      {unlocked ? (
                        <button
                          type="button"
                          onClick={() => onSelectCity(city.id)}
                          className={`w-full py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                            selected
                              ? 'bg-sky-100 text-sky-800 border border-sky-300'
                              : 'bg-sky-500 text-white hover:bg-sky-600'
                          }`}
                        >
                          {selected ? 'Şu An Buradasın' : 'Burada Uç'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onUnlockCity(city.id)}
                          disabled={!canAfford}
                          className={`w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                            canAfford
                              ? 'bg-emerald-500 text-white hover:bg-emerald-600 cursor-pointer'
                              : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Kilidi Aç ({city.unlockCost} Jeton)</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* ─── BIRDS PICKER ─── */}
        {activePanel === 'birds' && (
          <>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">
                {showAllCityBirds
                  ? 'Bu şehirdeki tüm kuşlar'
                  : save.selectedSeason === 'yaz'
                    ? 'Yazın uçan kuşlar'
                    : 'Kışın uçan kuşlar'}
              </span>
              <button
                type="button"
                onClick={() => setShowAllCityBirds((v) => !v)}
                className="text-xs font-semibold text-sky-600 hover:text-sky-800 cursor-pointer"
              >
                {showAllCityBirds ? 'Sadece Bu Mevsim' : 'Tüm Mevsimler'}
              </button>
            </div>
            <div className="space-y-2.5">
              {visibleBirds.map((bird) => {
                const selected = save.selectedBirdId === bird.id;
                return (
                  <button
                    key={bird.id}
                    type="button"
                    onClick={() => onSelectBird(bird.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-sky-50 border-sky-400 shadow-sm'
                        : 'bg-slate-50/80 border-slate-200 hover:border-sky-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                            style={{ backgroundColor: `#${bird.bodyColor.toString(16).padStart(6, '0')}` }}
                          />
                          <h3 className="font-display text-sm font-bold text-slate-900">{bird.name}</h3>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {bird.season === 'yaz' ? 'Yazın görülür' : 'Kışın görülür'} · {bird.scientificName}
                        </p>
                      </div>
                      {selected && <span className="text-[11px] font-bold text-sky-600 shrink-0">Seçili</span>}
                    </div>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed">{bird.description}</p>
                    <div className="flex items-center gap-4 mt-2.5 text-[11px] text-slate-500 font-mono-num">
                      <span>Hız: {bird.speed}</span>
                      <span>·</span>
                      <span>Süzülüş: %{Math.round(bird.glide * 100)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* ─── OUTFIT SHOP ─── */}
        {activePanel === 'shop' && (
          <>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-sky-50 border border-sky-200/80">
              {(['hat', 'scarf', 'glasses', 'back'] as OutfitSlot[]).map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setSelectedSlot(slot)}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    selectedSlot === slot ? 'bg-sky-500 text-white shadow-sm' : 'text-slate-600 hover:text-sky-900'
                  }`}
                >
                  {OUTFIT_SLOT_LABELS[slot]}
                </button>
              ))}
            </div>
            {save.equippedOutfits[selectedSlot] && (
              <button
                type="button"
                onClick={() => onUnequipSlot(selectedSlot)}
                className="w-full py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer transition-colors"
              >
                Bu parçayı çıkar (Sade görünüm)
              </button>
            )}
            <div className="space-y-2.5">
              {slotItems.map((item) => {
                const owned = save.ownedOutfits.includes(item.id);
                const equipped = save.equippedOutfits[item.slot] === item.id;
                const canAfford = save.tokens >= item.cost;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${
                      equipped ? 'bg-sky-50 border-sky-400' : 'bg-slate-50/80 border-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                          style={{ backgroundColor: `#${item.color.toString(16).padStart(6, '0')}` }}
                        />
                        <h3 className="text-sm font-bold text-slate-900 truncate">{item.name}</h3>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{item.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onBuyOrEquipOutfit(item.id)}
                      disabled={!owned && !canAfford}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        equipped
                          ? 'bg-sky-100 text-sky-800 border border-sky-300 cursor-pointer'
                          : owned
                            ? 'bg-teal-500 text-white hover:bg-teal-600 cursor-pointer'
                            : canAfford
                              ? 'bg-emerald-500 text-white hover:bg-emerald-600 cursor-pointer'
                              : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {equipped ? 'Takılı' : owned ? 'Giy' : (
                        <span className="flex items-center gap-1 font-mono-num">
                          <Coins className="w-3 h-3" />
                          {item.cost}
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* ─── RADIO ─── */}
        {activePanel === 'radio' && (
          <>
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-sky-100">
              <div className="flex items-center gap-3 flex-1">
                <button
                  type="button"
                  onClick={() => onSelectRadioStation(save.radioStation === 'off' ? 'indie' : 'off')}
                  aria-label="Radyoyu aç veya kapat"
                  className="p-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 hover:bg-sky-100 cursor-pointer"
                >
                  {save.radioStation === 'off' ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-sky-600" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={save.radioVolume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  className="flex-1 accent-sky-500 cursor-pointer"
                  aria-label="Radyo sesi"
                />
                <span className="font-mono-num text-xs font-semibold text-slate-600 w-9 text-right">
                  {Math.round(save.radioVolume * 100)}%
                </span>
              </div>
              <button
                type="button"
                onClick={onToggleSfx}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap cursor-pointer transition-colors ${
                  save.sfxEnabled
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : 'bg-slate-100 border-slate-200 text-slate-500'
                }`}
              >
                Kuş Sesleri: {save.sfxEnabled ? 'Açık' : 'Kapalı'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {RADIO_STATIONS.map((st) => {
                const active = save.radioStation === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onSelectRadioStation(active ? 'off' : st.id)}
                    className={`text-left p-3.5 rounded-xl border cursor-pointer transition-colors ${
                      active ? 'bg-sky-50 border-sky-400 shadow-sm' : 'bg-slate-50/80 border-slate-200 hover:border-sky-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-num text-xs font-bold" style={{ color: st.accentHex }}>
                        {st.frequency} FM
                      </span>
                      <span className={`text-[11px] font-medium ${active ? 'text-emerald-600' : 'text-slate-500'}`}>
                        {active ? 'Çalıyor' : st.genre}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-slate-900 mt-1">{st.name}</h3>
                    <p className="text-xs text-slate-600 mt-1">{st.description}</p>
                  </button>
                );
              })}
            </div>
            <div className="p-3.5 rounded-xl bg-sky-50/85 border border-sky-200/80 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-900">
                <Music className="w-3.5 h-3.5 text-sky-600" />
                <span>Kendi Şarkın veya Canlı Yayın Bağlantısı</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={customUrlInput}
                  onChange={(e) => setCustomUrlInput(e.target.value)}
                  placeholder="Doğrudan .mp3 / radyo akışı URL'si..."
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-white border border-sky-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (customUrlInput.trim()) onPlayCustomUrl(customUrlInput.trim());
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-sky-500 text-white text-xs font-semibold hover:bg-sky-600 cursor-pointer shrink-0"
                >
                  Çal
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-200 bg-white text-xs font-medium text-slate-700 hover:bg-sky-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-sky-600" />
                  <span>Cihazdan Şarkı Seç (MP3/WAV)</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) onUploadCustomFile(file);
                    }}
                  />
                </label>
                {customTrackLabel && save.radioStation === 'custom' && (
                  <span className="text-[11px] font-medium text-sky-700 truncate">{customTrackLabel}</span>
                )}
              </div>
              {radioError && <p className="text-xs text-rose-600">{radioError}</p>}
            </div>
          </>
        )}

        {/* ─── POSTCARD ALBUM ─── */}
        {activePanel === 'album' && (
          <>
            {save.postcards.length === 0 ? (
              <div className="py-10 text-center text-slate-600 space-y-2">
                <p className="text-sm font-bold text-slate-800">Henüz kartpostalın yok</p>
                <p className="text-xs text-slate-500">
                  Uçarken üst çubuktaki kamera simgesine (veya <span className="font-mono-num">P</span> tuşuna) basarak gökyüzü kartpostalları biriktirebilirsin.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {save.postcards.map((card) => (
                  <div key={card.id} className="rounded-xl overflow-hidden border border-sky-200 bg-white shadow-sm">
                    <img
                      src={card.dataUrl}
                      alt={`${card.cityName} — ${card.birdName}`}
                      className="w-full aspect-video object-cover block"
                    />
                    <div className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{card.cityName}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {card.birdName} · {card.createdAt}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={card.dataUrl}
                          download={`kanat-izi-${card.cityName.toLowerCase()}.jpg`}
                          className="p-1.5 rounded-lg bg-sky-50 text-sky-600 hover:bg-sky-100 cursor-pointer"
                          title="İndir"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => onDeletePostcard(card.id)}
                          className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                          title="Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
