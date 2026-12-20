import * as THREE from 'three';
import { getBirdsForCitySeason, getCityById } from '../data/catalog';
import { Season, TimeOfDay } from '../types/game';
import { buildBirdModel } from './birdBuilder';
import { createCityTextures, createSkyGradientTexture, getTimeOfDayLighting } from './textures';
import type {
  AmbientSeagull,
  BoxCollider,
  BuiltWorld,
  CylinderCollider,
  FriendBirdEntity,
  MovingBoat,
  MovingVehicle,
  PerchSpot,
  SphereCollider,
  TokenEntity,
  WindRingEntity,
} from './worldBuilder';

export interface IstanbulDistrictAnchor {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  heading: number; // default camera heading (rad, 0 = looking north -Z)
  note: string;
}

export const ISTANBUL_WORLD_HALF = 860; // 1720m × 1720m non-resetting open city
const GRID_CELL = 40;
const TAU = Math.PI * 2;

function seeded(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Smooth winding centerline of the Bosphorus (Boğaziçi) from Sarıyer (-Z) to Marmara (+Z) */
export function istanbulChannelCenter(z: number): number {
  return Math.sin(z * 0.0042) * 58 + Math.sin(z * 0.0095 + 0.7) * 18;
}

/** Half-width of the Bosphorus channel widening naturally into the Sea of Marmara south of Salacak */
function bosphorusHalfWidth(z: number): number {
  if (z > 310) {
    // Opens dramatically into Marmara sea south of Sultanahmet & Kadıköy
    return 68 + Math.pow((z - 310) / 180, 1.55) * 115;
  }
  if (z < -360) {
    return 64 + Math.min(35, (-360 - z) * 0.06);
  }
  return 66 + Math.sin(z * 0.006 + 1.1) * 10;
}

/** Returns true if (x, z) lies inside the open Sea of Marmara southwest shoreline bay */
function isInMarmaraSouthSea(x: number, z: number): boolean {
  const eastShoreZ = 450 + Math.sin((x - 160) * 0.006) * 65;
  const westShoreZ = 480 + Math.sin((x + 360) * 0.0045) * 48 - Math.max(0, x + 150) * 0.18;
  if (x < -90 && z > westShoreZ) return true;
  if (x > 170 && z > eastShoreZ) return true;
  return false;
}

/** Golden Horn (Haliç) waterway curving west between Karaköy/Galata/Balat and Eminönü/Sultanahmet */
function isInGoldenHorn(x: number, z: number): number {
  // Returns 0..1 proximity inside water (1 = center of water, 0 = on land)
  if (x > -20 || x < -420) return 0;
  const t = THREE.MathUtils.clamp((-x - 20) / 400, 0, 1);
  const centerZ = 212 + t * 32 + Math.sin(t * Math.PI * 1.4) * 20;
  const halfW = THREE.MathUtils.lerp(32, 16, t);
  const dist = Math.abs(z - centerZ);
  if (dist >= halfW + 10) return 0;
  return THREE.MathUtils.clamp(1 - (dist - halfW + 4) / 14, 0, 1);
}

export function computeIstanbulTerrainHeight(x: number, z: number): number {
  const bc = istanbulChannelCenter(z);
  const halfW = bosphorusHalfWidth(z);
  const distB = Math.abs(x - bc);

  // Main Bosphorus strait
  if (distB < halfW) return -2.2;

  // Sea of Marmara south bays (below Bakırköy/Florya & Moda)
  if (isInMarmaraSouthSea(x, z)) return -2.2;

  // Golden Horn (Haliç)
  const ghWater = isInGoldenHorn(x, z);
  if (ghWater > 0.72) return -2.0;

  // Smooth flat coastal promenade (kordon / rıhtım)
  if (distB < halfW + 18) return 1.25;
  if (ghWater > 0.12) return 1.25;

  // Rolling iconic hills of Istanbul
  const bankT = THREE.MathUtils.clamp((distB - (halfW + 18)) / 210, 0, 1);
  const hills =
    Math.sin(x * 0.0085) * Math.cos(z * 0.0085) * 11 +
    Math.sin(x * 0.017 + 1.2) * Math.sin(z * 0.014) * 5.2;

  // European flat plains in Florya/Bakırköy west
  const westFlat = x < -380 && z > 290 ? 0.35 : 1.0;

  // Prominent Çamlıca ridge on the Asian side near (360, 80)
  const camlicaDist = Math.hypot(x - 360, z - 80);
  const camlicaBump = Math.exp(-(camlicaDist * camlicaDist) / (155 * 155)) * 46;

  // Historic Peninsula gentle ridge under Sultanahmet
  const sultDist = Math.hypot(x + 155, z - 355);
  const sultBump = Math.exp(-(sultDist * sultDist) / (130 * 130)) * 12;

  // Beyoğlu / Taksim ridge
  const beyDist = Math.hypot(x + 200, z - 60);
  const beyBump = Math.exp(-(beyDist * beyDist) / (160 * 160)) * 16;

  // Northern Sarıyer lush hillside
  const northLift = z < -300 ? THREE.MathUtils.clamp((-300 - z) / 360, 0, 1) * 18 : 0;

  // Soft Marmara coastal taper on south shore
  const southTaper =
    x < -90
      ? THREE.MathUtils.clamp((480 + Math.sin((x + 360) * 0.0045) * 48 - Math.max(0, x + 150) * 0.18 - z) / 65, 0, 1)
      : x > 170
        ? THREE.MathUtils.clamp((450 + Math.sin((x - 160) * 0.006) * 65 - z) / 65, 0, 1)
        : 1;

  const h = 1.25 + (bankT * 24 * westFlat + hills * bankT + camlicaBump + sultBump + beyBump + northLift) * southTaper;
  return Math.max(1.25, h);
}

/** 21 real Istanbul district & neighborhood anchors in stylized animated 3D world space */
export const ISTANBUL_3D_DISTRICTS: ReadonlyArray<Omit<IstanbulDistrictAnchor, 'y'>> = [
  // Avrupa · Tarihi & Boğaz
  { id: 'galata', name: 'Galata', x: -124, z: 138, heading: 0.35, note: 'Galata Kulesi & dar sokaklar' },
  { id: 'karakoy', name: 'Karaköy', x: -102, z: 192, heading: -1.2, note: 'Vapur iskelesi & liman' },
  { id: 'beyoglu', name: 'Beyoğlu', x: -186, z: 88, heading: 0.2, note: 'İstiklal Caddesi & tramvay' },
  { id: 'eminonu', name: 'Eminönü', x: -140, z: 274, heading: 2.8, note: 'Haliç kıyısı & Mısır Çarşısı' },
  { id: 'sultanahmet', name: 'Sultanahmet', x: -162, z: 365, heading: 0.05, note: 'Tarihi yarımada & 6 minare' },
  { id: 'balat', name: 'Balat', x: -292, z: 256, heading: -0.9, note: 'Renkli yamaç evleri' },
  { id: 'besiktas', name: 'Beşiktaş', x: -112, z: -42, heading: -1.45, note: 'Boğaz kıyısı & çarşı' },
  { id: 'ortakoy', name: 'Ortaköy', x: -94, z: -135, heading: -1.35, note: 'Köprü & sahil camii' },
  { id: 'bebek', name: 'Bebek', x: -118, z: -260, heading: -1.5, note: 'Boğaz koyu & yelkenliler' },
  { id: 'rumeli_hisari', name: 'Rumeli Hisarı', x: -112, z: -400, heading: -1.4, note: 'Tarihi boğaz kalesi' },
  { id: 'sariyer', name: 'Sarıyer', x: -128, z: -575, heading: -1.55, note: 'Kuzey Boğaz & korular' },

  // Avrupa · Merkez & Batı
  { id: 'taksim', name: 'Taksim', x: -214, z: 22, heading: 3.05, note: 'Meydan & nostaljik tramvay' },
  { id: 'sisli', name: 'Şişli', x: -302, z: -58, heading: -0.6, note: 'Canlı caddeler & tepeler' },
  { id: 'levent', name: 'Levent', x: -322, z: -230, heading: -0.5, note: 'Modern gökdelen silueti' },
  { id: 'bakirkoy', name: 'Bakırköy', x: -468, z: 396, heading: 2.9, note: 'Marmara sahil şeridi' },
  { id: 'florya', name: 'Florya', x: -662, z: 446, heading: 2.55, note: 'Geniş plaj & çam parkları' },

  // Anadolu Yakası
  { id: 'kuzguncuk', name: 'Kuzguncuk', x: 118, z: -102, heading: 1.55, note: 'Ahşap evler & bostan' },
  { id: 'uskudar', name: 'Üsküdar', x: 108, z: 162, heading: 1.5, note: 'Tarihi Anadolu kıyısı' },
  { id: 'salacak', name: 'Salacak', x: 106, z: 256, heading: 1.62, note: 'Kız Kulesi manzarası' },
  { id: 'kadikoy', name: 'Kadıköy', x: 176, z: 368, heading: 1.9, note: 'Canlı sahil & vapurlar' },
  { id: 'moda', name: 'Moda', x: 256, z: 442, heading: 2.5, note: 'Huzurlu burun & gün batımı' },
];

function createTurkishFlagTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 84;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e11d48';
  ctx.fillRect(0, 0, 128, 84);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(46, 42, 20, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#e11d48';
  ctx.beginPath();
  ctx.arc(52, 42, 16, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const outer = (i * 4 * Math.PI) / 5 - Math.PI / 2;
    const inner = outer + Math.PI / 5;
    const ox = 76 + Math.cos(outer) * 9;
    const oy = 42 + Math.sin(outer) * 9;
    const ix = 76 + Math.cos(inner) * 3.8;
    const iy = 42 + Math.sin(inner) * 3.8;
    if (i === 0) ctx.moveTo(ox, oy);
    else ctx.lineTo(ox, oy);
    ctx.lineTo(ix, iy);
  }
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  return m;
}

function registerBox(
  b: BoxCollider,
  boxColliders: BoxCollider[],
  boxGrid: Map<string, BoxCollider[]>,
) {
  boxColliders.push(b);
  const minCx = Math.floor(b.minX / GRID_CELL);
  const maxCx = Math.floor(b.maxX / GRID_CELL);
  const minCz = Math.floor(b.minZ / GRID_CELL);
  const maxCz = Math.floor(b.maxZ / GRID_CELL);
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const key = `${cx},${cz}`;
      let list = boxGrid.get(key);
      if (!list) {
        list = [];
        boxGrid.set(key, list);
      }
      list.push(b);
    }
  }
}

function createIstanbulVapur(flagMat: THREE.Material, windowMaterials: THREE.MeshStandardMaterial[]): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x9a6f47, roughness: 0.85 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 });
  const cabinWinMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: new THREE.Color(0xffc966),
    emissiveIntensity: 0.5,
    roughness: 0.25,
  });
  windowMaterials.push(cabinWinMat);

  g.add(makeMesh(new THREE.BoxGeometry(6.8, 2.2, 22), hullMat, 0, 1.1, 0));
  g.add(makeMesh(new THREE.ConeGeometry(4.8, 6.2, 4), hullMat, 0, 1.1, 13.6, Math.PI / 2, Math.PI / 4, 0));
  g.add(makeMesh(new THREE.BoxGeometry(7.0, 0.5, 22.4), trimMat, 0, 2.05, 0));
  g.add(makeMesh(new THREE.BoxGeometry(5.6, 2.4, 15.5), hullMat, 0, 3.3, -0.5));
  g.add(makeMesh(new THREE.BoxGeometry(5.8, 0.9, 13.8), cabinWinMat, 0, 3.4, -0.5));
  g.add(makeMesh(new THREE.BoxGeometry(6.2, 0.35, 16.5), deckMat, 0, 4.65, -0.5));
  g.add(makeMesh(new THREE.BoxGeometry(4.8, 2.0, 11.2), hullMat, 0, 5.7, -1.0));
  g.add(makeMesh(new THREE.BoxGeometry(5.0, 0.8, 9.6), cabinWinMat, 0, 5.75, -1.0));
  g.add(makeMesh(new THREE.BoxGeometry(5.2, 0.28, 12.0), yellowMat, 0, 6.8, -1.0));
  g.add(makeMesh(new THREE.BoxGeometry(3.2, 1.3, 3.2), hullMat, 0, 7.5, 3.2));
  for (const fz of [0.8, -3.2]) {
    g.add(makeMesh(new THREE.CylinderGeometry(0.65, 0.72, 3.6, 12), yellowMat, 0, 8.6, fz));
    g.add(makeMesh(new THREE.CylinderGeometry(0.67, 0.67, 0.9, 12), trimMat, 0, 10.3, fz));
  }
  g.add(makeMesh(new THREE.CylinderGeometry(0.08, 0.1, 4.6, 6), hullMat, 0, 8.6, -8.2));
  g.add(makeMesh(new THREE.PlaneGeometry(2.4, 1.5), flagMat, 1.2, 10.0, -8.2));
  // Soft foam wake trail behind ferry
  const wakeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
  const wake = makeMesh(new THREE.PlaneGeometry(7.2, 16), wakeMat, 0, 0.18, -19, -Math.PI / 2, 0, 0);
  g.add(wake);
  return g;
}

function createSailboat(): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.6, side: THREE.DoubleSide });
  g.add(makeMesh(new THREE.BoxGeometry(2.4, 1.0, 6.6), hullMat, 0, 0.5, 0));
  g.add(makeMesh(new THREE.ConeGeometry(1.7, 2.2, 4), hullMat, 0, 0.5, 4.1, Math.PI / 2, Math.PI / 4, 0));
  g.add(makeMesh(new THREE.CylinderGeometry(0.08, 0.1, 9.2, 6), new THREE.MeshStandardMaterial({ color: 0x334155 }), 0, 5.0, 0.2));
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.lineTo(0, 7.6);
  sailShape.lineTo(3.6, 0.4);
  sailShape.closePath();
  const sailGeo = new THREE.ShapeGeometry(sailShape);
  const sail = makeMesh(sailGeo, sailMat, 0.08, 1.4, 0.2, 0, -Math.PI / 2, 0);
  g.add(sail);
  return g;
}

function createAnimatedCar(color: number, headlightMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.25 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2, metalness: 0.5 });
  g.add(makeMesh(new THREE.BoxGeometry(2.1, 0.9, 4.2), bodyMat, 0, 0.6, 0));
  g.add(makeMesh(new THREE.BoxGeometry(1.85, 0.72, 2.3), winMat, 0, 1.32, -0.2));
  g.add(makeMesh(new THREE.BoxGeometry(0.42, 0.25, 0.12), headlightMat, -0.65, 0.68, 2.12));
  g.add(makeMesh(new THREE.BoxGeometry(0.42, 0.25, 0.12), headlightMat, 0.65, 0.68, 2.12));
  return g;
}

function createSeagull(center: THREE.Vector3, radius: number, speed: number, phase: number): AmbientSeagull {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
  const tipMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
  g.add(makeMesh(new THREE.ConeGeometry(0.24, 1.25, 6), whiteMat, 0, 0, 0, Math.PI / 2, 0, 0));
  const leftWing = new THREE.Group();
  leftWing.add(makeMesh(new THREE.BoxGeometry(1.65, 0.08, 0.5), whiteMat, -0.85, 0, 0, 0, -0.15, 0));
  leftWing.add(makeMesh(new THREE.BoxGeometry(0.5, 0.07, 0.32), tipMat, -1.8, 0, -0.08, 0, -0.26, 0));
  g.add(leftWing);
  const rightWing = new THREE.Group();
  rightWing.add(makeMesh(new THREE.BoxGeometry(1.65, 0.08, 0.5), whiteMat, 0.85, 0, 0, 0, 0.15, 0));
  rightWing.add(makeMesh(new THREE.BoxGeometry(0.5, 0.07, 0.32), tipMat, 1.8, 0, -0.08, 0, 0.26, 0));
  g.add(rightWing);
  g.position.copy(center);
  return { group: g, leftWing, rightWing, center: center.clone(), radius, speed, phase, bobAmp: 1.5 };
}

function addUtilityWireLine(
  parent: THREE.Group,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  heightAboveGround: number,
  perchSpots: PerchSpot[],
) {
  const y0 = computeIstanbulTerrainHeight(x0, z0);
  const y1 = computeIstanbulTerrainHeight(x1, z1);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.82 });
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x27272a });

  for (const [px, pz, py] of [[x0, z0, y0], [x1, z1, y1]]) {
    parent.add(makeMesh(new THREE.CylinderGeometry(0.24, 0.32, heightAboveGround + 1.5, 8), poleMat, px, py + heightAboveGround / 2, pz));
    parent.add(makeMesh(new THREE.BoxGeometry(3.4, 0.22, 0.22), poleMat, px, py + heightAboveGround + 0.5, pz));
  }

  const midX = (x0 + x1) / 2;
  const midZ = (z0 + z1) / 2;
  const midY = (y0 + y1) / 2 + heightAboveGround - 1.5;
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(x0, y0 + heightAboveGround + 0.4, z0),
    new THREE.Vector3(midX, midY, midZ),
    new THREE.Vector3(x1, y1 + heightAboveGround + 0.4, z1),
  );
  parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.08, 4, false), wireMat));

  for (const t of [0.28, 0.5, 0.72]) {
    perchSpots.push({
      position: curve.getPointAt(t),
      tangent: curve.getTangentAt(t).normalize(),
    });
  }
}

function createGoldenToken(index: number, pos: THREE.Vector3): TokenEntity {
  const g = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    metalness: 0.88,
    roughness: 0.16,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 0.38,
  });
  const coin = makeMesh(new THREE.CylinderGeometry(2.1, 2.1, 0.52, 24), goldMat, 0, 0, 0, Math.PI / 2, 0, 0);
  g.add(coin);
  const halo = makeMesh(
    new THREE.TorusGeometry(3.1, 0.16, 10, 28),
    new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.82 }),
    0,
    0,
    0,
  );
  g.add(halo);
  g.position.copy(pos);
  return { index, group: g, position: pos.clone(), collected: false };
}

function createSoftWindRing(index: number, pos: THREE.Vector3, rotY = 0): WindRingEntity {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  const mesh = makeMesh(new THREE.TorusGeometry(6.8, 0.28, 10, 32), mat, pos.x, pos.y, pos.z, 0, rotY, 0);
  return { index, mesh, position: pos.clone(), cooldown: 0 };
}

/** Builds a rich, colorful, 1720m × 1720m animated 3D Istanbul with all 21 real districts */
export function buildIstanbulWorld(
  season: Season,
  timeOfDay: TimeOfDay,
  collectedIndices: number[],
  maxAnisotropy: number,
): BuiltWorld {
  const city = getCityById('istanbul');
  const palette = city.seasons[season];
  const isWinter = season === 'kis';
  const group = new THREE.Group();

  const perchSpots: PerchSpot[] = [];
  const balloons: BuiltWorld['balloons'] = [];
  const boats: MovingBoat[] = [];
  const movingVehicles: MovingVehicle[] = [];
  const ambientSeagulls: AmbientSeagull[] = [];
  const auroraMeshes: THREE.Mesh[] = [];
  const boxColliders: BoxCollider[] = [];
  const boxGrid = new Map<string, BoxCollider[]>();
  const cylinderColliders: CylinderCollider[] = [];
  const sphereColliders: SphereCollider[] = [];
  const windowMaterials: THREE.MeshStandardMaterial[] = [];

  const texSet = createCityTextures('istanbul', season, palette.groundColor, palette.waterColor, maxAnisotropy);

  // Sky Dome & Sun/Moon & Stars & Clouds
  const tod = getTimeOfDayLighting(
    palette.skyTop,
    palette.skyMid,
    palette.skyHorizon,
    palette.sunColor,
    palette.sunIntensity,
    palette.hemiSky,
    palette.hemiGround,
    season,
    timeOfDay,
  );
  const skyTex = createSkyGradientTexture(tod.skyTop, tod.skyMid, tod.skyHorizon);
  const skyDomeMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(2100, 28, 18), skyDomeMat);
  group.add(skyDome);

  const sunOffset = new THREE.Vector3(tod.sunPos[0] * 3.8, tod.sunPos[1] * 3.6, tod.sunPos[2] * 3.8);
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(52, 20, 16),
    new THREE.MeshBasicMaterial({ color: tod.sunColor, fog: false }),
  );
  sunDisc.position.copy(sunOffset);
  group.add(sunDisc);

  const starCount = 520;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = seeded(i * 3) * TAU;
    const phi = Math.acos(0.12 + seeded(i * 7) * 0.86);
    const r = 1750;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 4.5,
    transparent: true,
    opacity: tod.starsOpacity,
    fog: false,
    depthWrite: false,
  });
  const starsPoints = new THREE.Points(starGeo, starMat);
  group.add(starsPoints);

  const cloudsGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: isWinter ? 0xe6eef7 : 0xffffff,
    roughness: 0.96,
    transparent: true,
    opacity: 0.88,
  });
  for (let i = 0; i < 36; i++) {
    const cg = new THREE.Group();
    const ang = (i / 36) * TAU + seeded(i) * 0.2;
    const dist = 240 + seeded(i * 5) * 900;
    cg.position.set(Math.cos(ang) * dist, 155 + seeded(i * 9) * 85, Math.sin(ang) * dist);
    for (let j = 0; j < 3 + (i % 2); j++) {
      const puff = makeMesh(new THREE.SphereGeometry(20 + (j % 2) * 10, 10, 8), cloudMat, (j - 1) * 22, (j % 2) * 4, 0);
      puff.scale.set(2.0, 0.44, 1.3);
      cg.add(puff);
    }
    cloudsGroup.add(cg);
  }
  group.add(cloudsGroup);

  // Huge continuous sculpted Istanbul terrain (2200m × 2200m)
  const terrainSize = 2200;
  const segs = 132;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position as THREE.BufferAttribute;
  const tColors = new Float32Array(tPos.count * 3);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const h = computeIstanbulTerrainHeight(x, z);
    tPos.setY(i, h);

    if (isWinter) {
      tmpCol.setHex(0xa8b9c7).lerp(new THREE.Color(0xf8fafc), THREE.MathUtils.clamp(h / 24, 0.35, 0.96));
    } else if (x < -420 && z > 370 && h < 4.5) {
      // Sunlit golden sandy beaches of Florya & Bakırköy
      tmpCol.setHex(0xe8d5a8);
    } else if (Math.abs(x - istanbulChannelCenter(z)) < bosphorusHalfWidth(z) + 18) {
      // Warm stone Bosphorus kordon/promenade
      tmpCol.setHex(0xcfc6b5);
    } else if (isInGoldenHorn(x, z) > 0.12) {
      tmpCol.setHex(0xcac2b2);
    } else if (Math.hypot(x - 145, z + 102) < 42) {
      // Kuzguncuk green bostan garden
      tmpCol.setHex(0x63994d);
    } else if (Math.hypot(x - 256, z - 442) < 62) {
      // Moda coastal park headland
      tmpCol.setHex(0x6ea05a);
    } else if (z < -300) {
      // Lush Sarıyer & Rumeli cypress forests
      tmpCol.setHex(0x5d854b).lerp(new THREE.Color(0x7ca161), (Math.sin(x * 0.02) + 1) * 0.45);
    } else {
      const grove = (Math.sin(x * 0.022 + z * 0.018) + 1) * 0.5;
      tmpCol.setHex(0xb4aa9a).lerp(new THREE.Color(0x668f54), grove * 0.58);
    }
    tColors[i * 3] = tmpCol.r;
    tColors[i * 3 + 1] = tmpCol.g;
    tColors[i * 3 + 2] = tmpCol.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
  terrainGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({
    map: texSet.ground,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // Shimmering Bosphorus & Sea of Marmara water sheet
  const waterMat = new THREE.MeshStandardMaterial({ map: texSet.water, roughness: 0.12, metalness: 0.46 });
  texSet.water.repeat.set(22, 22);
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(3400, 3400), waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(0, 0.08, 0);
  group.add(waterMesh);

  // Shared materials
  const wallMat = new THREE.MeshStandardMaterial({
    map: texSet.facade,
    emissive: new THREE.Color(0xffd28c),
    emissiveMap: texSet.facadeEmissive,
    emissiveIntensity: tod.windowEmissiveIntensity,
    roughness: 0.84,
    metalness: 0.04,
  });
  windowMaterials.push(wallMat);

  const glassTowerMat = new THREE.MeshStandardMaterial({
    color: 0xb9ddf5,
    map: texSet.facade,
    emissive: new THREE.Color(0xfef3c7),
    emissiveMap: texSet.facadeEmissive,
    emissiveIntensity: tod.windowEmissiveIntensity * 0.95,
    roughness: 0.22,
    metalness: 0.65,
  });
  windowMaterials.push(glassTowerMat);

  const roofMat = new THREE.MeshStandardMaterial({ map: texSet.roof, roughness: 0.78 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: isWinter ? 0xd9d2c7 : 0xeaddc6, roughness: 0.85 });
  const whiteMarbleMat = new THREE.MeshStandardMaterial({ color: isWinter ? 0xeef2f6 : 0xf7f2e7, roughness: 0.56 });
  const slateMat = new THREE.MeshStandardMaterial({ color: isWinter ? 0xe2eaf2 : 0x455a6e, roughness: 0.44, metalness: 0.24 });
  const darkArchMat = new THREE.MeshStandardMaterial({ color: 0x26323d, roughness: 0.72 });
  const seawallMat = new THREE.MeshStandardMaterial({ color: isWinter ? 0xbec5cc : 0xcfc6b5, roughness: 0.88 });
  const terraMat = new THREE.MeshStandardMaterial({ color: isWinter ? 0xe2e8f0 : 0xc0563c, roughness: 0.76 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.92, roughness: 0.18 });
  const bridgeSteelMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.48, roughness: 0.28 });
  const bridgeDeckMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65 });
  const flagTex = createTurkishFlagTexture();
  const flagMat = new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xffefc2,
    emissive: new THREE.Color(0xffb84d),
    emissiveIntensity: 0.68,
    roughness: 0.28,
  });
  windowMaterials.push(lanternMat);

  // Build district anchors with exact terrain Y
  const districtAnchors: IstanbulDistrictAnchor[] = ISTANBUL_3D_DISTRICTS.map((d) => ({
    ...d,
    y: computeIstanbulTerrainHeight(d.x, d.z),
  }));

  // Helper to ensure buildings stay cleanly clear of hero plazas, tram corridor & bridge deck
  const isClearSpot = (x: number, z: number, minPad = 24): boolean => {
    if (computeIstanbulTerrainHeight(x, z) < 1.35) return false;
    if (Math.hypot(x + 124, z - 138) < 28 + minPad * 0.25) return false; // Galata Tower plaza
    if (Math.hypot(x + 162, z - 365) < 58) return false; // Sultanahmet Mosque terrace
    if (Math.hypot(x - 360, z - 80) < 38) return false; // Çamlıca Tower
    if (Math.hypot(x + 94, z + 135) < 24) return false; // Ortaköy Mosque
    if (Math.hypot(x + 112, z + 400) < 42) return false; // Rumeli Hisarı
    if (Math.hypot(x + 214, z - 22) < 28) return false; // Taksim Square
    // İstiklal Avenue tram street corridor from Taksim (-214, 22) to Galata (-152, 134)
    const tx0 = -214;
    const tz0 = 22;
    const tx1 = -152;
    const tz1 = 134;
    const vx = tx1 - tx0;
    const vz = tz1 - tz0;
    const lenSq = vx * vx + vz * vz;
    const proj = THREE.MathUtils.clamp(((x - tx0) * vx + (z - tz0) * vz) / lenSq, 0, 1);
    if (Math.hypot(x - (tx0 + proj * vx), z - (tz0 + proj * vz)) < 13) return false;
    // 15 Temmuz Bridge deck corridor
    if (Math.abs(z + 150) < 24 && Math.abs(x) < 180) return false;
    // Galata Bridge corridor
    if (Math.abs(x + 112) < 22 && z > 175 && z < 268) return false;
    // Kuzguncuk bostan garden
    if (Math.hypot(x - 145, z + 102) < 22) return false;
    return true;
  };

  // ---- 1. WATERFRONT STONE SEAWALLS along Bosphorus ----
  const railMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  for (let z = -660; z <= 390; z += 36) {
    const bc = istanbulChannelCenter(z);
    const nbc = istanbulChannelCenter(z + 36);
    const yaw = Math.atan2(nbc - bc, 36);
    const hw = bosphorusHalfWidth(z);
    for (const side of [-1, 1]) {
      const sx = bc + side * (hw + 2.5);
      // Skip seawall across Golden Horn mouth on Europe
      if (side === -1 && z > 180 && z < 245) continue;
      group.add(makeMesh(new THREE.BoxGeometry(3.2, 2.5, 38), seawallMat, sx, 0.35, z + 18, 0, yaw, 0));
      group.add(makeMesh(new THREE.BoxGeometry(0.45, 0.9, 38), railMat, sx - side * 1.2, 1.9, z + 18, 0, yaw, 0));
    }
  }

  // ---- 2. MASSIVE INSTANCED NEIGHBORHOODS (1,800+ colorful houses arranged by real district!) ----
  interface HouseSpec {
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    d: number;
    tint: number;
    ry: number;
  }
  const houses: HouseSpec[] = [];
  const towers: HouseSpec[] = [];

  const warmPal = [0xfff0dd, 0xf2d5b8, 0xe8b695, 0xf4c4ae, 0xf6d8b5, 0xe7d3be, 0xfad2cf];
  const balatPal = [0xf472b6, 0x38bdf8, 0xfbbf24, 0x34d399, 0xfb7185, 0xa78bfa, 0xfef08a, 0xfde68a];
  const yaliPal = [0xfef3c7, 0xfde2e4, 0xe0f2fe, 0xdcfce7, 0xfce7cf, 0xfecdd3];
  const kuzgunPal = [0xfef08a, 0xbae6fd, 0xfbcfe8, 0xa7f3d0, 0xfed7aa, 0xe2e8f0];
  const anatoliaPal = [0xfdebd0, 0xf5cba7, 0xfff5e4, 0xe8d5c4, 0xd9e8dc, 0xf7dc6f];
  const coastPal = [0xffffff, 0xfef3c7, 0xe0f2fe, 0xfce7f3, 0xf1f5f9];
  const towerPal = [0x93c5fd, 0xbae6fd, 0xcbd5e1, 0xa5f3fc, 0xe0f2fe];

  // Helper to populate a lively district cluster with real street-canyon gaps!
  const fillCluster = (
    cx: number,
    cz: number,
    rx: number,
    rz: number,
    count: number,
    pal: number[],
    hMin: number,
    hMax: number,
    wMin: number,
    wMax: number,
    seedBase: number,
    isGlass = false,
  ) => {
    for (let i = 0; i < count; i++) {
      const s = seedBase + i * 19;
      // Gently align buildings along loose neighborhood grid avenues so birds swoop between streets!
      const px = cx + (seeded(s) - 0.5) * rx * 2;
      const pz = cz + (seeded(s + 5) - 0.5) * rz * 2;
      const gx = Math.round(px / 18) * 18 + (seeded(s + 9) - 0.5) * 4;
      const gz = Math.round(pz / 18) * 18 + (seeded(s + 11) - 0.5) * 4;
      if (!isClearSpot(gx, gz, 10)) continue;
      const gy = computeIstanbulTerrainHeight(gx, gz);
      const spec: HouseSpec = {
        x: gx,
        y: gy,
        z: gz,
        w: wMin + seeded(s + 3) * (wMax - wMin),
        h: hMin + seeded(s + 7) * (hMax - hMin),
        d: wMin + seeded(s + 13) * (wMax - wMin),
        tint: pal[i % pal.length],
        ry: (seeded(s + 17) - 0.5) * 0.25,
      };
      if (isGlass) towers.push(spec);
      else houses.push(spec);
    }
  };

  // Avrupa Tarihi & Boğaz
  fillCluster(-124, 138, 82, 66, 135, warmPal, 10, 21, 9, 13, 101); // Galata
  fillCluster(-106, 188, 56, 36, 55, warmPal, 11, 20, 9, 14, 202); // Karaköy
  fillCluster(-190, 88, 92, 68, 165, warmPal, 13, 25, 9, 14, 303); // Beyoğlu
  fillCluster(-140, 290, 74, 48, 95, warmPal, 9, 18, 9, 13, 404); // Eminönü
  fillCluster(-162, 370, 98, 76, 135, warmPal, 8, 17, 9, 13, 505); // Sultanahmet
  fillCluster(-292, 266, 98, 66, 180, balatPal, 9, 18, 8, 11.5, 606); // Balat (vivid pastel!)
  fillCluster(-120, -45, 76, 56, 120, warmPal, 12, 24, 9, 13, 707); // Beşiktaş
  fillCluster(-108, -142, 64, 52, 85, yaliPal, 9, 19, 9, 13, 808); // Ortaköy
  fillCluster(-132, -262, 72, 64, 95, yaliPal, 9, 18, 9, 13, 909); // Bebek
  fillCluster(-132, -400, 68, 56, 55, yaliPal, 8, 16, 9, 12, 1010); // Rumeli Hisarı
  fillCluster(-152, -575, 110, 92, 115, yaliPal, 8, 16, 8.5, 12, 1111); // Sarıyer

  // Avrupa Merkez & Batı
  fillCluster(-224, 15, 76, 56, 110, warmPal, 14, 28, 10, 14, 1212); // Taksim
  fillCluster(-306, -58, 105, 86, 145, anatoliaPal, 18, 42, 11, 16, 1313); // Şişli
  fillCluster(-322, -230, 108, 92, 52, towerPal, 38, 102, 13, 22, 1414, true); // Levent skyscrapers!
  fillCluster(-468, 396, 128, 88, 135, coastPal, 10, 24, 10, 14, 1515); // Bakırköy
  fillCluster(-662, 432, 118, 72, 85, coastPal, 7, 15, 10, 14, 1616); // Florya

  // Anadolu Yakası
  fillCluster(132, -102, 72, 64, 95, kuzgunPal, 9, 17, 8.5, 12, 1717); // Kuzguncuk
  fillCluster(145, 160, 96, 84, 145, anatoliaPal, 10, 21, 9, 13, 1818); // Üsküdar
  fillCluster(136, 256, 68, 56, 80, yaliPal, 9, 18, 9, 13, 1919); // Salacak
  fillCluster(192, 368, 106, 84, 155, anatoliaPal, 11, 24, 9.5, 14, 2020); // Kadıköy
  fillCluster(264, 432, 76, 56, 80, coastPal, 9, 18, 9, 13, 2121); // Moda

  // Scatter connecting European & Asian hillside villas so no awkward blank gaps appear between districts!
  fillCluster(-255, 138, 85, 65, 60, warmPal, 10, 22, 9, 13, 2222);
  fillCluster(240, 28, 110, 120, 90, anatoliaPal, 9, 20, 9, 13, 2323);
  fillCluster(225, -240, 95, 140, 85, yaliPal, 8, 17, 9, 13, 2424);
  fillCluster(-380, 325, 95, 65, 65, coastPal, 9, 20, 9.5, 13.5, 2525);

  const buildInstancedHouses = (list: HouseSpec[], mat: THREE.MeshStandardMaterial, pitched: boolean) => {
    if (list.length === 0) return;
    const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
    const roofGeo = pitched ? new THREE.ConeGeometry(0.76, 1, 4) : new THREE.BoxGeometry(1.03, 1, 1.03);
    if (pitched) roofGeo.rotateY(Math.PI / 4);
    const bodies = new THREE.InstancedMesh(bodyGeo, mat, list.length);
    const roofs = new THREE.InstancedMesh(roofGeo, pitched ? roofMat : slateMat, list.length);
    bodies.receiveShadow = true;
    roofs.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    list.forEach((b, idx) => {
      dummy.position.set(b.x, b.y + b.h / 2 - 2.2, b.z);
      dummy.rotation.set(0, b.ry, 0);
      dummy.scale.set(b.w, b.h + 4.4, b.d);
      dummy.updateMatrix();
      bodies.setMatrixAt(idx, dummy.matrix);
      col.setHex(b.tint);
      bodies.setColorAt(idx, col);

      const rh = pitched ? Math.min(3.6, b.w * 0.34) : 1.1;
      dummy.position.set(b.x, b.y + b.h + rh / 2, b.z);
      dummy.scale.set(b.w, rh, b.d);
      dummy.updateMatrix();
      roofs.setMatrixAt(idx, dummy.matrix);

      registerBox(
        {
          minX: b.x - b.w * 0.5,
          maxX: b.x + b.w * 0.5,
          minY: b.y - 2,
          maxY: b.y + b.h + rh,
          minZ: b.z - b.d * 0.5,
          maxZ: b.z + b.d * 0.5,
        },
        boxColliders,
        boxGrid,
      );
    });
    bodies.computeBoundingSphere();
    roofs.computeBoundingSphere();
    group.add(bodies);
    group.add(roofs);
  };

  buildInstancedHouses(houses, wallMat, true);
  buildInstancedHouses(towers, glassTowerMat, false);

  // ---- 3. HERO LANDMARKS ----
  // A) Galata Kulesi (-124, 138)
  const gx = -124;
  const gz = 138;
  const gy = computeIstanbulTerrainHeight(gx, gz);
  const galata = new THREE.Group();
  galata.position.set(gx, gy, gz);
  galata.add(makeMesh(new THREE.CylinderGeometry(12.2, 13.8, 4.2, 14), seawallMat, 0, 2.1, 0));
  galata.add(makeMesh(new THREE.CylinderGeometry(9.4, 10.6, 5.2, 24), stoneMat, 0, 6.2, 0));
  galata.add(makeMesh(new THREE.CylinderGeometry(7.2, 8.6, 38, 28), stoneMat, 0, 26.5, 0));
  for (const bandY of [18, 29, 39]) {
    galata.add(makeMesh(new THREE.CylinderGeometry(7.8, 7.8, 0.9, 28), seawallMat, 0, bandY, 0));
  }
  for (let wi = 0; wi < 8; wi++) {
    const a = (wi / 8) * TAU;
    galata.add(makeMesh(new THREE.BoxGeometry(1.4, 3.2, 0.8), darkArchMat, Math.sin(a) * 7.6, 34, Math.cos(a) * 7.6, 0, a, 0));
  }
  galata.add(makeMesh(new THREE.CylinderGeometry(9.8, 7.6, 2.8, 28), stoneMat, 0, 46.2, 0));
  galata.add(makeMesh(new THREE.TorusGeometry(9.4, 0.22, 8, 28), darkArchMat, 0, 48.6, 0, Math.PI / 2, 0, 0));
  galata.add(makeMesh(new THREE.CylinderGeometry(6.8, 6.8, 8.5, 24), stoneMat, 0, 51.5, 0));
  for (let ai = 0; ai < 12; ai++) {
    const a = (ai / 12) * TAU;
    galata.add(makeMesh(new THREE.BoxGeometry(1.6, 4.2, 0.8), lanternMat, Math.sin(a) * 6.6, 51.5, Math.cos(a) * 6.6, 0, a, 0));
  }
  galata.add(makeMesh(new THREE.ConeGeometry(7.4, 21, 28), slateMat, 0, 66.2, 0));
  galata.add(makeMesh(new THREE.CylinderGeometry(0.16, 0.48, 7.2, 10), goldMat, 0, 79.4, 0));
  group.add(galata);
  cylinderColliders.push({ x: gx, z: gz, radius: 10.2, maxY: gy + 82 });

  // B) Kız Kulesi (Maiden's Tower — Salacak islet)
  const kx = istanbulChannelCenter(258) + 28;
  const kz = 258;
  const kiz = new THREE.Group();
  kiz.position.set(kx, 0, kz);
  kiz.add(makeMesh(new THREE.CylinderGeometry(12.2, 16.5, 3.2, 14), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.96 }), 0, 0.6, 0));
  kiz.add(makeMesh(new THREE.CylinderGeometry(10.8, 11.4, 2.0, 12), seawallMat, 0, 2.4, 0));
  kiz.add(makeMesh(new THREE.CylinderGeometry(7.0, 7.5, 7.2, 8), whiteMarbleMat, 0, 6.8, 0));
  kiz.add(makeMesh(new THREE.ConeGeometry(8.8, 3.6, 8), terraMat, 0, 12.1, 0));
  kiz.add(makeMesh(new THREE.CylinderGeometry(3.2, 4.1, 14.5, 8), whiteMarbleMat, 0, 18.0, 0));
  kiz.add(makeMesh(new THREE.CylinderGeometry(2.4, 2.4, 3.6, 12), lanternMat, 0, 27.6, 0));
  kiz.add(makeMesh(new THREE.SphereGeometry(2.8, 16, 10, 0, TAU, 0, Math.PI / 2), slateMat, 0, 29.2, 0));
  kiz.add(makeMesh(new THREE.ConeGeometry(1.9, 6.5, 12), slateMat, 0, 34.0, 0));
  kiz.add(makeMesh(new THREE.CylinderGeometry(0.1, 0.25, 3.5, 8), goldMat, 0, 38.4, 0));
  kiz.add(makeMesh(new THREE.CylinderGeometry(0.12, 0.16, 7.5, 6), whiteMarbleMat, 8.8, 6.2, 4.0));
  kiz.add(makeMesh(new THREE.PlaneGeometry(3.2, 2.0), flagMat, 10.4, 9.0, 4.0));
  group.add(kiz);
  cylinderColliders.push({ x: kx, z: kz, radius: 8.2, maxY: 40 });

  // C) Sultanahmet Grand Imperial Mosque (-162, 365)
  const mx = -162;
  const mz = 365;
  const my = computeIstanbulTerrainHeight(mx, mz);
  const mosque = new THREE.Group();
  mosque.position.set(mx, my, mz);
  mosque.add(makeMesh(new THREE.BoxGeometry(62, 3.2, 76), seawallMat, 0, 1.6, 10));
  for (const [ax, az] of [
    [-22, 30], [-14, 30], [-6, 30], [6, 30], [14, 30], [22, 30],
    [-22, 42], [-14, 42], [-6, 42], [0, 42], [6, 42], [14, 42], [22, 42],
  ]) {
    mosque.add(makeMesh(new THREE.BoxGeometry(5.5, 6.5, 5.5), stoneMat, ax, 6.2, az));
    mosque.add(makeMesh(new THREE.SphereGeometry(2.4, 12, 8, 0, TAU, 0, Math.PI / 2), slateMat, ax, 9.4, az));
  }
  mosque.add(makeMesh(new THREE.BoxGeometry(36, 15.5, 36), stoneMat, 0, 10.6, 0));
  mosque.add(makeMesh(new THREE.CylinderGeometry(13.2, 13.6, 4.5, 24), stoneMat, 0, 20.0, 0));
  mosque.add(makeMesh(new THREE.SphereGeometry(13.0, 28, 16, 0, TAU, 0, Math.PI / 2), slateMat, 0, 22.0, 0));
  mosque.add(makeMesh(new THREE.CylinderGeometry(0.18, 0.4, 5.2, 8), goldMat, 0, 36.8, 0));
  for (const [dx, dz] of [[-12.5, 0], [12.5, 0], [0, -12.5], [0, 12.5]]) {
    mosque.add(makeMesh(new THREE.SphereGeometry(7.2, 16, 10, 0, TAU, 0, Math.PI / 2), slateMat, dx, 18.0, dz));
  }
  const minaretCoords: Array<[number, number, number]> = [
    [-20, -18, 48], [20, -18, 48], [-20, 18, 48], [20, 18, 48], [-23, 45, 39], [23, 45, 39],
  ];
  for (const [minX, minZ, minH] of minaretCoords) {
    mosque.add(makeMesh(new THREE.BoxGeometry(3.8, 7.5, 3.8), stoneMat, minX, 6.2, minZ));
    mosque.add(makeMesh(new THREE.CylinderGeometry(1.05, 1.55, minH, 12), stoneMat, minX, 3.0 + minH / 2, minZ));
    mosque.add(makeMesh(new THREE.ConeGeometry(1.25, 10.5, 12), slateMat, minX, 3.0 + minH + 5.2, minZ));
    cylinderColliders.push({ x: mx + minX, z: mz + minZ, radius: 2.3, maxY: my + minH + 14 });
  }
  const mahyaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-20, 42, 18),
    new THREE.Vector3(0, 38.5, 18),
    new THREE.Vector3(20, 42, 18),
  ]);
  mosque.add(new THREE.Mesh(new THREE.TubeGeometry(mahyaCurve, 18, 0.24, 6, false), lanternMat));
  group.add(mosque);
  registerBox({ minX: mx - 20, maxX: mx + 20, minY: my, maxY: my + 34, minZ: mz - 20, maxZ: mz + 20 }, boxColliders, boxGrid);

  // D) Ortaköy Mosque right next to the 15 Temmuz Bridge
  const oz = -132;
  const ox = istanbulChannelCenter(oz) - bosphorusHalfWidth(oz) - 8;
  const oy = computeIstanbulTerrainHeight(ox, oz);
  const ortakoy = new THREE.Group();
  ortakoy.position.set(ox, oy, oz);
  ortakoy.add(makeMesh(new THREE.BoxGeometry(20, 2.2, 22), whiteMarbleMat, 0, 1.1, 0));
  ortakoy.add(makeMesh(new THREE.BoxGeometry(13.5, 10.5, 13.5), whiteMarbleMat, 0, 7.2, 0));
  ortakoy.add(makeMesh(new THREE.CylinderGeometry(5.8, 6.0, 2.6, 18), whiteMarbleMat, 0, 13.5, 0));
  ortakoy.add(makeMesh(new THREE.SphereGeometry(5.8, 20, 12, 0, TAU, 0, Math.PI / 2), slateMat, 0, 14.5, 0));
  for (const sideZ of [-7.5, 7.5]) {
    ortakoy.add(makeMesh(new THREE.CylinderGeometry(0.65, 0.92, 26, 10), whiteMarbleMat, -6.5, 15.0, sideZ));
    ortakoy.add(makeMesh(new THREE.ConeGeometry(0.8, 5.5, 10), slateMat, -6.5, 30.5, sideZ));
  }
  group.add(ortakoy);
  registerBox({ minX: ox - 10, maxX: ox + 10, minY: oy, maxY: oy + 20, minZ: oz - 11, maxZ: oz + 11 }, boxColliders, boxGrid);

  // E) Rumeli Hisarı Medieval Fortress (-106, -400)
  const rx = istanbulChannelCenter(-400) - bosphorusHalfWidth(-400) - 22;
  const rz = -400;
  const ry = computeIstanbulTerrainHeight(rx, rz);
  const fortress = new THREE.Group();
  fortress.position.set(rx, ry, rz);
  const fortStone = new THREE.MeshStandardMaterial({ color: isWinter ? 0xbec5cc : 0xb8ad9b, roughness: 0.9 });
  const towerOffsets: Array<[number, number, number, number]> = [
    [16, -22, 8.5, 29], [16, 22, 8.0, 27], [-18, 0, 9.2, 34],
  ];
  towerOffsets.forEach(([tx, tz, tr, th]) => {
    fortress.add(makeMesh(new THREE.CylinderGeometry(tr, tr + 1.0, th, 16), fortStone, tx, th / 2, tz));
    fortress.add(makeMesh(new THREE.CylinderGeometry(tr + 0.5, tr + 0.5, 2.2, 16), seawallMat, tx, th + 0.6, tz));
    cylinderColliders.push({ x: rx + tx, z: rz + tz, radius: tr + 0.8, maxY: ry + th + 2 });
  });
  fortress.add(makeMesh(new THREE.BoxGeometry(3.2, 15, 44), fortStone, 16, 7.5, 0));
  fortress.add(makeMesh(new THREE.BoxGeometry(36, 14, 3.2), fortStone, -1, 7.0, -14, 0, 0.45, 0));
  fortress.add(makeMesh(new THREE.BoxGeometry(36, 14, 3.2), fortStone, -1, 7.0, 14, 0, -0.45, 0));
  group.add(fortress);

  // F) 15 Temmuz Şehitler Köprüsü + ANIMATED CARS!
  const bridgeZ = -150;
  const bridgeMidX = istanbulChannelCenter(bridgeZ);
  const bridgeHalfW = bosphorusHalfWidth(bridgeZ);
  const westTowerX = bridgeMidX - (bridgeHalfW - 4);
  const eastTowerX = bridgeMidX + (bridgeHalfW - 4);
  const deckW = (bridgeHalfW + 58) * 2;
  const deckY = 25.5;
  group.add(makeMesh(new THREE.BoxGeometry(deckW, 2.6, 16), bridgeDeckMat, bridgeMidX, deckY, bridgeZ));
  group.add(makeMesh(new THREE.BoxGeometry(deckW, 0.65, 16.8), bridgeSteelMat, bridgeMidX, deckY + 1.2, bridgeZ));
  group.add(makeMesh(new THREE.BoxGeometry(deckW - 8, 0.48, 0.48), lanternMat, bridgeMidX, deckY + 1.9, bridgeZ - 7.8));
  group.add(makeMesh(new THREE.BoxGeometry(deckW - 8, 0.48, 0.48), lanternMat, bridgeMidX, deckY + 1.9, bridgeZ + 7.8));
  registerBox(
    { minX: bridgeMidX - deckW / 2, maxX: bridgeMidX + deckW / 2, minY: deckY - 3, maxY: deckY + 3, minZ: bridgeZ - 9, maxZ: bridgeZ + 9 },
    boxColliders,
    boxGrid,
  );
  for (const tx of [westTowerX, eastTowerX]) {
    for (const tz of [bridgeZ - 7.2, bridgeZ + 7.2]) {
      group.add(makeMesh(new THREE.BoxGeometry(3.5, 82, 3.5), bridgeSteelMat, tx, 41, tz));
    }
    for (const by of [30, 52, 75]) {
      group.add(makeMesh(new THREE.BoxGeometry(4.0, 3.2, 17.5), bridgeSteelMat, tx, by, bridgeZ));
    }
    group.add(makeMesh(new THREE.SphereGeometry(1.05, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf43f5e }), tx, 83.2, bridgeZ - 7.2));
    group.add(makeMesh(new THREE.SphereGeometry(1.05, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf43f5e }), tx, 83.2, bridgeZ + 7.2));
    registerBox({ minX: tx - 2.8, maxX: tx + 2.8, minY: 0, maxY: 84, minZ: bridgeZ - 9, maxZ: bridgeZ + 9 }, boxColliders, boxGrid);
  }
  const bridgeGlowMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: new THREE.Color(0x38bdf8),
    emissiveIntensity: 0.48,
    roughness: 0.28,
  });
  windowMaterials.push(bridgeGlowMat);
  for (const cz of [bridgeZ - 7.2, bridgeZ + 7.2]) {
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bridgeMidX - deckW / 2, deckY + 1.8, cz),
      new THREE.Vector3(westTowerX, 80.5, cz),
      new THREE.Vector3(bridgeMidX, deckY + 5.2, cz),
      new THREE.Vector3(eastTowerX, 80.5, cz),
      new THREE.Vector3(bridgeMidX + deckW / 2, deckY + 1.8, cz),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 44, 0.52, 6, false), bridgeGlowMat));
    for (let si = 0; si < 14; si++) {
      const u0 = THREE.MathUtils.lerp(0.24, 0.76, si / 14);
      const u1 = THREE.MathUtils.lerp(0.24, 0.76, (si + 1) / 14);
      const topP = cableCurve.getPointAt(si % 2 === 0 ? u0 : u1);
      const botX = THREE.MathUtils.lerp(westTowerX + 2, eastTowerX - 2, (si + 0.5) / 14);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(topP, new THREE.Vector3(botX, deckY + 1.2, cz)), 1, 0.16, 4, false), bridgeSteelMat));
    }
  }

  // Animated cars gliding both directions across 15 Temmuz Bridge!
  const carColors = [0xf8fafc, 0xef4444, 0x3b82f6, 0xfacc15, 0x10b981, 0x64748b];
  for (let i = 0; i < 12; i++) {
    const laneDir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const car = createAnimatedCar(carColors[i % carColors.length], lanternMat);
    const startX = bridgeMidX - deckW / 2 + 12;
    const endX = bridgeMidX + deckW / 2 - 12;
    const laneZ = bridgeZ + (laneDir === 1 ? 3.2 : -3.2);
    const t = i / 12;
    car.position.set(THREE.MathUtils.lerp(startX, endX, t), deckY + 1.4, laneZ);
    car.rotation.y = laneDir === 1 ? Math.PI / 2 : -Math.PI / 2;
    group.add(car);
    movingVehicles.push({
      group: car,
      start: new THREE.Vector3(startX, deckY + 1.4, laneZ),
      end: new THREE.Vector3(endX, deckY + 1.4, laneZ),
      speed: 24 + seeded(i * 11) * 14,
      t,
      direction: laneDir,
      mode: 'loop',
    });
  }

  // G) Galata Köprüsü (across the Golden Horn between Karaköy & Eminönü) + animated cars!
  group.add(makeMesh(new THREE.BoxGeometry(20, 1.8, 72), bridgeDeckMat, -112, 4.2, 224));
  group.add(makeMesh(new THREE.BoxGeometry(20.6, 0.45, 72.4), railMat, -112, 5.2, 224));
  for (let i = 0; i < 5; i++) {
    const laneDir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const car = createAnimatedCar(carColors[(i + 2) % carColors.length], lanternMat);
    const laneX = -112 + (laneDir === 1 ? -4.2 : 4.2);
    const t = i / 5;
    car.position.set(laneX, 5.25, THREE.MathUtils.lerp(190, 258, t));
    car.rotation.y = laneDir === 1 ? 0 : Math.PI;
    group.add(car);
    movingVehicles.push({
      group: car,
      start: new THREE.Vector3(laneX, 5.25, 190),
      end: new THREE.Vector3(laneX, 5.25, 258),
      speed: 14 + seeded(i * 7) * 6,
      t,
      direction: laneDir,
      mode: 'loop',
    });
  }

  // H) Taksim Cumhuriyet Anıtı & ANIMATED Nostalgic Red Tram along İstiklal Avenue!
  const takX = -214;
  const takZ = 22;
  const takY = computeIstanbulTerrainHeight(takX, takZ);
  group.add(makeMesh(new THREE.CylinderGeometry(16, 17, 1.0, 28), seawallMat, takX, takY + 0.3, takZ));
  group.add(makeMesh(new THREE.CylinderGeometry(3.2, 4.4, 12.5, 12), stoneMat, takX, takY + 6.5, takZ));
  group.add(makeMesh(new THREE.BoxGeometry(5.6, 2.2, 5.6), terraMat, takX, takY + 1.5, takZ));

  const tramMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.25 });
  const tram = new THREE.Group();
  tram.add(makeMesh(new THREE.BoxGeometry(3.4, 3.8, 9.8), tramMat, 0, 2.2, 0));
  tram.add(makeMesh(new THREE.BoxGeometry(3.55, 1.25, 8.2), lanternMat, 0, 2.7, 0));
  tram.add(makeMesh(new THREE.BoxGeometry(3.55, 0.55, 10.0), whiteMarbleMat, 0, 4.25, 0));
  tram.add(makeMesh(new THREE.BoxGeometry(1.4, 0.5, 0.5), darkArchMat, 0, 4.8, 0));
  const tramStart = new THREE.Vector3(-210, computeIstanbulTerrainHeight(-210, 32) + 0.1, 32);
  const tramEnd = new THREE.Vector3(-150, computeIstanbulTerrainHeight(-150, 128) + 0.1, 128);
  tram.position.copy(tramStart);
  tram.lookAt(tramEnd);
  group.add(tram);
  movingVehicles.push({
    group: tram,
    start: tramStart,
    end: tramEnd,
    speed: 13.5,
    t: 0.35,
    direction: 1,
    mode: 'pingpong',
  });

  // I) Çamlıca TV & Radio Tower (Asian ridge at 360, 80)
  const cx = 360;
  const cz = 80;
  const cy = computeIstanbulTerrainHeight(cx, cz);
  const camlicaProfile = [
    new THREE.Vector2(0.0, 0), new THREE.Vector2(9.2, 0), new THREE.Vector2(5.6, 18),
    new THREE.Vector2(3.4, 38), new THREE.Vector2(4.9, 58), new THREE.Vector2(7.8, 72),
    new THREE.Vector2(6.0, 84), new THREE.Vector2(2.8, 96), new THREE.Vector2(1.2, 114),
    new THREE.Vector2(0.35, 132), new THREE.Vector2(0.0, 136),
  ];
  const camlica = new THREE.Group();
  camlica.position.set(cx, cy, cz);
  camlica.add(new THREE.Mesh(new THREE.LatheGeometry(camlicaProfile, 24), bridgeSteelMat));
  camlica.add(makeMesh(new THREE.CylinderGeometry(7.9, 6.8, 4.6, 24), lanternMat, 0, 74, 0));
  camlica.add(makeMesh(new THREE.SphereGeometry(1.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf43f5e }), 0, 137, 0));
  group.add(camlica);
  cylinderColliders.push({ x: cx, z: cz, radius: 7.0, maxY: cy + 138 });

  // J) Kadıköy / Haydarpaşa Twin-Turret Terminal + Moda Wooden Pier + Beşiktaş Pier
  const kadX = 128;
  const kadZ = 342;
  const kadTerminal = new THREE.Group();
  kadTerminal.position.set(kadX, 1.2, kadZ);
  kadTerminal.add(makeMesh(new THREE.BoxGeometry(26, 15, 14), stoneMat, 0, 7.5, 0));
  kadTerminal.add(makeMesh(new THREE.BoxGeometry(27, 4.2, 15), slateMat, 0, 16.5, 0));
  for (const side of [-13, 13]) {
    kadTerminal.add(makeMesh(new THREE.CylinderGeometry(3.2, 3.6, 18, 12), stoneMat, side, 9, 6));
    kadTerminal.add(makeMesh(new THREE.ConeGeometry(3.6, 7.5, 12), slateMat, side, 21.5, 6));
  }
  group.add(kadTerminal);
  registerBox({ minX: kadX - 16, maxX: kadX + 16, minY: 0, maxY: 26, minZ: kadZ - 9, maxZ: kadZ + 10 }, boxColliders, boxGrid);

  // Moda Wooden Pier
  group.add(makeMesh(new THREE.BoxGeometry(6.5, 1.1, 34), new THREE.MeshStandardMaterial({ color: 0x8b6242, roughness: 0.9 }), 242, 0.9, 476));
  group.add(makeMesh(new THREE.BoxGeometry(10, 5.2, 10), whiteMarbleMat, 242, 3.8, 492));
  group.add(makeMesh(new THREE.ConeGeometry(7.8, 3.4, 4), new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.5 }), 242, 8.0, 492, 0, Math.PI / 4, 0));

  // Beşiktaş Pier
  const besZ = -42;
  const besX = istanbulChannelCenter(besZ) - bosphorusHalfWidth(besZ) - 4;
  group.add(makeMesh(new THREE.BoxGeometry(22, 1.4, 15), seawallMat, besX, 0.6, besZ));
  group.add(makeMesh(new THREE.BoxGeometry(14, 6.2, 10), whiteMarbleMat, besX, 4.2, besZ));
  group.add(makeMesh(new THREE.ConeGeometry(10.5, 3.8, 4), new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.55 }), besX, 9.2, besZ, 0, Math.PI / 4, 0));

  // ---- 4. LIVING WATER TRAFFIC (8 Ferries + Yachts/Sailboats) ----
  [
    { x: -12, z0: -520, z1: 420, dir: 1 as const, speed: 12 },
    { x: 14, z0: 410, z1: -500, dir: -1 as const, speed: 11 },
    { x: 26, z0: -260, z1: 460, dir: 1 as const, speed: 10 },
    { x: -24, z0: 320, z1: -440, dir: -1 as const, speed: 13 },
  ].forEach((b) => {
    const vapur = createIstanbulVapur(flagMat, windowMaterials);
    vapur.position.set(b.x, 0.08, b.z0);
    if (b.dir === -1) vapur.rotation.y = Math.PI;
    group.add(vapur);
    boats.push({ group: vapur, x: b.x, zStart: b.z0, zEnd: b.z1, speed: b.speed, direction: b.dir });
  });
  for (let i = 0; i < 4; i++) {
    const sb = createSailboat();
    const x = i < 2 ? -34 + i * 18 : 28 - (i - 2) * 20;
    const z0 = i % 2 === 0 ? -360 : 340;
    const z1 = i % 2 === 0 ? 340 : -360;
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    sb.position.set(x, 0.08, z0);
    if (dir === -1) sb.rotation.y = Math.PI;
    group.add(sb);
    boats.push({ group: sb, x, zStart: z0, zEnd: z1, speed: 8.5 + i * 1.4, direction: dir });
  }

  // ---- 5. SOARING SEAGULL FLOCKS (24 lively animated martılar across Istanbul) ----
  const gullCenters = [
    new THREE.Vector3(gx, gy + 58, gz),
    new THREE.Vector3(kx, 26, kz),
    new THREE.Vector3(bridgeMidX, 42, bridgeZ + 18),
    new THREE.Vector3(besX + 28, 28, besZ),
    new THREE.Vector3(160, 26, 368),
    new THREE.Vector3(-124, 24, 210),
  ];
  for (let i = 0; i < 24; i++) {
    const c = gullCenters[i % gullCenters.length].clone();
    c.y += (seeded(i * 11) - 0.3) * 16;
    const g = createSeagull(c, 16 + seeded(i * 7) * 26, 0.34 + seeded(i * 13) * 0.28, i * 0.8);
    group.add(g.group);
    ambientSeagulls.push(g);
  }

  // ---- 6. LUSH INSTANCED CYPRESS & PINE TREES (360 trees across hills, Sultanahmet, Florya, Moda, Sarıyer) ----
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.94 });
  const leafMat = new THREE.MeshStandardMaterial({ color: isWinter ? 0x7c9898 : 0x2a6940, roughness: 0.85 });
  const treeCount = 360;
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.62, 6.2, 6), trunkMat, treeCount);
  const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 12.5, 7), leafMat, treeCount);
  const dummy = new THREE.Object3D();
  let tIdx = 0;
  for (let i = 0; i < 650 && tIdx < treeCount; i++) {
    const tx = (seeded(i * 23) - 0.5) * 1500;
    const tz = (seeded(i * 29) - 0.5) * 1200;
    const ty = computeIstanbulTerrainHeight(tx, tz);
    if (ty < 1.5) continue;
    if (Math.hypot(tx + 124, tz - 138) < 22) continue;
    if (Math.hypot(tx + 162, tz - 365) < 42) continue;
    const sc = 0.85 + seeded(i * 31) * 0.9;
    dummy.position.set(tx, ty + 3.0 * sc, tz);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(tIdx, dummy.matrix);
    dummy.position.set(tx, ty + 9.2 * sc, tz);
    dummy.scale.set(sc * 0.95, sc * 1.15, sc * 0.95);
    dummy.updateMatrix();
    crowns.setMatrixAt(tIdx, dummy.matrix);
    tIdx++;
  }
  trunks.count = tIdx;
  crowns.count = tIdx;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  group.add(trunks);
  group.add(crowns);

  // ---- 7. PERCHING UTILITY WIRES inside neighborhoods ----
  addUtilityWireLine(group, -138, 122, -108, 168, 16.5, perchSpots);
  addUtilityWireLine(group, 118, 224, 122, 286, 15.5, perchSpots);
  addUtilityWireLine(group, -268, 240, -236, 276, 15.5, perchSpots);
  addUtilityWireLine(group, 226, 422, 266, 444, 14.5, perchSpots);

  // ---- 8. GOLDEN TOKENS, WIND RINGS & FRIENDLY BIRDS ----
  const tokens: TokenEntity[] = [
    createGoldenToken(0, new THREE.Vector3(gx, gy + 58, gz + 20)),
    createGoldenToken(1, new THREE.Vector3(bridgeMidX, deckY + 26, bridgeZ)),
    createGoldenToken(2, new THREE.Vector3(kx, 42, kz)),
  ].map((t) => {
    if (collectedIndices.includes(t.index)) {
      t.collected = true;
      t.group.visible = false;
    }
    group.add(t.group);
    return t;
  });

  const windRings: WindRingEntity[] = [
    { pos: new THREE.Vector3(-124, gy + 26, 168), rotY: 0.2 },
    { pos: new THREE.Vector3(istanbulChannelCenter(40), 30, 40), rotY: 0 },
    { pos: new THREE.Vector3(-94, 34, -95), rotY: 0.15 },
    { pos: new THREE.Vector3(-162, my + 48, 326), rotY: 0.08 },
    { pos: new THREE.Vector3(120, 32, 210), rotY: 0.5 },
    { pos: new THREE.Vector3(-280, 36, 250), rotY: 1.2 },
    { pos: new THREE.Vector3(-278, 62, -160), rotY: 0.7 },
    { pos: new THREE.Vector3(cx - 26, cy + 78, cz + 26), rotY: -0.5 },
  ].map((r, i) => {
    const entity = createSoftWindRing(i, r.pos, r.rotY);
    group.add(entity.mesh);
    return entity;
  });

  const friends: FriendBirdEntity[] = [];
  const seasonalBirds = getBirdsForCitySeason('istanbul', season);
  const friendSpots = [
    new THREE.Vector3(gx, gy + 28, gz + 12),
    new THREE.Vector3(kx, 28, kz),
    new THREE.Vector3(-186, 36, 88),
    new THREE.Vector3(-292, 34, 256),
    new THREE.Vector3(128, 30, 360),
    new THREE.Vector3(-102, 38, -120),
  ];
  for (let i = 0; i < 6; i++) {
    const sp = seasonalBirds[i % seasonalBirds.length] || getBirdsForCitySeason('istanbul', 'yaz')[0];
    const rig = buildBirdModel(sp);
    const center = friendSpots[i];
    const pos = center.clone().add(new THREE.Vector3(24, 0, 0));
    rig.root.position.copy(pos);
    group.add(rig.root);
    friends.push({
      id: `istanbul-friend-${i}`,
      name: `${sp.name} #${i + 1}`,
      rig,
      isPerched: false,
      center,
      radius: 24 + (i % 3) * 10,
      speed: 0.42 + (i % 3) * 0.1,
      phase: i * 1.1,
      waveTimer: 0,
      heading: 0,
      position: pos,
    });
  }

  // Winter snowfall particles
  let weatherPoints: THREE.Points | null = null;
  if (isWinter) {
    const count = 420;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 340;
      arr[i * 3 + 1] = Math.random() * 140;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 340;
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const wMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.4, transparent: true, opacity: 0.82, depthWrite: false });
    weatherPoints = new THREE.Points(wGeo, wMat);
    group.add(weatherPoints);
  }

  const queryNearbyBoxes = (x: number, z: number, out: BoxCollider[]): BoxCollider[] => {
    out.length = 0;
    const cxCell = Math.floor(x / GRID_CELL);
    const czCell = Math.floor(z / GRID_CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = boxGrid.get(`${cxCell + dx},${czCell + dz}`);
        if (list) {
          for (let i = 0; i < list.length; i++) out.push(list[i]);
        }
      }
    }
    return out;
  };

  const updateTimeOfDay = (nextTime: TimeOfDay) => {
    const next = getTimeOfDayLighting(
      palette.skyTop,
      palette.skyMid,
      palette.skyHorizon,
      palette.sunColor,
      palette.sunIntensity,
      palette.hemiSky,
      palette.hemiGround,
      season,
      nextTime,
    );
    const nextTex = createSkyGradientTexture(next.skyTop, next.skyMid, next.skyHorizon);
    if (skyDomeMat.map) skyDomeMat.map.dispose();
    skyDomeMat.map = nextTex;
    skyDomeMat.needsUpdate = true;
    starMat.opacity = next.starsOpacity;
    sunOffset.set(next.sunPos[0] * 3.8, next.sunPos[1] * 3.6, next.sunPos[2] * 3.8);
    (sunDisc.material as THREE.MeshBasicMaterial).color.setHex(next.sunColor);
    for (const m of windowMaterials) {
      m.emissiveIntensity = next.windowEmissiveIntensity;
    }
  };

  const dispose = () => {
    flagTex.dispose();
    texSet.ground.dispose();
    texSet.water.dispose();
    texSet.facade.dispose();
    texSet.facadeEmissive.dispose();
    texSet.roof.dispose();
    if (skyDomeMat.map) skyDomeMat.map.dispose();
    friends.forEach((f) => f.rig.dispose());
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  };

  return {
    group,
    perchSpots,
    tokens,
    windRings,
    friends,
    balloons,
    boats,
    movingVehicles,
    ambientSeagulls,
    boxColliders,
    queryNearbyBoxes,
    cylinderColliders,
    sphereColliders,
    getTerrainHeight: computeIstanbulTerrainHeight,
    weatherPoints,
    weatherType: isWinter ? 'snow' : 'pollen',
    auroraMeshes,
    waterMesh,
    skyDome,
    starsPoints,
    skyDomeMat,
    sunDisc,
    sunOffset,
    cloudsGroup,
    windowMaterials,
    totalBuildings: houses.length + towers.length,
    disableWrap: true,
    worldHalfExtent: ISTANBUL_WORLD_HALF,
    districtAnchors,
    updateTimeOfDay,
    dispose,
  };
}
