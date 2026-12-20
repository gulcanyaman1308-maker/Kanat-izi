import * as THREE from 'three';
import { getBirdsForCitySeason, getCityById } from '../data/catalog';
import { CityId, Season, TimeOfDay } from '../types/game';
import { BirdRig, buildBirdModel } from './birdBuilder';
import { buildIstanbulWorld, type IstanbulDistrictAnchor } from './istanbulWorld';
import { createCityTextures, createSkyGradientTexture, getTimeOfDayLighting } from './textures';

/**
 * Seamless endless toroidal world dimensions ("Subway Surfers" style wrapping).
 * Every dense neighborhood & landmark repeats cleanly at exact TILE_SIZE intervals
 * across a 3x3 horizon so crossing ±WRAP_HALF has ZERO pop-in or invisible walls.
 */
export const WRAP_HALF = 280;
export const TILE_SIZE = WRAP_HALF * 2; // 560m
const GRID_CELL = 32;
const NEIGHBOR_OFFSETS: ReadonlyArray<[number, number]> = [
  [-TILE_SIZE, -TILE_SIZE],
  [0, -TILE_SIZE],
  [TILE_SIZE, -TILE_SIZE],
  [-TILE_SIZE, 0],
  [0, 0],
  [TILE_SIZE, 0],
  [-TILE_SIZE, TILE_SIZE],
  [0, TILE_SIZE],
  [TILE_SIZE, TILE_SIZE],
];

function wrapCoord(v: number): number {
  let r = (v + WRAP_HALF) % TILE_SIZE;
  if (r < 0) r += TILE_SIZE;
  return r - WRAP_HALF;
}

export interface PerchSpot {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
}

export interface TokenEntity {
  index: number;
  group: THREE.Group;
  position: THREE.Vector3;
  collected: boolean;
}

export interface WindRingEntity {
  index: number;
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  cooldown: number;
}

export interface FriendBirdEntity {
  id: string;
  name: string;
  rig: BirdRig;
  isPerched: boolean;
  center: THREE.Vector3;
  radius: number;
  speed: number;
  phase: number;
  waveTimer: number;
  heading: number;
  position: THREE.Vector3;
}

export interface AnimatedBalloon {
  group: THREE.Group;
  baseY: number;
  phase: number;
  amp: number;
  radius: number;
  colliderIndex: number;
}

export interface MovingBoat {
  group: THREE.Group;
  x: number;
  zStart: number;
  zEnd: number;
  speed: number;
  direction: 1 | -1;
}

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface CylinderCollider {
  x: number;
  z: number;
  radius: number;
  maxY: number;
}

export interface SphereCollider {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface AmbientSeagull {
  group: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  center: THREE.Vector3;
  radius: number;
  speed: number;
  phase: number;
  bobAmp: number;
}

export interface MovingVehicle {
  group: THREE.Group;
  start: THREE.Vector3;
  end: THREE.Vector3;
  speed: number;
  t: number;
  direction: 1 | -1;
  mode: 'loop' | 'pingpong';
}

export interface BuiltWorld {
  group: THREE.Group;
  perchSpots: PerchSpot[];
  tokens: TokenEntity[];
  windRings: WindRingEntity[];
  friends: FriendBirdEntity[];
  balloons: AnimatedBalloon[];
  boats: MovingBoat[];
  movingVehicles?: MovingVehicle[];
  ambientSeagulls: AmbientSeagull[];
  boxColliders: BoxCollider[];
  queryNearbyBoxes: (x: number, z: number, out: BoxCollider[]) => BoxCollider[];
  cylinderColliders: CylinderCollider[];
  sphereColliders: SphereCollider[];
  getTerrainHeight: (x: number, z: number) => number;
  weatherPoints: THREE.Points | null;
  weatherType: 'pollen' | 'snow' | 'petals' | 'rain' | 'aurora';
  auroraMeshes: THREE.Mesh[];
  waterMesh: THREE.Mesh | null;
  skyDome: THREE.Mesh;
  starsPoints: THREE.Points;
  skyDomeMat: THREE.MeshBasicMaterial;
  sunDisc: THREE.Mesh;
  sunOffset: THREE.Vector3;
  cloudsGroup: THREE.Group;
  windowMaterials: THREE.MeshStandardMaterial[];
  totalBuildings: number;
  disableWrap?: boolean;
  worldHalfExtent?: number;
  districtAnchors?: IstanbulDistrictAnchor[];
  updateTimeOfDay: (timeOfDay: TimeOfDay) => void;
  dispose: () => void;
}

function seeded(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

const TAU = Math.PI * 2;
const FREQ_1 = TAU / TILE_SIZE;
const FREQ_2 = (TAU * 2) / TILE_SIZE;
const FREQ_3 = (TAU * 3) / TILE_SIZE;

/** Periodic curving centerline of the Bosphorus (Boğaziçi) — seamless at ±280m */
function istanbulBosphorusCenter(z: number): number {
  return 22 + Math.sin(wrapCoord(z) * FREQ_1) * 14;
}

/**
 * Fully periodic terrain height function — tile edges at ±280m match seamlessly!
 */
export function computeTerrainHeight(cityId: CityId, x: number, z: number): number {
  const wx = wrapCoord(x);
  const wz = wrapCoord(z);

  if (cityId === 'istanbul') {
    const center = istanbulBosphorusCenter(wz);
    const dist = Math.abs(wx - center);
    if (dist < 44) return -2.0;
    // Flat stone waterfront promenade (kordon / rıhtım) on both shores
    if (dist < 56) return 1.1;
    const bankT = THREE.MathUtils.clamp((dist - 56) / 140, 0, 1);
    const rolling =
      Math.sin(wx * FREQ_2) * Math.cos(wz * FREQ_2) * 10 +
      Math.sin(wx * FREQ_3 + 1.1) * Math.sin(wz * FREQ_3) * 4.5;
    // Steep iconic hills of Beyoğlu (west) & Üsküdar/Çamlıca (east)
    const hillBoost = wx > center ? 1.12 : 1.0;
    const edgeFade = THREE.MathUtils.clamp((WRAP_HALF - Math.abs(wx)) / 48, 0, 1);
    return Math.max(1.1, 1.1 + (bankT * 26 * hillBoost + rolling * bankT) * (0.45 + 0.55 * edgeFade));
  }
  if (cityId === 'antalya') {
    // Turquoise Mediterranean sea on x > 24, dramatic coastal cliffs on x < 24
    if (wx > 32) return -2.2;
    if (wx > 10) {
      const t = (32 - wx) / 22;
      return -2.2 + t * 14;
    }
    const rolling = Math.sin(wx * FREQ_2) * Math.cos(wz * FREQ_2) * 5.5 + Math.cos(wz * FREQ_3) * 2.5;
    const edgeFade = THREE.MathUtils.clamp((WRAP_HALF - Math.abs(wx)) / 48, 0, 1);
    return Math.max(2, (12 + rolling * 0.7) * (0.4 + 0.6 * edgeFade));
  }
  if (cityId === 'kapadokya') {
    const ridge = Math.sin(wx * FREQ_2) * Math.cos(wz * FREQ_2) * 10 + Math.cos((wx + wz) * FREQ_3) * 4.5;
    return Math.max(0, 6.5 + ridge * 0.72);
  }
  if (cityId === 'paris') {
    // Wide flat romantic city basin along Seine River (x = 0)
    const dist = Math.abs(wx);
    if (dist < 28) return -1.8;
    const bank = THREE.MathUtils.clamp((dist - 28) / 24, 0, 1);
    const gentle = Math.sin(wx * FREQ_2) * Math.cos(wz * FREQ_2) * 2.8;
    return Math.max(0.5, bank * 2.2 + gentle * bank * 0.5);
  }
  if (cityId === 'venedik') {
    // Winding lagoon Grand Canal running seamlessly through flat pastel islands
    const canalCenter = Math.sin(wz * FREQ_1) * 38;
    const dist = Math.abs(wx - canalCenter);
    if (dist < 22) return -1.6;
    return 0.9;
  }
  if (cityId === 'tokyo') {
    if (Math.abs(wx - 18) < 22) return -1.6;
    const bank = THREE.MathUtils.clamp((Math.abs(wx - 18) - 22) / 26, 0, 1);
    return bank * 1.4;
  }
  if (cityId === 'newyork') {
    // Manhattan peninsula bordered by calm harbor waters along edges
    if (Math.abs(wx) > 205) return -2.0;
    const bank = THREE.MathUtils.clamp((205 - Math.abs(wx)) / 24, 0, 1);
    return bank * 1.2;
  }
  // norvec — steep curved fjord inlet
  const fjordCurve = Math.sin(wz * FREQ_1) * 26;
  const dist = Math.abs(wx - fjordCurve);
  if (dist < 58) return -2.2;
  const wallT = THREE.MathUtils.clamp((dist - 58) / 150, 0, 1);
  const edgeFade = THREE.MathUtils.clamp((WRAP_HALF - Math.abs(wx)) / 50, 0, 1);
  const crag = Math.sin(wz * FREQ_3 + wx * FREQ_2) * 10;
  return (wallT * wallT * 68 + Math.max(0, crag * wallT)) * (0.35 + 0.65 * edgeFade);
}

function createSculptedTerrain(
  cityId: CityId,
  groundTex: THREE.CanvasTexture,
  season: Season,
): THREE.Mesh {
  const size = TILE_SIZE * 3; // 1680m wide so horizon is always seamless!
  const segs = 108;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = computeTerrainHeight(cityId, x, z);
    pos.setY(i, h);

    if (season === 'kis') {
      const snowMix = THREE.MathUtils.clamp(h / 20, 0.35, 0.96);
      tmpColor.setHex(0x9fb0bf).lerp(new THREE.Color(0xf8fafc), snowMix);
    } else if (cityId === 'kapadokya') {
      const band = (Math.sin(h * 0.4) + 1) * 0.5;
      tmpColor.setHex(0xd6a074).lerp(new THREE.Color(0xf0cca3), band);
    } else if (cityId === 'antalya') {
      if (h < 10) tmpColor.setHex(0xe3cfa6);
      else tmpColor.setHex(0x7ca663).lerp(new THREE.Color(0x9ac27e), THREE.MathUtils.clamp((h - 10) / 14, 0, 1));
    } else if (cityId === 'newyork') {
      const wx = wrapCoord(x);
      const wz = wrapCoord(z);
      const inPark = Math.abs(wx) < 38 && Math.abs(wz) < 88;
      tmpColor.setHex(inPark ? 0x55a858 : 0x9aa3ad);
    } else if (cityId === 'paris') {
      tmpColor.setHex(0x88a871).lerp(new THREE.Color(0xc2c7ba), THREE.MathUtils.clamp(Math.abs(wrapCoord(x)) / 140, 0.15, 0.65));
    } else if (cityId === 'venedik') {
      tmpColor.setHex(0xb8aea0);
    } else if (cityId === 'norvec') {
      const rockMix = THREE.MathUtils.clamp((h - 14) / 40, 0, 1);
      tmpColor.setHex(0x4c8a5a).lerp(new THREE.Color(0x728496), rockMix);
      if (h > 48) tmpColor.lerp(new THREE.Color(0xf8fafc), THREE.MathUtils.clamp((h - 48) / 18, 0, 1));
    } else if (cityId === 'istanbul') {
      const wx = wrapCoord(x);
      const wz = wrapCoord(z);
      const dist = Math.abs(wx - istanbulBosphorusCenter(wz));
      if (dist < 57) {
        // Warm stone coastal promenade (kordon)
        tmpColor.setHex(0xcbc3b5);
      } else {
        const urbanMix = THREE.MathUtils.clamp((dist - 57) / 80, 0, 1);
        const grove = (Math.sin(wx * FREQ_3 + wz * FREQ_2) + 1) * 0.5;
        // Blend warm urban limestone slopes with lush Emirgan/Gülhane cypress greens
        tmpColor.setHex(0xa89f91).lerp(new THREE.Color(0x5f824e), grove * 0.65 * (0.4 + 0.6 * urbanMix));
      }
    } else {
      const elev = THREE.MathUtils.clamp(h / 28, 0, 1);
      tmpColor.setHex(0x8fa399).lerp(new THREE.Color(0xa6ba8c), elev);
    }
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: groundTex,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function createGoldenToken(index: number, pos: THREE.Vector3): TokenEntity {
  const g = new THREE.Group();
  g.position.copy(pos);

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.52,
    metalness: 0.88,
    roughness: 0.14,
  });

  g.add(new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.16, 14, 30), goldMat));
  const coin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.98, 0.98, 0.2, 24),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      metalness: 0.86,
      roughness: 0.2,
    }),
  );
  coin.rotation.x = Math.PI / 2;
  g.add(coin);

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(1.5, 1.75, 30),
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  g.add(halo);

  return { index, group: g, position: pos.clone(), collected: false };
}

function createSoftWindRing(index: number, pos: THREE.Vector3, rotY = 0): WindRingEntity {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.32, 12, 40), mat);
  mesh.position.copy(pos);
  mesh.rotation.y = rotY;
  return { index, mesh, position: pos.clone(), cooldown: 0 };
}

function addUtilityWireLine(
  parent: THREE.Group,
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  poleHeight: number,
  getTerrainHeight: (x: number, z: number) => number,
  perchSpots: PerchSpot[],
): void {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4b423c, roughness: 0.85, metalness: 0.1 });
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x26323d, roughness: 0.5, metalness: 0.5 });

  const span = Math.hypot(endX - startX, endZ - startZ);
  const segCount = Math.max(2, Math.round(span / 42));
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= segCount; i++) {
    const t = i / segCount;
    const x = THREE.MathUtils.lerp(startX, endX, t);
    const z = THREE.MathUtils.lerp(startZ, endZ, t);
    const y = Math.max(0.2, getTerrainHeight(x, z));
    points.push(new THREE.Vector3(x, y, z));

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, poleHeight, 8), poleMat);
    pole.position.set(x, y + poleHeight / 2, z);
    parent.add(pole);

    const cross = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.22, 0.24), poleMat);
    cross.position.set(x, y + poleHeight - 0.55, z);
    parent.add(cross);
  }

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i].clone().add(new THREE.Vector3(0, poleHeight - 0.5, 0));
    const b = points[i + 1].clone().add(new THREE.Vector3(0, poleHeight - 0.5, 0));
    const mid = a.clone().lerp(b, 0.5);
    mid.y -= 2.4;

    const curve = new THREE.CatmullRomCurve3([a, mid, b]);
    parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.085, 6, false), wireMat));

    const dir = b.clone().sub(a).normalize();
    const sideOffset = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(1.35);
    const curve2 = new THREE.CatmullRomCurve3([
      a.clone().add(sideOffset),
      mid.clone().add(sideOffset),
      b.clone().add(sideOffset),
    ]);
    parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve2, 14, 0.07, 5, false), wireMat));

    for (const u of [0.25, 0.5, 0.75]) {
      perchSpots.push({
        position: curve.getPointAt(u),
        tangent: curve.getTangentAt(u),
      });
    }
  }
}

function addSoftTreeInstancesTiled(
  parent: THREE.Group,
  positions: Array<{ x: number; y: number; z: number; scale: number }>,
  trunkColor: number,
  leafColor: number,
  isPine: boolean,
): void {
  if (positions.length === 0) return;
  const total = positions.length * NEIGHBOR_OFFSETS.length;
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.45, 3.2, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: trunkColor, roughness: 0.92 });
  const leafGeo = isPine ? new THREE.ConeGeometry(2.3, 6.4, 7) : new THREE.SphereGeometry(2.6, 9, 8);
  const leafMat = new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.88 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, total);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, total);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  let idx = 0;
  for (const [ox, oz] of NEIGHBOR_OFFSETS) {
    positions.forEach((p, i) => {
      dummy.position.set(p.x + ox, p.y + 1.5 * p.scale, p.z + oz);
      dummy.rotation.set(0, seeded(i * 3) * Math.PI, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x + ox, p.y + (isPine ? 5.2 : 4.2) * p.scale, p.z + oz);
      dummy.scale.set(
        p.scale * (0.9 + seeded(i * 5) * 0.3),
        p.scale * (isPine ? 0.95 + seeded(i * 7) * 0.35 : 0.72 + seeded(i * 7) * 0.25),
        p.scale * (0.9 + seeded(i * 11) * 0.3),
      );
      dummy.updateMatrix();
      leaves.setMatrixAt(idx, dummy.matrix);

      col.setHex(leafColor).offsetHSL(0, (seeded(i * 13) - 0.5) * 0.06, (seeded(i * 17) - 0.5) * 0.08);
      leaves.setColorAt(idx, col);
      idx++;
    });
  }

  trunks.computeBoundingSphere();
  leaves.computeBoundingSphere();
  parent.add(trunks);
  parent.add(leaves);
}

/**
 * Repeats base neighborhood across all 9 seamless 3x3 tiles in only 2 draw calls!
 * (e.g., 240 buildings per tile = 2,160 real 3D houses visible simultaneously!)
 * Registers spatial-hash colliders ONLY for the base tile so collision checks are O(1).
 */
function addEndlessTiledNeighborhood(
  parent: THREE.Group,
  wallMat: THREE.MeshStandardMaterial,
  roofMat: THREE.MeshStandardMaterial,
  specs: Array<{ x: number; y: number; z: number; w: number; h: number; d: number; tint: number }>,
  boxColliders: BoxCollider[],
  boxGrid: Map<string, BoxCollider[]>,
  pitchedRoof: boolean,
): number {
  if (specs.length === 0) return 0;

  const totalInstances = specs.length * NEIGHBOR_OFFSETS.length;
  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const roofGeo = pitchedRoof ? new THREE.ConeGeometry(0.76, 1, 4) : new THREE.BoxGeometry(1.04, 1, 1.04);
  if (pitchedRoof) roofGeo.rotateY(Math.PI / 4);

  const bodies = new THREE.InstancedMesh(bodyGeo, wallMat, totalInstances);
  const roofs = new THREE.InstancedMesh(roofGeo, roofMat, totalInstances);
  bodies.castShadow = false;
  bodies.receiveShadow = true;
  roofs.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  const registerBox = (b: BoxCollider) => {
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
  };

  let idx = 0;
  for (const [ox, oz] of NEIGHBOR_OFFSETS) {
    for (let i = 0; i < specs.length; i++) {
      const b = specs[i];
      const bx = b.x + ox;
      const bz = b.z + oz;

      dummy.position.set(bx, b.y + b.h / 2 - 1.5, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.w, b.h + 3, b.d);
      dummy.updateMatrix();
      bodies.setMatrixAt(idx, dummy.matrix);

      col.setHex(b.tint);
      bodies.setColorAt(idx, col);

      const rh = pitchedRoof ? Math.min(3.8, b.w * 0.36) : 0.85;
      dummy.position.set(bx, b.y + b.h + rh / 2, bz);
      dummy.scale.set(b.w, rh, b.d);
      dummy.updateMatrix();
      roofs.setMatrixAt(idx, dummy.matrix);

      // Register colliders for base tile & immediate edge buffer so wrap seam is 100% solid
      if (ox === 0 && oz === 0) {
        registerBox({
          minX: bx - b.w * 0.52,
          maxX: bx + b.w * 0.52,
          minY: b.y - 2,
          maxY: b.y + b.h + rh,
          minZ: bz - b.d * 0.52,
          maxZ: bz + b.d * 0.52,
        });
      }
      idx++;
    }
  }

  bodies.computeBoundingSphere();
  roofs.computeBoundingSphere();
  parent.add(bodies);
  parent.add(roofs);
  return totalInstances;
}

function registerStandaloneBox(box: BoxCollider, boxColliders: BoxCollider[], boxGrid: Map<string, BoxCollider[]>) {
  boxColliders.push(box);
  const minCx = Math.floor(box.minX / GRID_CELL);
  const maxCx = Math.floor(box.maxX / GRID_CELL);
  const minCz = Math.floor(box.minZ / GRID_CELL);
  const maxCz = Math.floor(box.maxZ / GRID_CELL);
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const key = `${cx},${cz}`;
      let list = boxGrid.get(key);
      if (!list) {
        list = [];
        boxGrid.set(key, list);
      }
      list.push(box);
    }
  }
}

function createFerryBoat(colorAccent: number): THREE.Group {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
  const accentMat = new THREE.MeshStandardMaterial({ color: colorAccent, roughness: 0.45 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.0, 18), whiteMat);
  hull.position.y = 1.0;
  g.add(hull);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.8, 12), whiteMat);
  deck.position.y = 2.6;
  g.add(deck);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.45, 18.1), accentMat);
  stripe.position.y = 1.5;
  g.add(stripe);
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 2.6, 10), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 }));
  funnel.position.set(0, 4.4, -1.2);
  g.add(funnel);
  const wake = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 20),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.4, depthWrite: false }),
  );
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.14, -17);
  g.add(wake);
  return g;
}

function createGondola(): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.85, 6.2, 5, 10), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3 }));
  hull.rotation.x = Math.PI / 2;
  hull.scale.set(0.85, 1, 0.55);
  hull.position.y = 0.5;
  g.add(hull);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 1.8), new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.6 }));
  canopy.position.y = 1.1;
  g.add(canopy);
  return g;
}

function createYacht(): THREE.Group {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.4 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.6, 14), whiteMat);
  hull.position.y = 0.8;
  g.add(hull);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 7.5), whiteMat);
  cabin.position.set(0, 2.2, -0.5);
  g.add(cabin);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.35, 14.1), blueMat);
  stripe.position.y = 1.2;
  g.add(stripe);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 9, 8), whiteMat);
  mast.position.set(0, 6.5, 1.2);
  g.add(mast);
  const sail = new THREE.Mesh(new THREE.ConeGeometry(3.2, 7.5, 3), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }));
  sail.scale.set(0.12, 1, 1);
  sail.position.set(0, 6.5, -0.2);
  g.add(sail);
  return g;
}

/** Crisp procedural Turkish flag canvas texture (zero external assets) */
function createTurkishFlagTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 84;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e30a17';
  ctx.fillRect(0, 0, 128, 84);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(46, 42, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e30a17';
  ctx.beginPath();
  ctx.arc(52, 42, 17.5, 0, Math.PI * 2);
  ctx.fill();
  // Five-point star
  ctx.fillStyle = '#ffffff';
  ctx.save();
  ctx.translate(74, 42);
  ctx.rotate(-0.18);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 10.5 : 4.2;
    const a = (i * Math.PI) / 5;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Classic Istanbul Şehir Hatları Vapuru (iconic double-decker ferry with yellow/black twin funnels) */
function createIstanbulVapur(flagMat: THREE.Material, windowMaterials: THREE.MeshStandardMaterial[]): THREE.Group {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfefefe, roughness: 0.36 });
  const darkHullMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42 });
  const redStripeMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 });
  const deckGlassMat = new THREE.MeshStandardMaterial({
    color: 0x264863,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.35,
    roughness: 0.2,
    metalness: 0.5,
  });
  windowMaterials.push(deckGlassMat);

  // Lower dark waterline hull + tapered bow & stern
  const hull = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.8, 22), whiteMat);
  hull.position.set(0, 1.0, 0);
  g.add(hull);
  const keel = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.55, 22.2), darkHullMat);
  keel.position.set(0, 0.35, 0);
  g.add(keel);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(3.2, 5.5, 4), whiteMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1.28, 1.0, 0.45);
  bow.position.set(0, 1.05, 13.4);
  g.add(bow);

  // Classic red trim & life-buoy accent line
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.95, 0.28, 22.1), redStripeMat);
  stripe.position.set(0, 1.85, 0);
  g.add(stripe);

  // Lower & upper enclosed passenger salons with glowing window bands
  const lowerSalon = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.7, 15.5), whiteMat);
  lowerSalon.position.set(0, 2.75, -0.5);
  g.add(lowerSalon);
  const lowerWin = new THREE.Mesh(new THREE.BoxGeometry(5.12, 0.65, 14.0), deckGlassMat);
  lowerWin.position.set(0, 2.9, -0.5);
  g.add(lowerWin);

  const upperSalon = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.5, 11.8), whiteMat);
  upperSalon.position.set(0, 4.3, -0.6);
  g.add(upperSalon);
  const upperWin = new THREE.Mesh(new THREE.BoxGeometry(4.52, 0.6, 10.6), deckGlassMat);
  upperWin.position.set(0, 4.45, -0.6);
  g.add(upperWin);

  // Captain bridge cabin
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.2, 3.0), whiteMat);
  bridge.position.set(0, 5.45, 3.2);
  g.add(bridge);

  // Classic iconic yellow-and-black Şehir Hatları funnel
  const funnelBase = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.85, 2.6, 12), yellowMat);
  funnelBase.position.set(0, 6.2, -1.2);
  g.add(funnelBase);
  const funnelTop = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.72, 12), darkHullMat);
  funnelTop.position.set(0, 7.65, -1.2);
  g.add(funnelTop);

  // Mast + Turkish flag at stern
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.4, 6), whiteMat);
  pole.position.set(0, 4.9, -10.2);
  g.add(pole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.35), flagMat);
  flag.position.set(0, 6.0, -11.2);
  flag.rotation.y = Math.PI / 2;
  g.add(flag);

  // Trailing white Bosphorus foam wake
  const wake = new THREE.Mesh(
    new THREE.PlaneGeometry(8.5, 28),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.42, depthWrite: false }),
  );
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.14, -22);
  g.add(wake);

  return g;
}

/** Graceful white Bosphorus seagull (martı) */
function createAmbientSeagull(center: THREE.Vector3, radius: number, speed: number, phase: number): AmbientSeagull {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
  const tipMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.55, 4, 6), bodyMat);
  body.rotation.x = Math.PI / 2;
  g.add(body);

  const leftWing = new THREE.Group();
  const lwInner = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.05, 0.28), bodyMat);
  lwInner.position.set(-0.38, 0, 0);
  const lwTip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.18), tipMat);
  lwTip.position.set(-0.88, -0.02, -0.05);
  lwTip.rotation.y = 0.28;
  leftWing.add(lwInner, lwTip);
  g.add(leftWing);

  const rightWing = new THREE.Group();
  const rwInner = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.05, 0.28), bodyMat);
  rwInner.position.set(0.38, 0, 0);
  const rwTip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.18), tipMat);
  rwTip.position.set(0.88, -0.02, -0.05);
  rwTip.rotation.y = -0.28;
  rightWing.add(rwInner, rwTip);
  g.add(rightWing);

  g.position.copy(center);
  return { group: g, leftWing, rightWing, center: center.clone(), radius, speed, phase, bobAmp: 1.4 };
}

export function buildCityWorld(
  cityId: CityId,
  season: Season,
  timeOfDay: TimeOfDay,
  collectedIndices: number[],
  maxAnisotropy: number,
): BuiltWorld {
  // Huge 1720m × 1720m non-resetting animated 3D Istanbul with all 21 real districts
  if (cityId === 'istanbul') {
    return buildIstanbulWorld(season, timeOfDay, collectedIndices, maxAnisotropy);
  }
  const city = getCityById(cityId);
  const palette = city.seasons[season];
  const group = new THREE.Group();
  const perchSpots: PerchSpot[] = [];
  const balloons: AnimatedBalloon[] = [];
  const boats: MovingBoat[] = [];
  const ambientSeagulls: AmbientSeagull[] = [];
  const auroraMeshes: THREE.Mesh[] = [];
  const boxColliders: BoxCollider[] = [];
  const boxGrid = new Map<string, BoxCollider[]>();
  const cylinderColliders: CylinderCollider[] = [];
  const sphereColliders: SphereCollider[] = [];
  const windowMaterials: THREE.MeshStandardMaterial[] = [];
  let waterMesh: THREE.Mesh | null = null;
  let totalBuildings = 0;

  const texSet = createCityTextures(cityId, season, palette.groundColor, palette.waterColor, maxAnisotropy);
  const getTerrainHeight = (x: number, z: number) => computeTerrainHeight(cityId, x, z);

  // Soft Sky Dome (follows player smoothly in FlightCanvas so sky is truly infinite!)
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
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1200, 28, 18), skyDomeMat);
  group.add(skyDome);

  // Sun / Moon disc
  const sunOffset = new THREE.Vector3(tod.sunPos[0] * 2.4, tod.sunPos[1] * 2.4, tod.sunPos[2] * 2.4);
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(34, 20, 16),
    new THREE.MeshBasicMaterial({ color: tod.sunColor, fog: false }),
  );
  sunDisc.position.copy(sunOffset);
  group.add(sunDisc);

  // Stars field
  const starCount = 460;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = seeded(i * 3) * TAU;
    const phi = Math.acos(0.12 + seeded(i * 7) * 0.86);
    const r = 1020;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 3.4,
    transparent: true,
    opacity: tod.starsOpacity,
    fog: false,
    depthWrite: false,
  });
  const starsPoints = new THREE.Points(starGeo, starMat);
  group.add(starsPoints);

  // Bright fluffy drifting clouds following player sky dome
  const cloudsGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: season === 'kis' ? 0xe6eef7 : 0xffffff,
    roughness: 0.96,
    metalness: 0,
    transparent: true,
    opacity: 0.9,
  });
  for (let i = 0; i < 28; i++) {
    const cg = new THREE.Group();
    const ang = (i / 28) * TAU + seeded(i) * 0.25;
    const dist = 160 + seeded(i * 5) * 520;
    cg.position.set(Math.cos(ang) * dist, 132 + seeded(i * 9) * 65, Math.sin(ang) * dist);
    const puffCount = 3 + (i % 3);
    for (let j = 0; j < puffCount; j++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(16 + (j % 2) * 9, 10, 8), cloudMat);
      puff.scale.set(1.9, 0.45, 1.3);
      puff.position.set((j - 1) * 18, (j % 2) * 4, (seeded(i * j) - 0.5) * 8);
      cg.add(puff);
    }
    cloudsGroup.add(cg);
  }
  group.add(cloudsGroup);

  // Endless periodic sculpted terrain (1680x1680m!)
  const terrain = createSculptedTerrain(cityId, texSet.ground, season);
  group.add(terrain);

  // Shared emissive-enabled building materials
  const wallMat = new THREE.MeshStandardMaterial({
    map: texSet.facade,
    emissive: new THREE.Color(0xffd28c),
    emissiveMap: texSet.facadeEmissive,
    emissiveIntensity: tod.windowEmissiveIntensity,
    roughness: 0.84,
    metalness: 0.04,
  });
  windowMaterials.push(wallMat);

  const roofMat = new THREE.MeshStandardMaterial({
    map: texSet.roof,
    roughness: 0.78,
    metalness: 0.04,
  });

  // Safe helper — Object3D.position/rotation are read-only properties in Three.js!
  const makeMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    return m;
  };

  let tokenPositions: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  let windRingPositions: Array<{ pos: THREE.Vector3; rotY: number }>;

  if (cityId === 'antalya') {
    const waterMat = new THREE.MeshStandardMaterial({ map: texSet.water, roughness: 0.12, metalness: 0.35 });
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(TILE_SIZE * 3, TILE_SIZE * 3), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(0, 0.08, 0);
    group.add(waterMesh);

    // Dense sun-baked Mediterranean Kaleiçi houses (~1,980 buildings across 3x3!)
    const specs = [];
    const tints = [0xffffff, 0xfef3c7, 0xffe4e6, 0xe0f2fe, 0xfdf2e9];
    for (let i = 0; i < 220; i++) {
      const rx = -255 + seeded(i * 3) * 255; // on cliffside west of coast (x <= 0)
      const rz = (seeded(i * 7) - 0.5) * (TILE_SIZE - 24);
      if (Math.hypot(rx + 42, rz + 18) < 24) continue;
      const y = getTerrainHeight(rx, rz);
      specs.push({
        x: rx,
        y,
        z: rz,
        w: 9 + seeded(i * 11) * 9,
        h: 7 + seeded(i * 17) * 11,
        d: 9 + seeded(i * 13) * 9,
        tint: tints[i % tints.length],
      });
    }
    totalBuildings = addEndlessTiledNeighborhood(group, wallMat, roofMat, specs, boxColliders, boxGrid, true);

    // Yivli Minare (fluted red brick minaret + dome)
    const yx = -42;
    const yz = -18;
    const yy = getTerrainHeight(yx, yz);
    const brickMat = new THREE.MeshStandardMaterial({ color: 0xc24136, roughness: 0.78 });
    const tealDomeMat = new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.35, metalness: 0.25 });
    const yivli = new THREE.Group();
    yivli.position.set(yx, yy, yz);
    yivli.add(makeMesh(new THREE.BoxGeometry(18, 10, 18), new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.85 }), 0, 5, 0));
    yivli.add(makeMesh(new THREE.SphereGeometry(7, 16, 12, 0, TAU, 0, Math.PI / 2), tealDomeMat, 0, 10, 0));
    yivli.add(makeMesh(new THREE.CylinderGeometry(2.6, 3.2, 34, 8), brickMat, 8, 17, 6));
    yivli.add(makeMesh(new THREE.ConeGeometry(2.8, 9, 12), tealDomeMat, 8, 38.5, 6));
    group.add(yivli);
    cylinderColliders.push({ x: yx + 8, z: yz + 6, radius: 4, maxY: yy + 44 });
    registerStandaloneBox({ minX: yx - 10, maxX: yx + 10, minY: yy, maxY: yy + 17, minZ: yz - 10, maxZ: yz + 10 }, boxColliders, boxGrid);

    // Coastal yachts sailing in turquoise bay
    [
      { x: 64, z0: -180, z1: 180, dir: 1 as const },
      { x: 112, z0: 200, z1: -180, dir: -1 as const },
      { x: 158, z0: -60, z1: 200, dir: 1 as const },
      { x: 84, z0: 90, z1: -160, dir: -1 as const },
    ].forEach((b) => {
      const yacht = createYacht();
      yacht.position.set(b.x, 0.1, b.z0);
      if (b.dir === -1) yacht.rotation.y = Math.PI;
      group.add(yacht);
      boats.push({ group: yacht, x: b.x, zStart: b.z0, zEnd: b.z1, speed: 6 + seeded(b.x) * 3, direction: b.dir });
    });

    addUtilityWireLine(group, -12, -80, -12, 80, 15, getTerrainHeight, perchSpots);
    const trees = [];
    for (let i = 0; i < 80; i++) {
      const x = -255 + seeded(i * 19) * 255;
      const z = (seeded(i * 23) - 0.5) * (TILE_SIZE - 24);
      trees.push({ x, y: getTerrainHeight(x, z), z, scale: 0.9 + seeded(i * 29) * 0.6 });
    }
    addSoftTreeInstancesTiled(group, trees, 0x6b4f3a, season === 'kis' ? 0x6d9973 : 0x2ea062, false);

    tokenPositions = [
      new THREE.Vector3(yx + 8, yy + 48, yz + 6),
      new THREE.Vector3(105, 22, 12),
      new THREE.Vector3(8, 30, -68),
    ];
    windRingPositions = [
      { pos: new THREE.Vector3(36, 32, -20), rotY: 0 },
      { pos: new THREE.Vector3(96, 44, -64), rotY: 0.4 },
      { pos: new THREE.Vector3(-48, 42, 46), rotY: -0.5 },
      { pos: new THREE.Vector3(74, 38, 92), rotY: 0.2 },
    ];
  } else if (cityId === 'kapadokya') {
    const rockMat = new THREE.MeshStandardMaterial({ color: season === 'kis' ? 0xe6e1da : 0xe3a87b, roughness: 0.94 });
    const capMat = new THREE.MeshStandardMaterial({ color: season === 'kis' ? 0xf8fafc : 0xb36a40, roughness: 0.9 });

    for (let i = 0; i < 38; i++) {
      const ang = seeded(i * 7) * TAU;
      const dist = 28 + seeded(i * 11) * 220;
      const cx = Math.cos(ang) * dist;
      const cz = Math.sin(ang) * dist;
      const cy = getTerrainHeight(cx, cz);
      const h = 20 + seeded(i * 13) * 28;
      const r = 4.5 + seeded(i * 17) * 4.2;

      const ch = new THREE.Group();
      ch.position.set(cx, cy - 1, cz);
      ch.add(makeMesh(new THREE.CylinderGeometry(r * 0.42, r, h, 14), rockMat, 0, h / 2, 0));
      const hat = new THREE.Mesh(new THREE.SphereGeometry(r * 0.72, 12, 10), capMat);
      hat.scale.set(1.05, 0.78, 1.05);
      hat.position.y = h + 1.4;
      ch.add(hat);
      group.add(ch);
      cylinderColliders.push({ x: cx, z: cz, radius: r * 0.92, maxY: cy + h + 5 });
    }

    // 22 Vivid Hot Air Balloons
    const colors = [
      [0xf43f5e, 0xfde047],
      [0x0ea5e9, 0xffffff],
      [0xfb923c, 0xfef08a],
      [0x14b8a6, 0xfef3c7],
      [0x8b5cf6, 0xfbbf24],
      [0xec4899, 0xfef08a],
    ];
    for (let i = 0; i < 22; i++) {
      const ang = (i / 22) * TAU + seeded(i * 5) * 0.3;
      const dist = 36 + seeded(i * 19) * 220;
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      const by = 40 + seeded(i * 23) * 62;
      const bs = 0.85 + seeded(i * 29) * 0.65;
      const [c1, c2] = colors[i % colors.length];

      const bg = new THREE.Group();
      bg.position.set(bx, by, bz);
      bg.scale.setScalar(bs);
      const env = new THREE.Mesh(new THREE.SphereGeometry(7.2, 18, 14), new THREE.MeshStandardMaterial({ color: c1, roughness: 0.7 }));
      env.scale.set(1, 1.2, 1);
      bg.add(env);
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(7.25, 0.72, 10, 22), new THREE.MeshStandardMaterial({ color: c2, roughness: 0.65 }));
      stripe.rotation.x = Math.PI / 2;
      stripe.position.y = 0.6;
      bg.add(stripe);
      bg.add(makeMesh(new THREE.BoxGeometry(2.6, 2.2, 2.6), new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 }), 0, -11.5, 0));
      group.add(bg);

      const colliderIndex = sphereColliders.length;
      sphereColliders.push({ x: bx, y: by + 0.5, z: bz, radius: 8.6 * bs });
      balloons.push({ group: bg, baseY: by, phase: i * 1.1, amp: 3.4, radius: 8.6 * bs, colliderIndex });
    }

    // Carved stone village repeated infinitely (~810 dwellings!)
    const capSpecs = [];
    for (let i = 0; i < 90; i++) {
      const rx = (seeded(i * 3) - 0.5) * (TILE_SIZE - 40);
      const rz = (seeded(i * 7) - 0.5) * (TILE_SIZE - 40);
      capSpecs.push({ x: rx, y: getTerrainHeight(rx, rz), z: rz, w: 9, h: 7 + seeded(i) * 5, d: 9, tint: 0xe6c39c });
    }
    totalBuildings = addEndlessTiledNeighborhood(group, wallMat, roofMat, capSpecs, boxColliders, boxGrid, false);

    addUtilityWireLine(group, -62, 0, 62, 0, 14, getTerrainHeight, perchSpots);
    addUtilityWireLine(group, -14, -72, 18, 66, 14.5, getTerrainHeight, perchSpots);

    const trees = [];
    for (let i = 0; i < 65; i++) {
      const rx = (seeded(i * 31) - 0.5) * (TILE_SIZE - 30);
      const rz = (seeded(i * 37) - 0.5) * (TILE_SIZE - 30);
      trees.push({ x: rx, y: getTerrainHeight(rx, rz), z: rz, scale: 0.9 + seeded(i) * 0.45 });
    }
    addSoftTreeInstancesTiled(group, trees, 0x6b4f3a, season === 'kis' ? 0xb4c2cf : 0x7aa358, false);

    tokenPositions = [
      new THREE.Vector3(0, 62, -52),
      new THREE.Vector3(-68, 48, 24),
      new THREE.Vector3(54, 42, -28),
    ];
    windRingPositions = [
      { pos: new THREE.Vector3(0, 44, -10), rotY: 0 },
      { pos: new THREE.Vector3(-42, 62, -35), rotY: 0.6 },
      { pos: new THREE.Vector3(58, 56, 22), rotY: -0.5 },
      { pos: new THREE.Vector3(-12, 74, 88), rotY: 0.2 },
    ];
  } else if (cityId === 'paris') {
    const waterMat = new THREE.MeshStandardMaterial({ map: texSet.water, roughness: 0.14, metalness: 0.4 });
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(TILE_SIZE * 3, TILE_SIZE * 3), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(0, 0.08, 0);
    group.add(waterMesh);

    // Dense cream Haussmann blocks (~2,250 buildings across 3x3!)
    const specs = [];
    const tints = [0xfcf7eb, 0xf2e8d5, 0xe8dcc5, 0xf5efe0];
    for (let i = 0; i < 250; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const rx = side * (38 + seeded(i * 3) * 225);
      const rz = (seeded(i * 7) - 0.5) * (TILE_SIZE - 24);
      if (Math.hypot(rx + 68, rz + 32) < 34) continue; // Eiffel clear zone
      if (Math.hypot(rx - 74, rz + 12) < 28) continue; // Arc clear zone
      const y = getTerrainHeight(rx, rz);
      specs.push({
        x: rx,
        y,
        z: rz,
        w: 12 + seeded(i * 11) * 10,
        h: 13 + seeded(i * 17) * 7,
        d: 12 + seeded(i * 13) * 10,
        tint: tints[i % tints.length],
      });
    }
    totalBuildings = addEndlessTiledNeighborhood(group, wallMat, roofMat, specs, boxColliders, boxGrid, true);

    // Eiffel Tower
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x7c6f64, metalness: 0.65, roughness: 0.45 });
    const ex = -68;
    const ez = -32;
    const eiffel = new THREE.Group();
    eiffel.position.set(ex, 0, ez);
    eiffel.add(makeMesh(new THREE.CylinderGeometry(5.5, 16, 46, 4), ironMat, 0, 23, 0, 0, Math.PI / 4, 0));
    eiffel.add(makeMesh(new THREE.BoxGeometry(14, 2.8, 14), ironMat, 0, 44, 0));
    eiffel.add(makeMesh(new THREE.CylinderGeometry(2.2, 6, 38, 4), ironMat, 0, 64, 0, 0, Math.PI / 4, 0));
    eiffel.add(makeMesh(new THREE.BoxGeometry(7.2, 2.4, 7.2), ironMat, 0, 82, 0));
    eiffel.add(makeMesh(new THREE.CylinderGeometry(0.25, 1.5, 22, 8), ironMat, 0, 94, 0));
    group.add(eiffel);
    cylinderColliders.push({ x: ex, z: ez, radius: 13.5, maxY: 105 });

    // Arc de Triomphe
    const ax = 74;
    const az = -12;
    const arcMat = new THREE.MeshStandardMaterial({ color: 0xf2e8d5, roughness: 0.85 });
    const arc = new THREE.Group();
    arc.position.set(ax, 0, az);
    arc.add(makeMesh(new THREE.BoxGeometry(9, 24, 12), arcMat, -9, 12, 0));
    arc.add(makeMesh(new THREE.BoxGeometry(9, 24, 12), arcMat, 9, 12, 0));
    arc.add(makeMesh(new THREE.BoxGeometry(28, 11, 13), arcMat, 0, 26, 0));
    group.add(arc);
    registerStandaloneBox({ minX: ax - 14, maxX: ax + 14, minY: 0, maxY: 32, minZ: az - 7, maxZ: az + 7 }, boxColliders, boxGrid);

    // Stone arched Seine bridges
    const stoneBridge = new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.8 });
    for (const bz of [-110, 0, 110]) {
      group.add(makeMesh(new THREE.BoxGeometry(62, 2.2, 10), stoneBridge, 0, 5.5, bz));
    }

    addUtilityWireLine(group, -32, -75, -32, 75, 15, getTerrainHeight, perchSpots);
    const trees = [];
    for (let z = -250; z <= 250; z += 18) {
      trees.push({ x: -33, y: getTerrainHeight(-33, z), z, scale: 1.0 });
      trees.push({ x: 33, y: getTerrainHeight(33, z), z: z + 6, scale: 1.0 });
    }
    addSoftTreeInstancesTiled(group, trees, 0x5c4636, season === 'kis' ? 0xc2d0dc : 0x55a858, false);

    tokenPositions = [
      new THREE.Vector3(ex, 68, ez + 18),
      new THREE.Vector3(ax, 38, az),
      new THREE.Vector3(0, 18, 0),
    ];
    windRingPositions = [
      { pos: new THREE.Vector3(0, 32, -48), rotY: 0 },
      { pos: new THREE.Vector3(-42, 62, 26), rotY: 0.5 },
      { pos: new THREE.Vector3(44, 48, 56), rotY: -0.4 },
    ];
  } else if (cityId === 'venedik') {
    const waterMat = new THREE.MeshStandardMaterial({ map: texSet.water, roughness: 0.1, metalness: 0.4 });
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(TILE_SIZE * 3, TILE_SIZE * 3), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(0, 0.08, 0);
    group.add(waterMesh);

    // Dense pastel Venetian canal houses (~2,160 buildings across 3x3!)
    const specs = [];
    const tints = [0xfda4af, 0xfde68a, 0xfecba1, 0xa7f3d0, 0xfef3c7, 0xe0f2fe];
    for (let i = 0; i < 240; i++) {
      const rz = (seeded(i * 7) - 0.5) * (TILE_SIZE - 20);
      const canalCenter = Math.sin(rz * FREQ_1) * 38;
      const side = i % 2 === 0 ? -1 : 1;
      const rx = canalCenter + side * (28 + seeded(i * 3) * 205);
      if (Math.abs(rx) > WRAP_HALF - 12) continue;
      if (Math.hypot(rx + 46, rz - 18) < 22) continue;
      specs.push({
        x: rx,
        y: 0.9,
        z: rz,
        w: 9.5 + seeded(i * 11) * 9,
        h: 9 + seeded(i * 17) * 9,
        d: 9.5 + seeded(i * 13) * 9,
        tint: tints[i % tints.length],
      });
    }
    totalBuildings = addEndlessTiledNeighborhood(group, wallMat, roofMat, specs, boxColliders, boxGrid, true);

    // St. Mark's Campanile Bell Tower
    const bx = -46;
    const bz = 18;
    const brickMat = new THREE.MeshStandardMaterial({ color: 0xd9684e, roughness: 0.82 });
    const whiteTrim = new THREE.MeshStandardMaterial({ color: 0xfef9f0, roughness: 0.7 });
    const camp = new THREE.Group();
    camp.position.set(bx, 0, bz);
    camp.add(makeMesh(new THREE.BoxGeometry(8, 42, 8), brickMat, 0, 21, 0));
    camp.add(makeMesh(new THREE.BoxGeometry(8.6, 8, 8.6), whiteTrim, 0, 44, 0));
    camp.add(makeMesh(new THREE.ConeGeometry(6.2, 16, 4), new THREE.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.45, metalness: 0.3 }), 0, 56, 0, 0, Math.PI / 4, 0));
    group.add(camp);
    registerStandaloneBox({ minX: bx - 5, maxX: bx + 5, minY: 0, maxY: 64, minZ: bz - 5, maxZ: bz + 5 }, boxColliders, boxGrid);

    // Rialto-style arched bridge over Grand Canal
    group.add(makeMesh(new THREE.BoxGeometry(52, 2.2, 9), whiteTrim, 0, 7.2, 0));

    // Gondolas cruising softly along the canal
    for (let i = 0; i < 6; i++) {
      const gon = createGondola();
      const gx = (i % 2 === 0 ? -7 : 7);
      const gz0 = -160 + i * 65;
      gon.position.set(gx, 0.08, gz0);
      group.add(gon);
      boats.push({ group: gon, x: gx, zStart: -220, zEnd: 220, speed: 3.5 + (i % 3), direction: i % 2 === 0 ? 1 : -1 });
    }

    addUtilityWireLine(group, -28, -50, -28, 70, 14, getTerrainHeight, perchSpots);

    tokenPositions = [
      new THREE.Vector3(bx, 68, bz),
      new THREE.Vector3(0, 20, 0),
      new THREE.Vector3(52, 34, -46),
    ];
    windRingPositions = [
      { pos: new THREE.Vector3(0, 28, -36), rotY: 0 },
      { pos: new THREE.Vector3(24, 38, 62), rotY: 0.4 },
      { pos: new THREE.Vector3(-42, 48, -68), rotY: -0.4 },
    ];
  } else if (cityId === 'tokyo') {
    const waterMat = new THREE.MeshStandardMaterial({ map: texSet.water, roughness: 0.14, metalness: 0.42 });
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(TILE_SIZE * 3, TILE_SIZE * 3), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(0, 0.08, 0);
    group.add(waterMesh);

    // Mount Fuji silhouette on far horizon
    const fuji = new THREE.Mesh(new THREE.ConeGeometry(230, 165, 24), new THREE.MeshStandardMaterial({ color: 0x5c7596, roughness: 0.94 }));
    fuji.position.set(-180, 78, -560);
    group.add(fuji);
    const fujiSnow = new THREE.Mesh(new THREE.ConeGeometry(96, 70, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
    fujiSnow.position.set(-180, 128, -560);
    group.add(fujiSnow);

    // Dense Tokyo skyscrapers (~2,340 towers across 3x3!)
    const specs = [];
    const tints = [0xe8f0f8, 0xcbd5e1, 0xa8b8cc, 0xf8fafc, 0x93a8c4];
    for (let i = 0; i < 260; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const rx = side === -1 ? -18 - seeded(i * 3) * 240 : 54 + seeded(i * 3) * 210;
      const rz = (seeded(i * 7) - 0.5) * (TILE_SIZE - 20);
      if (Math.hypot(rx + 46, rz + 46) < 28) continue;
      if (Math.hypot(rx - 68, rz + 24) < 28) continue;
      const dist = Math.hypot(rx, rz);
      specs.push({
        x: rx,
        y: getTerrainHeight(rx, rz),
        z: rz,
        w: 11 + seeded(i * 11) * 11,
        h: 16 + seeded(i * 17) * (dist < 140 ? 54 : 34),
        d: 11 + seeded(i * 13) * 11,
        tint: tints[i % tints.length],
      });
    }
    totalBuildings = addEndlessTiledNeighborhood(group, wallMat, roofMat, specs, boxColliders, boxGrid, false);

    // Tokyo Tower
    const redMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.38, metalness: 0.38 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.3 });
    const tower = new THREE.Group();
    tower.position.set(-46, 0, -46);
    tower.add(makeMesh(new THREE.CylinderGeometry(3.8, 13, 44, 4), redMat, 0, 22, 0, 0, Math.PI / 4, 0));
    tower.add(makeMesh(new THREE.BoxGeometry(11.5, 3.2, 11.5), redMat, 0, 43, 0));
    tower.add(makeMesh(new THREE.CylinderGeometry(1.5, 4.2, 32, 4), whiteMat, 0, 60, 0, 0, Math.PI / 4, 0));
    tower.add(makeMesh(new THREE.CylinderGeometry(0.2, 1.0, 20, 8), redMat, 0, 84, 0));
    group.add(tower);
    cylinderColliders.push({ x: -46, z: -46, radius: 11.5, maxY: 94 });

    // Pagoda
    const pagoda = new THREE.Group();
    pagoda.position.set(68, 0, -24);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.7 });
    const roofDark = new THREE.MeshStandardMaterial({ color: season === 'kis' ? 0xe6edf5 : 0x334155, roughness: 0.6 });
    for (let tier = 0; tier < 5; tier++) {
      const sz = 12 - tier * 1.4;
      const y = tier * 5.8 + 2.9;
      pagoda.add(makeMesh(new THREE.BoxGeometry(sz * 0.72, 4.8, sz * 0.72), woodMat, 0, y, 0));
      pagoda.add(makeMesh(new THREE.ConeGeometry(sz * 0.94, 2.8, 4), roofDark, 0, y + 3.0, 0, 0, Math.PI / 4, 0));
    }
    group.add(pagoda);
    cylinderColliders.push({ x: 68, z: -24, radius: 9.5, maxY: 36 });

    for (const bz of [-42, 18, 78]) {
      group.add(makeMesh(new THREE.BoxGeometry(50, 1.6, 8), redMat, 18, 5, bz));
    }

    addUtilityWireLine(group, -6, -80, -6, 95, 16, getTerrainHeight, perchSpots);
    addUtilityWireLine(group, 42, -70, 42, 85, 16, getTerrainHeight, perchSpots);

    const treeList = [];
    for (let z = -250; z <= 250; z += 18) {
      treeList.push({ x: -8, y: getTerrainHeight(-8, z), z, scale: 1.0 + seeded(z) * 0.35 });
      treeList.push({ x: 44, y: getTerrainHeight(44, z), z: z + 5, scale: 1.0 + seeded(z + 9) * 0.35 });
    }
    addSoftTreeInstancesTiled(group, treeList, 0x5c4636, season === 'kis' ? 0xe6edf5 : 0xf9a8d4, season === 'kis');

    tokenPositions = [
      new THREE.Vector3(-46, 56, -30),
      new THREE.Vector3(68, 42, -24),
      new THREE.Vector3(18, 16, 18),
    ];
    windRingPositions = [
      { pos: new THREE.Vector3(18, 36, -12), rotY: 0 },
      { pos: new THREE.Vector3(-18, 58, -72), rotY: 0.3 },
      { pos: new THREE.Vector3(18, 48, 72), rotY: -0.1 },
      { pos: new THREE.Vector3(105, 62, -18), rotY: 0.6 },
    ];
  } else if (cityId === 'newyork') {
    const waterMat = new THREE.MeshStandardMaterial({ map: texSet.water, roughness: 0.14, metalness: 0.48 });
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(TILE_SIZE * 3, TILE_SIZE * 3), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(0, 0.08, 0);
    group.add(waterMesh);

    // Massive Manhattan Skyscraper Forest (~2,340 towers across 3x3!)
    const specs = [];
    const tints = [0xd8e4f0, 0xb8cde0, 0x99b3cc, 0xf1f5f9, 0x8ea4bd];
    for (let i = 0; i < 260; i++) {
      const rx = (seeded(i * 3) - 0.5) * 390;
      const rz = (seeded(i * 7) - 0.5) * (TILE_SIZE - 20);
      // Leave lush Central Park open!
      if (Math.abs(rx) < 42 && Math.abs(rz) < 92) continue;
      if (Math.hypot(rx + 84, rz + 28) < 28) continue;
      const dist = Math.hypot(rx, rz);
      specs.push({
        x: rx,
        y: getTerrainHeight(rx, rz),
        z: rz,
        w: 12 + seeded(i * 11) * 10,
        h: 24 + seeded(i * 17) * (dist < 160 ? 64 : 38),
        d: 12 + seeded(i * 13) * 10,
        tint: tints[i % tints.length],
      });
    }
    totalBuildings = addEndlessTiledNeighborhood(group, wallMat, roofMat, specs, boxColliders, boxGrid, false);

    // Empire State Building
    const esx = -84;
    const esz = -28;
    const esMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.35, roughness: 0.42 });
    const emp = new THREE.Group();
    emp.position.set(esx, 0, esz);
    emp.add(makeMesh(new THREE.BoxGeometry(22, 24, 18), esMat, 0, 12, 0));
    emp.add(makeMesh(new THREE.BoxGeometry(15, 58, 12), esMat, 0, 52, 0));
    emp.add(makeMesh(new THREE.BoxGeometry(9, 18, 9), esMat, 0, 88, 0));
    emp.add(makeMesh(new THREE.CylinderGeometry(0.4, 2.2, 26, 8), new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.8, roughness: 0.2 }), 0, 108, 0));
    group.add(emp);
    registerStandaloneBox({ minX: esx - 11, maxX: esx + 11, minY: 0, maxY: 98, minZ: esz - 9, maxZ: esz + 9 }, boxColliders, boxGrid);

    // Statue of Liberty on harbor island
    const sx = 235;
    const sz = 40;
    const libertyMat = new THREE.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.55 });
    const statue = new THREE.Group();
    statue.position.set(sx, 0, sz);
    statue.add(makeMesh(new THREE.CylinderGeometry(16, 20, 6, 12), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 }), 0, 3, 0));
    statue.add(makeMesh(new THREE.BoxGeometry(9, 18, 9), new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.8 }), 0, 15, 0));
    statue.add(makeMesh(new THREE.CylinderGeometry(2.6, 4.2, 22, 10), libertyMat, 0, 34, 0));
    statue.add(makeMesh(new THREE.SphereGeometry(2.2, 10, 8), libertyMat, 0, 47, 0));
    statue.add(makeMesh(new THREE.CylinderGeometry(0.6, 0.8, 12, 8), libertyMat, 2.8, 50, 0, 0, 0, -0.25));
    statue.add(makeMesh(new THREE.SphereGeometry(1.4, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a }), 4.2, 56, 0));
    group.add(statue);
    cylinderColliders.push({ x: sx, z: sz, radius: 10, maxY: 58 });

    // Lush Central Park Trees + shimmering pond
    const pond = new THREE.Mesh(new THREE.CircleGeometry(18, 20), waterMat);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(0, 1.35, -18);
    group.add(pond);

    const parkTrees = [];
    for (let i = 0; i < 60; i++) {
      const x = (seeded(i * 19) - 0.5) * 72;
      const z = (seeded(i * 23) - 0.5) * 165;
      if (Math.hypot(x, z + 18) < 22) continue;
      parkTrees.push({ x, y: getTerrainHeight(x, z), z, scale: 1.0 + seeded(i * 29) * 0.65 });
    }
    addSoftTreeInstancesTiled(group, parkTrees, 0x5c4636, season === 'kis' ? 0xdbe5f0 : 0x22c55e, false);

    addUtilityWireLine(group, -36, -65, -36, 65, 14, getTerrainHeight, perchSpots);

    tokenPositions = [
      new THREE.Vector3(esx, 96, esz + 20),
      new THREE.Vector3(0, 26, -18),
      new THREE.Vector3(sx, 62, sz),
    ];
    windRingPositions = [
      { pos: new THREE.Vector3(0, 44, 0), rotY: 0 },
      { pos: new THREE.Vector3(-48, 72, -32), rotY: 0.4 },
      { pos: new THREE.Vector3(96, 56, 28), rotY: -0.3 },
    ];
  } else {
    // NORVEÇ FİYORTLARI
    const waterMat = new THREE.MeshStandardMaterial({ map: texSet.water, roughness: 0.1, metalness: 0.5 });
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(TILE_SIZE * 3, TILE_SIZE * 3), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(0, 0.08, 0);
    group.add(waterMesh);

    const lx = 18;
    const lz = -78;
    group.add(makeMesh(new THREE.CylinderGeometry(14, 19, 7, 14), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 }), lx, 2.5, lz));
    group.add(makeMesh(new THREE.CylinderGeometry(2.8, 4.2, 32, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), lx, 21, lz));
    group.add(makeMesh(new THREE.CylinderGeometry(3.2, 3.6, 6.5, 16), new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.5 }), lx, 22, lz));
    group.add(makeMesh(new THREE.CylinderGeometry(2.4, 2.4, 4.6, 12), new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.2 }), lx, 39, lz));
    group.add(makeMesh(new THREE.ConeGeometry(3.1, 4.8, 12), new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.5 }), lx, 43.5, lz));
    cylinderColliders.push({ x: lx, z: lz, radius: 5.5, maxY: 46 });

    // Colorful harbor timber villages repeated across the endless fjord (~630 houses!)
    const norSpecs = [];
    const norTints = [0xf43f5e, 0xf59e0b, 0x14b8a6, 0xf8fafc, 0xfacc15, 0x3b82f6];
    for (let i = 0; i < 70; i++) {
      const z = -120 + (i % 14) * 18;
      const row = Math.floor(i / 14);
      const x = -58 - row * 18;
      norSpecs.push({ x, y: Math.max(0.2, getTerrainHeight(x, z)), z, w: 10.5, h: 10 + (i % 3) * 3, d: 11, tint: norTints[i % norTints.length] });
    }
    totalBuildings = addEndlessTiledNeighborhood(group, wallMat, roofMat, norSpecs, boxColliders, boxGrid, true);

    [
      { x: -12, z0: -180, z1: 180, dir: 1 as const, col: 0xf43f5e },
      { x: 28, z0: 190, z1: -160, dir: -1 as const, col: 0x0ea5e9 },
      { x: -26, z0: 40, z1: 200, dir: 1 as const, col: 0xf59e0b },
    ].forEach((b) => {
      const boat = createFerryBoat(b.col);
      boat.scale.setScalar(0.65);
      boat.position.set(b.x, 0.1, b.z0);
      if (b.dir === -1) boat.rotation.y = Math.PI;
      group.add(boat);
      boats.push({ group: boat, x: b.x, zStart: b.z0, zEnd: b.z1, speed: 4.5 + seeded(b.x) * 2, direction: b.dir });
    });

    addUtilityWireLine(group, -44, -65, -44, 72, 15, getTerrainHeight, perchSpots);
    addUtilityWireLine(group, 48, -50, 48, 72, 15, getTerrainHeight, perchSpots);

    const pines = [];
    for (let i = 0; i < 110; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side === -1 ? -68 - seeded(i * 19) * 165 : 62 + seeded(i * 19) * 165;
      const z = (seeded(i * 23) - 0.5) * (TILE_SIZE - 24);
      pines.push({ x, y: getTerrainHeight(x, z), z, scale: 1.1 + seeded(i * 29) * 0.8 });
    }
    addSoftTreeInstancesTiled(group, pines, 0x4b3b30, season === 'kis' ? 0x80a8ad : 0x207a52, true);

    if (season === 'kis' || timeOfDay === 'night') {
      for (let i = 0; i < 3; i++) {
        const auroraGeo = new THREE.PlaneGeometry(520, 82, 32, 1);
        const auroraMat = new THREE.MeshBasicMaterial({
          color: i === 0 ? 0x34d399 : i === 1 ? 0x2dd4bf : 0x818cf8,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const ribbon = new THREE.Mesh(auroraGeo, auroraMat);
        ribbon.position.set((i - 1) * 110, 138 + i * 16, -240 - i * 45);
        ribbon.rotation.x = 0.22;
        group.add(ribbon);
        auroraMeshes.push(ribbon);
      }
    }

    tokenPositions = [
      new THREE.Vector3(lx, 50, lz),
      new THREE.Vector3(-56, 28, 12),
      new THREE.Vector3(0, 42, 65),
    ];
    windRingPositions = [
      { pos: new THREE.Vector3(0, 38, -22), rotY: 0 },
      { pos: new THREE.Vector3(14, 58, -120), rotY: 0.2 },
      { pos: new THREE.Vector3(-32, 48, 36), rotY: 0.5 },
    ];
  }

  // 3 Hidden Golden Tokens
  const tokens: TokenEntity[] = tokenPositions.map((pos, index) => {
    const t = createGoldenToken(index, pos);
    if (collectedIndices.includes(index)) {
      t.collected = true;
      t.group.visible = false;
    }
    group.add(t.group);
    return t;
  });

  // Gentle Wind Rings
  const windRings: WindRingEntity[] = windRingPositions.map((wr, index) => {
    const r = createSoftWindRing(index, wr.pos, wr.rotY);
    group.add(r.mesh);
    return r;
  });

  // 6 Friendly AI Birds
  const seasonBirds = getBirdsForCitySeason(cityId, season);
  const friendNames = ['Mavi', 'Poyraz', 'Bulut', 'Lodos', 'İnci', 'Meltem'];
  const friends: FriendBirdEntity[] = [];

  for (let i = 0; i < 6; i++) {
    const sp = seasonBirds[i % seasonBirds.length];
    const rig = buildBirdModel(sp);
    const shouldPerch = i >= 4 && perchSpots.length > 0;
    const spot = shouldPerch ? perchSpots[(i * 3) % perchSpots.length] : null;

    const entity: FriendBirdEntity = {
      id: `${cityId}-${season}-friend-${i}`,
      name: `${friendNames[i]} (${sp.name})`,
      rig,
      isPerched: Boolean(spot),
      center: spot
        ? spot.position.clone()
        : new THREE.Vector3((i - 2) * 34, 34 + i * 7, (i % 2 === 0 ? -1 : 1) * 36),
      radius: 28 + i * 12,
      speed: 0.3 + i * 0.05,
      phase: i * 1.15,
      waveTimer: 0,
      heading: i * 1.2,
      position: spot ? spot.position.clone().add(new THREE.Vector3(0, 0.36 * sp.scale, 0)) : new THREE.Vector3(),
    };

    if (spot) {
      rig.root.position.copy(entity.position);
      rig.root.rotation.y = Math.atan2(spot.tangent.x, spot.tangent.z) + Math.PI / 2;
    }
    group.add(rig.root);
    friends.push(entity);
  }

  // Soft ambient weather particles
  const particleCount = palette.weather === 'rain' ? 360 : 260;
  const pPos = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * 340;
    pPos[i * 3 + 1] = Math.random() * 140;
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 340;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    color: palette.weatherColor,
    size: palette.weather === 'snow' ? 0.95 : palette.weather === 'petals' ? 1.1 : 0.65,
    transparent: true,
    opacity: palette.weather === 'pollen' ? 0.45 : 0.78,
    depthWrite: false,
  });
  const weatherPoints = new THREE.Points(pGeo, pMat);
  weatherPoints.frustumCulled = false;
  group.add(weatherPoints);

  // O(1) spatial hash query around bird
  const queryNearbyBoxes = (x: number, z: number, out: BoxCollider[]): BoxCollider[] => {
    out.length = 0;
    const cx = Math.floor(x / GRID_CELL);
    const cz = Math.floor(z / GRID_CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = boxGrid.get(`${cx + dx},${cz + dz}`);
        if (list) {
          for (let i = 0; i < list.length; i++) out.push(list[i]);
        }
      }
    }
    return out;
  };

  const updateTimeOfDay = (nextTime: TimeOfDay) => {
    const nextTod = getTimeOfDayLighting(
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
    const oldMap = skyDomeMat.map;
    skyDomeMat.map = createSkyGradientTexture(nextTod.skyTop, nextTod.skyMid, nextTod.skyHorizon);
    skyDomeMat.needsUpdate = true;
    oldMap?.dispose();

    (sunDisc.material as THREE.MeshBasicMaterial).color.setHex(nextTod.sunColor);
    sunOffset.set(nextTod.sunPos[0] * 2.4, nextTod.sunPos[1] * 2.4, nextTod.sunPos[2] * 2.4);
    starMat.opacity = nextTod.starsOpacity;
    windowMaterials.forEach((m) => {
      m.emissiveIntensity = nextTod.windowEmissiveIntensity;
    });
  };

  const dispose = () => {
    texSet.dispose();
    skyDomeMat.map?.dispose();
    friends.forEach((f) => f.rig.dispose());
    const mats = new Set<THREE.Material>();
    const extraMaps = new Set<THREE.Texture>();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        obj.geometry.dispose();
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        list.forEach((m) => {
          mats.add(m);
          if (m instanceof THREE.MeshBasicMaterial && m.map && m.map !== skyDomeMat.map) {
            extraMaps.add(m.map);
          }
        });
      }
    });
    extraMaps.forEach((t) => t.dispose());
    mats.forEach((m) => m.dispose());
  };

  return {
    group,
    perchSpots,
    tokens,
    windRings,
    friends,
    balloons,
    boats,
    ambientSeagulls,
    boxColliders,
    queryNearbyBoxes,
    cylinderColliders,
    sphereColliders,
    getTerrainHeight,
    weatherPoints,
    weatherType: palette.weather,
    auroraMeshes,
    waterMesh,
    skyDome,
    starsPoints,
    skyDomeMat,
    sunDisc,
    sunOffset,
    cloudsGroup,
    windowMaterials,
    totalBuildings,
    updateTimeOfDay,
    dispose,
  };
}
