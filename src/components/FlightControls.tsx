import React from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Hand,
  MapPin,
  Wind,
} from 'lucide-react';
import { ControlInputState, HudSnapshot } from '../types/game';

interface FlightControlsProps {
  inputRef: React.MutableRefObject<ControlInputState>;
  hud: HudSnapshot;
  onPerchToggle: () => void;
  onWave: () => void;
}

interface PadBtnProps {
  label: string;
  controlKey?: keyof ControlInputState;
  inputRef: React.MutableRefObject<ControlInputState>;
  children: React.ReactNode;
  className?: string;
}

function PadButton({ label, controlKey, inputRef, children, className = '' }: PadBtnProps) {
  const [active, setActive] = React.useState(false);

  const press = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setActive(true);
    if (controlKey) inputRef.current[controlKey] = true;
  };

  const release = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setActive(false);
    if (controlKey) inputRef.current[controlKey] = false;
  };

  return (
    <button
      type="button"
      aria-label={label}
      data-active={active ? 'true' : 'false'}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      className={`pad-btn flex items-center justify-center rounded-2xl border border-sky-200/90 bg-white/86 text-sky-900 shadow-md cursor-pointer touch-none ${className}`}
    >
      {children}
    </button>
  );
}

export function FlightControls({ inputRef, hud, onPerchToggle, onWave }: FlightControlsProps) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between px-4 pb-4 sm:px-6 sm:pb-5">
      {/* LEFT SIDE — Horizontal Steering Pad (Yön Tuşları Sol) */}
      <div className="pointer-events-auto flex flex-col items-center gap-1.5">
        <PadButton
          label="İleri Uç"
          controlKey="forward"
          inputRef={inputRef}
          className="w-12 h-12 sm:w-13 sm:h-13"
        >
          <ArrowUp className="w-5 h-5" />
        </PadButton>
        <div className="flex items-center gap-1.5">
          <PadButton
            label="Sola Dön"
            controlKey="left"
            inputRef={inputRef}
            className="w-12 h-12 sm:w-13 sm:h-13"
          >
            <ArrowLeft className="w-5 h-5" />
          </PadButton>
          <PadButton
            label="Yavaşla"
            controlKey="backward"
            inputRef={inputRef}
            className="w-12 h-12 sm:w-13 sm:h-13"
          >
            <ArrowDown className="w-5 h-5" />
          </PadButton>
          <PadButton
            label="Sağa Dön"
            controlKey="right"
            inputRef={inputRef}
            className="w-12 h-12 sm:w-13 sm:h-13"
          >
            <ArrowRight className="w-5 h-5" />
          </PadButton>
        </div>
      </div>

      {/* CENTER ACTION CHIPS */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 mb-1">
        {(hud.canPerch || hud.isPerched) && (
          <button
            type="button"
            onClick={onPerchToggle}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer shadow-md transition-colors ${
              hud.isPerched
                ? 'bg-emerald-500 border-emerald-400 text-white'
                : 'bg-white/92 border-emerald-300 text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>{hud.isPerched ? 'Telden Havalan (C)' : 'Tele Kon (C)'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onWave}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer shadow-md transition-colors ${
            hud.nearbyBirdName
              ? 'bg-sky-500 border-sky-400 text-white'
              : 'bg-white/88 border-sky-200/90 text-sky-900 hover:bg-sky-50'
          }`}
        >
          <Hand className="w-4 h-4" />
          <span>
            {hud.nearbyBirdName
              ? `Selam Ver: ${hud.nearbyBirdName.split(' (')[0]} (F)`
              : 'Kanat Salla (F)'}
          </span>
        </button>

        {/* Quiet live speed & altitude readout */}
        <div className="hidden md:flex items-center gap-2 px-3 py-2 rounded-xl bg-white/82 border border-sky-200/80 text-xs font-mono-num font-semibold text-sky-900 shadow-sm">
          <span>{hud.speed} km/s</span>
          <span className="text-sky-300">·</span>
          <span>{hud.altitude} m</span>
        </div>
      </div>

      {/* RIGHT SIDE — Altitude & Speed Boost Pad (Yön Tuşları Sağ) */}
      <div className="pointer-events-auto flex items-end gap-2">
        <PadButton
          label="Hızlı Uç"
          controlKey="boost"
          inputRef={inputRef}
          className="w-12 h-12 sm:w-13 sm:h-13 border-teal-300 text-teal-600"
        >
          <Wind className="w-5 h-5" />
        </PadButton>
        <div className="flex flex-col items-center gap-1.5">
          <PadButton
            label="Yüksel"
            controlKey="up"
            inputRef={inputRef}
            className="w-12 h-12 sm:w-13 sm:h-13"
          >
            <ChevronUp className="w-6 h-6" />
          </PadButton>
          <PadButton
            label="Alçal"
            controlKey="down"
            inputRef={inputRef}
            className="w-12 h-12 sm:w-13 sm:h-13"
          >
            <ChevronDown className="w-6 h-6" />
          </PadButton>
        </div>
      </div>
    </div>
  );
}
