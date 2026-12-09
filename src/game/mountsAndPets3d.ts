import * as THREE from 'three';
import { MOUNT_DEFS, PET_DEFS, type MountId, type PetId, type WaystoneDef } from './phase5Data';

export interface WaystoneVisual {
  def: WaystoneDef;
  group: THREE.Group;
  pos: THREE.Vector3;
  unlocked: boolean;
  beamMesh: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  haloRing: THREE.Mesh;
  crystal: THREE.Mesh;
  runeMats: THREE.MeshStandardMaterial[];
  attuneFlash: number;
  setUnlocked: (unlocked: boolean, triggerFlash?: boolean) => void;
  update: (dt: number, elapsed: number) => void;
}

export interface MountRig {
  mountId: MountId;
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  legs: THREE.Group[];
  wingL?: THREE.Group;
  wingR?: THREE.Group;
  tail?: THREE.Group;
  seatHeight: number;
  hovers: boolean;
  hoverHeight: number;
  animate: (elapsed: number, speedRatio: number, airborne: boolean) => void;
}

export interface PetRig {
  petId: PetId;
  root: THREE.Group;
  body: THREE.Group;
  wingL?: THREE.Object3D;
  wingR?: THREE.Object3D;
  gear?: THREE.Object3D;
  hoverHeight: number;
  animate: (elapsed: number, isZipping: boolean, dt: number) => void;
}

/**
 * Builds a carved-stone Rune Waystone landmark grounded at bottom-center (y = 0).
 * Starts dim when locked; glows with carved runes, orbiting halo, and pillar-of-light when attuned.
 */
export function buildWaystoneVisual(def: WaystoneDef, groundY: number, initiallyUnlocked: boolean): WaystoneVisual {
  const group = new THREE.Group();
  const pos = new THREE.Vector3(def.x, groundY, def.z);
  group.position.copy(pos);

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x4b5364,
    roughness: 0.88,
    metalness: 0.08,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: 0x2e3545,
    roughness: 0.92,
    metalness: 0.1,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x9aa6bd,
    roughness: 0.45,
    metalness: 0.42,
  });

  // Stepped carved octagonal plinth
  const baseOuter = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.35, 0.34, 8), darkStoneMat);
  baseOuter.position.y = 0.17;
  baseOuter.receiveShadow = true;
  baseOuter.castShadow = true;

  const baseInner = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.62, 0.38, 8), stoneMat);
  baseInner.position.y = 0.52;
  baseInner.receiveShadow = true;
  baseInner.castShadow = true;

  // Main tapered carved monolith obelisk
  const monolith = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.78, 3.65, 6), stoneMat);
  monolith.position.y = 2.48;
  monolith.castShadow = true;
  monolith.receiveShadow = true;

  // Stone shoulder collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.62, 0.24, 6), trimMat);
  collar.position.y = 4.24;
  collar.castShadow = true;

  // Pointed capstone
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.78, 6), darkStoneMat);
  cap.position.y = 4.74;
  cap.castShadow = true;

  // 4 recessed rune bars around monolith + glowing base rune ring
  const runeMats: THREE.MeshStandardMaterial[] = [];
  const makeRuneMat = () => {
    const m = new THREE.MeshStandardMaterial({
      color: 0x5c687c,
      emissive: def.runeColor,
      emissiveIntensity: 0.05,
      roughness: 0.3,
      metalness: 0.25,
    });
    runeMats.push(m);
    return m;
  };

  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const runeMat = makeRuneMat();
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.25, 0.08), runeMat);
    strip.position.set(Math.sin(ang) * 0.62, 2.45, Math.cos(ang) * 0.62);
    strip.rotation.y = ang;
    group.add(strip);

    // Horizontal rune cross-glyph
    const glyph = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.09), runeMat);
    glyph.position.set(Math.sin(ang) * 0.63, 2.95, Math.cos(ang) * 0.63);
    glyph.rotation.y = ang;
    group.add(glyph);
  }

  // Ground rune circle on plinth
  const baseRingMat = makeRuneMat();
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.055, 8, 28), baseRingMat);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.36;

  // Floating levitating crystal above cap
  const crystalMat = makeRuneMat();
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), crystalMat);
  crystal.position.y = 5.45;
  crystal.scale.set(0.75, 1.35, 0.75);

  // Orbiting rune halo ring
  const haloMat = makeRuneMat();
  const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.045, 8, 24), haloMat);
  haloRing.position.y = 3.85;
  haloRing.rotation.x = Math.PI * 0.42;

  // Vertical Pillar of Light (visible when attuned)
  const beamMat = new THREE.MeshBasicMaterial({
    color: def.runeColor,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 1.35, 18, 14, 1, true), beamMat);
  beamMesh.position.y = 9.4;
  beamMesh.visible = false;

  group.add(baseOuter, baseInner, monolith, collar, cap, baseRing, crystal, haloRing, beamMesh);

  const visual: WaystoneVisual = {
    def,
    group,
    pos,
    unlocked: initiallyUnlocked,
    beamMesh,
    beamMat,
    haloRing,
    crystal,
    runeMats,
    attuneFlash: 0,
    setUnlocked(unlocked: boolean, triggerFlash = false) {
      this.unlocked = unlocked;
      if (unlocked && triggerFlash) {
        this.attuneFlash = 1.6;
      }
      this.beamMesh.visible = unlocked;
      for (const m of this.runeMats) {
        m.color.setHex(unlocked ? def.runeColor : 0x5c687c);
        m.emissiveIntensity = unlocked ? 1.55 : 0.05;
      }
      this.beamMat.opacity = unlocked ? 0.2 : 0;
    },
    update(dt: number, elapsed: number) {
      if (this.attuneFlash > 0) {
        this.attuneFlash = Math.max(0, this.attuneFlash - dt);
      }
      if (this.unlocked) {
        const pulse = 0.85 + Math.sin(elapsed * 2.6 + def.x * 0.1) * 0.25 + this.attuneFlash * 1.4;
        this.crystal.position.y = 5.45 + Math.sin(elapsed * 2.2) * 0.22;
        this.crystal.rotation.y += dt * (1.2 + this.attuneFlash * 3.0);
        this.haloRing.rotation.z += dt * (0.9 + this.attuneFlash * 2.5);
        this.haloRing.rotation.x = Math.PI * 0.42 + Math.sin(elapsed * 1.5) * 0.12;
        this.beamMesh.visible = true;
        this.beamMat.opacity = Math.min(0.65, 0.14 + Math.sin(elapsed * 2.8) * 0.04 + this.attuneFlash * 0.28);
        const beamScale = 1 + this.attuneFlash * 0.55;
        this.beamMesh.scale.set(beamScale, 1, beamScale);
        for (const m of this.runeMats) {
          m.emissiveIntensity = 1.45 * pulse;
        }
      } else {
        this.crystal.position.y = 5.22;
        this.crystal.rotation.y += dt * 0.25;
        this.beamMesh.visible = false;
      }
    },
  };

  visual.setUnlocked(initiallyUnlocked, false);
  return visual;
}

/**
 * Helper to create a 2-segment articulated leg pivoting cleanly from the hip/shoulder.
 */
function createLeg(
  upperColor: number,
  hoofColor: number,
  radius: number,
  length: number,
  roughness = 0.72,
): THREE.Group {
  const g = new THREE.Group();
  const legMat = new THREE.MeshStandardMaterial({ color: upperColor, roughness, metalness: 0.08 });
  const hoofMat = new THREE.MeshStandardMaterial({ color: hoofColor, roughness: 0.45, metalness: 0.2 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.82, length * 0.84, 8), legMat);
  shaft.position.y = -length * 0.42;
  shaft.castShadow = true;
  const hoof = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.9, radius * 1.05, length * 0.2, 8), hoofMat);
  hoof.position.y = -length * 0.9;
  g.add(shaft, hoof);
  return g;
}

/**
 * Builds one of the 4 distinct stylized-realistic 3D Mounts.
 * Pivoted at bottom-center (y = 0). Set `lightweight = true` for distant co-op players.
 */
export function buildMountRig(mountId: MountId, lightweight = false): MountRig {
  const def = MOUNT_DEFS[mountId];
  const root = new THREE.Group();
  const body = new THREE.Group();
  const head = new THREE.Group();
  const legs: THREE.Group[] = [];
  let wingL: THREE.Group | undefined;
  let wingR: THREE.Group | undefined;
  let tail: THREE.Group | undefined;

  const coatMat = new THREE.MeshStandardMaterial({
    color: def.primaryColor,
    roughness: mountId === 'fairy_stag' ? 0.36 : mountId === 'ember_drake' ? 0.44 : 0.76,
    metalness: mountId === 'ember_drake' ? 0.24 : 0.06,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: def.accentColor,
    emissive: mountId === 'fairy_stag' || mountId === 'ember_drake' ? def.accentColor : 0x000000,
    emissiveIntensity: mountId === 'fairy_stag' ? 1.55 : mountId === 'ember_drake' ? 1.1 : 0,
    roughness: 0.32,
    metalness: mountId === 'warhorse' ? 0.65 : 0.22,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: mountId === 'fairy_stag' ? 0x1a4f5e : 0x3b2618,
    roughness: 0.68,
    metalness: 0.14,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: mountId === 'ember_drake' || mountId === 'steppe_wolf' ? 0xffcc44 : 0x12151f,
    emissive: mountId === 'ember_drake' ? 0xff8800 : mountId === 'fairy_stag' ? 0x5cf0e3 : 0x000000,
    emissiveIntensity: mountId === 'ember_drake' || mountId === 'fairy_stag' ? 1.4 : 0,
    roughness: 0.15,
  });

  if (mountId === 'warhorse') {
    body.position.y = 0.96;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.62, 1.58), coatMat);
    torso.castShadow = !lightweight;
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), coatMat);
    chest.position.set(0, 0.04, 0.66);
    chest.scale.set(0.95, 0.92, 0.85);
    const rump = new THREE.Mesh(new THREE.SphereGeometry(0.41, 10, 8), coatMat);
    rump.position.set(0, 0.04, -0.66);
    rump.scale.set(0.95, 0.9, 0.88);

    // Saddle & gold trim
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.16, 0.68), leatherMat);
    saddle.position.set(0, 0.33, -0.02);
    const saddleTrim = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.06, 0.72), accentMat);
    saddleTrim.position.set(0, 0.26, -0.02);
    body.add(torso, chest, rump, saddle, saddleTrim);

    // Neck & head
    head.position.set(0, 0.36, 0.78);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.68, 0.38), coatMat);
    neck.position.set(0, 0.22, 0.1);
    neck.rotation.x = 0.42;
    const maneMat = new THREE.MeshStandardMaterial({ color: 0x2b190f, roughness: 0.9 });
    const mane = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.18), maneMat);
    mane.position.set(0, 0.26, -0.04);
    mane.rotation.x = 0.42;
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.56), coatMat);
    skull.position.set(0, 0.54, 0.32);
    skull.rotation.x = 0.28;
    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 5), coatMat);
    earL.position.set(-0.1, 0.74, 0.18);
    const earR = earL.clone();
    earR.position.x = 0.1;
    const bridle = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.08, 0.12), accentMat);
    bridle.position.set(0, 0.46, 0.52);
    head.add(neck, mane, skull, earL, earR, bridle);
    body.add(head);

    // Flowing tail
    tail = new THREE.Group();
    tail.position.set(0, 0.16, -0.92);
    const tailMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.76, 6), maneMat);
    tailMesh.position.set(0, -0.34, -0.14);
    tailMesh.rotation.x = 0.36;
    tail.add(tailMesh);
    body.add(tail);

    const legOffsets: [number, number][] = [
      [-0.25, 0.58],
      [0.25, 0.58],
      [-0.25, -0.58],
      [0.25, -0.58],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = createLeg(def.primaryColor, 0x1d1612, 0.095, 0.92, 0.76);
      leg.position.set(lx, -0.1, lz);
      body.add(leg);
      legs.push(leg);
    }
  } else if (mountId === 'fairy_stag') {
    body.position.y = 1.06;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 1.02, 6, 10), coatMat);
    torso.rotation.x = Math.PI / 2;
    torso.castShadow = !lightweight;

    // Luminous fairy saddlecloth & chest crystal
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.64), leatherMat);
    cloth.position.set(0, 0.3, -0.02);
    const sigil = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), accentMat);
    sigil.position.set(0, 0.08, 0.78);
    body.add(torso, cloth, sigil);

    // Graceful neck + glowing branching antlers
    head.position.set(0, 0.34, 0.72);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 0.78, 8), coatMat);
    neck.position.set(0, 0.28, 0.08);
    neck.rotation.x = 0.32;
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.48), coatMat);
    skull.position.set(0, 0.68, 0.28);
    skull.rotation.x = 0.18;
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), eyeMat);
    eyeL.position.set(-0.12, 0.72, 0.34);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.12;

    // Glowing bioluminescent antlers
    for (const side of [-1, 1]) {
      const mainBranch = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.72, 6), accentMat);
      mainBranch.position.set(side * 0.18, 1.02, 0.12);
      mainBranch.rotation.z = -side * 0.48;
      mainBranch.rotation.x = -0.22;
      const tine1 = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.36, 5), accentMat);
      tine1.position.set(side * 0.34, 1.18, 0.18);
      tine1.rotation.z = -side * 0.18;
      tine1.rotation.x = 0.38;
      const tine2 = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.3, 5), accentMat);
      tine2.position.set(side * 0.26, 1.24, 0.0);
      tine2.rotation.z = -side * 0.72;
      head.add(mainBranch, tine1, tine2);
    }
    head.add(neck, skull, eyeL, eyeR);
    body.add(head);

    tail = new THREE.Group();
    tail.position.set(0, 0.14, -0.82);
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 6), accentMat);
    tuft.rotation.x = -0.7;
    tail.add(tuft);
    body.add(tail);

    const legOffsets: [number, number][] = [
      [-0.22, 0.56],
      [0.22, 0.56],
      [-0.22, -0.56],
      [0.22, -0.56],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = createLeg(0xdbf6ff, 0x38d9cf, 0.072, 1.02, 0.38);
      leg.position.set(lx, -0.06, lz);
      body.add(leg);
      legs.push(leg);
    }
  } else if (mountId === 'steppe_wolf') {
    body.position.y = 0.84;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.54, 1.56), coatMat);
    torso.castShadow = !lightweight;
    const ruffMat = new THREE.MeshStandardMaterial({ color: 0xd9a857, roughness: 0.88 });
    const ruff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), ruffMat);
    ruff.position.set(0, 0.08, 0.62);
    ruff.scale.set(1.02, 0.92, 0.86);
    const harness = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.16, 0.58), leatherMat);
    harness.position.set(0, 0.27, -0.06);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.07, 0.14), accentMat);
    buckle.position.set(0, 0.24, 0.2);
    body.add(torso, ruff, harness, buckle);

    head.position.set(0, 0.2, 0.86);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.44), coatMat);
    skull.position.set(0, 0.12, 0.12);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.34), coatMat);
    snout.position.set(0, 0.04, 0.42);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.08), leatherMat);
    nose.position.set(0, 0.08, 0.6);
    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 4), coatMat);
    earL.position.set(-0.15, 0.38, 0.04);
    const earR = earL.clone();
    earR.position.x = 0.15;
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.04), eyeMat);
    eyeL.position.set(-0.14, 0.18, 0.35);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.14;
    head.add(skull, snout, nose, earL, earR, eyeL, eyeR);
    body.add(head);

    tail = new THREE.Group();
    tail.position.set(0, 0.08, -0.82);
    const bushyTail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.88, 6), ruffMat);
    bushyTail.position.set(0, -0.14, -0.34);
    bushyTail.rotation.x = -1.1;
    tail.add(bushyTail);
    body.add(tail);

    const legOffsets: [number, number][] = [
      [-0.27, 0.56],
      [0.27, 0.56],
      [-0.27, -0.56],
      [0.27, -0.56],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = createLeg(0x5d6370, 0x262830, 0.095, 0.8, 0.82);
      leg.position.set(lx, -0.06, lz);
      body.add(leg);
      legs.push(leg);
    }
  } else {
    // Ember Mini-Drake (hovering winged mount!)
    body.position.y = 1.24;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 1.05, 6, 10), coatMat);
    torso.rotation.x = Math.PI / 2;
    torso.castShadow = !lightweight;
    const belly = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 1.15), accentMat);
    belly.position.set(0, -0.24, 0);
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.14, 0.56), leatherMat);
    saddle.position.set(0, 0.36, -0.04);
    body.add(torso, belly, saddle);

    // Dorsal ember spines
    for (let i = 0; i < 4; i++) {
      const spine = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.22, 4), accentMat);
      spine.position.set(0, 0.42, 0.45 - i * 0.34);
      spine.rotation.x = -0.3;
      body.add(spine);
    }

    // Horned drake head
    head.position.set(0, 0.28, 0.74);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.54, 7), coatMat);
    neck.position.set(0, 0.16, 0.1);
    neck.rotation.x = 0.55;
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.54), coatMat);
    skull.position.set(0, 0.38, 0.38);
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.36, 5), accentMat);
    hornL.position.set(-0.14, 0.56, 0.14);
    hornL.rotation.x = -0.75;
    hornL.rotation.z = 0.24;
    const hornR = hornL.clone();
    hornR.position.x = 0.14;
    hornR.rotation.z = -0.24;
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
    eyeL.position.set(-0.17, 0.42, 0.48);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.17;
    head.add(neck, skull, hornL, hornR, eyeL, eyeR);
    body.add(head);

    // Twin articulated beating wings
    const wingMembraneMat = new THREE.MeshStandardMaterial({
      color: 0xff6229,
      emissive: 0xd93818,
      emissiveIntensity: 0.75,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });
    const buildWing = (side: number) => {
      const wg = new THREE.Group();
      wg.position.set(side * 0.32, 0.24, 0.14);
      const spar = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 0.1), coatMat);
      spar.position.set(side * 0.68, 0.08, 0);
      const membrane = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.04, 0.78), wingMembraneMat);
      membrane.position.set(side * 0.66, 0.04, -0.34);
      wg.add(spar, membrane);
      return wg;
    };
    wingL = buildWing(-1);
    wingR = buildWing(1);
    body.add(wingL, wingR);

    // Sweeping tail with ember tip
    tail = new THREE.Group();
    tail.position.set(0, 0.04, -0.82);
    const tailSeg = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.18, 6), coatMat);
    tailSeg.position.set(0, -0.06, -0.55);
    tailSeg.rotation.x = -Math.PI * 0.48;
    const tailFlame = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), accentMat);
    tailFlame.position.set(0, -0.02, -1.16);
    tail.add(tailSeg, tailFlame);
    body.add(tail);

    // Tucked claw legs
    for (const [lx, lz] of [[-0.24, 0.4], [0.24, 0.4], [-0.24, -0.42], [0.24, -0.42]] as [number, number][]) {
      const leg = createLeg(0x7c1f1a, 0xffaa33, 0.07, 0.56, 0.5);
      leg.position.set(lx, -0.18, lz);
      body.add(leg);
      legs.push(leg);
    }
  }

  // Contact grounding shadow disc beneath mount
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc, body);

  const baseBodyY = body.position.y;

  return {
    mountId,
    root,
    body,
    head,
    legs,
    wingL,
    wingR,
    tail,
    seatHeight: def.seatHeight,
    hovers: def.hovers,
    hoverHeight: def.hoverHeight,
    animate(elapsed: number, speedRatio: number, airborne: boolean) {
      const moving = speedRatio > 0.06;
      const freq = mountId === 'steppe_wolf' ? 12.5 : mountId === 'ember_drake' ? 7.5 : 9.8;

      if (def.hovers && wingL && wingR) {
        const flapFreq = moving || airborne ? 8.8 : 4.2;
        const flapAmp = moving || airborne ? 0.65 : 0.35;
        const flap = Math.sin(elapsed * flapFreq) * flapAmp;
        wingL.rotation.z = flap + 0.16;
        wingR.rotation.z = -flap - 0.16;
        body.position.y = baseBodyY + Math.sin(elapsed * flapFreq - 0.8) * 0.14;
        body.rotation.x = moving ? 0.12 : 0.02;
        if (tail) tail.rotation.y = Math.sin(elapsed * 4.5) * 0.25;
        for (const leg of legs) {
          leg.rotation.x = moving ? 0.45 : 0.2;
        }
      } else {
        const stride = moving ? Math.min(1, speedRatio) * 0.72 : 0;
        const bob = moving ? Math.abs(Math.sin(elapsed * freq)) * 0.12 * Math.min(1, speedRatio) : Math.sin(elapsed * 2.4) * 0.025;
        body.position.y = baseBodyY + bob;
        body.rotation.x = airborne ? -0.18 : moving ? Math.sin(elapsed * freq) * 0.06 : 0;
        head.rotation.x = moving ? Math.sin(elapsed * freq - 0.6) * 0.09 : Math.sin(elapsed * 1.8) * 0.04;
        if (tail) {
          tail.rotation.y = Math.sin(elapsed * (moving ? 9 : 2.8)) * (moving ? 0.32 : 0.14);
        }
        if (legs.length === 4) {
          const ph = elapsed * freq;
          // Diagonal gallop gait (FL/BR paired vs FR/BL paired)
          legs[0].rotation.x = airborne ? -0.55 : Math.sin(ph) * stride;
          legs[1].rotation.x = airborne ? -0.45 : Math.sin(ph + 0.75) * stride;
          legs[2].rotation.x = airborne ? 0.5 : Math.sin(ph + Math.PI) * stride;
          legs[3].rotation.x = airborne ? 0.45 : Math.sin(ph + Math.PI + 0.75) * stride;
        }
      }
    },
  };
}

/**
 * Builds one of the 4 adorable 3D Isekai Loot Pets.
 * Pivoted at bottom-center (y = 0). Lightweight enough for 10 simultaneous Co-op players.
 */
export function buildPetRig(petId: PetId, lightweight = false): PetRig {
  const def = PET_DEFS[petId];
  const root = new THREE.Group();
  const body = new THREE.Group();
  let wingL: THREE.Object3D | undefined;
  let wingR: THREE.Object3D | undefined;
  let gear: THREE.Object3D | undefined;

  if (petId === 'blue_slime') {
    const outerMat = new THREE.MeshPhysicalMaterial({
      color: 0x3cb4ff,
      emissive: 0x165e9c,
      emissiveIntensity: 0.4,
      roughness: 0.12,
      metalness: 0.05,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.88,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xb8f0ff,
      emissive: 0x52ccff,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x101828 });
    const cheekMat = new THREE.MeshBasicMaterial({ color: 0xff8cb8 });

    const blob = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), outerMat);
    blob.scale.set(1.08, 0.84, 1.05);
    blob.position.y = 0.3;
    blob.castShadow = !lightweight;

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), coreMat);
    core.position.y = 0.28;

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), eyeMat);
    eyeL.position.set(-0.12, 0.34, 0.33);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.12;
    const cheekL = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), cheekMat);
    cheekL.position.set(-0.2, 0.27, 0.31);
    const cheekR = cheekL.clone();
    cheekR.position.x = 0.2;
    body.add(blob, core, eyeL, eyeR, cheekL, cheekR);
  } else if (petId === 'fairy_lantern') {
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a84e, roughness: 0.26, metalness: 0.78 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xfff2b2,
      emissive: 0xffd566,
      emissiveIntensity: 1.9,
      roughness: 0.15,
    });
    const wingMat = new THREE.MeshBasicMaterial({
      color: 0x8ef7ee,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 1), glowMat);
    core.position.y = 0.34;
    const capTop = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 6), brassMat);
    capTop.position.y = 0.6;
    const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.1, 6), brassMat);
    capBot.position.y = 0.12;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.024, 6, 16), brassMat);
    halo.position.y = 0.34;
    halo.rotation.x = Math.PI / 2;

    const wl = new THREE.Group();
    wl.position.set(-0.18, 0.38, -0.06);
    const wlBlade = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.24), wingMat);
    wlBlade.position.set(-0.18, 0.04, 0);
    wl.add(wlBlade);
    const wr = new THREE.Group();
    wr.position.set(0.18, 0.38, -0.06);
    const wrBlade = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.24), wingMat);
    wrBlade.position.set(0.18, 0.04, 0);
    wr.add(wrBlade);
    wingL = wl;
    wingR = wr;
    body.add(core, capTop, capBot, halo, wl, wr);
  } else if (petId === 'clockwork_golem') {
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xc28344, roughness: 0.32, metalness: 0.72 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x4b5566, roughness: 0.45, metalness: 0.62 });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0xffe082,
      emissive: 0xffb32b,
      emissiveIntensity: 1.65,
      roughness: 0.15,
    });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.38), copperMat);
    torso.position.y = 0.42;
    torso.castShadow = !lightweight;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.3), ironMat);
    head.position.y = 0.74;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.06), visorMat);
    visor.position.set(0, 0.74, 0.15);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.32, 0.14), ironMat);
    armL.position.set(-0.31, 0.4, 0);
    const armR = armL.clone();
    armR.position.x = 0.31;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.16), ironMat);
    legL.position.set(-0.13, 0.11, 0);
    const legR = legL.clone();
    legR.position.x = 0.13;

    // Rotating dorsal brass gear
    const gearMesh = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 6, 8), visorMat);
    gearMesh.position.set(0, 0.46, -0.22);
    gear = gearMesh;
    body.add(torso, head, visor, armL, armR, legL, legR, gearMesh);
  } else {
    // Baby Ember-Wyrm
    const scaleMat = new THREE.MeshStandardMaterial({ color: 0xe34529, roughness: 0.4, metalness: 0.22 });
    const bellyMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xff8c2b,
      emissiveIntensity: 1.25,
      roughness: 0.3,
    });
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0xff7034,
      emissive: 0xd93818,
      emissiveIntensity: 0.7,
      side: THREE.DoubleSide,
    });

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), scaleMat);
    torso.scale.set(0.95, 0.9, 1.35);
    torso.position.y = 0.32;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.3), scaleMat);
    head.position.set(0, 0.44, 0.28);
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 4), bellyMat);
    hornL.position.set(-0.08, 0.58, 0.2);
    hornL.rotation.x = -0.5;
    const hornR = hornL.clone();
    hornR.position.x = 0.08;
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.48, 5), scaleMat);
    tail.position.set(0, 0.26, -0.44);
    tail.rotation.x = -Math.PI * 0.48;
    const flameTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), bellyMat);
    flameTip.position.set(0, 0.28, -0.68);

    const wl = new THREE.Group();
    wl.position.set(-0.2, 0.38, 0);
    const wlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.28), wingMat);
    wlMesh.position.set(-0.2, 0, -0.04);
    wl.add(wlMesh);
    const wr = new THREE.Group();
    wr.position.set(0.2, 0.38, 0);
    const wrMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.28), wingMat);
    wrMesh.position.set(0.2, 0, -0.04);
    wr.add(wrMesh);
    wingL = wl;
    wingR = wr;
    body.add(torso, head, hornL, hornR, tail, flameTip, wl, wr);
  }

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.36, 12),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc, body);

  return {
    petId,
    root,
    body,
    wingL,
    wingR,
    gear,
    hoverHeight: def.hoverHeight,
    animate(elapsed: number, isZipping: boolean, dt: number) {
      if (petId === 'blue_slime') {
        const bounceFreq = isZipping ? 12.5 : 5.4;
        const hop = Math.abs(Math.sin(elapsed * bounceFreq));
        body.position.y = hop * (isZipping ? 0.56 : 0.34);
        const squash = 1 + (0.5 - hop) * 0.28;
        const stretch = 1 + (hop - 0.5) * 0.32;
        body.scale.set(squash, stretch, squash);
      } else if (petId === 'fairy_lantern' || petId === 'ember_wyrm') {
        const flapFreq = isZipping ? 18 : 11;
        body.position.y = def.hoverHeight + Math.sin(elapsed * 3.8) * 0.14;
        if (wingL && wingR) {
          const fl = Math.sin(elapsed * flapFreq) * 0.55;
          wingL.rotation.z = fl;
          wingR.rotation.z = -fl;
        }
      } else if (petId === 'clockwork_golem') {
        const waddleFreq = isZipping ? 13 : 6.2;
        body.position.y = Math.abs(Math.sin(elapsed * waddleFreq)) * 0.1;
        body.rotation.z = Math.sin(elapsed * waddleFreq) * 0.09;
        if (gear) gear.rotation.z += dt * (isZipping ? 8 : 3.2);
      }
    },
  };
}
