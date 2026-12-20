import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { audioEngine } from '../audio/audioEngine';
import { getBirdById } from '../data/catalog';
import {
  bearingDeg,
  checkQuotaError,
  haversineDistanceMeters,
  ISTANBUL_DEFAULT_VIEWPORT,
  ISTANBUL_DISTRICTS,
  ISTANBUL_TOKEN_LANDMARKS,
  offsetLatLng,
  ResolvedGeoPlace,
} from '../data/istanbulDistricts';
import {
  ActivePanel,
  CameraMode,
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
import { FlightCanvasHandle } from './FlightCanvas';

export interface IstanbulFlightHandle extends FlightCanvasHandle {
  flyToPlace: (target: { lat: number; lng: number; name: string }) => void;
  getCurrentGeoPosition: () => { lat: number; lng: number; headingDeg: number; altitude: number };
}

interface IstanbulRealMapCanvasProps {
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
  onGlideProgress: (secondsDelta: number) => void;
  onPerchAchieved: () => void;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onDistrictsResolved: (resolved: Record<string, ResolvedGeoPlace>) => void;
  onTokensResolved: (resolved: ResolvedGeoPlace[]) => void;
  onActiveDistrictChange: (districtName: string) => void;
  onFallbackToStylized: () => void;
}

interface Map3DElementLike extends HTMLElement {
  center?: { lat: number; lng: number; altitude?: number };
  range?: number;
  tilt?: number;
  heading?: number;
  roll?: number;
  fov?: number;
  mode?: string;
  defaultUIHidden?: boolean;
  internalUsageAttributionIds?: string[];
  flyCameraTo?: (options: {
    endCamera: {
      center: { lat: number; lng: number; altitude: number };
      range: number;
      tilt: number;
      heading: number;
    };
    durationMillis?: number;
  }) => void;
  stopCameraAnimation?: () => void;
}

interface Maps3DLibLike {
  Map3DElement: new (options: Record<string, unknown>) => Map3DElementLike;
  Marker3DElement?: new (options: Record<string, unknown>) => HTMLElement;
  AltitudeMode?: { RELATIVE_TO_GROUND?: string; ABSOLUTE?: string };
}

const ISTANBUL_FRIENDS = [
  { id: 'ist-real-friend-0', name: 'Mavi (Gümüş Martı)' },
  { id: 'ist-real-friend-1', name: 'Poyraz (Karabaş Martı)' },
];

export const IstanbulRealMapCanvas = React.forwardRef<IstanbulFlightHandle, IstanbulRealMapCanvasProps>(
  (
    {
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
      onGlideProgress,
      onPerchAchieved,
      onHudUpdate,
      onDistrictsResolved,
      onTokensResolved,
      onActiveDistrictChange,
      onFallbackToStylized,
    },
    ref,
  ) => {
    const mapContainerRef = useRef<HTMLDivElement | null>(null);
    const birdOverlayRef = useRef<HTMLDivElement | null>(null);
    const mapElRef = useRef<Map3DElementLike | null>(null);
    const tokenMarkersRef = useRef<HTMLElement[]>([]);

    const [mapError, setMapError] = useState<string | null>(null);
    const [mapReady, setMapReady] = useState(false);

    const maps3dLib = useMapsLibrary('maps3d') as unknown as Maps3DLibLike | null;
    const placesLib = useMapsLibrary('places');

    const resolvedDistrictsRef = useRef<Record<string, ResolvedGeoPlace>>({});
    const resolvedTokensRef = useRef<ResolvedGeoPlace[]>([]);
    const lastResolveKeyRef = useRef<string>('');
    const activeDistrictRef = useRef<string>('Galata');

    const stateRef = useRef({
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
      onGlideProgress,
      onPerchAchieved,
      onHudUpdate,
      onDistrictsResolved,
      onTokensResolved,
      onActiveDistrictChange,
    });
    stateRef.current = {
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
      onGlideProgress,
      onPerchAchieved,
      onHudUpdate,
      onDistrictsResolved,
      onTokensResolved,
      onActiveDistrictChange,
    };

    const flightRef = useRef({
      lat: ISTANBUL_DEFAULT_VIEWPORT.lat,
      lng: ISTANBUL_DEFAULT_VIEWPORT.lng,
      altitude: 40,
      headingDeg: 18,
      speedMps: 34,
      bank: 0,
      pitch: 0,
      isPerched: false,
      waveTimer: 0,
      friendWaveTimer: 0,
      isAutoFlying: false,
      autoFlyUntil: 0,
      flapCooldown: 0,
      glideAccum: 0,
    });

    const birdActionsRef = useRef<{ rebuildBird: () => void; rebuildSnow: () => void } | null>(null);

    const syncTokenMarkers = (places: ResolvedGeoPlace[], collected: number[]) => {
      const mapEl = mapElRef.current;
      if (!mapEl || !maps3dLib?.Marker3DElement) return;
      tokenMarkersRef.current.forEach((m) => m.remove());
      tokenMarkersRef.current = [];

      const Marker3D = maps3dLib.Marker3DElement;
      const altMode = maps3dLib.AltitudeMode?.RELATIVE_TO_GROUND;

      places.forEach((tp, idx) => {
        if (collected.includes(idx)) return;
        const marker = new Marker3D({
          position: { lat: tp.lat, lng: tp.lng, altitude: 68 },
          altitudeMode: altMode,
          extruded: true,
          label: `Altın Jeton · ${tp.name}`,
        });
        mapEl.appendChild(marker);
        tokenMarkersRef.current.push(marker);
      });
    };

    useImperativeHandle(ref, () => ({
      triggerPerchToggle: () => {
        if (!stateRef.current.isPlaying) return;
        audioEngine.unlock();
        const f = flightRef.current;
        if (f.isPerched) {
          f.isPerched = false;
          f.speedMps = 36;
          audioEngine.playFlap();
        } else {
          f.isPerched = true;
          f.speedMps = 0;
          f.bank = 0;
          f.pitch = 0;
          audioEngine.playPerch();
          stateRef.current.onPerchAchieved();
        }
      },
      triggerWave: () => {
        if (!stateRef.current.isPlaying) return;
        audioEngine.unlock();
        const sp = getBirdById(stateRef.current.birdId);
        flightRef.current.waveTimer = 1.4;
        flightRef.current.friendWaveTimer = 1.8;
        audioEngine.playChirp(sp.chirpBaseFreq, false);
        const friend = ISTANBUL_FRIENDS[Math.floor(Math.random() * ISTANBUL_FRIENDS.length)];
        const isFirst = !stateRef.current.greetedBirdIds.includes(friend.id);
        stateRef.current.onGreetFriend(friend.id, friend.name, isFirst);
      },
      recenterBird: () => {
        const galata = resolvedDistrictsRef.current.galata;
        const targetLat = galata?.lat ?? ISTANBUL_DEFAULT_VIEWPORT.lat;
        const targetLng = galata?.lng ?? ISTANBUL_DEFAULT_VIEWPORT.lng;
        flightRef.current.lat = targetLat;
        flightRef.current.lng = targetLng;
        flightRef.current.altitude = 40;
        flightRef.current.headingDeg = 18;
        flightRef.current.isPerched = false;
        flightRef.current.isAutoFlying = false;
      },
      flyToPlace: (target) => {
        audioEngine.unlock();
        const f = flightRef.current;
        const heading = bearingDeg(f.lat, f.lng, target.lat, target.lng);
        f.lat = target.lat;
        f.lng = target.lng;
        f.altitude = 38;
        f.headingDeg = Number.isFinite(heading) ? heading : f.headingDeg;
        f.isPerched = false;
        f.isAutoFlying = true;
        f.autoFlyUntil = performance.now() + 2600;
        activeDistrictRef.current = target.name;
        stateRef.current.onActiveDistrictChange(target.name);

        mapElRef.current?.flyCameraTo?.({
          endCamera: {
            center: { lat: target.lat, lng: target.lng, altitude: 34 },
            range: stateRef.current.cameraMode === 'first' ? 8 : 52,
            tilt: stateRef.current.cameraMode === 'first' ? 86 : 82,
            heading: f.headingDeg,
          },
          durationMillis: 2300,
        });
      },
      getCurrentGeoPosition: () => ({
        lat: flightRef.current.lat,
        lng: flightRef.current.lng,
        headingDeg: flightRef.current.headingDeg,
        altitude: flightRef.current.altitude,
      }),
      capturePostcard: (cityLabel, birdLabel, seasonLabel, timeLabel) => {
        const srcCanvas = birdOverlayRef.current?.querySelector('canvas');
        const out = document.createElement('canvas');
        out.width = 960;
        out.height = 540;
        const ctx = out.getContext('2d');
        if (!ctx) return null;

        // Soft aerial sky-to-Bosphorus postcard backdrop (safe from cross-origin WebGL taint)
        const sky = ctx.createLinearGradient(0, 0, 0, out.height);
        if (stateRef.current.timeOfDay === 'sunset') {
          sky.addColorStop(0, '#f59e0b');
          sky.addColorStop(0.55, '#fda4af');
          sky.addColorStop(1, '#3b82f6');
        } else if (stateRef.current.timeOfDay === 'night') {
          sky.addColorStop(0, '#0f172a');
          sky.addColorStop(0.6, '#1e3a8a');
          sky.addColorStop(1, '#0284c7');
        } else {
          sky.addColorStop(0, '#0284c7');
          sky.addColorStop(0.58, '#7dd3fc');
          sky.addColorStop(1, '#e0f2fe');
        }
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, out.width, out.height);

        if (srcCanvas) {
          try {
            ctx.drawImage(srcCanvas, 0, 0, out.width, out.height);
          } catch {
            // Skip overlay if canvas context unavailable
          }
        }

        const grad = ctx.createLinearGradient(0, out.height - 120, 0, out.height);
        grad.addColorStop(0, 'rgba(15,23,42,0)');
        grad.addColorStop(1, 'rgba(15,23,42,0.78)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, out.height - 120, out.width, 120);

        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 24px Outfit, sans-serif';
        ctx.fillText(`Kanat İzi — ${cityLabel} · ${activeDistrictRef.current}`, 28, out.height - 48);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '500 14px Plus Jakarta Sans, sans-serif';
        ctx.fillText(
          `${birdLabel} · ${seasonLabel} · ${timeLabel} · ${flightRef.current.lat.toFixed(4)}°K, ${flightRef.current.lng.toFixed(4)}°D`,
          28,
          out.height - 22,
        );
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 5;
        ctx.strokeRect(10, 10, out.width - 20, out.height - 20);
        return out.toDataURL('image/png');
      },
    }));

    // Mount Photorealistic 3D Google Map (<gmp-map-3d>)
    useEffect(() => {
      const container = mapContainerRef.current;
      if (!container || !maps3dLib?.Map3DElement) return;

      let mapEl: Map3DElementLike;
      try {
        container.innerHTML = '';
        mapEl = new maps3dLib.Map3DElement({
          center: {
            lat: flightRef.current.lat,
            lng: flightRef.current.lng,
            altitude: 34,
          },
          range: 52,
          tilt: 82,
          fov: 68,
          roll: 0,
          heading: flightRef.current.headingDeg,
          mode: 'SATELLITE',
          defaultUIHidden: true,
          internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
        });
        mapEl.style.width = '100%';
        mapEl.style.height = '100%';
        mapEl.style.display = 'block';
        container.appendChild(mapEl);
        mapElRef.current = mapEl;
        setMapReady(true);
        setMapError(null);
      } catch (err) {
        if (checkQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setMapError('3D uydu haritası bu cihazda başlatılamadı.');
        return;
      }

      return () => {
        tokenMarkersRef.current.forEach((m) => m.remove());
        tokenMarkersRef.current = [];
        mapElRef.current = null;
        if (container) container.innerHTML = '';
      };
    }, [maps3dLib]);

    // Sync 3D golden token markers whenever collectedTokens changes
    useEffect(() => {
      if (mapReady && resolvedTokensRef.current.length > 0) {
        syncTokenMarkers(resolvedTokensRef.current, collectedTokens);
      }
    }, [mapReady, collectedTokens]);

    // Resolve real coordinates for 3 token landmarks & all 21 Istanbul districts via Places API (New)
    useEffect(() => {
      if (!placesLib?.Place) return;
      const requestKey = 'istanbul-21-districts-v1';
      if (lastResolveKeyRef.current === requestKey) return;
      lastResolveKeyRef.current = requestKey;

      let cancelled = false;
      const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

      const lookupPlace = async (query: string, id: string, name: string): Promise<ResolvedGeoPlace | null> => {
        try {
          const { places } = await placesLib.Place.searchByText({
            textQuery: query,
            fields: ['id', 'displayName', 'location'],
            language: 'tr',
            region: 'tr',
            maxResultCount: 1,
          });
          const p = places?.[0];
          const loc = p?.location;
          if (!loc) return null;
          return {
            id,
            name,
            placeId: p.id,
            lat: typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat),
            lng: typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng),
          };
        } catch (err) {
          if (checkQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            return null;
          }
          return null;
        }
      };

      const run = async () => {
        // 1. Resolve the 3 iconic golden token landmarks first
        const tokensOut: ResolvedGeoPlace[] = [];
        for (const lm of ISTANBUL_TOKEN_LANDMARKS) {
          if (cancelled) return;
          const r = await lookupPlace(lm.searchQuery, `token-${lm.index}`, lm.name);
          if (r) tokensOut.push(r);
          await sleep(120);
        }
        if (cancelled) return;
        if (tokensOut.length > 0) {
          resolvedTokensRef.current = tokensOut;
          stateRef.current.onTokensResolved(tokensOut);
          syncTokenMarkers(tokensOut, stateRef.current.collectedTokens);
        }

        // 2. Resolve all 21 Istanbul districts in gentle batches of 3 (no burst 429s)
        const districtsMap: Record<string, ResolvedGeoPlace> = { ...resolvedDistrictsRef.current };
        for (let i = 0; i < ISTANBUL_DISTRICTS.length; i += 3) {
          if (cancelled) return;
          const batch = ISTANBUL_DISTRICTS.slice(i, i + 3);
          const results = await Promise.all(
            batch.map((d) => lookupPlace(d.searchQuery, d.id, d.name)),
          );
          let updated = false;
          for (const item of results) {
            if (item) {
              districtsMap[item.id] = item;
              updated = true;
            }
          }
          if (updated && !cancelled) {
            resolvedDistrictsRef.current = { ...districtsMap };
            stateRef.current.onDistrictsResolved({ ...districtsMap });
          }
          await sleep(220);
        }
      };

      void run();
      return () => {
        cancelled = true;
      };
    }, [placesLib]);

    // Rebuild bird/snow inside transparent Three.js overlay when props change
    useEffect(() => {
      birdActionsRef.current?.rebuildBird();
    }, [birdId, equippedOutfits]);

    useEffect(() => {
      birdActionsRef.current?.rebuildSnow();
    }, [season]);

    // Transparent Three.js Bird Overlay + Continuous Spherical Flight Loop
    useEffect(() => {
      const container = birdOverlayRef.current;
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
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(56, width / height, 0.1, 200);
      camera.position.set(0, 1.85, 6.2);
      camera.lookAt(0, 0.25, -4);
      scene.add(camera);

      const hemi = new THREE.HemisphereLight(0xdbeafe, 0x94a3b8, 1.1);
      scene.add(hemi);
      const key = new THREE.DirectionalLight(0xfff5dc, 2.2);
      key.position.set(8, 14, 10);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xbae6fd, 0.75);
      rim.position.set(-10, 6, -8);
      scene.add(rim);

      let playerRig: BirdRig | null = null;
      let fpRig: FirstPersonBirdRig | null = null;
      let snowPoints: THREE.Points | null = null;

      // Companion seagulls flying gracefully beside the player
      const friendRigs: BirdRig[] = [];
      const spLeft = getBirdById('ist_gull');
      for (let i = 0; i < 2; i++) {
        const rig = buildBirdModel(spLeft);
        rig.root.scale.setScalar(0.68);
        scene.add(rig.root);
        friendRigs.push(rig);
      }

      const rebuildBird = () => {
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
        const species = getBirdById(stateRef.current.birdId);
        playerRig = buildBirdModel(species, stateRef.current.equippedOutfits);
        playerRig.root.position.set(0, -0.3, 0.2);
        playerRig.root.rotation.y = Math.PI; // face forward away from chase camera
        scene.add(playerRig.root);

        fpRig = buildFirstPersonBirdRig(species);
        fpRig.root.visible = false;
        camera.add(fpRig.root);
      };

      const rebuildSnow = () => {
        if (snowPoints) {
          scene.remove(snowPoints);
          snowPoints.geometry.dispose();
          (snowPoints.material as THREE.Material).dispose();
          snowPoints = null;
        }
        if (stateRef.current.season !== 'kis') return;
        const count = 180;
        const arr = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          arr[i * 3] = (Math.random() - 0.5) * 28;
          arr[i * 3 + 1] = (Math.random() - 0.5) * 16;
          arr[i * 3 + 2] = -Math.random() * 24 + 4;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
        const mat = new THREE.PointsMaterial({
          color: 0xffffff,
          size: 0.16,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        });
        snowPoints = new THREE.Points(geo, mat);
        scene.add(snowPoints);
      };

      // Subtle peripheral wind-streak lines to convey low-altitude flight speed
      const streakCount = 26;
      const streakPos = new Float32Array(streakCount * 6);
      for (let i = 0; i < streakCount; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const sx = side * (3.2 + Math.random() * 7.5);
        const sy = (Math.random() - 0.35) * 6.5;
        const sz = -Math.random() * 24;
        streakPos[i * 6] = sx;
        streakPos[i * 6 + 1] = sy;
        streakPos[i * 6 + 2] = sz;
        streakPos[i * 6 + 3] = sx;
        streakPos[i * 6 + 4] = sy;
        streakPos[i * 6 + 5] = sz - 2.2;
      }
      const streakGeo = new THREE.BufferGeometry();
      streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
      const streakMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      const windStreaks = new THREE.LineSegments(streakGeo, streakMat);
      scene.add(windStreaks);

      birdActionsRef.current = { rebuildBird, rebuildSnow };
      rebuildBird();
      rebuildSnow();

      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.max(1, entry.contentRect.width);
          const h = Math.max(1, entry.contentRect.height);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      });
      resizeObserver.observe(container);

      let frameId = 0;
      let disposed = false;
      let lastTime = performance.now();
      let elapsed = 0;
      let hudAccum = 0;
      let distAccum = 0;

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) {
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
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        elapsed += dt;

        const st = stateRef.current;
        const input = inputRef.current;
        const f = flightRef.current;
        const species = getBirdById(st.birdId);

        const anyManualInput =
          input.left || input.right || input.forward || input.backward || input.up || input.down || input.boost;
        if (anyManualInput && f.isAutoFlying) {
          f.isAutoFlying = false;
          mapElRef.current?.stopCameraAnimation?.();
        }
        if (f.isAutoFlying && now > f.autoFlyUntil) {
          f.isAutoFlying = false;
        }

        if (f.waveTimer > 0) f.waveTimer = Math.max(0, f.waveTimer - dt);
        if (f.friendWaveTimer > 0) f.friendWaveTimer = Math.max(0, f.friendWaveTimer - dt);
        if (f.flapCooldown > 0) f.flapCooldown = Math.max(0, f.flapCooldown - dt);

        if (st.isPlaying && !f.isAutoFlying) {
          const turnInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
          f.headingDeg = (f.headingDeg + turnInput * 68 * dt + 360) % 360;

          if (f.isPerched && (input.forward || input.up || input.boost)) {
            f.isPerched = false;
            audioEngine.playFlap();
          }

          if (!f.isPerched) {
            const baseSpeed = 40 + species.speed * 1.4;
            const targetSpeed = input.boost
              ? baseSpeed * 2.25
              : input.forward
                ? baseSpeed * 1.45
                : input.backward
                  ? baseSpeed * 0.45
                  : baseSpeed * 0.62;
            f.speedMps = THREE.MathUtils.damp(f.speedMps, targetSpeed, 3.6, dt);

            const climb = (input.up ? 1 : 0) - (input.down ? 1 : 0);
            f.altitude = THREE.MathUtils.clamp(f.altitude + climb * 34 * dt, 16, 480);
            f.pitch = THREE.MathUtils.damp(f.pitch, climb * 0.28, 5, dt);
            f.bank = THREE.MathUtils.damp(f.bank, -turnInput * 0.52, 5.5, dt);

            const next = offsetLatLng(f.lat, f.lng, f.headingDeg, f.speedMps * dt);
            f.lat = next.lat;
            f.lng = next.lng;

            if ((input.up || input.boost) && f.flapCooldown <= 0) {
              audioEngine.playFlap();
              f.flapCooldown = 0.55;
            }
            if (!input.up && !input.down && !input.boost) {
              f.glideAccum += dt;
              if (f.glideAccum >= 1) {
                st.onGlideProgress(1);
                f.glideAccum = 0;
              }
            }
          }
        } else if (!st.isPlaying) {
          // Low scenic forward flythrough between real Istanbul rooftops & Galata Tower
          f.headingDeg = (f.headingDeg + 5.2 * dt) % 360;
          f.altitude = 46 + Math.sin(elapsed * 0.45) * 4;
          f.bank = THREE.MathUtils.damp(f.bank, -0.14, 2, dt);
        }

        // Sync Google Maps 3D camera low between real 3D buildings (zero resets, wide FOV, banking!)
        const mapEl = mapElRef.current;
        if (mapEl && !f.isAutoFlying) {
          mapEl.center = {
            lat: f.lat,
            lng: f.lng,
            altitude: Math.max(12, f.altitude - 6),
          };
          mapEl.heading = f.headingDeg;
          mapEl.roll = THREE.MathUtils.clamp(f.bank * 14, -12, 12);
          mapEl.fov = input.boost && st.isPlaying ? 77 : st.cameraMode === 'first' ? 74 : 68;
          mapEl.tilt = st.isPlaying
            ? st.cameraMode === 'first'
              ? 86 + f.pitch * 10
              : 82 + f.pitch * 9
            : 80;
          mapEl.range = st.isPlaying
            ? st.cameraMode === 'first'
              ? 8
              : f.isPerched
                ? 36
                : input.boost
                  ? 42
                  : 48
            : 110;
        }

        // Animate player 3D bird in transparent overlay
        const isFirstPerson = st.isPlaying && st.cameraMode === 'first';
        if (playerRig) {
          playerRig.root.visible = !isFirstPerson;
          playerRig.root.position.set(
            Math.sin(elapsed * 1.1) * 0.14,
            f.isPerched ? -0.55 : -0.18 + Math.sin(elapsed * 2.1) * 0.14 + f.pitch * 0.85,
            0.35,
          );
          playerRig.root.rotation.set(f.pitch * 0.65, Math.PI, f.bank, 'YXZ');
          animateBirdRig(playerRig, elapsed, {
            isPerched: f.isPerched,
            flapIntensity: f.isPerched ? 0 : input.boost ? 0.95 : input.up ? 0.8 : 0.42,
            bankAngle: f.bank,
            waveProgress: f.waveTimer > 0 ? 1 - f.waveTimer / 1.4 : 0,
            speedRatio: THREE.MathUtils.clamp(f.speedMps / 110, 0.25, 1),
          });
        }

        if (fpRig) {
          fpRig.root.visible = isFirstPerson;
          const flap = Math.sin(elapsed * (input.boost ? 11 : 6.2)) * 0.16;
          fpRig.leftWing.rotation.z = flap + f.bank * 0.35;
          fpRig.rightWing.rotation.z = -flap + f.bank * 0.35;
          fpRig.beak.rotation.x = f.pitch * 0.2;
        }

        // Animate circling sky companions
        friendRigs.forEach((fr, idx) => {
          fr.root.visible = !isFirstPerson && st.isPlaying;
          const side = idx === 0 ? -1 : 1;
          fr.root.position.set(
            side * (4.6 + Math.sin(elapsed * 0.55 + idx * 2) * 1.4),
            1.1 + Math.cos(elapsed * 0.8 + idx) * 0.7,
            -5.5 - idx * 3.5 + Math.sin(elapsed * 0.4 + idx) * 1.6,
          );
          fr.root.rotation.set(0.05, Math.PI, f.bank * 0.5, 'YXZ');
          animateBirdRig(fr, elapsed + idx * 1.3, {
            isPerched: false,
            flapIntensity: 0.45,
            bankAngle: f.bank * 0.4,
            waveProgress: f.friendWaveTimer > 0 ? 1 - f.friendWaveTimer / 1.8 : 0,
            speedRatio: 0.45,
          });
        });

        // Animate peripheral speed wind streaks
        windStreaks.visible = st.isPlaying && !f.isPerched;
        if (windStreaks.visible) {
          const sAttr = streakGeo.attributes.position as THREE.BufferAttribute;
          const sArr = sAttr.array as Float32Array;
          const sSpeed = (input.boost ? 56 : 26) * dt;
          streakMat.opacity = input.boost ? 0.48 : 0.2;
          for (let i = 0; i < streakCount; i++) {
            sArr[i * 6 + 2] += sSpeed;
            sArr[i * 6 + 5] += sSpeed;
            if (sArr[i * 6 + 2] > 6) {
              const resetZ = -18 - Math.random() * 14;
              sArr[i * 6 + 2] = resetZ;
              sArr[i * 6 + 5] = resetZ - (input.boost ? 3.2 : 2.1);
            }
          }
          sAttr.needsUpdate = true;
        }

        // Winter snowfall overlay
        if (snowPoints) {
          const attr = snowPoints.geometry.attributes.position as THREE.BufferAttribute;
          const arr = attr.array as Float32Array;
          for (let i = 0; i < arr.length; i += 3) {
            arr[i + 1] -= 3.2 * dt;
            arr[i] += Math.sin(elapsed + i) * 0.4 * dt;
            if (arr[i + 1] < -8) arr[i + 1] = 8;
          }
          attr.needsUpdate = true;
        }

        // Check real-world golden token collection & nearest Istanbul neighborhood
        hudAccum += dt;
        distAccum += dt;
        if (hudAccum >= 0.12) {
          hudAccum = 0;
          const tokenPlaces = resolvedTokensRef.current;
          const compassTargets: CompassTarget[] = ISTANBUL_TOKEN_LANDMARKS.map((lm) => {
            const resolved = tokenPlaces.find((t) => t.id === `token-${lm.index}`);
            const collected = st.collectedTokens.includes(lm.index);
            if (!resolved) {
              return { index: lm.index, angleDeg: 0, distance: 0, collected };
            }
            const dist = haversineDistanceMeters(f.lat, f.lng, resolved.lat, resolved.lng);
            if (st.isPlaying && !collected && dist < 175) {
              audioEngine.playTokenCollect();
              st.onCollectToken(lm.index);
            }
            const targetBearing = bearingDeg(f.lat, f.lng, resolved.lat, resolved.lng);
            let rel = f.headingDeg - targetBearing;
            while (rel > 180) rel -= 360;
            while (rel < -180) rel += 360;
            return {
              index: lm.index,
              angleDeg: rel,
              distance: Math.round(dist),
              collected,
            };
          });

          // Find closest real Istanbul district for the live neighborhood badge
          if (distAccum >= 0.6) {
            distAccum = 0;
            let bestName = activeDistrictRef.current;
            let bestDist = Infinity;
            for (const key in resolvedDistrictsRef.current) {
              const d = resolvedDistrictsRef.current[key];
              const m = haversineDistanceMeters(f.lat, f.lng, d.lat, d.lng);
              if (m < bestDist) {
                bestDist = m;
                bestName = d.name;
              }
            }
            if (bestDist < 4200 && bestName !== activeDistrictRef.current) {
              activeDistrictRef.current = bestName;
              st.onActiveDistrictChange(bestName);
            }
          }

          st.onHudUpdate({
            speed: Math.round(f.speedMps * 1.8),
            altitude: Math.round(f.altitude),
            isPerched: f.isPerched,
            canPerch: !f.isPerched,
            nearbyBirdName: ISTANBUL_FRIENDS[0].name,
            nearbyBirdId: ISTANBUL_FRIENDS[0].id,
            nearbyBirdGreeted: st.greetedBirdIds.includes(ISTANBUL_FRIENDS[0].id),
            waving: f.waveTimer > 0,
            compassTargets,
            greetedCountInCity: ISTANBUL_FRIENDS.filter((fr) => st.greetedBirdIds.includes(fr.id)).length,
            totalFriendsInCity: ISTANBUL_FRIENDS.length,
            activeDistrictName: activeDistrictRef.current,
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
        if (playerRig) playerRig.dispose();
        if (fpRig) fpRig.dispose();
        friendRigs.forEach((r) => r.dispose());
        if (snowPoints) {
          snowPoints.geometry.dispose();
          (snowPoints.material as THREE.Material).dispose();
        }
        streakGeo.dispose();
        streakMat.dispose();
        envTex.dispose();
        renderer.dispose();
      };
    }, [inputRef]);

    // Subtle non-blocking atmospheric wash for season/time-of-day (zero backdrop-blur over WebGL!)
    const atmosphereWash =
      timeOfDay === 'night'
        ? 'rgba(15, 23, 42, 0.38)'
        : timeOfDay === 'sunset'
          ? 'rgba(249, 115, 22, 0.14)'
          : timeOfDay === 'dawn'
            ? 'rgba(251, 191, 36, 0.08)'
            : season === 'kis'
              ? 'rgba(219, 234, 254, 0.14)'
              : 'transparent';

    return (
      <div className="absolute inset-0 w-full h-full overflow-hidden bg-sky-100">
        {/* Layer 1: Full-scale Real Google Maps Photorealistic 3D (<gmp-map-3d>) */}
        <div ref={mapContainerRef} className="absolute inset-0 w-full h-full" />

        {/* Subtle season / time-of-day atmosphere tint */}
        <div
          className="pointer-events-none absolute inset-0 z-[2] transition-colors duration-700"
          style={{ backgroundColor: atmosphereWash }}
        />

        {/* Layer 2: Transparent Three.js 3D Bird & Companions Overlay */}
        <div ref={birdOverlayRef} className="pointer-events-none absolute inset-0 z-[3] w-full h-full" />

        {/* Loading indicator while maps3d library initializes */}
        {!mapReady && !mapError && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-sky-50/90">
            <div className="px-6 py-4 rounded-2xl bg-white border border-sky-200 shadow-lg text-center">
              <p className="text-sm font-bold text-sky-900">Gerçek 3D İstanbul haritası yükleniyor...</p>
              <p className="text-xs text-slate-600 mt-1">Boğaz ve 21 mahalle hazırlanıyor.</p>
            </div>
          </div>
        )}

        {/* Graceful fallback if 3D map cannot boot */}
        {mapError && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-sky-50/95">
            <div className="max-w-sm px-6 py-5 rounded-2xl bg-white border border-sky-200 shadow-xl text-center">
              <p className="text-base font-bold text-slate-900">3D Harita Açılamadı</p>
              <p className="text-xs text-slate-600 mt-1.5">{mapError}</p>
              <button
                type="button"
                onClick={onFallbackToStylized}
                className="mt-4 px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold cursor-pointer"
              >
                Stilize 3D İstanbul&apos;a Geç
              </button>
            </div>
          </div>
        )}
      </div>
    );
  },
);

IstanbulRealMapCanvas.displayName = 'IstanbulRealMapCanvas';
