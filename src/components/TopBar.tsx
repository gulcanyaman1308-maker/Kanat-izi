import {
  Camera,
  Coins,
  Compass,
  Eye,
  EyeOff,
  Feather,
  Image as ImageIcon,
  ListTodo,
  Map,
  Moon,
  Radio,
  ShoppingBag,
  Sun,
  Sunrise,
  Sunset,
  User,
} from 'lucide-react';
import { getCityById } from '../data/catalog';
import {
  ActivePanel,
  CameraMode,
  CityId,
  RadioStationId,
  Season,
  TimeOfDay,
} from '../types/game';

interface TopBarProps {
  cityId: CityId;
  season: Season;
  timeOfDay: TimeOfDay;
  tokens: number;
  cameraMode: CameraMode;
  activePanel: ActivePanel;
  radioStation: RadioStationId;
  postcardCount: number;
  showTaskBar: boolean;
  showIstanbulDistricts: boolean;
  activeDistrictName?: string | null;
  onTogglePanel: (panel: Exclude<ActivePanel, 'none'>) => void;
  onToggleCamera: () => void;
  onCycleTimeOfDay: () => void;
  onCapturePostcard: () => void;
  onToggleTaskBar: () => void;
  onEnterZenMode: () => void;
}

export function TopBar({
  cityId,
  season,
  timeOfDay,
  tokens,
  cameraMode,
  activePanel,
  radioStation,
  postcardCount,
  showTaskBar,
  showIstanbulDistricts,
  activeDistrictName,
  onTogglePanel,
  onToggleCamera,
  onCycleTimeOfDay,
  onCapturePostcard,
  onToggleTaskBar,
  onEnterZenMode,
}: TopBarProps) {
  const city = getCityById(cityId);

  const navBtnClass = (isActive: boolean) =>
    `flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
      isActive
        ? 'bg-sky-500 text-white border-sky-400 shadow-sm'
        : 'bg-white/90 text-slate-700 border-sky-200/85 hover:bg-sky-50 hover:text-sky-700'
    }`;

  const TimeIcon =
    timeOfDay === 'dawn'
      ? Sunrise
      : timeOfDay === 'sunset'
        ? Sunset
        : timeOfDay === 'night'
          ? Moon
          : Sun;

  return (
    <header className="pointer-events-auto relative z-20 flex items-center justify-between gap-2 px-3 sm:px-5 py-2 bg-white/85 border-b border-sky-200/80 shadow-sm">
      {/* Zone 1: Brand + quiet city/season line */}
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="font-display text-base font-bold tracking-tight text-sky-900 whitespace-nowrap shrink-0">
          Kanat İzi
        </span>
        <div className="hidden xl:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap truncate">
          <span aria-hidden="true">·</span>
          <span className="text-sky-800 font-semibold">
            {showIstanbulDistricts && activeDistrictName ? `${city.name} · ${activeDistrictName}` : city.name}
          </span>
          <span aria-hidden="true">/</span>
          <span>{season === 'yaz' ? 'Yaz' : 'Kış'}</span>
        </div>
      </div>

      {/* Zone 2: Primary panels */}
      <nav className="flex items-center gap-1.5 overflow-x-auto">
        <button type="button" onClick={() => onTogglePanel('map')} className={navBtnClass(activePanel === 'map')}>
          <Map className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Şehirler</span>
        </button>
        {showIstanbulDistricts && (
          <button
            type="button"
            onClick={() => onTogglePanel('districts')}
            className={navBtnClass(activePanel === 'districts')}
          >
            <Compass className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Mahalleler</span>
          </button>
        )}
        <button type="button" onClick={() => onTogglePanel('birds')} className={navBtnClass(activePanel === 'birds')}>
          <Feather className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Kuşlar</span>
        </button>
        <button type="button" onClick={() => onTogglePanel('shop')} className={navBtnClass(activePanel === 'shop')}>
          <ShoppingBag className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Mağaza</span>
        </button>
        <button type="button" onClick={() => onTogglePanel('radio')} className={navBtnClass(activePanel === 'radio')}>
          <Radio className={`w-3.5 h-3.5 ${activePanel !== 'radio' && radioStation !== 'off' ? 'text-teal-500' : ''}`} />
          <span className="hidden sm:inline">Radyo</span>
        </button>
        <button type="button" onClick={() => onTogglePanel('album')} className={navBtnClass(activePanel === 'album')}>
          <ImageIcon className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Albüm</span>
          {postcardCount > 0 && (
            <span className="font-mono-num text-[10px] opacity-85">{postcardCount}</span>
          )}
        </button>
      </nav>

      {/* Zone 3: Quick ambient tools + token balance */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleTaskBar}
          title={showTaskBar ? 'Görev çubuğunu gizle' : 'Görev çubuğunu göster'}
          className={`p-1.5 rounded-xl border cursor-pointer transition-colors ${
            showTaskBar
              ? 'bg-teal-500 border-teal-400 text-white'
              : 'bg-white/90 border-sky-200/85 text-slate-600 hover:bg-sky-50'
          }`}
        >
          <ListTodo className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onCycleTimeOfDay}
          title="Günün saatini değiştir"
          className="p-1.5 rounded-xl bg-white/90 border border-sky-200/85 text-sky-600 hover:bg-sky-50 cursor-pointer transition-colors"
        >
          <TimeIcon className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onCapturePostcard}
          title="Kartpostal çek (P)"
          className="p-1.5 rounded-xl bg-white/90 border border-sky-200/85 text-rose-500 hover:bg-rose-50 cursor-pointer transition-colors"
        >
          <Camera className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleCamera}
          title="Kamera açısını değiştir (V)"
          className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-white/90 border border-sky-200/85 text-xs font-semibold text-slate-700 hover:bg-sky-50 whitespace-nowrap cursor-pointer transition-colors"
        >
          {cameraMode === 'first' ? <Eye className="w-3.5 h-3.5 text-sky-500" /> : <User className="w-3.5 h-3.5 text-teal-600" />}
          <span className="hidden lg:inline">{cameraMode === 'first' ? 'Kuş Gözü' : 'Takip'}</span>
        </button>
        <button
          type="button"
          onClick={onEnterZenMode}
          title="Sade ekran (H)"
          className="p-1.5 rounded-xl bg-white/90 border border-sky-200/85 text-slate-600 hover:bg-sky-50 cursor-pointer transition-colors"
        >
          <EyeOff className="w-3.5 h-3.5" />
        </button>
        <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 shadow-sm">
          <Coins className="w-3.5 h-3.5 text-emerald-600" />
          <span className="font-mono-num text-xs font-bold">{tokens}</span>
        </div>
      </div>
    </header>
  );
}
