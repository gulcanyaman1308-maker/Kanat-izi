import * as THREE from 'three';
import { getOutfitById } from '../data/catalog';
import { BirdSpeciesDef, EquippedOutfits, OutfitItemDef } from '../types/game';

export interface BirdRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftWingPivot: THREE.Group;
  leftOuterWing: THREE.Group;
  rightWingPivot: THREE.Group;
  rightOuterWing: THREE.Group;
  tailGroup: THREE.Group;
  legsGroup: THREE.Group;
  scarfTailPivot: THREE.Group | null;
  capePivot: THREE.Group | null;
  dispose: () => void;
}

export interface FirstPersonBirdRig {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  beak: THREE.Mesh;
  dispose: () => void;
}

function buildOutfitMesh(item: OutfitItemDef): { group: THREE.Group; dynamicPivot?: THREE.Group } {
  const g = new THREE.Group();
  let dynamicPivot: THREE.Group | undefined;

  const mainMat = new THREE.MeshStandardMaterial({
    color: item.color,
    roughness: item.style === 'crown' ? 0.18 : item.style === 'sunglasses' ? 0.12 : 0.78,
    metalness: item.style === 'crown' ? 0.92 : item.style === 'round_glasses' ? 0.85 : 0.04,
  });
  const secMat = new THREE.MeshStandardMaterial({
    color: item.secondaryColor ?? 0xffffff,
    roughness: item.style === 'sunglasses' || item.style === 'pilot_goggles' ? 0.08 : 0.72,
    metalness: item.style === 'sunglasses' || item.style === 'pilot_goggles' ? 0.7 : 0.06,
  });

  switch (item.style) {
    case 'beret': {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), mainMat);
      cap.scale.set(1.18, 0.42, 1.15);
      cap.position.set(0.03, 0.2, -0.02);
      cap.rotation.z = -0.18;
      g.add(cap);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.08, 8), secMat);
      stem.position.set(0.05, 0.3, -0.02);
      g.add(stem);
      break;
    }
    case 'straw_hat': {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.035, 22), mainMat);
      brim.position.set(0, 0.18, 0);
      g.add(brim);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.15, 18), mainMat);
      crown.position.set(0, 0.26, 0);
      g.add(crown);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.045, 18), secMat);
      band.position.set(0, 0.22, 0);
      g.add(band);
      break;
    }
    case 'winter_beanie': {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.23, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
        mainMat,
      );
      dome.position.set(0, 0.13, -0.01);
      g.add(dome);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 10, 20), secMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.set(0, 0.14, -0.01);
      g.add(cuff);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), secMat);
      pom.position.set(0, 0.38, -0.04);
      g.add(pom);
      break;
    }
    case 'captain_hat': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.21, 0.11, 20), secMat);
      base.position.set(0, 0.19, 0);
      g.add(base);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.23, 0.09, 20), mainMat);
      top.position.set(0, 0.26, -0.02);
      g.add(top);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.028, 0.22), secMat);
      visor.position.set(0, 0.15, 0.2);
      visor.rotation.x = 0.22;
      g.add(visor);
      const emblem = new THREE.Mesh(
        new THREE.SphereGeometry(0.04, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.9, roughness: 0.2 }),
      );
      emblem.position.set(0, 0.25, 0.22);
      g.add(emblem);
      break;
    }
    case 'crown': {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.11, 16, 1, true), mainMat);
      ring.position.set(0, 0.22, 0);
      g.add(ring);
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.13, 8), mainMat);
        spire.position.set(Math.sin(angle) * 0.16, 0.31, Math.cos(angle) * 0.16);
        g.add(spire);
        const gem = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), secMat);
        gem.position.set(Math.sin(angle) * 0.18, 0.22, Math.cos(angle) * 0.18);
        g.add(gem);
      }
      break;
    }
    case 'striped_scarf':
    case 'fluffy_scarf': {
      const thick = item.style === 'fluffy_scarf' ? 0.09 : 0.058;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, thick, 12, 24), mainMat);
      ring.rotation.x = Math.PI / 2 + 0.15;
      ring.position.set(0, 0.02, 0.02);
      g.add(ring);
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.255, thick * 0.35, 10, 24), secMat);
      stripe.rotation.x = Math.PI / 2 + 0.15;
      stripe.position.set(0, 0.015, 0.02);
      g.add(stripe);

      const tailPivot = new THREE.Group();
      tailPivot.position.set(0.11, 0, -0.2);
      const tail1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.38, 6, 10), mainMat);
      tail1.rotation.x = Math.PI / 2;
      tail1.scale.set(1.2, 1, 0.45);
      tail1.position.set(0, 0, -0.2);
      tailPivot.add(tail1);
      g.add(tailPivot);
      dynamicPivot = tailPivot;
      break;
    }
    case 'ribbon': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.038, 10, 22), mainMat);
      ring.rotation.x = Math.PI / 2 + 0.18;
      ring.position.set(0, 0.03, 0.02);
      g.add(ring);
      const leftBow = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 10), secMat);
      leftBow.rotation.z = -Math.PI / 2;
      leftBow.position.set(-0.08, -0.02, 0.24);
      g.add(leftBow);
      const rightBow = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 10), secMat);
      rightBow.rotation.z = Math.PI / 2;
      rightBow.position.set(0.08, -0.02, 0.24);
      g.add(rightBow);
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), mainMat);
      knot.position.set(0, -0.02, 0.25);
      g.add(knot);
      break;
    }
    case 'round_glasses': {
      for (const side of [-1, 1]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.014, 10, 18), mainMat);
        rim.position.set(side * 0.13, 0.04, 0.18);
        rim.rotation.y = side * 0.52;
        g.add(rim);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.018, 0.018), mainMat);
      bridge.position.set(0, 0.045, 0.23);
      g.add(bridge);
      break;
    }
    case 'sunglasses': {
      for (const side of [-1, 1]) {
        const lens = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.06, 4, 8), mainMat);
        lens.rotation.z = Math.PI / 2;
        lens.position.set(side * 0.125, 0.045, 0.2);
        lens.rotation.y = side * 0.45;
        g.add(lens);
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.025), mainMat);
      bar.position.set(0, 0.072, 0.23);
      g.add(bar);
      break;
    }
    case 'pilot_goggles': {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.028, 10, 22), mainMat);
      strap.rotation.x = Math.PI / 2;
      strap.position.set(0, 0.055, 0);
      g.add(strap);
      for (const side of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.065, 16), mainMat);
        cup.rotation.x = Math.PI / 2;
        cup.rotation.z = -side * 0.35;
        cup.position.set(side * 0.12, 0.065, 0.19);
        g.add(cup);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.062, 14), secMat);
        lens.position.set(side * 0.132, 0.065, 0.225);
        lens.rotation.y = side * 0.35;
        g.add(lens);
      }
      break;
    }
    case 'mail_bag': {
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.16), mainMat);
      bag.position.set(0.25, -0.04, -0.02);
      bag.rotation.z = 0.2;
      g.add(bag);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.1, 0.18), mainMat);
      flap.position.set(0.26, 0.04, -0.02);
      flap.rotation.z = 0.2;
      g.add(flap);
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.04), secMat);
      buckle.position.set(0.34, 0.0, 0.06);
      g.add(buckle);
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.024, 8, 22), mainMat);
      strap.rotation.y = Math.PI / 2;
      strap.rotation.x = 0.4;
      strap.position.set(0.02, 0.04, 0.02);
      g.add(strap);
      break;
    }
    case 'red_cape': {
      const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), secMat);
      clasp.position.set(0, 0.18, 0.22);
      g.add(clasp);
      const pivot = new THREE.Group();
      pivot.position.set(0, 0.21, 0.15);
      const cloth = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.26, 0.56, 6, 12),
        new THREE.MeshStandardMaterial({
          color: item.color,
          roughness: 0.85,
          metalness: 0.02,
        }),
      );
      cloth.rotation.x = Math.PI / 2;
      cloth.scale.set(1.12, 1, 0.1);
      cloth.position.set(0, 0.03, -0.45);
      pivot.add(cloth);
      g.add(pivot);
      dynamicPivot = pivot;
      break;
    }
  }

  return { group: g, dynamicPivot };
}

function createSoftFeatherShape(length: number, width: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -width * 0.48);
  shape.quadraticCurveTo(length * 0.45, -width * 0.55, length, -width * 0.1);
  shape.quadraticCurveTo(length * 1.06, 0, length * 0.96, width * 0.14);
  shape.quadraticCurveTo(length * 0.42, width * 0.52, 0, width * 0.48);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
}

export function buildBirdModel(species: BirdSpeciesDef, outfits?: EquippedOutfits): BirdRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  bodyPivot.scale.setScalar(species.scale);

  // Soft, painterly matte plumage vs glossy eyes/beak
  const bodyMat = new THREE.MeshStandardMaterial({ color: species.bodyColor, roughness: 0.86, metalness: 0.0 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: species.bellyColor, roughness: 0.9, metalness: 0.0 });
  const wingMat = new THREE.MeshStandardMaterial({ color: species.wingColor, roughness: 0.8, metalness: 0.02 });
  const wingTipMat = new THREE.MeshStandardMaterial({ color: species.wingTipColor, roughness: 0.72, metalness: 0.04 });
  const headMat = new THREE.MeshStandardMaterial({ color: species.headColor, roughness: 0.84, metalness: 0.0 });
  const tailMat = new THREE.MeshStandardMaterial({ color: species.tailColor, roughness: 0.78, metalness: 0.02 });
  const beakMat = new THREE.MeshStandardMaterial({ color: species.beakColor, roughness: 0.28, metalness: 0.12 });
  const legMat = new THREE.MeshStandardMaterial({ color: species.legColor, roughness: 0.52, metalness: 0.05 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0b0f14, roughness: 0.06, metalness: 0.25 });
  const glintMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, emissive: 0xffffff, emissiveIntensity: 0.75 });

  // 1. Sculpted streamlined teardrop body (LatheGeometry with natural avian proportions)
  const profile = [
    new THREE.Vector2(0.01, -0.64),
    new THREE.Vector2(0.11, -0.52),
    new THREE.Vector2(0.24, -0.28),
    new THREE.Vector2(0.32, 0.02),
    new THREE.Vector2(0.3, 0.24),
    new THREE.Vector2(0.22, 0.41),
    new THREE.Vector2(0.12, 0.54),
    new THREE.Vector2(0.02, 0.6),
  ];
  const torsoGeo = new THREE.LatheGeometry(profile, 24);
  torsoGeo.rotateX(Math.PI / 2);
  const torso = new THREE.Mesh(torsoGeo, bodyMat);
  torso.scale.set(0.92, 0.78, 1.08);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // Subtle darker dorsal mantle/back plumage for natural countershading
  const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 14), wingMat);
  mantle.scale.set(0.84, 0.38, 1.38);
  mantle.position.set(0, 0.14, -0.04);
  bodyPivot.add(mantle);

  // 2. Soft cream/light belly blend
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.275, 18, 14), bellyMat);
  belly.scale.set(0.82, 0.52, 1.44);
  belly.position.set(0, -0.09, 0.03);
  bodyPivot.add(belly);

  // Curved anatomical neck bridge connecting torso seamlessly to head
  const neckGeo = new THREE.CylinderGeometry(0.135, 0.195, 0.34, 16);
  const neck = new THREE.Mesh(neckGeo, species.accentMark === 'stork' ? bellyMat : headMat);
  neck.position.set(0, 0.14, species.accentMark === 'stork' ? 0.44 : 0.38);
  neck.rotation.x = species.accentMark === 'stork' ? 0.92 : 0.72;
  neck.scale.set(0.92, species.accentMark === 'stork' ? 1.55 : 1.05, 0.95);
  bodyPivot.add(neck);

  if (species.accentMark === 'robin') {
    const chest = new THREE.Mesh(
      new THREE.SphereGeometry(0.225, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xe8622a, roughness: 0.88 }),
    );
    chest.scale.set(0.88, 0.9, 0.65);
    chest.position.set(0, 0.02, 0.35);
    bodyPivot.add(chest);
  } else if (species.accentMark === 'swallow') {
    const throat = new THREE.Mesh(
      new THREE.SphereGeometry(0.165, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xb9432b, roughness: 0.84 }),
    );
    throat.position.set(0, 0.07, 0.4);
    bodyPivot.add(throat);
  } else if (species.accentMark === 'bee-eater') {
    const throat = new THREE.Mesh(
      new THREE.SphereGeometry(0.165, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.84 }),
    );
    throat.position.set(0, 0.05, 0.38);
    bodyPivot.add(throat);
  }

  // 3. Sleek anatomical head group positioned on the neck bridge
  const headGroup = new THREE.Group();
  const isLongNeck = species.accentMark === 'stork' || species.accentMark === 'crane';
  headGroup.position.set(0, isLongNeck ? 0.28 : 0.22, isLongNeck ? 0.6 : 0.49);
  bodyPivot.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.195, 22, 18), headMat);
  head.scale.set(0.9, 0.86, 1.18);
  head.castShadow = true;
  headGroup.add(head);

  // Subtle forehead slope for realistic avian crown silhouette
  const crownSlope = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), headMat);
  crownSlope.scale.set(0.86, 0.72, 1.1);
  crownSlope.position.set(0, 0.06, -0.02);
  headGroup.add(crownSlope);

  if (species.accentMark === 'crane') {
    const crownMark = new THREE.Mesh(
      new THREE.SphereGeometry(0.082, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.72 }),
    );
    crownMark.scale.set(1, 0.42, 1.2);
    crownMark.position.set(0, 0.16, 0.02);
    headGroup.add(crownMark);
  } else if (species.accentMark === 'goldfinch') {
    const face = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.78 }),
    );
    face.position.set(0, 0.01, 0.15);
    headGroup.add(face);
  } else if (species.accentMark === 'puffin') {
    const cheek = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.88 }),
    );
    cheek.scale.set(1.22, 0.85, 0.85);
    cheek.position.set(0, -0.01, 0.08);
    headGroup.add(cheek);
  }

  // Almond-set eyes with subtle brow/lore rim and crisp sky glint
  const loreMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.055, 4, 8), species.accentMark === 'eagle' ? wingMat : loreMat);
    brow.rotation.z = side * 0.25;
    brow.rotation.x = Math.PI / 2;
    brow.position.set(side * 0.125, 0.068, 0.125);
    headGroup.add(brow);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), eyeMat);
    eye.position.set(side * 0.132, 0.036, 0.135);
    headGroup.add(eye);
    if (species.accentMark === 'owl') {
      const iris = new THREE.Mesh(
        new THREE.RingGeometry(0.03, 0.06, 16),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, side: THREE.DoubleSide }),
      );
      iris.position.set(side * 0.132, 0.036, 0.175);
      iris.rotation.y = side * 0.4;
      headGroup.add(iris);
    }
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), glintMat);
    glint.position.set(side * 0.142, 0.048, 0.168);
    headGroup.add(glint);
  }

  // Sleek realistic beak profiles
  if (species.beakStyle === 'puffin') {
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.095, species.beakLength, 10), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.scale.set(0.5, 1, 1.35);
    beak.position.set(0, -0.01, 0.35);
    headGroup.add(beak);
    const stripe = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.04, 0.075, 4, 8),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 }),
    );
    stripe.position.set(0, -0.01, 0.27);
    headGroup.add(stripe);
  } else if (species.beakStyle === 'hooked') {
    const base = new THREE.Mesh(new THREE.ConeGeometry(0.056, species.beakLength, 12), beakMat);
    base.rotation.x = Math.PI / 2 + 0.14;
    base.position.set(0, -0.008, 0.19 + species.beakLength * 0.3);
    headGroup.add(base);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.11, 8), beakMat);
    tip.rotation.x = Math.PI - 0.38;
    tip.position.set(0, -0.052, 0.19 + species.beakLength * 0.66);
    headGroup.add(tip);
  } else if (species.beakStyle === 'long') {
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.042, species.beakLength * 1.15, 12), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, -0.004, 0.19 + species.beakLength * 0.48);
    headGroup.add(beak);
  } else {
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.046, species.beakLength, 12), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, -0.004, 0.19 + species.beakLength * 0.38);
    headGroup.add(beak);
  }

  // 6. Realistic arched soaring wings with layered coverts, swept secondaries & upturned primaries
  const buildWing = (side: -1 | 1): { pivot: THREE.Group; outer: THREE.Group } => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.2, 0.085, 0.1);
    bodyPivot.add(pivot);

    const innerLen = 0.76 * species.wingspan;
    const innerGeo = createSoftFeatherShape(innerLen, 0.44);
    innerGeo.rotateX(Math.PI / 2);
    const inner = new THREE.Mesh(innerGeo, wingMat);
    if (side === -1) inner.scale.x = -1;
    inner.position.set(0, 0.02, 0.01);
    inner.rotation.z = side * 0.08; // natural slight upward camber/dihedral
    inner.castShadow = true;
    pivot.add(inner);

    // Layered secondary feather row along trailing edge
    for (let i = 0; i < 4; i++) {
      const secGeo = createSoftFeatherShape(innerLen * (0.48 - i * 0.02), 0.11);
      secGeo.rotateX(Math.PI / 2);
      const sec = new THREE.Mesh(secGeo, bodyMat);
      if (side === -1) sec.scale.x = -1;
      sec.position.set(side * (0.1 + i * innerLen * 0.2), 0.016, -0.14 - i * 0.01);
      sec.rotation.y = side * (-Math.PI * 0.42);
      pivot.add(sec);
    }

    // Smooth airfoil leading-edge shoulder covert pad
    const shoulder = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, innerLen * 0.6, 8, 12), bodyMat);
    shoulder.rotation.z = Math.PI / 2;
    shoulder.scale.set(0.42, 1, 1.35);
    shoulder.position.set(side * innerLen * 0.36, 0.036, 0.1);
    pivot.add(shoulder);

    const outer = new THREE.Group();
    outer.position.set(side * innerLen * 0.88, 0.055, -0.02);
    pivot.add(outer);

    const outerLen = 0.72 * species.wingspan;
    const outerGeo = createSoftFeatherShape(outerLen, 0.28);
    outerGeo.rotateX(Math.PI / 2);
    const outerMesh = new THREE.Mesh(outerGeo, wingTipMat);
    if (side === -1) outerMesh.scale.x = -1;
    outerMesh.position.set(0, 0.012, -0.02);
    outerMesh.rotation.y = side * -0.22; // swept gull/falcon angle
    outerMesh.rotation.z = side * 0.06;
    outerMesh.castShadow = true;
    outer.add(outerMesh);

    // Gracefully upturned & splayed primary wingtip feathers ("soaring fingers")
    for (let i = 0; i < 5; i++) {
      const fGeo = createSoftFeatherShape(outerLen * (0.5 - i * 0.05), 0.075);
      fGeo.rotateX(Math.PI / 2);
      const feather = new THREE.Mesh(fGeo, wingTipMat);
      if (side === -1) feather.scale.x = -1;
      feather.position.set(side * outerLen * 0.66, 0.018 + (i === 0 ? 0.022 : 0.012 - i * 0.004), 0.02 - i * 0.068);
      feather.rotation.y = side * (-0.04 - i * 0.18);
      feather.rotation.z = side * (0.14 - i * 0.02);
      outer.add(feather);
    }

    return { pivot, outer };
  };

  const leftW = buildWing(-1);
  const rightW = buildWing(1);

  // 7. Layered soft tail fan
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0.01, -0.44);
  bodyPivot.add(tailGroup);

  if (species.tailStyle === 'forked') {
    for (const side of [-1, 1]) {
      const pGeo = createSoftFeatherShape(0.65, 0.12);
      pGeo.rotateX(Math.PI / 2);
      pGeo.rotateY(Math.PI / 2 + side * 0.25);
      const prong = new THREE.Mesh(pGeo, tailMat);
      prong.position.set(side * 0.08, 0.01, 0);
      tailGroup.add(prong);
    }
  } else {
    const tailLen = species.tailStyle === 'long' ? 0.72 : species.tailStyle === 'short' ? 0.36 : 0.54;
    for (let i = -2; i <= 2; i++) {
      const fGeo = createSoftFeatherShape(tailLen - Math.abs(i) * 0.05, 0.14);
      fGeo.rotateX(Math.PI / 2);
      fGeo.rotateY(Math.PI / 2 + i * 0.16);
      const blade = new THREE.Mesh(fGeo, tailMat);
      blade.position.set(i * 0.04, 0.01 - Math.abs(i) * 0.003, 0);
      tailGroup.add(blade);
    }
  }

  // 8. Delicate legs
  const legsGroup = new THREE.Group();
  legsGroup.position.set(0, -0.22, -0.02);
  bodyPivot.add(legsGroup);

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.018, 0.26, 8), legMat);
    leg.position.set(side * 0.1, -0.1, 0);
    legsGroup.add(leg);
    for (let t = -1; t <= 1; t++) {
      const toe = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.075, 4, 6), legMat);
      toe.rotation.x = Math.PI / 2;
      toe.position.set(side * 0.1 + t * 0.024, -0.23, 0.035);
      toe.rotation.y = t * 0.32;
      legsGroup.add(toe);
    }
  }

  // 9. Mount equipped outfits
  let scarfTailPivot: THREE.Group | null = null;
  let capePivot: THREE.Group | null = null;

  if (outfits) {
    const hatItem = getOutfitById(outfits.hat);
    if (hatItem) headGroup.add(buildOutfitMesh(hatItem).group);
    const glassesItem = getOutfitById(outfits.glasses);
    if (glassesItem) headGroup.add(buildOutfitMesh(glassesItem).group);
    const scarfItem = getOutfitById(outfits.scarf);
    if (scarfItem) {
      const built = buildOutfitMesh(scarfItem);
      built.group.position.set(0, 0.12, 0.29);
      bodyPivot.add(built.group);
      scarfTailPivot = built.dynamicPivot ?? null;
    }
    const backItem = getOutfitById(outfits.back);
    if (backItem) {
      const built = buildOutfitMesh(backItem);
      bodyPivot.add(built.group);
      capePivot = built.dynamicPivot ?? null;
    }
  }

  const dispose = () => {
    const mats = new Set<THREE.Material>();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
        else mats.add(obj.material);
      }
    });
    mats.forEach((m) => m.dispose());
  };

  return {
    root,
    bodyPivot,
    headGroup,
    leftWingPivot: leftW.pivot,
    leftOuterWing: leftW.outer,
    rightWingPivot: rightW.pivot,
    rightOuterWing: rightW.outer,
    tailGroup,
    legsGroup,
    scarfTailPivot,
    capePivot,
    dispose,
  };
}

/**
 * Dedicated camera-space bird's-eye ("Kuş Gözü") rig showing soft peripheral
 * feathered wingtips sweeping on the left/right edges + subtle beak silhouette!
 */
export function buildFirstPersonBirdRig(species: BirdSpeciesDef): FirstPersonBirdRig {
  const root = new THREE.Group();
  const wingMat = new THREE.MeshStandardMaterial({ color: species.wingColor, roughness: 0.84, metalness: 0.0 });
  const tipMat = new THREE.MeshStandardMaterial({ color: species.wingTipColor, roughness: 0.78, metalness: 0.02 });
  const beakMat = new THREE.MeshStandardMaterial({ color: species.beakColor, roughness: 0.35, metalness: 0.1 });

  const makePeripheralWing = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.56, -0.34, -0.58);
    const innerGeo = createSoftFeatherShape(0.66, 0.28);
    innerGeo.rotateX(Math.PI / 2);
    const inner = new THREE.Mesh(innerGeo, wingMat);
    if (side === -1) inner.scale.x = -1;
    inner.rotation.y = side * -0.45;
    inner.rotation.z = side * 0.06;
    pivot.add(inner);

    for (let i = 0; i < 5; i++) {
      const fGeo = createSoftFeatherShape(0.48 - i * 0.045, 0.082);
      fGeo.rotateX(Math.PI / 2);
      const feather = new THREE.Mesh(fGeo, tipMat);
      if (side === -1) feather.scale.x = -1;
      feather.position.set(side * 0.44, 0.02 - i * 0.008, -0.13 - i * 0.065);
      feather.rotation.y = side * (-0.5 - i * 0.14);
      feather.rotation.z = side * (0.14 - i * 0.02);
      pivot.add(feather);
    }
    return pivot;
  };

  const leftWing = makePeripheralWing(-1);
  const rightWing = makePeripheralWing(1);
  root.add(leftWing);
  root.add(rightWing);

  // Sleek curved beak tip gently resting at very bottom center
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.24, 14), beakMat);
  beak.rotation.x = -Math.PI / 2 + 0.12;
  beak.position.set(0, -0.34, -0.62);
  root.add(beak);

  const dispose = () => {
    const mats = new Set<THREE.Material>();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
        else mats.add(obj.material);
      }
    });
    mats.forEach((m) => m.dispose());
  };

  return { root, leftWing, rightWing, beak, dispose };
}

export function animateBirdRig(
  rig: BirdRig,
  time: number,
  options: {
    isPerched: boolean;
    flapIntensity: number;
    bankAngle: number;
    waveProgress: number;
    speedRatio: number;
  },
): void {
  const { isPerched, flapIntensity, bankAngle, waveProgress, speedRatio } = options;

  if (isPerched) {
    rig.leftWingPivot.rotation.z = THREE.MathUtils.lerp(rig.leftWingPivot.rotation.z, 1.15, 0.18);
    rig.leftWingPivot.rotation.y = THREE.MathUtils.lerp(rig.leftWingPivot.rotation.y, 0.48, 0.18);
    rig.leftOuterWing.rotation.z = THREE.MathUtils.lerp(rig.leftOuterWing.rotation.z, -1.0, 0.18);

    if (waveProgress > 0) {
      const waveSwing = Math.sin(waveProgress * Math.PI * 5) * 0.48;
      rig.rightWingPivot.rotation.z = 0.72 + waveSwing;
      rig.rightWingPivot.rotation.y = -0.15;
      rig.rightOuterWing.rotation.z = 0.35 + waveSwing * 0.5;
    } else {
      rig.rightWingPivot.rotation.z = THREE.MathUtils.lerp(rig.rightWingPivot.rotation.z, -1.15, 0.18);
      rig.rightWingPivot.rotation.y = THREE.MathUtils.lerp(rig.rightWingPivot.rotation.y, -0.48, 0.18);
      rig.rightOuterWing.rotation.z = THREE.MathUtils.lerp(rig.rightOuterWing.rotation.z, 1.0, 0.18);
    }

    rig.legsGroup.visible = true;
    rig.legsGroup.rotation.x = 0;
    rig.headGroup.rotation.y = Math.sin(time * 1.4) * 0.3;
    rig.headGroup.rotation.x = Math.sin(time * 2.2) * 0.08;
    rig.bodyPivot.position.y = Math.sin(time * 2.1) * 0.02;
    rig.tailGroup.rotation.x = Math.sin(time * 1.8) * 0.08;

    if (rig.scarfTailPivot) {
      rig.scarfTailPivot.rotation.y = Math.sin(time * 3.1) * 0.15;
      rig.scarfTailPivot.rotation.x = -0.25;
    }
    if (rig.capePivot) {
      rig.capePivot.rotation.x = -0.45 + Math.sin(time * 2.5) * 0.06;
    }
  } else {
    const flapSpeed = 6.8 + speedRatio * 3.4;
    const flap = Math.sin(time * flapSpeed);
    const amp = 0.13 + flapIntensity * 0.58;

    rig.leftWingPivot.rotation.y = THREE.MathUtils.lerp(rig.leftWingPivot.rotation.y, 0, 0.2);
    rig.leftWingPivot.rotation.z = flap * amp + (1 - flapIntensity) * 0.09;
    rig.leftOuterWing.rotation.z = Math.sin(time * flapSpeed - 0.55) * amp * 0.55;

    if (waveProgress > 0) {
      const waveSwing = Math.sin(waveProgress * Math.PI * 5) * 0.55;
      rig.rightWingPivot.rotation.z = 0.85 + waveSwing;
      rig.rightWingPivot.rotation.y = -0.1;
      rig.rightOuterWing.rotation.z = 0.3 + waveSwing * 0.45;
    } else {
      rig.rightWingPivot.rotation.y = THREE.MathUtils.lerp(rig.rightWingPivot.rotation.y, 0, 0.2);
      rig.rightWingPivot.rotation.z = -flap * amp - (1 - flapIntensity) * 0.09;
      rig.rightOuterWing.rotation.z = -Math.sin(time * flapSpeed - 0.55) * amp * 0.55;
    }

    rig.legsGroup.visible = true;
    rig.legsGroup.rotation.x = 1.28;
    rig.headGroup.rotation.y = -bankAngle * 0.25;
    rig.headGroup.rotation.x = Math.sin(time * 2) * 0.04;
    rig.bodyPivot.position.y = -flap * 0.06 * flapIntensity;
    rig.tailGroup.rotation.x = Math.sin(time * 2.5) * 0.04 - bankAngle * 0.06;

    if (rig.scarfTailPivot) {
      rig.scarfTailPivot.rotation.x = Math.sin(time * (10 + speedRatio * 5)) * 0.14;
      rig.scarfTailPivot.rotation.y = Math.cos(time * 6) * 0.12;
    }
    if (rig.capePivot) {
      rig.capePivot.rotation.x = Math.sin(time * (9 + speedRatio * 5)) * 0.12;
    }
  }
}
