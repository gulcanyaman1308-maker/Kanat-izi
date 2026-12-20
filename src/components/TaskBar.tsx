import { Check, ChevronDown, ChevronUp, Coins, Compass, Eye, EyeOff, ListTodo } from 'lucide-react';
import { useState } from 'react';
import { HudSnapshot, SaveData } from '../types/game';

interface TaskBarProps {
  save: SaveData;
  cityName: string;
  hud: HudSnapshot;
  onToggleCompass: () => void;
  onClaimDaily: (momentId: string) => void;
  onHide: () => void;
}

export function TaskBar({
  save,
  cityName,
  hud,
  onToggleCompass,
  onClaimDaily,
  onHide,
}: TaskBarProps) {
  const [collapsed, setCollapsed] = useState(false);

  const cityTokensCollected = save.collectedTokens[save.selectedCity]?.length || 0;
  const uncollectedTargets = hud.compassTargets.filter((t) => !t.collected);

  const dailyMoments = [
    {
      id: 'glide-20',
      label: 'Gökyüzünde süzül (20 sn)',
      done: save.daily.glideSeconds >= 20,
      progress: `${Math.min(20, Math.round(save.daily.glideSeconds))}/20`,
    },
    {
      id: 'ring-1',
      label: 'Rüzgar halkasından geç',
      done: save.daily.ringsPassed >= 1,
      progress: `${Math.min(1, save.daily.ringsPassed)}/1`,
    },
    {
      id: 'greet-1',
      label: 'Kuş arkadaşına selam ver',
      done: save.daily.greetedToday >= 1,
      progress: `${Math.min(1, save.daily.greetedToday)}/1`,
    },
    {
      id: 'perch-1',
      label: 'Bir tele konup dinlen',
      done: save.daily.perchedToday,
      progress: save.daily.perchedToday ? '1/1' : '0/1',
    },
  ];

  const unclaimedCount = dailyMoments.filter((m) => m.done && !save.daily.claimedIds.includes(m.id)).length;

  return (
    <aside className="pointer-events-auto absolute top-16 left-3 sm:left-4 z-15 w-[min(258px,74vw)] rounded-2xl bg-white/88 border border-sky-200/90 shadow-lg text-slate-800 overflow-hidden">
      {/* Header row */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-sky-50/90 border-b border-sky-200/70">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="flex items-center gap-1.5 text-xs font-bold text-sky-900 cursor-pointer min-w-0"
        >
          <ListTodo className="w-3.5 h-3.5 text-sky-600 shrink-0" />
          <span className="truncate">Görevler & Pusula</span>
          {unclaimedCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-mono-num leading-none shrink-0">
              +{unclaimedCount}
            </span>
          )}
        </button>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Görev çubuğunu aç' : 'Görev çubuğunu küçült'}
            className="p-1 rounded-lg hover:bg-sky-200/60 text-sky-700 cursor-pointer"
          >
            {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onHide}
            aria-label="Görev çubuğunu gizle"
            className="p-1 rounded-lg hover:bg-sky-200/60 text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-2.5 space-y-2.5">
          {/* Jeton Pusulası Section */}
          <div className="rounded-xl bg-sky-50/85 border border-sky-200/75 p-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-900">
                <Compass className="w-3.5 h-3.5 text-teal-600" />
                <span>{cityName} Pusulası</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-mono-num text-[11px] font-bold text-emerald-700">
                  {cityTokensCollected}/3
                </span>
                <button
                  type="button"
                  onClick={onToggleCompass}
                  title={save.showCompass ? 'Pusulayı gizle' : 'Pusulayı göster'}
                  className="p-0.5 rounded hover:bg-sky-200/70 text-sky-700 cursor-pointer"
                >
                  {save.showCompass ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                </button>
              </div>
            </div>

            {save.showCompass && (
              uncollectedTargets.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {uncollectedTargets.map((t) => {
                    const dir = Math.abs(t.angleDeg) < 22 ? '↑' : t.angleDeg > 0 ? '←' : '→';
                    return (
                      <span
                        key={t.index}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-sky-200 text-[11px] font-mono-num font-semibold text-slate-800"
                      >
                        <Coins className="w-3 h-3 text-teal-500" />
                        <span className="text-sky-600">{dir}</span>
                        <span>
                          {t.distance >= 1000 ? `${(t.distance / 1000).toFixed(1)} km` : `${t.distance} m`}
                        </span>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-emerald-700 font-medium">
                  Bu şehirdeki tüm jetonları buldun!
                </p>
              )
            )}
          </div>

          {/* Günün Görevleri Section */}
          <div className="space-y-1.5">
            {dailyMoments.map((m) => {
              const claimed = save.daily.claimedIds.includes(m.id);
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 px-1.5 py-1 rounded-lg bg-slate-50/85 border border-slate-200/70 text-[11px]"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-3.5 h-3.5 rounded-full flex items-center justify-center border shrink-0 ${
                        m.done
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : 'bg-white border-sky-300 text-transparent'
                      }`}
                    >
                      <Check className="w-2.5 h-2.5" />
                    </span>
                    <span className={`truncate ${claimed ? 'line-through text-slate-400' : 'text-slate-700'}`}>
                      {m.label}
                    </span>
                  </div>
                  {claimed ? (
                    <span className="text-[10px] font-semibold text-emerald-600 shrink-0">Alındı</span>
                  ) : m.done ? (
                    <button
                      type="button"
                      onClick={() => onClaimDaily(m.id)}
                      className="px-2 py-0.5 rounded-md bg-emerald-500 hover:bg-emerald-600 text-white font-semibold text-[10px] cursor-pointer shrink-0 transition-colors"
                    >
                      +1 Jeton
                    </button>
                  ) : (
                    <span className="font-mono-num text-[10px] text-slate-500 shrink-0">{m.progress}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
