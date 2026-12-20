import * as THREE from 'three';
import { CityId, Season, TimeOfDay } from '../types/game';

export interface CityTextureSet {
  facade: THREE.CanvasTexture;
  facadeEmissive: THREE.CanvasTexture;
  roof: THREE.CanvasTexture;
  ground: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  isColor = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy || 4);
  tex.needsUpdate = true;
  return tex;
}

function createFacadePair(
  cityId: CityId,
  season: Season,
): { diffuse: HTMLCanvasElement; emissive: HTMLCanvasElement } {
  const diffuse = document.createElement('canvas');
  diffuse.width = 256;
  diffuse.height = 256;
  const ctx = diffuse.getContext('2d')!;

  const emissive = document.createElement('canvas');
  emissive.width = 256;
  emissive.height = 256;
  const ectx = emissive.getContext('2d')!;
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 256, 256);

  const palettes: Record<CityId, { wall: string; wallAlt: string; win: string; glow: string; trim: string }> = {
    istanbul: {
      wall: season === 'kis' ? '#d4d0ca' : '#efe1ce',
      wallAlt: season === 'kis' ? '#c5c0b8' : '#e0cbb1',
      win: '#344c61',
      glow: '#ffcf7a',
      trim: '#c9b39d',
    },
    antalya: {
      wall: season === 'kis' ? '#dde3e8' : '#faf3e8',
      wallAlt: season === 'kis' ? '#cdd5dc' : '#f0e2ce',
      win: '#236480',
      glow: '#ffe099',
      trim: '#d99e75',
    },
    kapadokya: {
      wall: season === 'kis' ? '#d6cec6' : '#ddb490',
      wallAlt: season === 'kis' ? '#c4bbb0' : '#cc9c76',
      win: '#4a3526',
      glow: '#ffc875',
      trim: '#b38864',
    },
    paris: {
      wall: season === 'kis' ? '#d9d6cf' : '#f2e8d5',
      wallAlt: season === 'kis' ? '#cbc7bf' : '#e5d8bf',
      win: '#2e4154',
      glow: '#ffd88f',
      trim: '#c9bfa9',
    },
    venedik: {
      wall: season === 'kis' ? '#cfcac4' : '#f5cfba',
      wallAlt: season === 'kis' ? '#beb8b2' : '#e8bda5',
      win: '#294854',
      glow: '#ffd485',
      trim: '#f5efe6',
    },
    tokyo: {
      wall: season === 'kis' ? '#667a8f' : '#d7e0ea',
      wallAlt: season === 'kis' ? '#56687c' : '#c0cddb',
      win: '#24384f',
      glow: '#ffe6ab',
      trim: '#91a4b8',
    },
    newyork: {
      wall: season === 'kis' ? '#708499' : '#c7d3de',
      wallAlt: season === 'kis' ? '#5f7387' : '#b2c2d1',
      win: '#1e354d',
      glow: '#ffe5a3',
      trim: '#8798a8',
    },
    norvec: {
      wall: season === 'kis' ? '#a64d42' : '#cc5a4b',
      wallAlt: season === 'kis' ? '#8f3f35' : '#b54b3e',
      win: '#1e3447',
      glow: '#ffd98e',
      trim: '#f5f2ed',
    },
  };

  const p = palettes[cityId];
  ctx.fillStyle = p.wall;
  ctx.fillRect(0, 0, 256, 256);

  // Soft painterly vertical & horizontal tonal wash
  for (let y = 0; y < 256; y += 8) {
    ctx.fillStyle = y % 32 === 0 ? 'rgba(255,250,240,0.08)' : 'rgba(20,18,16,0.03)';
    ctx.fillRect(0, y, 256, 3);
  }
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(255,255,255,0.1)');
  grad.addColorStop(1, 'rgba(30,25,20,0.12)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const isTowerCity = cityId === 'tokyo' || cityId === 'newyork';
  const isIstanbul = cityId === 'istanbul';
  const cols = isTowerCity ? 6 : 4;
  const rows = isTowerCity ? 7 : isIstanbul ? 5 : 4;
  const cellW = 256 / cols;
  const cellH = 256 / rows;

  for (let r = 0; r < rows; r++) {
    // Classic Istanbul stone belt course & subtle wrought-iron balcony lines
    if (isIstanbul) {
      ctx.fillStyle = season === 'kis' ? 'rgba(130,136,144,0.32)' : 'rgba(120,88,62,0.22)';
      ctx.fillRect(0, r * cellH, 256, 3);
      if (r === rows - 1) {
        // Ground-floor warm shopfront band
        ctx.fillStyle = season === 'kis' ? 'rgba(92,98,108,0.28)' : 'rgba(102,72,48,0.2)';
        ctx.fillRect(0, r * cellH + 3, 256, cellH - 3);
      }
    }

    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + cellW * (isIstanbul ? 0.24 : 0.23);
      const wy = r * cellH + cellH * (isIstanbul ? 0.2 : 0.22);
      const ww = cellW * (isIstanbul ? 0.52 : 0.54);
      const wh = cellH * (isIstanbul ? 0.58 : 0.56);

      // Soft window sill/frame
      ctx.fillStyle = p.trim;
      ctx.beginPath();
      if (isIstanbul && r < rows - 1) {
        ctx.roundRect(wx - 2, wy - 2, ww + 4, wh + 4, [ww * 0.45, ww * 0.45, 2, 2]);
      } else {
        ctx.roundRect(wx - 2, wy - 2, ww + 4, wh + 4, 2);
      }
      ctx.fill();

      const seed = (r * 17 + c * 31) % 11;
      const isLit = seed < (isTowerCity ? 5 : 4);

      ctx.fillStyle = isLit ? '#7d8287' : p.win;
      ctx.beginPath();
      if (isIstanbul && r < rows - 1) {
        ctx.roundRect(wx, wy, ww, wh, [ww * 0.4, ww * 0.4, 1, 1]);
      } else {
        ctx.roundRect(wx, wy, ww, wh, 2);
      }
      ctx.fill();

      // Subtle sky reflection sheen on windows
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(wx + 2, wy + 4, ww * 0.34, wh - 6);

      // Classic Beyoğlu/Balat wooden window mullions & wrought-iron sill rail
      if (isIstanbul) {
        ctx.fillStyle = 'rgba(250,245,235,0.45)';
        ctx.fillRect(wx + ww * 0.48, wy + 2, 1.5, wh - 2);
        ctx.fillRect(wx + 1, wy + wh * 0.48, ww - 2, 1.5);
        if ((r + c) % 2 === 0 && r > 0 && r < rows - 1) {
          ctx.fillStyle = 'rgba(42,48,56,0.58)';
          ctx.fillRect(wx - 3, wy + wh - 6, ww + 6, 2);
          for (let bx = wx - 1; bx <= wx + ww + 1; bx += 5) {
            ctx.fillRect(bx, wy + wh - 6, 1, 8);
          }
        }
      }

      if (isLit) {
        ectx.fillStyle =
          seed % 3 === 0 ? '#ffd894' : seed % 3 === 1 ? '#ffc970' : isTowerCity ? '#bae6fd' : '#ffcf88';
        ectx.beginPath();
        ectx.roundRect(wx, wy, ww, wh, isIstanbul && r < rows - 1 ? [ww * 0.4, ww * 0.4, 1, 1] : 2);
        ectx.fill();
      }
    }
  }

  return { diffuse, emissive };
}

function createRoofCanvas(cityId: CityId, season: Season): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const base =
    season === 'kis'
      ? '#e6edf5'
      : cityId === 'istanbul'
        ? '#c7684a'
        : cityId === 'antalya'
          ? '#d65d3f'
          : cityId === 'kapadokya'
            ? '#cc9d76'
            : cityId === 'paris'
              ? '#5b6f82'
              : cityId === 'venedik'
                ? '#d47050'
                : cityId === 'tokyo'
                  ? '#5b6d80'
                  : cityId === 'newyork'
                    ? '#64748b'
                    : '#3d5163';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);

  // Soft shingle ripples
  for (let y = 0; y < 128; y += 10) {
    ctx.fillStyle = y % 20 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(0, y, 128, 2);
  }
  return canvas;
}

function createGroundCanvas(baseHex: number, season: Season): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const col = new THREE.Color(baseHex);
  ctx.fillStyle = `#${col.getHexString()}`;
  ctx.fillRect(0, 0, 512, 512);

  // Soft organic painterly blotches so ground never looks flat
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 8 + Math.random() * 28;
    const light = Math.random() > 0.45;
    ctx.fillStyle =
      season === 'kis'
        ? light
          ? 'rgba(248,250,252,0.12)'
          : 'rgba(100,116,139,0.07)'
        : light
          ? 'rgba(235,230,195,0.07)'
          : 'rgba(30,45,30,0.08)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function createWaterCanvas(waterHex: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const col = new THREE.Color(waterHex);
  ctx.fillStyle = `#${col.getHexString()}`;
  ctx.fillRect(0, 0, 512, 512);

  // Soft dappled currents & glistening sea ripples
  for (let i = 0; i < 95; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const w = 22 + Math.random() * 68;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255, 255, 255, 0.11)' : 'rgba(160, 215, 240, 0.08)';
    ctx.lineWidth = 1.5 + Math.random() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + w * 0.3, y - 4, x + w * 0.7, y + 4, x + w, y);
    ctx.stroke();
  }
  return canvas;
}

export function createCityTextures(
  cityId: CityId,
  season: Season,
  groundHex: number,
  waterHex: number,
  maxAnisotropy: number,
): CityTextureSet {
  const pair = createFacadePair(cityId, season);
  const facade = configureTexture(pair.diffuse, 1, 1, maxAnisotropy, true);
  const facadeEmissive = configureTexture(pair.emissive, 1, 1, maxAnisotropy, true);
  const roof = configureTexture(createRoofCanvas(cityId, season), 2, 2, maxAnisotropy, true);
  const ground = configureTexture(createGroundCanvas(groundHex, season), 24, 24, maxAnisotropy, true);
  const water = configureTexture(createWaterCanvas(waterHex), 22, 22, maxAnisotropy, true);

  return {
    facade,
    facadeEmissive,
    roof,
    ground,
    water,
    dispose: () => {
      facade.dispose();
      facadeEmissive.dispose();
      roof.dispose();
      ground.dispose();
      water.dispose();
    },
  };
}

export function createSkyGradientTexture(
  topHex: number,
  midHex: number,
  horizonHex: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const top = `#${new THREE.Color(topHex).getHexString()}`;
  const mid = `#${new THREE.Color(midHex).getHexString()}`;
  const horizon = `#${new THREE.Color(horizonHex).getHexString()}`;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, top);
  grad.addColorStop(0.32, mid);
  grad.addColorStop(0.54, horizon);
  grad.addColorStop(1.0, horizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface TimeOfDayLighting {
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  fogColor: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  windowEmissiveIntensity: number;
  starsOpacity: number;
  exposure: number;
}

export function getTimeOfDayLighting(
  baseTop: number,
  baseMid: number,
  baseHorizon: number,
  baseSun: number,
  baseSunInt: number,
  baseHemiSky: number,
  baseHemiGround: number,
  season: Season,
  timeOfDay: TimeOfDay,
): TimeOfDayLighting {
  if (timeOfDay === 'dawn') {
    return {
      skyTop: 0x3f88d1,
      skyMid: 0xf0a6b8,
      skyHorizon: 0xffe4c7,
      fogColor: 0xf5dfd2,
      sunColor: 0xffddb5,
      sunIntensity: season === 'kis' ? 1.75 : 2.15,
      sunPos: [260, 82, -180],
      hemiSky: 0xebd0de,
      hemiGround: 0x8f7c78,
      hemiIntensity: 1.0,
      windowEmissiveIntensity: 0.25,
      starsOpacity: 0.08,
      exposure: 1.1,
    };
  }
  if (timeOfDay === 'sunset') {
    return {
      skyTop: 0x3376bf,
      skyMid: 0xf08c84,
      skyHorizon: 0xffd2a1,
      fogColor: 0xf5ccb0,
      sunColor: 0xffcc8f,
      sunIntensity: season === 'kis' ? 1.85 : 2.35,
      sunPos: [-260, 68, -210],
      hemiSky: 0xf5c2ad,
      hemiGround: 0x826d66,
      hemiIntensity: 0.96,
      windowEmissiveIntensity: 0.58,
      starsOpacity: 0.14,
      exposure: 1.1,
    };
  }
  if (timeOfDay === 'night') {
    return {
      skyTop: 0x0d2140,
      skyMid: 0x1a3860,
      skyHorizon: 0x335880,
      fogColor: 0x223e5c,
      sunColor: 0xd9eaff,
      sunIntensity: 1.05,
      sunPos: [-140, 190, -220],
      hemiSky: 0x628ec2,
      hemiGround: 0x2b394a,
      hemiIntensity: 0.85,
      windowEmissiveIntensity: 1.4,
      starsOpacity: 0.95,
      exposure: 1.08,
    };
  }
  // 'day' — crisp, bright, vivid daylight!
  return {
    skyTop: baseTop,
    skyMid: baseMid,
    skyHorizon: baseHorizon,
    fogColor: baseHorizon,
    sunColor: baseSun,
    sunIntensity: baseSunInt,
    sunPos: [180, 220, -220],
    hemiSky: baseHemiSky,
    hemiGround: baseHemiGround,
    hemiIntensity: 1.05,
    windowEmissiveIntensity: season === 'kis' ? 0.18 : 0.04,
    starsOpacity: 0,
    exposure: 1.12,
  };
}
