import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { audioEngine } from '../audio/audioEngine';
import { getBirdById, getCityById } from '../data/catalog';
import {
  ActivePanel,
  CameraMode,
  CityId,
  CompassTarget,
  ControlInputState,
  EquippedOutfits,
  HudSnapshot,
  Season,
  TimeOfDay,
} from '../types/game';
import {
  animateBirdRig,
  BirdRig,
  buildBirdModel,
  buildFirstPersonBirdRig,
  FirstPersonBirdRig,
} from './birdBuilder';
import { getTimeOfDayLighting } from './textures';
import { BoxCollider, buildCityWorld, BuiltWorld, PerchSpot, TILE_SIZE, WRAP_HALF } from './worldBuilder';

export interface FlightCanvasHandle {
  triggerPerchToggle: () => void;
  triggerWave: () => void;
  recenterBird: () => void;
  flyToDistrict?: (districtId: string) => boolean;
  capturePostcard: (cityLabel: string, birdLabel: string, seasonLabel: string, timeLabel: string) => string | null;
}

interface FlightCanvasProps {
  cityId: CityId;
  season: Season;
  timeOfDay: TimeOfDay;
  birdId: string;
  equippedOutfits: EquippedOutfits;
  collectedTokens: number[];
  greetedBirdIds: string[];
  cameraMode: CameraMode;
  isPlaying: boolean;
  activePanel: ActivePanel;
  inputRef: React.MutableRefObject<ControlInputState>;
  onCollectToken: (tokenIndex: number) => void;
  onGreetFriend: (friendId: string, friendName: string, isFirstTime: boolean) => void;
  onPassWindRing: () => void;
  onGlideProgress: (secondsDelta: number) => void;
  onPerchAchieved: () => void;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onActiveDistrictChange?: (districtName: string) => void;
}

// Pre-allocated math helpers for zero GC inside render loop
const _forward = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _desiredLookAt = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _burstColor = new THREE.Color();
const _nearbyBoxes: BoxCollider[] = [];

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export const FlightCanvas = React.forwardRef<FlightCanvasHandle, FlightCanvasProps>(
  (
    {
      cityId,
      season,
      timeOfDay,
      birdId,
      equippedOutfits,
      collectedTokens,
      greetedBirdIds,
      cameraMode,
      isPlaying,
      activePanel,
      inputRef,
      onCollectToken,
      onGreetFriend,
      onPassWindRing,
      onGlideProgress,
      onPerchAchieved,
      onHudUpdate,
      onActiveDistrictChange,
    },
    ref,
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);

    const stateRef = useRef({
      cityId,
      season,
      timeOfDay,
      birdId,
      equippedOutfits,
      collectedTokens,
      greetedBirdIds,
      cameraMode,
      isPlaying,
      activePanel,
      onCollectToken,
      onGreetFriend,
      onPassWindRing,
      onGlideProgress,
      onPerchAchieved,
      onHudUpdate,
      onActiveDistrictChange,
    });
    stateRef.current = {
      cityId,
      season,
      timeOfDay,
      birdId,
      equippedOutfits,
      collectedTokens,
      greetedBirdIds,
      cameraMode,
      isPlaying,
      activePanel,
      onCollectToken,
      onGreetFriend,
      onPassWindRing,
      onGlideProgress,
      onPerchAchieved,
      onHudUpdate,
      onActiveDistrictChange,
    };

    const actionsRef = useRef<{
      togglePerch: () => void;
      wave: () => void;
      recenter: () => void;
      flyToDistrict: (districtId: string) => boolean;
      rebuildWorld: () => void;
      rebuildBird: () => void;
      updateTimeOfDay: () => void;
      capturePostcard: (cityLabel: string, birdLabel: string, seasonLabel: string, timeLabel: string) => string | null;
    } | null>(null);

    useImperativeHandle(ref, () => ({
      triggerPerchToggle: () => actionsRef.current?.togglePerch(),
      triggerWave: () => actionsRef.current?.wave(),
      recenterBird: () => actionsRef.current?.recenter(),
      flyToDistrict: (id) => actionsRef.current?.flyToDistrict(id) ?? false,
      capturePostcard: (c, b, s, t) => actionsRef.current?.capturePostcard(c, b, s, t) ?? null,
    }));

    useEffect(() => {
      actionsRef.current?.rebuildWorld();
    }, [cityId, season]);

    useEffect(() => {
      actionsRef.current?.updateTimeOfDay();
    }, [timeOfDay]);

    useEffect(() => {
      actionsRef.current?.rebuildBird();
    }, [birdId, equippedOutfits]);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = (() => {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      const scene = new THREE.Scene();
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(64, width / height, 0.15, 2600);
      scene.add(camera);

      // Soft warm/cool outdoor studio lighting rig
      const hemiLight = new THREE.HemisphereLight(0x87cefa, 0x8c7054, 0.9);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xfff0cc, 2.2);
      keyLight.position.set(160, 140, -140);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.52);
      rimLight.position.set(-120, 75, 110);
      scene.add(rimLight);

      // Flight & player physics state
      const birdPos = new THREE.Vector3(18, 38, 92);
      const birdVel = new THREE.Vector3();
      let heading = 0;
      let pitch = 0;
      let bank = 0;
      let speed = 28;
      let thermalBoost = 0;
      let isPerched = false;
      let perchTarget: PerchSpot | null = null;
      let waveTimer = 0;
      let flapAudioCooldown = 0;
      let showcaseOrbitAngle = 0.65;
      let glideAccum = 0;
      let activeDistrictName: string | null = null;
      let autoFlyTarget: { x: number; y: number; z: number; heading: number; name: string } | null = null;
      let districtAccum = 0;

      let currentWorld: BuiltWorld | null = null;
      let playerRig: BirdRig | null = null;
      let fpRig: FirstPersonBirdRig | null = null;
      const bursts: BurstParticle[] = [];
      const burstGeo = new THREE.OctahedronGeometry(0.28, 0);

      const spawnBurst = (origin: THREE.Vector3, hex: number, count = 14) => {
        _burstColor.setHex(hex);
        for (let i = 0; i < count; i++) {
          const mat = new THREE.MeshBasicMaterial({ color: _burstColor, transparent: true, opacity: 1 });
          const mesh = new THREE.Mesh(burstGeo, mat);
          mesh.position.copy(origin);
          const angle = Math.random() * Math.PI * 2;
          const elev = (Math.random() - 0.2) * Math.PI;
          const spd = 4 + Math.random() * 10;
          const vel = new THREE.Vector3(
            Math.cos(angle) * Math.cos(elev) * spd,
            Math.sin(elev) * spd + 2.5,
            Math.sin(angle) * Math.cos(elev) * spd,
          );
          scene.add(mesh);
          bursts.push({ mesh, vel, life: 0, maxLife: 0.78 + Math.random() * 0.4 });
        }
      };

      const applyLightingForScene = (cId: CityId, sea: Season, tod: TimeOfDay) => {
        const pal = getCityById(cId).seasons[sea];
        const l = getTimeOfDayLighting(
          pal.skyTop,
          pal.skyMid,
          pal.skyHorizon,
          pal.sunColor,
          pal.sunIntensity,
          pal.hemiSky,
          pal.hemiGround,
          sea,
          tod,
        );
        scene.background = new THREE.Color(l.fogColor);
        scene.fog = new THREE.FogExp2(l.fogColor, pal.fogDensity * 0.68);
        hemiLight.color.setHex(l.hemiSky);
        hemiLight.groundColor.setHex(l.hemiGround);
        hemiLight.intensity = l.hemiIntensity;
        keyLight.color.setHex(l.sunColor);
        keyLight.intensity = l.sunIntensity;
        keyLight.position.set(l.sunPos[0], l.sunPos[1], l.sunPos[2]);
        renderer.toneMappingExposure = l.exposure;
      };

      const updateTimeOfDay = () => {
        const { cityId: cId, season: sea, timeOfDay: tod } = stateRef.current;
        applyLightingForScene(cId, sea, tod);
        currentWorld?.updateTimeOfDay(tod);
      };

      const rebuildWorld = () => {
        const { cityId: cId, season: sea, timeOfDay: tod, collectedTokens: collected } = stateRef.current;
        if (currentWorld) {
          scene.remove(currentWorld.group);
          currentWorld.dispose();
          currentWorld = null;
        }
        applyLightingForScene(cId, sea, tod);
        const maxAniso = renderer.capabilities.getMaxAnisotropy();
        currentWorld = buildCityWorld(cId, sea, tod, collected, maxAniso);
        scene.add(currentWorld.group);

        // Start soaring low between houses & signature landmarks (NOT bird's-eye!)
        if (cId === 'istanbul' && currentWorld) {
          const gy = currentWorld.getTerrainHeight(-116, 168);
          birdPos.set(-116, gy + 16, 168);
          heading = 0.24; // looking straight along Galata rooftops toward Galata Tower & Beyoğlu!
          activeDistrictName = 'Galata';
          stateRef.current.onActiveDistrictChange?.('Galata');
        } else {
          birdPos.set(
            cId === 'tokyo' ? 18 : cId === 'antalya' ? 24 : 0,
            cId === 'kapadokya' ? 54 : cId === 'newyork' ? 58 : 34,
            84,
          );
          heading = 0;
          activeDistrictName = null;
        }
        autoFlyTarget = null;
        pitch = 0;
        bank = 0;
        isPerched = false;
        perchTarget = null;
        speed = 26;
      };

      const rebuildBird = () => {
        const { birdId: bId, equippedOutfits: outfits } = stateRef.current;
        if (playerRig) {
          scene.remove(playerRig.root);
          playerRig.dispose();
          playerRig = null;
        }
        if (fpRig) {
          camera.remove(fpRig.root);
          fpRig.dispose();
          fpRig = null;
        }
        const species = getBirdById(bId);
        playerRig = buildBirdModel(species, outfits);
        playerRig.root.position.copy(birdPos);
        scene.add(playerRig.root);

        fpRig = buildFirstPersonBirdRig(species);
        fpRig.root.visible = false;
        camera.add(fpRig.root);
      };

      /**
       * Solid physical collision solver: pushes bird cleanly out of terrain,
       * water, buildings (AABB), towers/chimneys/minarets (Cylinder), and
       * hot air balloons (Sphere) so the bird NEVER clips through objects!
       */
      const resolveCollisions = (pos: THREE.Vector3) => {
        if (!currentWorld) return;
        const pad = 1.65;

        // 1. Terrain & water floor
        const groundY = Math.max(0.15, currentWorld.getTerrainHeight(pos.x, pos.z));
        if (pos.y < groundY + 2.4) {
          pos.y = groundY + 2.4;
          if (pitch < 0) pitch = 0.04;
        }

        // 2. O(1) Spatial-hash Building BoxColliders (handles 2,000+ houses cleanly!)
        const boxes = currentWorld.queryNearbyBoxes(pos.x, pos.z, _nearbyBoxes);
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i];
          if (
            pos.x > b.minX - pad &&
            pos.x < b.maxX + pad &&
            pos.y > b.minY - pad &&
            pos.y < b.maxY + pad &&
            pos.z > b.minZ - pad &&
            pos.z < b.maxZ + pad
          ) {
            const dxMin = pos.x - (b.minX - pad);
            const dxMax = b.maxX + pad - pos.x;
            const dyMax = b.maxY + pad - pos.y;
            const dzMin = pos.z - (b.minZ - pad);
            const dzMax = b.maxZ + pad - pos.z;
            const minPen = Math.min(dxMin, dxMax, dyMax, dzMin, dzMax);
            if (minPen === dyMax) pos.y = b.maxY + pad;
            else if (minPen === dxMin) pos.x = b.minX - pad;
            else if (minPen === dxMax) pos.x = b.maxX + pad;
            else if (minPen === dzMin) pos.z = b.minZ - pad;
            else pos.z = b.maxZ + pad;
          }
        }

        // 3. Towers / Minarets / Fairy Chimneys / Lighthouse CylinderColliders
        const cyls = currentWorld.cylinderColliders;
        for (let i = 0; i < cyls.length; i++) {
          const c = cyls[i];
          if (pos.y > c.maxY + pad) continue;
          const dx = pos.x - c.x;
          const dz = pos.z - c.z;
          const distSq = dx * dx + dz * dz;
          const minR = c.radius + pad;
          if (distSq < minR * minR) {
            const dist = Math.sqrt(distSq) || 0.001;
            const push = minR - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          }
        }

        // 4. Hot Air Balloons SphereColliders
        const spheres = currentWorld.sphereColliders;
        for (let i = 0; i < spheres.length; i++) {
          const s = spheres[i];
          const dx = pos.x - s.x;
          const dy = pos.y - s.y;
          const dz = pos.z - s.z;
          const distSq = dx * dx + dy * dy + dz * dz;
          const minR = s.radius + pad;
          if (distSq < minR * minR) {
            const dist = Math.sqrt(distSq) || 0.001;
            const push = minR - dist;
            pos.x += (dx / dist) * push;
            pos.y += (dy / dist) * push;
            pos.z += (dz / dist) * push;
          }
        }
      };

      const findNearestPerch = (maxDist = 22): PerchSpot | null => {
        if (!currentWorld) return null;
        let best: PerchSpot | null = null;
        let bestD = maxDist;
        for (const s of currentWorld.perchSpots) {
          const dist = birdPos.distanceTo(s.position);
          if (dist < bestD) {
            bestD = dist;
            best = s;
          }
        }
        return best;
      };

      const togglePerch = () => {
        if (!stateRef.current.isPlaying) return;
        audioEngine.unlock();
        if (isPerched) {
          isPerched = false;
          perchTarget = null;
          birdPos.y += 1.6;
          speed = 17;
          audioEngine.playFlap();
          return;
        }
        const spot = findNearestPerch(24);
        if (spot) {
          isPerched = true;
          perchTarget = spot;
          speed = 0;
          pitch = 0;
          bank = 0;
          heading = Math.atan2(-spot.tangent.x, -spot.tangent.z);
          audioEngine.playPerch();
          spawnBurst(spot.position, 0xe2e8f0, 8);
          stateRef.current.onPerchAchieved();
        }
      };

      const wave = () => {
        if (!stateRef.current.isPlaying) return;
        audioEngine.unlock();
        const sp = getBirdById(stateRef.current.birdId);
        waveTimer = 1.35;
        audioEngine.playChirp(sp.chirpBaseFreq, false);
        spawnBurst(birdPos, 0x38bdf8, 8);

        if (!currentWorld) return;
        for (const friend of currentWorld.friends) {
          if (birdPos.distanceTo(friend.position) < 32) {
            friend.waveTimer = 1.6;
            const isFirst = !stateRef.current.greetedBirdIds.includes(friend.id);
            audioEngine.playChirp(sp.chirpBaseFreq * 1.15, true);
            spawnBurst(friend.position, 0xfbbf24, 14);
            stateRef.current.onGreetFriend(friend.id, friend.name, isFirst);
            break;
          }
        }
      };

      const recenter = () => {
        isPerched = false;
        perchTarget = null;
        autoFlyTarget = null;
        if (stateRef.current.cityId === 'istanbul' && currentWorld) {
          const gy = currentWorld.getTerrainHeight(-116, 168);
          birdPos.set(-116, gy + 16, 168);
          heading = 0.24;
        } else {
          birdPos.set(18, 34, 84);
          heading = 0;
        }
        pitch = 0;
        bank = 0;
        speed = 26;
      };

      const flyToDistrict = (districtId: string): boolean => {
        const anchors = currentWorld?.districtAnchors;
        if (!anchors || anchors.length === 0) return false;
        const target = anchors.find((a) => a.id === districtId);
        if (!target) return false;
        isPerched = false;
        perchTarget = null;
        const targetY = target.y + (districtId === 'levent' ? 38 : districtId === 'galata' ? 24 : 18);
        // Set autopilot glide right into the neighborhood street/rooftop level
        autoFlyTarget = {
          x: target.x,
          y: targetY,
          z: target.z,
          heading: target.heading,
          name: target.name,
        };
        activeDistrictName = target.name;
        stateRef.current.onActiveDistrictChange?.(target.name);
        audioEngine.playFlap();
        return true;
      };

      const capturePostcard = (
        cityLabel: string,
        birdLabel: string,
        seasonLabel: string,
        timeLabel: string,
      ): string | null => {
        try {
          renderer.render(scene, camera);
          const srcCanvas = renderer.domElement;
          const out = document.createElement('canvas');
          out.width = 960;
          out.height = 540;
          const ctx = out.getContext('2d');
          if (!ctx) return null;

          // Aspect-preserving cover crop from WebGL canvas
          const srcRatio = srcCanvas.width / Math.max(1, srcCanvas.height);
          const dstRatio = out.width / out.height;
          let sx = 0;
          let sy = 0;
          let sw = srcCanvas.width;
          let sh = srcCanvas.height;
          if (srcRatio > dstRatio) {
            sw = sh * dstRatio;
            sx = (srcCanvas.width - sw) / 2;
          } else {
            sh = sw / dstRatio;
            sy = (srcCanvas.height - sh) / 2;
          }
          ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, out.width, out.height);

          // Soft atmospheric bottom scrim + editorial postcard caption
          const grad = ctx.createLinearGradient(0, out.height - 110, 0, out.height);
          grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
          grad.addColorStop(1, 'rgba(15, 23, 42, 0.72)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, out.height - 110, out.width, 110);

          ctx.fillStyle = '#f8fafc';
          ctx.font = '600 22px Outfit, sans-serif';
          ctx.fillText(`Kanat İzi — ${cityLabel}`, 28, out.height - 44);
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '400 14px Plus Jakarta Sans, sans-serif';
          ctx.fillText(`${birdLabel} · ${seasonLabel} · ${timeLabel}`, 28, out.height - 22);

          // Thin subtle white postcard frame
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 4;
          ctx.strokeRect(10, 10, out.width - 20, out.height - 20);

          return out.toDataURL('image/jpeg', 0.86);
        } catch {
          return null;
        }
      };

      actionsRef.current = {
        togglePerch,
        wave,
        recenter,
        flyToDistrict,
        rebuildWorld,
        rebuildBird,
        updateTimeOfDay,
        capturePostcard,
      };

      rebuildWorld();
      rebuildBird();

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      camera.position.set(birdPos.x + 12, birdPos.y + 8, birdPos.z + 20);
      camera.lookAt(birdPos);

      const handleResize = () => {
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      const clock = new THREE.Clock();
      let frameId = 0;
      let disposed = false;
      let elapsed = 0;
      let hudEmitAccum = 0;

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || !gl.fenceSync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      function tick() {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0.001, clock.getDelta()));
        elapsed += dt;

        const st = stateRef.current;
        const sp = getBirdById(st.birdId);
        const input = inputRef.current;
        const showcaseMode = st.activePanel === 'shop' || st.activePanel === 'birds';

        if (waveTimer > 0) waveTimer = Math.max(0, waveTimer - dt);
        if (flapAudioCooldown > 0) flapAudioCooldown -= dt;
        if (thermalBoost > 0) thermalBoost = Math.max(0, thermalBoost - dt * 6);

        // Flight Physics
        const anyManualInput =
          input.left || input.right || input.forward || input.backward || input.up || input.down || input.boost;
        if (anyManualInput && autoFlyTarget) {
          autoFlyTarget = null;
        }

        if (showcaseMode) {
          bank = THREE.MathUtils.damp(bank, 0, 5, dt);
          pitch = THREE.MathUtils.damp(pitch, 0, 5, dt);
        } else if (!st.isPlaying) {
          // Low, intimate scenic flythrough right between rooftops & landmarks on title screen!
          if (st.cityId === 'istanbul' && currentWorld) {
            const cruiseAngle = elapsed * 0.16;
            const r = 46;
            const cx = -112 + Math.sin(cruiseAngle) * r;
            const cz = 158 + Math.cos(cruiseAngle) * r;
            const ground = Math.max(2, currentWorld.getTerrainHeight(cx, cz));
            birdPos.set(cx, ground + 18 + Math.sin(elapsed * 0.6) * 3.5, cz);
            heading = -cruiseAngle - Math.PI / 2;
            bank = -0.18;
            pitch = Math.cos(elapsed * 0.6) * 0.05;
            speed = 20;
          } else {
            const cruiseAngle = elapsed * 0.14;
            const r = 56;
            birdPos.set(Math.sin(cruiseAngle) * r, 28 + Math.sin(elapsed * 0.5) * 3.5, Math.cos(cruiseAngle) * r);
            heading = -cruiseAngle - Math.PI / 2;
            bank = -0.18;
            pitch = Math.cos(elapsed * 0.5) * 0.04;
            speed = 18;
          }
          isPerched = false;
        } else if (autoFlyTarget) {
          // Smooth fast swoop directly into the selected neighborhood between rooftops
          const dx = autoFlyTarget.x - birdPos.x;
          const dy = autoFlyTarget.y - birdPos.y;
          const dz = autoFlyTarget.z - birdPos.z;
          const dist = Math.hypot(dx, dy, dz);
          if (dist < 14) {
            heading = autoFlyTarget.heading;
            autoFlyTarget = null;
          } else {
            const desiredH = Math.atan2(-dx, -dz);
            let hDiff = desiredH - heading;
            while (hDiff > Math.PI) hDiff -= Math.PI * 2;
            while (hDiff < -Math.PI) hDiff += Math.PI * 2;
            heading += hDiff * Math.min(1, dt * 4.5);
            bank = THREE.MathUtils.damp(bank, THREE.MathUtils.clamp(-hDiff * 0.6, -0.45, 0.45), 5, dt);
            const step = Math.min(dist, (dist > 180 ? 190 : 88) * dt);
            const inv = 1 / (dist || 1);
            birdPos.x += dx * inv * step;
            birdPos.y += dy * inv * step;
            birdPos.z += dz * inv * step;
            pitch = THREE.MathUtils.damp(pitch, THREE.MathUtils.clamp(dy * 0.015, -0.22, 0.22), 5, dt);
            speed = 46;
            // Ensure bird clears rooftops smoothly during long cross-city swoops
            if (currentWorld && dist > 90) {
              const gY = Math.max(2, currentWorld.getTerrainHeight(birdPos.x, birdPos.z));
              if (birdPos.y < gY + 34) birdPos.y = THREE.MathUtils.damp(birdPos.y, gY + 38, 4, dt);
            }
          }
        } else if (isPerched && perchTarget) {
          const seatY = perchTarget.position.y + 0.36 * sp.scale;
          birdPos.x = THREE.MathUtils.damp(birdPos.x, perchTarget.position.x, 8, dt);
          birdPos.y = THREE.MathUtils.damp(birdPos.y, seatY, 8, dt);
          birdPos.z = THREE.MathUtils.damp(birdPos.z, perchTarget.position.z, 8, dt);

          if (input.up || input.forward || input.boost) {
            isPerched = false;
            perchTarget = null;
            birdPos.y += 1.4;
            speed = 17;
            audioEngine.playFlap();
          }
        } else {
          // Faster, liberating endless-sky flight steering
          const turnRate = 2.1;
          let targetBank = 0;
          if (input.left) {
            heading += turnRate * dt;
            targetBank = 0.45;
          }
          if (input.right) {
            heading -= turnRate * dt;
            targetBank = -0.45;
          }
          bank = THREE.MathUtils.damp(bank, targetBank, 6.5, dt);

          const baseSpeed = sp.speed * 1.08 + thermalBoost;
          const targetSpeed = input.boost
            ? sp.speed * 1.72 + thermalBoost
            : input.forward
              ? baseSpeed * 1.28
              : input.backward
                ? Math.max(10.0, baseSpeed * 0.5)
                : baseSpeed * 0.92;
          speed = THREE.MathUtils.damp(speed, targetSpeed, 4.5, dt);

          let climb = thermalBoost * 0.52;
          if (input.up) {
            climb += 22.0;
            if (flapAudioCooldown <= 0) {
              audioEngine.playFlap();
              flapAudioCooldown = 0.42;
            }
          } else if (input.down) {
            climb -= 20.0;
          }
          const targetPitch = climb > 1 ? 0.25 : climb < -1 ? -0.22 : 0;
          pitch = THREE.MathUtils.damp(pitch, targetPitch, 5.5, dt);

          _forward.set(-Math.sin(heading), 0, -Math.cos(heading));
          birdVel.set(_forward.x * speed, climb, _forward.z * speed);
          birdPos.addScaledVector(birdVel, dt);

          if (currentWorld?.disableWrap) {
            // Huge non-resetting open world (Istanbul): gentle turnaround breeze near outer horizon
            const bound = (currentWorld.worldHalfExtent ?? 860) - 35;
            if (Math.abs(birdPos.x) > bound || Math.abs(birdPos.z) > bound) {
              birdPos.x = THREE.MathUtils.clamp(birdPos.x, -bound, bound);
              birdPos.z = THREE.MathUtils.clamp(birdPos.z, -bound, bound);
              const backAngle = Math.atan2(birdPos.x, birdPos.z);
              let diff = backAngle - heading;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              heading += diff * Math.min(1, dt * 1.8);
            }
          } else {
            // Seamless endless "Subway Surfers" toroidal world wrapping for other 7 cities
            let wrapDx = 0;
            let wrapDz = 0;
            if (birdPos.x > WRAP_HALF) wrapDx = -TILE_SIZE;
            else if (birdPos.x < -WRAP_HALF) wrapDx = TILE_SIZE;
            if (birdPos.z > WRAP_HALF) wrapDz = -TILE_SIZE;
            else if (birdPos.z < -WRAP_HALF) wrapDz = TILE_SIZE;
            if (wrapDx !== 0 || wrapDz !== 0) {
              birdPos.x += wrapDx;
              birdPos.z += wrapDz;
              camera.position.x += wrapDx;
              camera.position.z += wrapDz;
            }
          }

          birdPos.y = THREE.MathUtils.clamp(birdPos.y, 2.2, 220);

          // Resolve solid collisions against terrain, buildings, towers, chimneys & balloons
          resolveCollisions(birdPos);

          // Track gentle glide time for Daily Calm Moment
          glideAccum += dt;
          if (glideAccum >= 2.0) {
            stateRef.current.onGlideProgress(glideAccum);
            glideAccum = 0;
          }
        }

        // Update 3rd-person player bird rig
        const isFirstPersonActive = st.isPlaying && st.cameraMode === 'first' && !showcaseMode;
        if (playerRig) {
          playerRig.root.visible = !isFirstPersonActive;
          playerRig.root.position.copy(birdPos);
          playerRig.root.rotation.set(pitch, heading + Math.PI, bank, 'YXZ');
          const flapPower = isPerched ? 0 : input.up || input.boost ? 1 : input.down ? 0.08 : 0.4;
          animateBirdRig(playerRig, elapsed, {
            isPerched,
            flapIntensity: flapPower,
            bankAngle: bank,
            waveProgress: waveTimer > 0 ? 1 - waveTimer / 1.35 : 0,
            speedRatio: THREE.MathUtils.clamp(speed / 32, 0, 1),
          });
        }

        // Update dedicated 1st-person "Kuş Gözü" peripheral wings & beak rig
        if (fpRig) {
          fpRig.root.visible = isFirstPersonActive;
          if (isFirstPersonActive) {
            const flapSpeed = 6.6 + (speed / 30) * 3.0;
            const flapAmp = isPerched ? 0 : input.up || input.boost ? 0.34 : input.down ? 0.04 : 0.15;
            const waveOffset = waveTimer > 0 ? Math.sin((1 - waveTimer / 1.35) * Math.PI * 5) * 0.35 + 0.35 : 0;
            const fWave = Math.sin(elapsed * flapSpeed) * flapAmp;

            fpRig.leftWing.rotation.z = fWave + bank * 0.18 + (isPerched ? -0.65 : 0);
            fpRig.leftWing.position.y = -0.32 + fWave * 0.22;

            fpRig.rightWing.rotation.z = -fWave + bank * 0.18 + waveOffset + (isPerched ? 0.65 : 0);
            fpRig.rightWing.position.y = -0.32 + fWave * 0.22 + waveOffset * 0.18;

            fpRig.beak.position.y = -0.33 + Math.sin(elapsed * 2.4) * 0.008;
            fpRig.beak.rotation.z = -bank * 0.12;
          }
        }

        // Camera choreography
        if (showcaseMode) {
          showcaseOrbitAngle += dt * 0.42;
          const dist = 3.6 * sp.scale;
          _desiredCamPos.set(
            birdPos.x + Math.sin(showcaseOrbitAngle + heading) * dist,
            birdPos.y + 0.85 * sp.scale,
            birdPos.z + Math.cos(showcaseOrbitAngle + heading) * dist,
          );
          _desiredLookAt.set(birdPos.x, birdPos.y + 0.12, birdPos.z);
          camera.position.lerp(_desiredCamPos, 1 - Math.exp(-6.5 * dt));
          camera.lookAt(_desiredLookAt);
          camera.fov = THREE.MathUtils.damp(camera.fov, 46, 5, dt);
          camera.updateProjectionMatrix();
        } else if (isFirstPersonActive) {
          _forward.set(-Math.sin(heading), Math.sin(pitch) * 0.72, -Math.cos(heading)).normalize();
          _desiredCamPos
            .copy(birdPos)
            .add(new THREE.Vector3(0, 0.34 * sp.scale + (isPerched ? Math.sin(elapsed * 2) * 0.02 : Math.sin(elapsed * 7) * 0.03), 0));
          _desiredLookAt.copy(_desiredCamPos).addScaledVector(_forward, 32);
          camera.position.lerp(_desiredCamPos, 1 - Math.exp(-15 * dt));
          camera.lookAt(_desiredLookAt);
          // Horizon banking feel for true soaring bird's-eye sensation!
          camera.rotation.z += bank * 0.18;
          const targetFov = input.boost || thermalBoost > 2 ? 76 : 67;
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 5, dt);
          camera.updateProjectionMatrix();
        } else {
          // Low, intimate chase camera flying RIGHT behind the bird between rooftops & avenues!
          const followDist = st.isPlaying ? (isPerched ? 5.8 : 8.4) : 10.2;
          const followHeight = st.isPlaying ? (isPerched ? 2.0 : 2.65) : 3.4;
          _desiredCamPos.set(
            birdPos.x + Math.sin(heading) * followDist,
            birdPos.y + followHeight - pitch * 3.4,
            birdPos.z + Math.cos(heading) * followDist,
          );
          _desiredLookAt.set(
            birdPos.x - Math.sin(heading) * 14,
            birdPos.y + 0.35 + pitch * 6,
            birdPos.z - Math.cos(heading) * 14,
          );
          camera.position.lerp(_desiredCamPos, 1 - Math.exp(-6.2 * dt));
          camera.lookAt(_desiredLookAt);
          camera.rotation.z += bank * 0.08;
          const targetFov = input.boost && st.isPlaying ? 76 : 65;
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 5, dt);
          camera.updateProjectionMatrix();
        }

        // Update World Elements
        if (currentWorld) {
          // Keep infinite sky dome, sun, stars & clouds anchored smoothly to player
          currentWorld.skyDome.position.set(birdPos.x, 0, birdPos.z);
          currentWorld.starsPoints.position.set(birdPos.x, 0, birdPos.z);
          currentWorld.cloudsGroup.position.set(birdPos.x, 0, birdPos.z);
          currentWorld.sunDisc.position.set(
            birdPos.x + currentWorld.sunOffset.x,
            currentWorld.sunOffset.y,
            birdPos.z + currentWorld.sunOffset.z,
          );

          // Tokens
          for (const token of currentWorld.tokens) {
            if (st.collectedTokens.includes(token.index) && !token.collected) {
              token.collected = true;
              token.group.visible = false;
            }
            if (token.collected) continue;
            token.group.rotation.y += dt * 1.75;
            token.group.position.y = token.position.y + Math.sin(elapsed * 2.3 + token.index) * 0.7;

            if (st.isPlaying && birdPos.distanceTo(token.position) < 4.8) {
              token.collected = true;
              token.group.visible = false;
              audioEngine.playTokenCollect();
              spawnBurst(token.position, 0xfbbf24, 22);
              st.onCollectToken(token.index);
            }
          }

          // Gentle Wind Rings (Rüzgar Halkaları)
          for (const ring of currentWorld.windRings) {
            ring.mesh.rotation.z += dt * 0.35;
            if (ring.cooldown > 0) {
              ring.cooldown = Math.max(0, ring.cooldown - dt);
              (ring.mesh.material as THREE.MeshBasicMaterial).opacity = 0.14;
            } else {
              (ring.mesh.material as THREE.MeshBasicMaterial).opacity = 0.38 + Math.sin(elapsed * 2 + ring.index) * 0.08;
              if (st.isPlaying && birdPos.distanceTo(ring.position) < 7.2) {
                ring.cooldown = 14;
                thermalBoost = 12;
                audioEngine.playPerch();
                spawnBurst(ring.position, 0xbae6fd, 16);
                st.onPassWindRing();
              }
            }
          }

          // Friendly AI Birds
          for (const friend of currentWorld.friends) {
            if (friend.waveTimer > 0) friend.waveTimer = Math.max(0, friend.waveTimer - dt);
            if (!friend.isPerched) {
              const ang = elapsed * friend.speed + friend.phase;
              const nx = friend.center.x + Math.cos(ang) * friend.radius;
              const nz = friend.center.z + Math.sin(ang) * friend.radius;
              const ny = friend.center.y + Math.sin(elapsed * 1.1 + friend.phase) * 2.5;
              const tx = -Math.sin(ang);
              const tz = Math.cos(ang);
              friend.position.set(nx, ny, nz);
              friend.rig.root.position.copy(friend.position);
              friend.rig.root.rotation.set(0, Math.atan2(tx, tz), 0.15, 'YXZ');
            }
            animateBirdRig(friend.rig, elapsed + friend.phase, {
              isPerched: friend.isPerched,
              flapIntensity: friend.isPerched ? 0 : 0.44,
              bankAngle: friend.isPerched ? 0 : 0.18,
              waveProgress: friend.waveTimer > 0 ? 1 - friend.waveTimer / 1.6 : 0,
              speedRatio: 0.45,
            });
          }

          // Animated Hot Air Balloons + synced SphereColliders
          for (const b of currentWorld.balloons) {
            const newY = b.baseY + Math.sin(elapsed * 0.4 + b.phase) * b.amp;
            b.group.position.y = newY;
            b.group.rotation.y += dt * 0.06;
            const col = currentWorld.sphereColliders[b.colliderIndex];
            if (col) col.y = newY + 0.5;
          }

          // Cruising Bosphorus Ferries / Sailboats / Fjord Boats
          for (const boat of currentWorld.boats) {
            boat.group.position.z += boat.direction * boat.speed * dt;
            boat.group.position.y = 0.08 + Math.sin(elapsed * 1.4 + boat.x * 0.2) * 0.14;
            if (boat.direction === 1 && boat.group.position.z > boat.zEnd) {
              boat.group.position.z = boat.zStart;
            } else if (boat.direction === -1 && boat.group.position.z < boat.zEnd) {
              boat.group.position.z = boat.zStart;
            }
          }

          // Animated bridge traffic cars & nostalgic İstiklal red tram!
          if (currentWorld.movingVehicles) {
            for (const v of currentWorld.movingVehicles) {
              const span = v.start.distanceTo(v.end) || 1;
              const step = (v.speed / span) * dt;
              if (v.mode === 'loop') {
                v.t += v.direction * step;
                if (v.t > 1) v.t -= 1;
                if (v.t < 0) v.t += 1;
                v.group.position.lerpVectors(v.start, v.end, v.t);
              } else {
                v.t += v.direction * step;
                if (v.t >= 1) {
                  v.t = 1;
                  v.direction = -1;
                  v.group.lookAt(v.start);
                } else if (v.t <= 0) {
                  v.t = 0;
                  v.direction = 1;
                  v.group.lookAt(v.end);
                }
                v.group.position.lerpVectors(v.start, v.end, v.t);
              }
            }
          }

          // Graceful circling Bosphorus seagulls (martılar)
          for (let i = 0; i < currentWorld.ambientSeagulls.length; i++) {
            const g = currentWorld.ambientSeagulls[i];
            const ang = elapsed * g.speed + g.phase;
            const gx = g.center.x + Math.cos(ang) * g.radius;
            const gz = g.center.z + Math.sin(ang) * g.radius;
            const gy = g.center.y + Math.sin(elapsed * 1.15 + g.phase) * g.bobAmp;
            g.group.position.set(gx, gy, gz);
            g.group.rotation.set(0, Math.atan2(-Math.sin(ang), Math.cos(ang)), 0.14, 'YXZ');
            const flap = Math.sin(elapsed * 4.4 + g.phase * 2.1) * 0.28 + 0.08;
            g.leftWing.rotation.z = flap;
            g.rightWing.rotation.z = -flap;
          }

          // Aurora ribbons gently wave
          for (let i = 0; i < currentWorld.auroraMeshes.length; i++) {
            const m = currentWorld.auroraMeshes[i];
            m.position.x = (i - 1) * 90 + Math.sin(elapsed * 0.22 + i) * 24;
            m.rotation.z = Math.sin(elapsed * 0.18 + i) * 0.05;
          }

          // Subtle water drift
          if (currentWorld.waterMesh) {
            const mat = currentWorld.waterMesh.material as THREE.MeshStandardMaterial;
            if (mat.map) {
              mat.map.offset.y = (elapsed * 0.022) % 1;
            }
          }

          // Ambient weather particles following player smoothly so vast world stays alive!
          if (currentWorld.weatherPoints) {
            const posAttr = currentWorld.weatherPoints.geometry.attributes.position as THREE.BufferAttribute;
            const arr = posAttr.array as Float32Array;
            const fallSpeed =
              currentWorld.weatherType === 'rain'
                ? 28
                : currentWorld.weatherType === 'snow'
                  ? 5.5
                  : currentWorld.weatherType === 'petals'
                    ? 3.6
                    : 1.4;
            for (let i = 0; i < arr.length; i += 3) {
              arr[i + 1] -= fallSpeed * dt;
              arr[i] += Math.sin(elapsed * 0.9 + i) * 1.1 * dt;
              if (arr[i + 1] < 0) arr[i + 1] = 135;
              if (arr[i] > birdPos.x + 170) arr[i] = birdPos.x - 170;
              if (arr[i] < birdPos.x - 170) arr[i] = birdPos.x + 170;
              if (arr[i + 2] > birdPos.z + 170) arr[i + 2] = birdPos.z - 170;
              if (arr[i + 2] < birdPos.z - 170) arr[i + 2] = birdPos.z + 170;
            }
            posAttr.needsUpdate = true;
          }
        }

        // Burst Particles
        for (let i = bursts.length - 1; i >= 0; i--) {
          const bp = bursts[i];
          bp.life += dt;
          if (bp.life >= bp.maxLife) {
            scene.remove(bp.mesh);
            (bp.mesh.material as THREE.Material).dispose();
            bursts.splice(i, 1);
          } else {
            bp.mesh.position.addScaledVector(bp.vel, dt);
            bp.vel.y -= 6.5 * dt;
            const t = 1 - bp.life / bp.maxLife;
            bp.mesh.scale.setScalar(t * 1.2);
            (bp.mesh.material as THREE.MeshBasicMaterial).opacity = t;
          }
        }

        // Throttled HUD snapshot update (10Hz)
        hudEmitAccum += dt;
        if (hudEmitAccum >= 0.1 && currentWorld) {
          hudEmitAccum = 0;
          const nearbyPerch = !isPerched && findNearestPerch(24) !== null;
          let nearbyBirdName: string | null = null;
          let nearbyBirdId: string | null = null;
          let closestFriendD = 32;
          for (const f of currentWorld.friends) {
            const d = birdPos.distanceTo(f.position);
            if (d < closestFriendD) {
              closestFriendD = d;
              nearbyBirdName = f.name;
              nearbyBirdId = f.id;
            }
          }

          // Update live active Istanbul neighborhood label
          districtAccum += 0.1;
          if (currentWorld.districtAnchors && districtAccum >= 0.5) {
            districtAccum = 0;
            let bestName = activeDistrictName;
            let bestDist = Infinity;
            for (const a of currentWorld.districtAnchors) {
              const d = Math.hypot(birdPos.x - a.x, birdPos.z - a.z);
              if (d < bestDist) {
                bestDist = d;
                bestName = a.name;
              }
            }
            if (bestName && bestName !== activeDistrictName) {
              activeDistrictName = bestName;
              st.onActiveDistrictChange?.(bestName);
            }
          }

          const compassTargets: CompassTarget[] = currentWorld.tokens.map((t) => {
            let dx = t.position.x - birdPos.x;
            let dz = t.position.z - birdPos.z;
            if (!currentWorld?.disableWrap) {
              if (dx > WRAP_HALF) dx -= TILE_SIZE;
              else if (dx < -WRAP_HALF) dx += TILE_SIZE;
              if (dz > WRAP_HALF) dz -= TILE_SIZE;
              else if (dz < -WRAP_HALF) dz += TILE_SIZE;
            }
            const dist = Math.round(Math.hypot(dx, dz));
            const targetHeading = Math.atan2(-dx, -dz);
            let rel = targetHeading - heading;
            while (rel > Math.PI) rel -= Math.PI * 2;
            while (rel < -Math.PI) rel += Math.PI * 2;
            return {
              index: t.index,
              angleDeg: THREE.MathUtils.radToDeg(rel),
              distance: dist,
              collected: t.collected || st.collectedTokens.includes(t.index),
            };
          });

          st.onHudUpdate({
            speed: Math.round(speed * 2.2),
            altitude: Math.round(birdPos.y),
            isPerched,
            canPerch: nearbyPerch,
            nearbyBirdName,
            nearbyBirdId,
            nearbyBirdGreeted: nearbyBirdId ? st.greetedBirdIds.includes(nearbyBirdId) : false,
            waving: waveTimer > 0,
            compassTargets,
            greetedCountInCity: currentWorld.friends.filter((f) => st.greetedBirdIds.includes(f.id)).length,
            totalFriendsInCity: currentWorld.friends.length,
            activeDistrictName,
          });
        }

        renderer.render(scene, camera);

        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
      }

      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        window.clearTimeout(frameId);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
        if (currentWorld) currentWorld.dispose();
        if (playerRig) playerRig.dispose();
        if (fpRig) fpRig.dispose();
        bursts.forEach((b) => {
          scene.remove(b.mesh);
          (b.mesh.material as THREE.Material).dispose();
        });
        burstGeo.dispose();
        envTex.dispose();
        renderer.dispose();
      };
    }, [inputRef]);

    return (
      <div className="absolute inset-0 w-full h-full overflow-hidden">
        <div ref={mountRef} className="w-full h-full" />
        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-sky-100/90 z-30">
            <div className="text-center px-6 py-4 rounded-2xl bg-white border border-sky-200 shadow-xl">
              <p className="text-base font-semibold text-slate-800">3D görüntü bağlantısı yenileniyor...</p>
              <p className="text-xs text-slate-600 mt-1">Birkaç saniye içinde otomatik olarak geri dönecektir.</p>
            </div>
          </div>
        )}
      </div>
    );
  },
);

FlightCanvas.displayName = 'FlightCanvas';
