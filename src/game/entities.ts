import * as THREE from 'three';
import { computeScaledBossMaxHp } from './coopRules';
import {
  BOSS_DEFS,
  clamp,
  getTerrainHeight,
  ITEM_DB,
  lerp,
  lerpAngle,
  RARITY_COLOR,
  smoothstep,
  WING_BOSS_IDS,
} from './worldData';
import {
  ATTACK_SPECS,
  computeAttackDamage,
  isEnemyInSweptArc,
  PARRY_STAGGER_DURATION,
  TANK_ATTACK_SPECS,
  TANK_SLAM_RADIUS,
  TANK_SLAM_STUN_DURATION,
  WIZARD_PARRY_KNOCKBACK_RADIUS,
  type ActiveSweepSegment,
  type AttackSpec,
  type TargetCandidate,
} from './combatRules';
import type { PlayerClassId } from './classes';
import type { ProceduralTextureBank } from './textures';
import type { BossId, EnemyNetSnapshot, ItemDef, RemoteProjectileEvent } from './types';
import type { AudioManager } from './audio';
import type { QuestManager } from './questManager';
import type { NetworkManager } from './network';

const _projVec = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();

let _contactShadowTex: THREE.CanvasTexture | null = null;

function getContactShadowTexture(): THREE.CanvasTexture {
  if (_contactShadowTex) return _contactShadowTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(6, 9, 16, 0.56)');
  grad.addColorStop(0.55, 'rgba(6, 9, 16, 0.24)');
  grad.addColorStop(1, 'rgba(6, 9, 16, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  _contactShadowTex = new THREE.CanvasTexture(canvas);
  return _contactShadowTex;
}

export function createContactShadow(radius = 0.65): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.1, radius * 2.1), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.025;
  return mesh;
}

// =========================================================================
// ZERO-GC POOLED PARTICLE SYSTEM (InstancedMesh Ring Buffer)
// =========================================================================
interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
}

export class ParticlePool {
  private readonly capacity = 220;
  private slots: ParticleSlot[] = [];
  private cursor = 0;
  readonly mesh: THREE.InstancedMesh;

  constructor(parent: THREE.Object3D) {
    const geo = new THREE.OctahedronGeometry(0.14, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.capacity);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < this.capacity; i++) {
      this.slots.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 0,
        gravity: 9.8,
      });
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.mesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    parent.add(this.mesh);
  }

  burst(
    x: number,
    y: number,
    z: number,
    count: number,
    hexColor: number,
    speed = 4.2,
    size = 1.0,
    gravity = 8.5,
  ): void {
    _color.setHex(hexColor);
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      const s = this.slots[idx];
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      s.active = true;
      s.x = x + (Math.random() - 0.5) * 0.35;
      s.y = y + (Math.random() - 0.5) * 0.35;
      s.z = z + (Math.random() - 0.5) * 0.35;
      s.vx = Math.cos(ang) * spd;
      s.vy = speed * (0.45 + Math.random() * 0.8);
      s.vz = Math.sin(ang) * spd;
      s.maxLife = 0.32 + Math.random() * 0.35;
      s.life = s.maxLife;
      s.size = size * (0.7 + Math.random() * 0.6);
      s.gravity = gravity;
      this.mesh.setColorAt(idx, _color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  burstDirectional(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count: number,
    hexColor: number,
    speed = 6.2,
    size = 0.95,
  ): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    _color.setHex(hexColor);
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      const s = this.slots[idx];
      const spread = (Math.random() - 0.5) * 1.15;
      const cos = Math.cos(spread);
      const sin = Math.sin(spread);
      const vxDir = nx * cos - nz * sin;
      const vzDir = nx * sin + nz * cos;
      const spd = speed * (0.55 + Math.random() * 0.8);
      s.active = true;
      s.x = x + (Math.random() - 0.5) * 0.25;
      s.y = y + (Math.random() - 0.5) * 0.25;
      s.z = z + (Math.random() - 0.5) * 0.25;
      s.vx = vxDir * spd;
      s.vy = speed * (0.2 + Math.random() * 0.65);
      s.vz = vzDir * spd;
      s.maxLife = 0.24 + Math.random() * 0.26;
      s.life = s.maxLife;
      s.size = size * (0.55 + Math.random() * 0.55);
      s.gravity = 11.5;
      this.mesh.setColorAt(idx, _color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    let anyActive = false;
    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      anyActive = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      s.vy -= s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const ratio = clamp(s.life / s.maxLife, 0, 1);
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.rotation.set(s.life * 6, s.life * 4, 0);
      _dummy.scale.setScalar(Math.max(0.01, s.size * ratio));
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    if (anyActive) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// =========================================================================
// PLAYER CHARACTER (PBR BRUSHED STEEL WEAPONS, 3-HIT COMBO, HEAVY & DODGE)
// =========================================================================
export class PlayerCharacter {
  readonly root = new THREE.Group();
  readonly bodyGroup = new THREE.Group();
  readonly headGroup = new THREE.Group();
  readonly leftArmPivot = new THREE.Group();
  readonly rightArmPivot = new THREE.Group();
  readonly leftLegPivot = new THREE.Group();
  readonly rightLegPivot = new THREE.Group();
  readonly swordGroup = new THREE.Group();
  readonly swordsmanCapeGroup = new THREE.Group();
  readonly archerBowGroup = new THREE.Group();
  readonly archerQuiverGroup = new THREE.Group();
  readonly wizardStaffGroup = new THREE.Group();
  readonly wizardHoodGroup = new THREE.Group();
  readonly wizardOrbMat: THREE.MeshStandardMaterial;
  readonly wizardOrbRing: THREE.Mesh;
  readonly arcaneWardMat: THREE.MeshStandardMaterial;
  readonly arcaneWardMesh: THREE.Mesh;
  readonly tankHammerGroup = new THREE.Group();
  readonly tankShieldGroup = new THREE.Group();
  readonly tankPlateGroup = new THREE.Group();
  readonly torsoMat: THREE.MeshStandardMaterial;
  readonly shoulderMat: THREE.MeshStandardMaterial;
  readonly bladeMat: THREE.MeshStandardMaterial;
  readonly runeStripMat: THREE.MeshStandardMaterial;
  readonly attackArcMat: THREE.MeshBasicMaterial;
  readonly attackArc: THREE.Mesh;
  readonly heavyWaveMat: THREE.MeshBasicMaterial;
  readonly heavyWave: THREE.Mesh;
  readonly dodgeRingMat: THREE.MeshBasicMaterial;
  readonly dodgeRing: THREE.Mesh;
  readonly guardArcMat: THREE.MeshBasicMaterial;
  readonly guardArc: THREE.Mesh;
  readonly levelAuraMat: THREE.MeshBasicMaterial;
  readonly levelAura: THREE.Mesh;
  private readonly bladeBaseMarker = new THREE.Object3D();
  private readonly bladeTipMarker = new THREE.Object3D();
  private readonly trailSegments = 10;
  private readonly trailHistory: Array<{ base: THREE.Vector3; tip: THREE.Vector3 }> = [];
  private readonly trailPositions: Float32Array;
  private readonly trailGeo: THREE.BufferGeometry;
  private readonly trailMat: THREE.ShaderMaterial;
  private readonly trailMesh: THREE.Mesh;
  private wasRibbonActive = false;
  private ribbonSamples = 0;

  activeClass: PlayerClassId = 'swordsman';
  private weaponsVisible = false;
  animTime = 0;
  gaitPhase = 0;
  attackTimer = 0;
  attackDuration = 0.3;
  activeAttackKind: AttackSpec['kind'] = 'light1';
  comboStep = 1;
  dodgeVisualTimer = 0;
  dodgeVisualDuration = 0.34;
  empoweredGlow = false;
  isBlocking = false;
  isAiming = false;
  parryWindowActive = false;
  blockFlashTimer = 0;
  chargeProgress = 0;
  poseOverride: 'sleep' | 'wakeup' | null = null;
  wakeupProgress = 0;
  levelAuraTimer = 0;
  squashX = 1;
  squashY = 1;
  private baseWeaponGlow = 0x000000;
  private baseArcColor = 0xc8f0ff;

  constructor(textures?: ProceduralTextureBank) {
    this.root.add(this.bodyGroup);
    this.root.add(createContactShadow(0.64));

    const skin = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.72 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x241f27, roughness: 0.82 });
    this.torsoMat = new THREE.MeshStandardMaterial({
      color: 0x3b6fa8,
      roughness: 0.62,
      metalness: 0.16,
      bumpMap: textures?.brushedSteel.bumpMap,
      bumpScale: 0.03,
    });
    this.shoulderMat = new THREE.MeshStandardMaterial({
      color: 0x2a4f7d,
      roughness: 0.42,
      metalness: 0.42,
      map: textures?.brushedSteel.map,
      bumpMap: textures?.brushedSteel.bumpMap,
      bumpScale: 0.03,
    });
    const belt = new THREE.MeshStandardMaterial({ color: 0x4b311e, roughness: 0.84 });
    const buckle = new THREE.MeshStandardMaterial({ color: 0xe6bc60, roughness: 0.22, metalness: 0.92 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x272d3b, roughness: 0.84 });
    const shoe = new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.75 });

    // Torso, pauldrons, cloak accent, leather belt & brass buckle
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.74, 0.34), this.torsoMat);
    torso.position.y = 1.12;
    torso.castShadow = true;
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.39), this.shoulderMat);
    hood.position.set(0, 1.46, -0.04);
    const pauldronL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.32), this.shoulderMat);
    pauldronL.position.set(0.37, 1.43, 0);
    pauldronL.castShadow = true;
    const pauldronR = pauldronL.clone();
    pauldronR.position.x = -0.37;
    const beltMesh = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.11, 0.37), belt);
    beltMesh.position.y = 0.82;
    const buckleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.06), buckle);
    buckleMesh.position.set(0, 0.82, 0.19);
    this.bodyGroup.add(torso, hood, pauldronL, pauldronR, beltMesh, buckleMesh);

    this.headGroup.position.set(0, 1.54, 0);
    this.bodyGroup.add(this.headGroup);
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), skin);
    hd.position.y = 0.2;
    hd.castShadow = true;
    const hr = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.17, 0.44), hair);
    hr.position.set(0, 0.38, -0.01);
    const eM = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.25 });
    const eL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.065, 0.03), eM);
    eL.position.set(0.09, 0.21, 0.2);
    const eR = eL.clone();
    eR.position.x = -0.09;
    this.headGroup.add(hd, hr, eL, eR);

    this.leftArmPivot.position.set(0.38, 1.4, 0);
    this.bodyGroup.add(this.leftArmPivot);
    const slv = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.48, 0.18), this.torsoMat);
    slv.position.y = -0.22;
    slv.castShadow = true;
    const hnd = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.15), skin);
    hnd.position.y = -0.52;
    this.leftArmPivot.add(slv, hnd);

    this.rightArmPivot.position.set(-0.38, 1.4, 0);
    this.bodyGroup.add(this.rightArmPivot);
    this.rightArmPivot.add(slv.clone(), hnd.clone());

    // Detailed Brushed Steel Sword with Leather Grip, Pommel, Crossguard & Etched Rune Core
    this.swordGroup.position.set(0, -0.54, 0.12);
    this.swordGroup.rotation.x = Math.PI * 0.45;
    this.swordGroup.visible = false;
    const hilt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.033, 0.036, 0.3, 8),
      new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.86, metalness: 0.05 }),
    );
    const pommel = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.055, 0),
      buckle,
    );
    pommel.position.y = -0.17;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.072, 0.1), buckle);
    guard.position.y = 0.15;
    this.bladeMat = new THREE.MeshStandardMaterial({
      color: 0xe2eaf5,
      map: textures?.brushedSteel.map,
      bumpMap: textures?.brushedSteel.bumpMap,
      bumpScale: 0.04,
      roughnessMap: textures?.brushedSteel.roughnessMap,
      emissive: 0x000000,
      emissiveIntensity: 0.45,
      metalness: 0.9,
      roughness: 0.22,
    });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.2, 0.036), this.bladeMat);
    blade.position.y = 0.78;
    blade.castShadow = true;
    this.runeStripMat = new THREE.MeshStandardMaterial({
      color: 0x8be4ff,
      emissive: 0x38c2ff,
      emissiveIntensity: 0.0,
      roughness: 0.2,
    });
    const runeStrip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.96, 0.042), this.runeStripMat);
    runeStrip.position.y = 0.74;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.25, 4), this.bladeMat);
    tip.rotation.y = Math.PI / 4;
    tip.position.y = 1.5;
    this.bladeBaseMarker.position.set(0, 0.48, 0);
    this.bladeTipMarker.position.set(0, 1.62, 0);
    this.swordGroup.add(hilt, pommel, guard, blade, runeStrip, tip, this.bladeBaseMarker, this.bladeTipMarker);
    this.rightArmPivot.add(this.swordGroup);

    // 1. SWORDSMAN: Heraldic Knight Cape Accent
    const capeMat = new THREE.MeshStandardMaterial({
      color: 0x264673,
      roughness: 0.8,
      side: THREE.DoubleSide,
    });
    const capeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.86, 0.05), capeMat);
    capeMesh.position.set(0, 1.06, -0.22);
    capeMesh.rotation.x = 0.14;
    capeMesh.castShadow = true;
    const capeTrim = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.06), buckle);
    capeTrim.position.set(0, 1.44, -0.2);
    this.swordsmanCapeGroup.add(capeMesh, capeTrim);
    this.swordsmanCapeGroup.visible = false;
    this.bodyGroup.add(this.swordsmanCapeGroup);

    // 2. ARCHER: Curved Recurve Bow (left hand) + Leather Quiver with Fletched Arrows (back)
    const bowWood = new THREE.MeshStandardMaterial({
      color: 0x7d512e,
      map: textures?.timberWood.map,
      roughness: 0.72,
    });
    const stringMat = new THREE.MeshBasicMaterial({ color: 0xe8e2d0 });
    const fletchMat = new THREE.MeshStandardMaterial({ color: 0x52e09b, roughness: 0.65 });
    const bowGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.28, 7), belt);
    const upperLimb = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.56, 0.068), bowWood);
    upperLimb.position.set(0, 0.36, -0.07);
    upperLimb.rotation.x = -0.32;
    const upperTip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.24, 0.05), bowWood);
    upperTip.position.set(0, 0.68, -0.14);
    upperTip.rotation.x = 0.24;
    const lowerLimb = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.56, 0.068), bowWood);
    lowerLimb.position.set(0, -0.36, -0.07);
    lowerLimb.rotation.x = 0.32;
    const lowerTip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.24, 0.05), bowWood);
    lowerTip.position.set(0, -0.68, -0.14);
    lowerTip.rotation.x = -0.24;
    const bowString = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.44, 5), stringMat);
    bowString.position.set(0, 0, -0.18);
    const nockedShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.92, 6), bowWood);
    nockedShaft.rotation.x = Math.PI / 2;
    nockedShaft.position.set(0.03, 0.04, 0.22);
    const nockedHead = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.14, 4), this.bladeMat);
    nockedHead.rotation.x = Math.PI / 2;
    nockedHead.position.set(0.03, 0.04, 0.7);
    this.archerBowGroup.add(bowGrip, upperLimb, upperTip, lowerLimb, lowerTip, bowString, nockedShaft, nockedHead);
    this.archerBowGroup.position.set(0.04, -0.5, 0.14);
    this.archerBowGroup.visible = false;
    this.leftArmPivot.add(this.archerBowGroup);

    const quiverBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.64, 8), belt);
    quiverBody.position.set(0.16, 1.24, -0.25);
    quiverBody.rotation.z = -0.34;
    quiverBody.castShadow = true;
    const quiverRim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 6, 12), buckle);
    quiverRim.position.set(0.26, 1.54, -0.25);
    quiverRim.rotation.x = Math.PI / 2;
    quiverRim.rotation.y = 0.34;
    this.archerQuiverGroup.add(quiverBody, quiverRim);
    for (let i = 0; i < 4; i++) {
      const ox = (i % 2 === 0 ? -0.035 : 0.035);
      const oz = (i < 2 ? -0.03 : 0.03);
      const arrowStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 5), bowWood);
      arrowStem.position.set(0.3 + ox, 1.64, -0.25 + oz);
      arrowStem.rotation.z = -0.34;
      const fletch = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 0.018), fletchMat);
      fletch.position.set(0.34 + ox, 1.74, -0.25 + oz);
      fletch.rotation.z = -0.34;
      this.archerQuiverGroup.add(arrowStem, fletch);
    }
    this.archerQuiverGroup.visible = false;
    this.bodyGroup.add(this.archerQuiverGroup);

    // 3. WIZARD: Runed Wooden Staff with Glowing Crystal Orb + Mage Hood + Translucent Arcane Ward Dome
    const staffShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 1.88, 8), bowWood);
    staffShaft.position.y = 0.45;
    staffShaft.castShadow = true;
    const staffCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.052, 0.16, 8), buckle);
    staffCollar.position.y = 1.38;
    const prongGeo = new THREE.BoxGeometry(0.032, 0.24, 0.032);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const prong = new THREE.Mesh(prongGeo, buckle);
      prong.position.set(Math.cos(a) * 0.09, 1.52, Math.sin(a) * 0.09);
      prong.rotation.z = -Math.cos(a) * 0.26;
      prong.rotation.x = Math.sin(a) * 0.26;
      this.wizardStaffGroup.add(prong);
    }
    this.wizardOrbMat = new THREE.MeshStandardMaterial({
      color: 0x76baff,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.6,
      roughness: 0.12,
      metalness: 0.2,
    });
    const orbCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.145, 1), this.wizardOrbMat);
    orbCore.position.y = 1.62;
    this.wizardOrbRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.21, 0.016, 6, 18),
      new THREE.MeshStandardMaterial({
        color: 0xb794ff,
        emissive: 0x8b5cf6,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      }),
    );
    this.wizardOrbRing.position.y = 1.62;
    this.wizardStaffGroup.add(staffShaft, staffCollar, orbCore, this.wizardOrbRing);
    this.wizardStaffGroup.position.set(0, -0.5, 0.14);
    this.wizardStaffGroup.rotation.x = Math.PI * 0.35;
    this.wizardStaffGroup.visible = false;
    this.rightArmPivot.add(this.wizardStaffGroup);

    const mageRobeMat = new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.78 });
    const mageGoldMat = new THREE.MeshStandardMaterial({ color: 0xe6bc60, metalness: 0.85, roughness: 0.24 });
    const wizardMantle = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.56, 0.28, 12), mageRobeMat);
    wizardMantle.position.set(0, 1.44, 0);
    const wizardTrim = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.026, 6, 18), mageGoldMat);
    wizardTrim.rotation.x = Math.PI / 2;
    wizardTrim.position.set(0, 1.31, 0);
    const wizardHatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.5, 0.05, 14), mageRobeMat);
    wizardHatBrim.position.set(0, 1.93, 0);
    const wizardHatBand = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.024, 6, 16), mageGoldMat);
    wizardHatBand.rotation.x = Math.PI / 2;
    wizardHatBand.position.set(0, 1.96, 0);
    const wizardCowl = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.64, 10), mageRobeMat);
    wizardCowl.position.set(0, 2.25, -0.05);
    wizardCowl.rotation.x = -0.2;
    this.wizardHoodGroup.add(wizardMantle, wizardTrim, wizardHatBrim, wizardHatBand, wizardCowl);
    this.wizardHoodGroup.visible = false;
    this.bodyGroup.add(this.wizardHoodGroup);

    this.arcaneWardMat = new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.25,
      transparent: true,
      opacity: 0.0,
      roughness: 0.15,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.arcaneWardMesh = new THREE.Mesh(new THREE.SphereGeometry(1.38, 22, 16), this.arcaneWardMat);
    this.arcaneWardMesh.position.set(0, 1.15, 0);
    this.arcaneWardMesh.visible = false;
    this.root.add(this.arcaneWardMesh);

    // 4. TANK / SHIELD BEARER: Heavy Steel Warhammer (right) + Kite/Tower Shield (left) + Steel Chestplate
    const steelDark = new THREE.MeshStandardMaterial({
      color: 0x9aa4b4,
      map: textures?.brushedSteel.map,
      bumpMap: textures?.brushedSteel.bumpMap,
      bumpScale: 0.04,
      metalness: 0.86,
      roughness: 0.26,
    });
    const hammerShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 1.38, 8), belt);
    hammerShaft.position.y = 0.56;
    const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.56), steelDark);
    hammerHead.position.y = 1.18;
    hammerHead.castShadow = true;
    const hammerCapF = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.08), buckle);
    hammerCapF.position.set(0, 1.18, 0.28);
    const hammerCapB = hammerCapF.clone();
    hammerCapB.position.z = -0.28;
    const hammerSpike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 4), buckle);
    hammerSpike.position.y = 1.44;
    this.tankHammerGroup.add(hammerShaft, hammerHead, hammerCapF, hammerCapB, hammerSpike);
    this.tankHammerGroup.position.set(0, -0.52, 0.14);
    this.tankHammerGroup.rotation.x = Math.PI * 0.45;
    this.tankHammerGroup.visible = false;
    this.rightArmPivot.add(this.tankHammerGroup);

    const shieldMain = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.04, 0.09), steelDark);
    shieldMain.castShadow = true;
    const shieldRim = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.1, 0.06), buckle);
    shieldRim.position.z = -0.01;
    const shieldCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.82, 0.11), buckle);
    const shieldCrossH = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.11), buckle);
    shieldCrossH.position.y = 0.14;
    this.tankShieldGroup.add(shieldMain, shieldRim, shieldCrossV, shieldCrossH);
    this.tankShieldGroup.position.set(0.14, -0.34, 0.24);
    this.tankShieldGroup.rotation.y = 0.42;
    this.tankShieldGroup.visible = false;
    this.leftArmPivot.add(this.tankShieldGroup);

    const heavyBreastplate = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.72, 0.42), steelDark);
    heavyBreastplate.position.set(0, 1.14, 0);
    heavyBreastplate.castShadow = true;
    const heavyCrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.06), buckle);
    heavyCrest.position.set(0, 1.24, 0.22);
    const heavyPauldronL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.38), steelDark);
    heavyPauldronL.position.set(0.42, 1.44, 0);
    heavyPauldronL.castShadow = true;
    const heavyPauldronR = heavyPauldronL.clone();
    heavyPauldronR.position.x = -0.42;
    this.tankPlateGroup.add(heavyBreastplate, heavyCrest, heavyPauldronL, heavyPauldronR);
    this.tankPlateGroup.visible = false;
    this.bodyGroup.add(this.tankPlateGroup);

    // Dynamic Blade-Following Ribbon Trail (UV-faded luminous ShaderMaterial in root-local space)
    for (let i = 0; i < this.trailSegments; i++) {
      this.trailHistory.push({ base: new THREE.Vector3(), tip: new THREE.Vector3() });
    }
    const vertCount = this.trailSegments * 2;
    this.trailPositions = new Float32Array(vertCount * 3);
    const trailUvs = new Float32Array(vertCount * 2);
    for (let i = 0; i < this.trailSegments; i++) {
      const u = i / (this.trailSegments - 1);
      const vBase = i * 2;
      const vTip = vBase + 1;
      trailUvs[vBase * 2] = u;
      trailUvs[vBase * 2 + 1] = 0;
      trailUvs[vTip * 2] = u;
      trailUvs[vTip * 2 + 1] = 1;
    }
    const indices: number[] = [];
    for (let i = 0; i < this.trailSegments - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    this.trailGeo.setAttribute('uv', new THREE.BufferAttribute(trailUvs, 2));
    this.trailGeo.setIndex(indices);
    this.trailMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x9be6ff) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float tailFade = pow(1.0 - vUv.x, 1.85);
          float edgeFade = smoothstep(0.0, 0.28, vUv.y);
          float hotEdge = pow(vUv.y, 2.4) * 0.72;
          vec3 col = mix(uColor, vec3(1.0, 0.99, 0.96), hotEdge);
          float alpha = tailFade * edgeFade * 0.82;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.trailMesh = new THREE.Mesh(this.trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.trailMesh.visible = false;
    this.root.add(this.trailMesh);

    // Secondary ring kept hidden in favor of the sleek 3D blade-following ribbon
    this.attackArcMat = new THREE.MeshBasicMaterial({
      color: 0xc8f0ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.attackArc = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 2.15, 24, 1, -Math.PI * 0.56, Math.PI * 1.12),
      this.attackArcMat,
    );
    this.attackArc.rotation.x = -Math.PI / 2;
    this.attackArc.position.set(0, 1.18, 0.55);
    this.attackArc.visible = false;
    this.root.add(this.attackArc);

    // Heavy Cleave Ground Shockwave Ring
    this.heavyWaveMat = new THREE.MeshBasicMaterial({
      color: 0xffd268,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.heavyWave = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.38, 28), this.heavyWaveMat);
    this.heavyWave.rotation.x = -Math.PI / 2;
    this.heavyWave.position.set(0, 0.12, 1.35);
    this.root.add(this.heavyWave);

    // Dodge Roll Wind Ring
    this.dodgeRingMat = new THREE.MeshBasicMaterial({
      color: 0x8be4ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.dodgeRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.92, 20), this.dodgeRingMat);
    this.dodgeRing.rotation.x = -Math.PI / 2;
    this.dodgeRing.position.y = 0.25;
    this.root.add(this.dodgeRing);

    // Block / Parry Defensive Guard Ward Arc
    this.guardArcMat = new THREE.MeshBasicMaterial({
      color: 0x72c8ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.guardArc = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.68, 20), this.guardArcMat);
    this.guardArc.position.set(0, 1.24, 0.62);
    this.root.add(this.guardArc);

    this.levelAuraMat = new THREE.MeshBasicMaterial({
      color: 0xffe073,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.levelAura = new THREE.Mesh(new THREE.RingGeometry(0.55, 1.35, 24), this.levelAuraMat);
    this.levelAura.rotation.x = -Math.PI / 2;
    this.root.add(this.levelAura);

    this.leftLegPivot.position.set(0.15, 0.76, 0);
    this.bodyGroup.add(this.leftLegPivot);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.62, 0.24), pants);
    leg.position.y = -0.31;
    leg.castShadow = true;
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.16, 0.32), shoe);
    sh.position.set(0, -0.68, 0.04);
    this.leftLegPivot.add(leg, sh);

    this.rightLegPivot.position.set(-0.15, 0.76, 0);
    this.bodyGroup.add(this.rightLegPivot);
    this.rightLegPivot.add(leg.clone(), sh.clone());
  }

  setWeaponVisible(v: boolean): void {
    this.weaponsVisible = v;
    this.applyClassVisuals(this.activeClass);
  }

  setSwordVisible(v: boolean): void {
    this.setWeaponVisible(v);
  }

  applyClassVisuals(cls: PlayerClassId): void {
    this.activeClass = cls;
    const show = this.weaponsVisible;
    this.swordGroup.visible = show && cls === 'swordsman';
    this.swordsmanCapeGroup.visible = show && cls === 'swordsman';
    this.archerBowGroup.visible = show && cls === 'archer';
    this.archerQuiverGroup.visible = show && cls === 'archer';
    this.wizardStaffGroup.visible = show && cls === 'wizard';
    this.wizardHoodGroup.visible = show && cls === 'wizard';
    this.tankHammerGroup.visible = show && cls === 'tank';
    this.tankShieldGroup.visible = show && cls === 'tank';
    this.tankPlateGroup.visible = show && cls === 'tank';
    if (!show || cls !== 'wizard') {
      this.arcaneWardMesh.visible = false;
      this.arcaneWardMat.opacity = 0;
    }
  }

  applyEquipmentVisuals(w?: ItemDef, a?: ItemDef, cls?: PlayerClassId): void {
    if (cls) {
      this.applyClassVisuals(cls);
    }
    if (w) {
      this.bladeMat.color.setHex(w.bladeColor ?? 0xe2eaf5);
      this.baseWeaponGlow = w.glowColor ?? 0x000000;
      this.bladeMat.emissive.setHex(this.baseWeaponGlow);
      this.bladeMat.emissiveIntensity = w.glowColor ? 0.65 : 0;
      this.runeStripMat.color.setHex(w.glowColor || 0x8be4ff);
      this.runeStripMat.emissive.setHex(w.glowColor || 0x38b9ff);
      this.runeStripMat.emissiveIntensity = w.glowColor ? 1.55 : 0;
      this.swordGroup.scale.setScalar(w.scale || 1);
      this.baseArcColor = w.glowColor || 0xc8f0ff;
      this.attackArcMat.color.setHex(this.baseArcColor);
    }
    if (a) {
      this.torsoMat.color.setHex(a.armorColor ?? 0x3b6fa8);
      const isHeavyMetal = a.id === 'dwarf_plate' || a.id === 'demon_aegis' || a.id === 'dragon_scale';
      this.torsoMat.metalness = isHeavyMetal ? 0.78 : 0.16;
      this.torsoMat.roughness = isHeavyMetal ? 0.28 : 0.68;
      this.shoulderMat.color.setHex(a.armorColor ?? 0x2a4f7d);
      this.shoulderMat.metalness = isHeavyMetal ? 0.88 : 0.4;
      this.shoulderMat.roughness = isHeavyMetal ? 0.22 : 0.45;
    }
  }

  setCombatVisuals(opts: {
    empowered: boolean;
    blocking: boolean;
    aiming?: boolean;
    parryWindow: boolean;
    blockFlash: number;
    chargeProgress: number;
  }): void {
    this.empoweredGlow = opts.empowered;
    this.isBlocking = opts.blocking;
    this.isAiming = Boolean(opts.aiming);
    this.parryWindowActive = opts.parryWindow;
    this.blockFlashTimer = opts.blockFlash;
    this.chargeProgress = opts.chargeProgress;

    if (opts.chargeProgress > 0.05) {
      this.bladeMat.emissive.setHex(0xffb838);
      this.bladeMat.emissiveIntensity = 0.4 + opts.chargeProgress * 1.4;
      this.runeStripMat.emissive.setHex(0xffe67a);
      this.runeStripMat.emissiveIntensity = 1.2 + opts.chargeProgress * 2.0;
      this.wizardOrbMat.emissive.setHex(0xff7724);
      this.wizardOrbMat.emissiveIntensity = 1.8 + opts.chargeProgress * 2.2;
    } else if (opts.empowered) {
      this.bladeMat.emissive.setHex(this.baseWeaponGlow || 0x443200);
      this.bladeMat.emissiveIntensity = 0.55;
      this.runeStripMat.emissive.setHex(0xffd25a);
      this.runeStripMat.emissiveIntensity = 2.0;
      this.wizardOrbMat.emissive.setHex(0xffd25a);
      this.wizardOrbMat.emissiveIntensity = 2.2;
    } else if (opts.blocking && opts.parryWindow) {
      this.bladeMat.emissive.setHex(0x6ed4ff);
      this.bladeMat.emissiveIntensity = 0.9;
      this.runeStripMat.emissive.setHex(0xa8ecff);
      this.runeStripMat.emissiveIntensity = 2.0;
      this.wizardOrbMat.emissive.setHex(0x7ee8ff);
      this.wizardOrbMat.emissiveIntensity = 2.4;
    } else {
      this.bladeMat.emissive.setHex(this.baseWeaponGlow);
      this.bladeMat.emissiveIntensity = this.baseWeaponGlow ? 0.65 : 0;
      this.runeStripMat.emissive.setHex(this.baseWeaponGlow || 0x38b9ff);
      this.runeStripMat.emissiveIntensity = this.baseWeaponGlow ? 1.55 : 0;
      this.wizardOrbMat.emissive.setHex(0x3b82f6);
      this.wizardOrbMat.emissiveIntensity = 1.6;
    }
  }

  setEmpoweredVisual(active: boolean): void {
    this.setCombatVisuals({
      empowered: active,
      blocking: this.isBlocking,
      parryWindow: this.parryWindowActive,
      blockFlash: this.blockFlashTimer,
      chargeProgress: this.chargeProgress,
    });
  }

  triggerLevelUpAura(): void {
    this.levelAuraTimer = 1.4;
  }

  triggerJumpSquash(): void {
    this.squashX = 0.86;
    this.squashY = 1.16;
  }

  triggerLandSquash(): void {
    this.squashX = 1.18;
    this.squashY = 0.82;
  }

  triggerAttackAnim(spec: AttackSpec): void {
    this.activeAttackKind = spec.kind;
    this.attackDuration = spec.duration;
    this.attackTimer = spec.duration;
    this.comboStep = spec.comboStep;
    this.wasRibbonActive = false;
    this.ribbonSamples = 0;
    this.trailMesh.visible = false;
  }

  private resetBladeRibbon(): void {
    this.root.updateMatrixWorld(true);
    this.bladeBaseMarker.getWorldPosition(_tmpV1);
    this.bladeTipMarker.getWorldPosition(_tmpV2);
    this.root.worldToLocal(_tmpV1);
    this.root.worldToLocal(_tmpV2);
    for (let i = 0; i < this.trailSegments; i++) {
      this.trailHistory[i].base.copy(_tmpV1);
      this.trailHistory[i].tip.copy(_tmpV2);
    }
    this.ribbonSamples = 1;
  }

  private updateBladeRibbon(active: boolean, hexColor: number): void {
    const hasMeleeWeapon = this.swordGroup.visible || this.tankHammerGroup.visible;
    if (!active || !hasMeleeWeapon) {
      this.wasRibbonActive = false;
      this.ribbonSamples = 0;
      this.trailMesh.visible = false;
      return;
    }

    // Seed all history slots on the exact first active frame AFTER pose updates
    if (!this.wasRibbonActive) {
      this.wasRibbonActive = true;
      this.resetBladeRibbon();
      this.trailMesh.visible = false;
      return;
    }

    this.root.updateMatrixWorld(true);
    this.bladeBaseMarker.getWorldPosition(_tmpV1);
    this.bladeTipMarker.getWorldPosition(_tmpV2);
    this.root.worldToLocal(_tmpV1);
    this.root.worldToLocal(_tmpV2);

    // Shift history back by 1 segment
    for (let i = this.trailSegments - 1; i > 0; i--) {
      this.trailHistory[i].base.copy(this.trailHistory[i - 1].base);
      this.trailHistory[i].tip.copy(this.trailHistory[i - 1].tip);
    }
    this.trailHistory[0].base.copy(_tmpV1);
    this.trailHistory[0].tip.copy(_tmpV2);
    this.ribbonSamples = Math.min(this.trailSegments, this.ribbonSamples + 1);

    for (let i = 0; i < this.trailSegments; i++) {
      const vBase = i * 2;
      const vTip = vBase + 1;
      const h = this.trailHistory[i];

      this.trailPositions[vBase * 3] = h.base.x;
      this.trailPositions[vBase * 3 + 1] = h.base.y;
      this.trailPositions[vBase * 3 + 2] = h.base.z;
      this.trailPositions[vTip * 3] = h.tip.x;
      this.trailPositions[vTip * 3 + 1] = h.tip.y;
      this.trailPositions[vTip * 3 + 2] = h.tip.z;
    }

    (this.trailMat.uniforms.uColor.value as THREE.Color).setHex(hexColor);
    (this.trailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.trailMesh.visible = this.ribbonSamples >= 2;
  }

  setBlocking(active: boolean): void {
    this.isBlocking = active;
  }

  triggerAttack(kind?: 'light1' | 'light2' | 'light3' | 'heavy'): boolean {
    if (kind) {
      this.triggerAttackAnim(ATTACK_SPECS[kind]);
      return true;
    }
    if (this.attackTimer <= 0.06) {
      this.triggerAttackAnim(this.comboStep === 1 ? ATTACK_SPECS.light2 : ATTACK_SPECS.light1);
      return true;
    }
    return false;
  }

  triggerDodgeAnim(duration: number): void {
    this.dodgeVisualDuration = duration;
    this.dodgeVisualTimer = duration;
    this.squashX = 1.15;
    this.squashY = 0.84;
  }

  updateAnimation(dt: number, speed: number, isSprinting: boolean, isGrounded: boolean, isMounted = false): void {
    this.animTime += dt;
    const damp = 1 - Math.exp(-12 * dt);
    this.squashX = lerp(this.squashX, 1, damp);
    this.squashY = lerp(this.squashY, 1, damp);
    this.bodyGroup.scale.set(this.squashX, this.squashY, this.squashX);

    if (this.levelAuraTimer > 0) {
      this.levelAuraTimer = Math.max(0, this.levelAuraTimer - dt);
      const p = 1 - this.levelAuraTimer / 1.4;
      this.levelAura.scale.setScalar(0.8 + p * 2.2);
      this.levelAura.position.y = 0.15 + p * 1.9;
      this.levelAuraMat.opacity = Math.sin(p * Math.PI) * 0.85;
    } else {
      this.levelAuraMat.opacity = 0;
    }

    if (this.poseOverride === 'sleep') {
      this.bodyGroup.rotation.x = lerp(this.bodyGroup.rotation.x, -Math.PI / 2, dt * 6);
      this.bodyGroup.position.y = lerp(this.bodyGroup.position.y, 0.55, dt * 6);
      return;
    }
    if (this.poseOverride === 'wakeup') {
      this.wakeupProgress = Math.min(1, this.wakeupProgress + dt * 0.7);
      const e = smoothstep(0, 1, this.wakeupProgress);
      this.bodyGroup.rotation.x = lerp(-0.85, 0, e);
      this.bodyGroup.position.y = lerp(-0.35, 0, e);
      if (this.wakeupProgress >= 1) this.poseOverride = null;
      return;
    }

    const mv = speed > 0.15;
    if (mv && isGrounded) {
      this.gaitPhase += speed * dt * 1.38;
    }
    const amp = isSprinting ? 0.94 : clamp(speed / 6.0, 0.25, 0.7);
    let lL = 0;
    let rL = 0;
    let leftLegZ = 0;
    let rightLegZ = 0;
    let lA = 0;
    let rA = -0.18;
    let bY = 0;
    let lean = 0;
    let rightArmZ = 0;
    let swordRotX = Math.PI * 0.45;
    let swordRotZ = 0;

    if (this.dodgeVisualTimer > 0) {
      this.dodgeVisualTimer = Math.max(0, this.dodgeVisualTimer - dt);
      const dp = 1 - this.dodgeVisualTimer / this.dodgeVisualDuration;
      lean = Math.sin(dp * Math.PI) * 0.78;
      bY = -Math.sin(dp * Math.PI) * 0.24;
      lA = 0.9;
      rA = 0.9;
      lL = -0.65;
      rL = 0.65;
      this.dodgeRingMat.opacity = Math.sin(dp * Math.PI) * 0.78;
      this.dodgeRing.scale.setScalar(0.85 + dp * 1.35);
    } else if (isMounted) {
      this.dodgeRingMat.opacity = 0;
      const gallopBob = mv ? Math.sin(this.animTime * (isSprinting ? 14 : 10)) * 0.045 : Math.sin(this.animTime * 2.4) * 0.015;
      // Seated astride the saddle: legs angled forward and splayed around the mount's flanks
      lL = -0.72;
      rL = -0.72;
      leftLegZ = 0.28;
      rightLegZ = -0.28;
      lA = -0.58 + gallopBob * 1.1;
      rA = -0.58 + gallopBob * 1.1;
      rightArmZ = 0.12;
      bY = gallopBob;
      lean = mv ? (isSprinting ? 0.16 : 0.08) : 0.02;
    } else {
      this.dodgeRingMat.opacity = 0;
      if (!isGrounded) {
        lL = 0.45;
        rL = -0.35;
        lA = -0.85;
        rA = -0.85;
        lean = 0.08;
      } else if (mv) {
        const st = Math.sin(this.gaitPhase);
        lL = st * amp;
        rL = -st * amp;
        lA = -st * amp * 0.85;
        rA = st * amp * 0.72;
        bY = Math.abs(Math.cos(this.gaitPhase)) * (isSprinting ? 0.11 : 0.055);
        lean = isSprinting ? 0.17 : 0.06;
      } else {
        const br = Math.sin(this.animTime * 2.2);
        bY = br * 0.02;
        lA = br * 0.04;
        rA = -0.18 + br * 0.04;
      }
    }

    if (this.wizardStaffGroup.visible) {
      this.wizardOrbRing.rotation.x = this.animTime * 2.4;
      this.wizardOrbRing.rotation.y = this.animTime * 1.9;
    }

    let twist = 0;
    let leftArmZ = 0;
    let ribbonActive = false;
    let ribbonColor = this.empoweredGlow
      ? 0xffe066
      : this.activeClass === 'tank'
        ? 0xffcf70
        : this.baseArcColor;

    if (this.attackTimer > 0) {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
      const p = 1 - this.attackTimer / Math.max(0.01, this.attackDuration);
      const sw = Math.sin(p * Math.PI);

      if (this.activeClass === 'archer') {
        // Archer Bow Draw & Snappy Release
        const draw = smoothstep(0, 0.35, p);
        const release = smoothstep(0.35, 0.72, p);
        lA = -1.48;
        leftArmZ = -0.22;
        rA = lerp(-1.32, -0.78, release) - draw * 0.25;
        rightArmZ = lerp(0.58, 0.15, release);
        twist = 0.52;
        lean = this.activeAttackKind === 'heavy' ? -0.1 * sw : 0.04;
        this.attackArcMat.opacity = 0;
        this.heavyWaveMat.opacity = 0;
      } else if (this.activeClass === 'wizard') {
        // Wizard Staff Channel & Forward Arcane Cast
        const castThrust = smoothstep(0.18, 0.65, p);
        rA = lerp(-0.55, this.activeAttackKind === 'heavy' ? -2.25 : -1.68, castThrust);
        lA = lerp(-0.2, -1.25, castThrust);
        rightArmZ = this.activeAttackKind === 'heavy' ? -0.25 : 0.12;
        twist = lerp(-0.32, 0.28, castThrust);
        lean = this.activeAttackKind === 'heavy' ? 0.18 * sw : 0.08 * sw;
        this.attackArcMat.opacity = 0;
        this.heavyWaveMat.opacity = 0;
      } else if (this.activeAttackKind === 'heavy') {
        // Swordsman Charged Cleave / Tank Shield Slam
        const windup = smoothstep(0, 0.3, p);
        const slam = smoothstep(0.28, 0.72, p);
        if (this.activeClass === 'tank') {
          lA = lerp(-0.6, -2.35, windup) + slam * 2.15;
          leftArmZ = lerp(0.1, -0.45, slam);
          rA = lerp(-0.3, -1.55, windup) + slam * 1.4;
          lean = lerp(-0.18, 0.42, slam);
          twist = lerp(-0.28, 0.38, slam);
          ribbonActive = false;
        } else {
          rA = lerp(-0.2, -2.65, windup) + slam * 2.65;
          lA = lerp(0, -1.5, windup) + slam * 1.15;
          rightArmZ = lerp(0.3, -0.32, slam);
          lean = lerp(-0.2, 0.36, slam);
          twist = lerp(-0.38, 0.48, slam);
          ribbonActive = p >= 0.22 && p <= 0.76;
        }
        ribbonColor = 0xffc957;
        this.attackArcMat.color.setHex(0xffc957);
        this.attackArcMat.opacity = smoothstep(0.26, 0.44, p) * (1 - smoothstep(0.66, 1.0, p)) * 0.72;
        this.attackArc.scale.setScalar(1.36);
        this.attackArc.rotation.set(-Math.PI / 2, 0.25, lerp(-1.2, 1.2, slam));

        const waveP = clamp((p - 0.3) / 0.66, 0, 1);
        this.heavyWaveMat.opacity = waveP > 0 ? Math.sin(waveP * Math.PI) * 0.88 : 0;
        this.heavyWave.scale.setScalar(0.6 + waveP * (this.activeClass === 'tank' ? 3.5 : 2.75));
      } else if (this.activeAttackKind === 'light3') {
        // Lunging Finisher / Seismic Slam
        rA = -1.58;
        lA = -0.88;
        rightArmZ = -1.18;
        twist = p * Math.PI * 2;
        lean = 0.28 * sw;
        ribbonActive = p >= 0.12 && p <= 0.78;
        ribbonColor = this.empoweredGlow ? 0xffe066 : this.activeClass === 'tank' ? 0xffcf70 : 0x7ae8ff;
        this.attackArcMat.color.setHex(ribbonColor);
        this.attackArcMat.opacity = sw * 0.72;
        this.attackArc.scale.setScalar(1.25);
        this.attackArc.rotation.set(-Math.PI / 2, 0, p * Math.PI * 2);
        this.heavyWaveMat.opacity = 0;
      } else {
        // Hit 1 & Hit 2 Melee Combo Swings
        const dir = this.activeAttackKind === 'light1' ? 1 : -1;
        rA = -1.62 * sw - 0.35;
        rightArmZ = lerp(1.05 * dir, -1.12 * dir, p);
        twist = lerp(-0.55 * dir, 0.65 * dir, p) * sw;
        ribbonActive = p >= 0.14 && p <= 0.75;
        this.attackArcMat.color.setHex(ribbonColor);
        this.attackArcMat.opacity = sw * 0.56;
        this.attackArc.scale.setScalar(this.activeAttackKind === 'light2' ? 1.08 : 0.98);
        this.attackArc.rotation.set(-Math.PI / 2, dir * 0.22, lerp(-1.0 * dir, 1.0 * dir, p));
        this.heavyWaveMat.opacity = 0;
      }
    } else if (this.chargeProgress > 0.05) {
      // Coiled Heavy Charge Stance per class
      const cp = this.chargeProgress;
      if (this.activeClass === 'archer') {
        lA = -1.5;
        leftArmZ = -0.25;
        rA = lerp(-1.1, -1.55, cp);
        rightArmZ = lerp(0.35, 0.78, cp);
        twist = lerp(0.25, 0.65, cp);
        lean = lerp(0, -0.08, cp);
      } else if (this.activeClass === 'wizard') {
        rA = lerp(-0.6, -2.05, cp);
        lA = lerp(-0.4, -1.55, cp);
        twist = lerp(0, -0.25, cp);
        lean = lerp(0, -0.1, cp);
      } else {
        rA = lerp(-0.35, -2.35, cp);
        lA = lerp(-0.2, -1.15, cp);
        rightArmZ = lerp(0.1, 0.42, cp);
        twist = lerp(0, -0.52, cp);
        lean = lerp(0, -0.16, cp);
      }
      this.attackArcMat.opacity = 0;
      this.heavyWaveMat.opacity = 0;
    } else if (this.isAiming && this.activeClass === 'archer') {
      // Archer Focused Aim Stance
      lA = -1.5;
      leftArmZ = -0.22;
      rA = -1.42;
      rightArmZ = 0.62;
      twist = 0.58;
      lean = 0.04;
      this.attackArcMat.opacity = 0;
      this.heavyWaveMat.opacity = 0;
    } else if (this.isBlocking) {
      if (this.activeClass === 'tank') {
        // Tank Fortress Guard: massive tower shield braced squarely forward
        lA = -1.32;
        leftArmZ = -0.62;
        rA = -0.78;
        rightArmZ = -0.22;
        twist = 0.34;
        lean = 0.14;
      } else if (this.activeClass === 'wizard') {
        // Wizard Arcane Ward Channel Stance
        rA = -1.55;
        lA = -1.25;
        rightArmZ = 0.12;
        twist = 0;
        lean = -0.04;
      } else {
        // Swordsman Defensive Block / Parry Stance
        rA = -1.35;
        lA = -1.05;
        rightArmZ = 0.88;
        swordRotX = Math.PI * 0.16;
        swordRotZ = 0.82;
        twist = -0.22;
        lean = 0.08;
      }
      this.attackArcMat.opacity = 0;
      this.heavyWaveMat.opacity = 0;
    } else {
      this.attackArcMat.opacity = 0;
      this.heavyWaveMat.opacity = 0;
    }

    // Wizard Translucent Glowing Arcane Ward Dome (NormalBlending for SwiftShader parity)
    if (this.activeClass === 'wizard' && this.weaponsVisible && (this.isBlocking || this.blockFlashTimer > 0)) {
      this.arcaneWardMesh.visible = true;
      this.arcaneWardMesh.rotation.y += dt * 0.9;
      const isParryFlash = this.parryWindowActive || this.blockFlashTimer > 0.15;
      this.arcaneWardMat.color.setHex(isParryFlash ? 0xa5f3fc : 0x60a5fa);
      this.arcaneWardMat.emissive.setHex(isParryFlash ? 0xffe073 : 0x38bdf8);
      const pulse = 0.24 + Math.sin(this.animTime * 8) * 0.04;
      this.arcaneWardMat.opacity = this.blockFlashTimer > 0 ? 0.52 : this.parryWindowActive ? 0.44 : pulse;
      this.arcaneWardMesh.scale.setScalar(this.blockFlashTimer > 0 ? 1.12 : 1.0);
    } else {
      this.arcaneWardMesh.visible = false;
      this.arcaneWardMat.opacity = 0;
    }

    // Guard Ward Ring (Swordsman / Tank)
    if (this.activeClass !== 'wizard' && (this.isBlocking || this.blockFlashTimer > 0)) {
      const isParryFlash = this.parryWindowActive || this.blockFlashTimer > 0.2;
      this.guardArcMat.color.setHex(isParryFlash ? 0xffe073 : this.activeClass === 'tank' ? 0xf5b841 : 0x6ecbff);
      this.guardArcMat.opacity = this.blockFlashTimer > 0 ? 0.9 : this.parryWindowActive ? 0.78 : 0.36;
      this.guardArc.scale.setScalar(
        (this.activeClass === 'tank' ? 1.25 : 1.0) *
          (this.blockFlashTimer > 0 ? 1.35 : this.parryWindowActive ? 1.12 : 0.95),
      );
    } else {
      this.guardArcMat.opacity = 0;
    }

    const sm = 1 - Math.exp(-15 * dt);
    this.leftLegPivot.rotation.x = lerp(this.leftLegPivot.rotation.x, lL, sm);
    this.leftLegPivot.rotation.z = lerp(this.leftLegPivot.rotation.z, leftLegZ, sm);
    this.rightLegPivot.rotation.x = lerp(this.rightLegPivot.rotation.x, rL, sm);
    this.rightLegPivot.rotation.z = lerp(this.rightLegPivot.rotation.z, rightLegZ, sm);
    this.leftArmPivot.rotation.x = lerp(this.leftArmPivot.rotation.x, lA, sm);
    this.leftArmPivot.rotation.z = lerp(this.leftArmPivot.rotation.z, isMounted ? -0.12 : leftArmZ, sm);
    this.rightArmPivot.rotation.x = lerp(this.rightArmPivot.rotation.x, rA, sm);
    this.rightArmPivot.rotation.z = lerp(this.rightArmPivot.rotation.z, rightArmZ, sm);
    this.swordGroup.rotation.x = lerp(this.swordGroup.rotation.x, swordRotX, sm);
    this.swordGroup.rotation.z = lerp(this.swordGroup.rotation.z, swordRotZ, sm);
    this.bodyGroup.position.y = lerp(this.bodyGroup.position.y, bY, sm);
    this.bodyGroup.rotation.x = lerp(this.bodyGroup.rotation.x, lean, sm);
    this.bodyGroup.rotation.y =
      this.attackTimer > 0 && this.activeAttackKind === 'light3' && (this.activeClass === 'swordsman' || this.activeClass === 'tank')
        ? twist
        : lerp(this.bodyGroup.rotation.y, twist, sm);

    this.updateBladeRibbon(ribbonActive, ribbonColor);
  }
}

// =========================================================================
// NPC MANAGER (6 RACES WITH COMPOSITE MODELS & QUEST MARKERS)
// =========================================================================
export interface NPCEntity {
  id: string;
  name: string;
  race: string;
  title: string;
  pos: THREE.Vector3;
  radius: number;
  yaw: number;
  isDragon?: boolean;
  roamCenter?: { x: number; z: number };
  roamRadius?: number;
  roamSpeed?: number;
  roamPhase?: number;
  model: {
    root: THREE.Group;
    body: THREE.Group;
    wingL?: THREE.Group;
    wingR?: THREE.Group;
  };
  marker: {
    root: THREE.Group;
    ex: THREE.Group;
    qG: THREE.Mesh;
    qD: THREE.Mesh;
    baseY: number;
  };
}

export class NPCManager {
  readonly group = new THREE.Group();
  readonly npcs: NPCEntity[] = [];
  private animTime = 0;
  private textures?: ProceduralTextureBank;
  private coalitionGroup = new THREE.Group();
  private coalitionReps: Array<{ body: THREE.Group; phase: number }> = [];

  constructor(
    worldGroup: THREE.Group,
    addCol: (x: number, z: number, r: number) => void,
    textures?: ProceduralTextureBank,
  ) {
    this.textures = textures;
    worldGroup.add(this.group);
    this.coalitionGroup.visible = false;
    this.group.add(this.coalitionGroup);
    this.spawnAll(addCol);
    this.buildCoalitionCrowd();
  }

  setCoalitionVisible(visible: boolean): void {
    this.coalitionGroup.visible = visible;
  }

  private buildCoalitionCrowd(): void {
    const reps = [
      { x: -6.2, z: -47.2, lookX: 0, lookZ: -47.2, cfg: { skin: 0xf7dfc9, primary: 0x2f7d57, accent: 0xd8ebe0, hair: 0xead896, sX: 0.92, sY: 1.1, robed: true, ears: true } },
      { x: -8.6, z: -49.8, lookX: 0, lookZ: -49.8, cfg: { skin: 0xf6e6ff, primary: 0x3bc9c4, accent: 0x9cf7ff, hair: 0xc69bff, sX: 0.84, sY: 0.92, robed: true, ears: true } },
      { x: -5.4, z: -52.2, lookX: 0, lookZ: -52.2, cfg: { skin: 0xe5b293, primary: 0x6e4330, accent: 0xc29b54, hair: 0xb85227, sX: 1.2, sY: 0.78, beard: true } },
      { x: 6.8, z: -47.2, lookX: 0, lookZ: -47.2, cfg: { skin: 0xc29e80, primary: 0x5c6e84, accent: 0xdce8f5, hair: 0x4b5360, sX: 1.65, sY: 1.72, beard: true } },
      { x: 8.8, z: -49.8, lookX: 0, lookZ: -49.8, cfg: { skin: 0xa63742, primary: 0x262130, accent: 0xff6b84, hair: 0x17141c, sY: 1.05, robed: true, horns: true } },
      { x: 5.6, z: -52.2, lookX: 0, lookZ: -52.2, cfg: { skin: 0xd6a06e, primary: 0xc27e38, accent: 0xf0d692, hair: 0x2f1e14, sX: 1.02, sY: 1.05, ears: true } },
    ];
    reps.forEach((r, idx) => {
      const m = this.buildHumanoid(r.cfg);
      const y = getTerrainHeight(r.x, r.z);
      m.root.position.set(r.x, y, r.z);
      m.root.rotation.y = Math.atan2(r.lookX - r.x, r.lookZ - r.z);
      this.coalitionGroup.add(m.root);
      this.coalitionReps.push({ body: m.body, phase: idx * 1.1 });
    });
  }

  private makeMarker(h: number) {
    const g = new THREE.Group();
    g.position.y = h;
    const gM = new THREE.MeshStandardMaterial({
      color: 0xffe073,
      emissive: 0xffba33,
      emissiveIntensity: 1.35,
      roughness: 0.25,
    });
    const dM = new THREE.MeshStandardMaterial({
      color: 0xaab4c7,
      emissive: 0x62708a,
      emissiveIntensity: 0.4,
      roughness: 0.4,
    });
    const ex = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 0.16), gM);
    b.position.y = 0.25;
    const dt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), gM);
    dt.position.y = -0.15;
    ex.add(b, dt);
    const qG = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), gM);
    const qD = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), dM);
    g.add(ex, qG, qD);
    return { root: g, ex, qG, qD, baseY: h };
  }

  private buildHumanoid(o: {
    skin: number;
    primary: number;
    accent: number;
    hair: number;
    sX?: number;
    sY?: number;
    robed?: boolean;
    beard?: boolean;
    ears?: boolean;
    horns?: boolean;
    staffColor?: number;
  }) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    root.add(createContactShadow(0.68 * (o.sX || 1)));

    const sk = new THREE.MeshStandardMaterial({ color: o.skin, roughness: 0.72 });
    const pr = new THREE.MeshStandardMaterial({ color: o.primary, roughness: 0.68 });
    const ac = new THREE.MeshStandardMaterial({
      color: o.accent,
      roughness: 0.34,
      metalness: 0.48,
      map: this.textures?.brushedSteel.map,
    });
    const hr = new THREE.MeshStandardMaterial({ color: o.hair, roughness: 0.84 });
    body.scale.set(o.sX || 1, o.sY || 1, o.sX || 1);

    const low = o.robed
      ? new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.42, 0.92, 10), pr)
      : new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.74, 0.26), ac);
    low.position.y = 0.44;
    low.castShadow = true;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.74, 0.34), pr);
    torso.position.y = 1.12;
    torso.castShadow = true;
    const mantle = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.44), ac);
    mantle.position.y = 1.44;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), sk);
    head.position.y = 1.74;
    head.castShadow = true;
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.46), hr);
    hair.position.set(0, 1.94, -0.02);
    body.add(low, torso, mantle, head, hair);

    if (o.beard) {
      const bd = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.6, 6), hr);
      bd.rotation.x = Math.PI;
      bd.position.set(0, 1.48, 0.2);
      body.add(bd);
    }
    if (o.ears) {
      const eg = new THREE.ConeGeometry(0.07, 0.28, 5);
      const eL = new THREE.Mesh(eg, sk);
      const eR = new THREE.Mesh(eg, sk);
      eL.position.set(0.28, 1.76, 0);
      eL.rotation.z = -1.25;
      eR.position.set(-0.28, 1.76, 0);
      eR.rotation.z = 1.25;
      body.add(eL, eR);
    }
    if (o.horns) {
      const hm = new THREE.MeshStandardMaterial({ color: 0x241c24, roughness: 0.38, metalness: 0.35 });
      const hL = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.45, 6), hm);
      hL.position.set(0.18, 2.08, 0.05);
      hL.rotation.z = -0.45;
      const hR = hL.clone();
      hR.position.x = -0.18;
      hR.rotation.z = 0.45;
      body.add(hL, hR);
    }
    if (o.staffColor) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.05, 1.85, 8),
        new THREE.MeshStandardMaterial({
          color: 0x62432a,
          map: this.textures?.timberWood.map,
          roughness: 0.82,
        }),
      );
      pole.position.set(0.45, 0.95, 0.15);
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 0),
        new THREE.MeshStandardMaterial({
          color: o.staffColor,
          emissive: o.staffColor,
          emissiveIntensity: 1.45,
          roughness: 0.18,
        }),
      );
      gem.position.set(0.45, 1.94, 0.15);
      body.add(pole, gem);
    }
    return { root, body };
  }

  private buildDragon() {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    root.add(createContactShadow(2.2));
    const sc = new THREE.MeshStandardMaterial({
      color: 0xd4a042,
      metalness: 0.62,
      roughness: 0.3,
      map: this.textures?.brushedSteel.map,
    });
    const wm = new THREE.MeshStandardMaterial({
      color: 0xa66e2a,
      roughness: 0.66,
      side: THREE.DoubleSide,
    });
    const t = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 1), sc);
    t.scale.set(1, 0.95, 1.45);
    t.position.set(0, 1.35, -0.35);
    t.castShadow = true;
    const nk = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.65, 1.85, 8), sc);
    nk.position.set(0, 2.55, 0.8);
    nk.rotation.x = 0.28;
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.72, 1.35), sc);
    hd.position.set(0, 3.45, 1.35);
    const tl = new THREE.Mesh(new THREE.ConeGeometry(0.5, 3.8, 7), sc);
    tl.position.set(0, 0.65, -2.9);
    tl.rotation.x = -Math.PI / 2.2;
    const wg = new THREE.PlaneGeometry(3.1, 2.0, 2, 1);
    wg.translate(1.55, 0.25, 0);
    const wingL = new THREE.Group();
    wingL.position.set(0.85, 2.0, -0.25);
    wingL.add(new THREE.Mesh(wg, wm));
    const wingR = new THREE.Group();
    wingR.position.set(-0.85, 2.0, -0.25);
    const wR = new THREE.Mesh(wg, wm);
    wR.scale.x = -1;
    wingR.add(wR);
    body.add(t, nk, hd, tl, wingL, wingR);
    return { root, body, wingL, wingR };
  }

  private spawnAll(addCol: (x: number, z: number, r: number) => void): void {
    const defs = [
      {
        id: 'rowan',
        name: 'Elder Rowan',
        race: 'Human',
        title: 'Village Sage',
        x: 0,
        z: -6.5,
        r: 3.2,
        mh: 2.75,
        model: this.buildHumanoid({
          skin: 0xeac09c,
          primary: 0x4b5d82,
          accent: 0xd4b26a,
          hair: 0xd9dce3,
          robed: true,
          beard: true,
          staffColor: 0x6ce5ff,
        }),
      },
      {
        id: 'lyra',
        name: 'Lyra of Silverleaf',
        race: 'Elf',
        title: 'Forest Seer',
        x: -92,
        z: -4,
        r: 3.3,
        mh: 3.05,
        model: this.buildHumanoid({
          skin: 0xf7dfc9,
          primary: 0x2f7d57,
          accent: 0xd8ebe0,
          hair: 0xead896,
          sX: 0.92,
          sY: 1.12,
          robed: true,
          ears: true,
          staffColor: 0x7effdf,
        }),
      },
      {
        id: 'thrain',
        name: 'Thrain Ironbeard',
        race: 'Dwarf',
        title: 'Master Forgesmith',
        x: 92,
        z: -4,
        r: 3.3,
        mh: 2.35,
        model: this.buildHumanoid({
          skin: 0xe5b293,
          primary: 0x6e4330,
          accent: 0x7d8796,
          hair: 0xb85227,
          sX: 1.24,
          sY: 0.78,
          beard: true,
        }),
      },
      {
        id: 'bramm',
        name: 'Bramm the Earthshaker',
        race: 'Giant',
        title: 'Keeper of the Frost Peaks',
        x: 184,
        z: 54,
        r: 4.8,
        mh: 5.4,
        model: this.buildHumanoid({
          skin: 0xc29e80,
          primary: 0x5c6e84,
          accent: 0xdce8f5,
          hair: 0x4b5360,
          sX: 2.25,
          sY: 2.35,
          beard: true,
        }),
      },
      {
        id: 'vexis',
        name: 'Vexis the Exile',
        race: 'Demon',
        title: 'Rift Scholar',
        x: 66,
        z: 86,
        r: 3.4,
        mh: 2.95,
        model: this.buildHumanoid({
          skin: 0xa63742,
          primary: 0x262130,
          accent: 0x8f2936,
          hair: 0x17141c,
          sY: 1.08,
          robed: true,
          horns: true,
          staffColor: 0xff4d6d,
        }),
      },
      {
        id: 'sylphina',
        name: 'Sylphina the Luminous',
        race: 'Fairy',
        title: 'Glade-Keeper',
        x: -172,
        z: -10,
        r: 3.4,
        mh: 2.85,
        model: this.buildHumanoid({
          skin: 0xf6e6ff,
          primary: 0x3bc9c4,
          accent: 0x9cf7ff,
          hair: 0xc69bff,
          sX: 0.88,
          sY: 0.96,
          robed: true,
          ears: true,
          staffColor: 0x6bf5ff,
        }),
      },
      {
        id: 'rogar',
        name: 'Rogar the Fang-Scout',
        race: 'Demi-Human',
        title: 'Savannah Outrider',
        x: -63,
        z: 118,
        r: 3.5,
        mh: 2.85,
        roamCenter: { x: -68, z: 122 },
        roamRadius: 7.4,
        roamSpeed: 0.34,
        roamPhase: 0.2,
        model: this.buildHumanoid({
          skin: 0xc88e5c,
          primary: 0x9e3928,
          accent: 0xe6be67,
          hair: 0x452d1d,
          sX: 1.08,
          sY: 1.06,
          ears: true,
        }),
      },
      {
        id: 'tala',
        name: 'Tala Spear-Dancer',
        race: 'Demi-Human',
        title: 'Steppes Champion',
        x: -74,
        z: 126,
        r: 3.4,
        mh: 2.75,
        roamCenter: { x: -68, z: 122 },
        roamRadius: 6.1,
        roamSpeed: -0.28,
        roamPhase: 3.1,
        model: this.buildHumanoid({
          skin: 0xd6a06e,
          primary: 0xc27e38,
          accent: 0xf0d692,
          hair: 0x2f1e14,
          sX: 0.95,
          sY: 1.04,
          ears: true,
          staffColor: 0xf5c04e,
        }),
      },
      {
        id: 'aurelion',
        name: 'Aurelion',
        race: 'Ancient Dragon',
        title: 'The Sky-Watcher',
        x: 0,
        z: -84,
        r: 5.5,
        mh: 5.1,
        isDragon: true,
        model: this.buildDragon(),
      },
      // Wing 2 & Wing 3 Story Leaders
      {
        id: 'balin',
        name: 'Forge-Lord Balin',
        race: 'Dwarf',
        title: 'Voice of the Iron Peaks',
        x: 86,
        z: -12,
        r: 3.4,
        mh: 2.5,
        model: this.buildHumanoid({
          skin: 0xe2ae8c,
          primary: 0x454e5e,
          accent: 0xf0c259,
          hair: 0xd9dce3,
          sX: 1.28,
          sY: 0.84,
          beard: true,
          staffColor: 0xffa438,
        }),
      },
      {
        id: 'nyx',
        name: 'Scout-Captain Nyx',
        race: 'Demon',
        title: 'Rebel Pact-Seeker',
        x: 60,
        z: 78,
        r: 3.4,
        mh: 2.95,
        model: this.buildHumanoid({
          skin: 0xb84354,
          primary: 0x2c2038,
          accent: 0xff6b84,
          hair: 0x16121c,
          sX: 0.96,
          sY: 1.06,
          horns: true,
          staffColor: 0xff5c7c,
        }),
      },
      // 12 Hilarious Self-Aware Isekai Side-Quest NPCs
      {
        id: 'npc_barnaby',
        name: 'Barnaby the Watchman',
        race: 'Human',
        title: 'Paranoid Road-Spotter',
        x: 8,
        z: 4,
        r: 3.3,
        mh: 2.7,
        model: this.buildHumanoid({
          skin: 0xefc39e,
          primary: 0x4b6e42,
          accent: 0xd9a84e,
          hair: 0x5c3c24,
        }),
      },
      {
        id: 'npc_vane',
        name: 'Merchant Vane',
        race: 'Human',
        title: 'Purveyor of "Relics"',
        x: -12,
        z: -4,
        r: 3.3,
        mh: 2.75,
        model: this.buildHumanoid({
          skin: 0xeab996,
          primary: 0x6b2f5c,
          accent: 0xf2cb63,
          hair: 0x2a1f2d,
          robed: true,
        }),
      },
      {
        id: 'npc_snipps',
        name: 'Barber Snipps',
        race: 'Human',
        title: 'Stylist to Heroes',
        x: 12,
        z: -10,
        r: 3.3,
        mh: 2.7,
        model: this.buildHumanoid({
          skin: 0xf4caa5,
          primary: 0x2e6f95,
          accent: 0xf4f4f8,
          hair: 0xf08c32,
          sX: 0.94,
          sY: 1.02,
        }),
      },
      {
        id: 'npc_aelindor',
        name: 'Lord Aelindor',
        race: 'Elf',
        title: 'Keeper of Silken Locks',
        x: -84,
        z: 8,
        r: 3.4,
        mh: 3.0,
        model: this.buildHumanoid({
          skin: 0xfae3ce,
          primary: 0x265c4b,
          accent: 0xf0d680,
          hair: 0xfff0a8,
          sX: 0.9,
          sY: 1.14,
          robed: true,
          ears: true,
        }),
      },
      {
        id: 'npc_pip',
        name: 'Nurse Pip',
        race: 'Fairy',
        title: 'Glade Alchemist',
        x: -164,
        z: -18,
        r: 3.4,
        mh: 2.7,
        hasWings: true,
        model: this.buildHumanoid({
          skin: 0xfceeff,
          primary: 0xe665a5,
          accent: 0xffffff,
          hair: 0x7ef2e2,
          sX: 0.84,
          sY: 0.92,
          robed: true,
          ears: true,
        }),
      },
      {
        id: 'npc_bramble',
        name: 'Sir Bramble the Bold',
        race: 'Fairy',
        title: '6-Inch Knight Errant',
        x: -178,
        z: -2,
        r: 3.5,
        mh: 1.85,
        hasWings: true,
        model: this.buildHumanoid({
          skin: 0xf4e4ff,
          primary: 0x3b82f6,
          accent: 0xf5d060,
          hair: 0xffe484,
          sX: 0.44,
          sY: 0.44,
          ears: true,
        }),
      },
      {
        id: 'npc_borin',
        name: 'Master Smith Borin',
        race: 'Dwarf',
        title: 'Nemesis of Walnuts',
        x: 100,
        z: 6,
        r: 3.4,
        mh: 2.35,
        model: this.buildHumanoid({
          skin: 0xe4ae8b,
          primary: 0x803526,
          accent: 0x9aa4b4,
          hair: 0x52311f,
          sX: 1.26,
          sY: 0.8,
          beard: true,
        }),
      },
      {
        id: 'npc_grog',
        name: 'Grog the Colossal',
        race: 'Giant',
        title: 'Terrified Titan',
        x: 173,
        z: 44,
        r: 5.0,
        mh: 7.1,
        onBoulder: true,
        model: this.buildHumanoid({
          skin: 0xc29e80,
          primary: 0x4b5e73,
          accent: 0xe8eff5,
          hair: 0x3b424d,
          sX: 2.05,
          sY: 2.15,
          beard: true,
        }),
      },
      {
        id: 'npc_zibble',
        name: 'Imp Zibble',
        race: 'Demon',
        title: 'Infernal HR Representative',
        x: 54,
        z: 94,
        r: 3.4,
        mh: 2.1,
        model: this.buildHumanoid({
          skin: 0xd94452,
          primary: 0x262936,
          accent: 0xd9b862,
          hair: 0x1a1721,
          sX: 0.64,
          sY: 0.64,
          horns: true,
        }),
      },
      {
        id: 'npc_fenrir',
        name: 'Fenrir the Proud',
        race: 'Demi-Human',
        title: 'Definitely Not a Good Boy',
        x: -56,
        z: 126,
        r: 3.5,
        mh: 2.95,
        model: this.buildHumanoid({
          skin: 0xa89b94,
          primary: 0x3d4f6b,
          accent: 0xdcc078,
          hair: 0x4a4548,
          sX: 1.12,
          sY: 1.08,
          ears: true,
        }),
      },
      {
        id: 'npc_shadowclaw',
        name: 'Shadowclaw the Edgy',
        race: 'Demi-Human',
        title: 'Self-Proclaimed Rival',
        x: -78,
        z: 116,
        r: 3.5,
        mh: 2.9,
        hasCape: true,
        model: this.buildHumanoid({
          skin: 0x6b606e,
          primary: 0x1e1b29,
          accent: 0xb9375e,
          hair: 0x14121c,
          sX: 0.98,
          sY: 1.05,
          ears: true,
        }),
      },
      {
        id: 'npc_pipwick',
        name: 'Pipwick the Auditor',
        race: 'Kobold',
        title: 'Royal Hoard Accountant',
        x: -10,
        z: -60,
        r: 3.5,
        mh: 2.15,
        model: this.buildHumanoid({
          skin: 0xc47b42,
          primary: 0x3b4938,
          accent: 0xf2c95c,
          hair: 0x4f2e18,
          sX: 0.68,
          sY: 0.68,
          horns: true,
        }),
      },
    ];

    for (const d of defs) {
      const y = getTerrainHeight(d.x, d.z);
      d.model.root.position.set(d.x, y, d.z);
      // Add luminous fairy wings to Fairy NPCs
      if (d.id === 'sylphina' || (d as { hasWings?: boolean }).hasWings) {
        const wMat = new THREE.MeshStandardMaterial({
          color: d.id === 'npc_pip' ? 0xffb8e6 : 0xa6ffff,
          emissive: d.id === 'npc_pip' ? 0xe652a8 : 0x4be8e8,
          emissiveIntensity: 0.9,
          transparent: true,
          opacity: 0.68,
          side: THREE.DoubleSide,
          roughness: 0.2,
        });
        const wGeo = new THREE.CircleGeometry(0.68, 6);
        wGeo.scale(1.25, 0.72, 1);
        const wL = new THREE.Mesh(wGeo, wMat);
        wL.position.set(0.45, 1.35, -0.22);
        wL.rotation.y = -0.55;
        const wR = new THREE.Mesh(wGeo, wMat);
        wR.position.set(-0.45, 1.35, -0.22);
        wR.rotation.y = 0.55;
        d.model.body.add(wL, wR);
      }
      // Add dramatic billowing cape to Shadowclaw
      if ((d as { hasCape?: boolean }).hasCape) {
        const capeMat = new THREE.MeshStandardMaterial({
          color: 0x161224,
          emissive: 0x3a0c22,
          emissiveIntensity: 0.35,
          roughness: 0.75,
          side: THREE.DoubleSide,
        });
        const cape = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.25, 0.06), capeMat);
        cape.position.set(0, 0.96, -0.26);
        cape.rotation.x = 0.24;
        cape.castShadow = true;
        d.model.body.add(cape);
      }
      // Place Grog the Colossal Coward perched nervously on top of a granite boulder!
      if ((d as { onBoulder?: boolean }).onBoulder) {
        const boulder = new THREE.Mesh(
          new THREE.DodecahedronGeometry(2.05, 1),
          new THREE.MeshStandardMaterial({ color: 0x747d8c, roughness: 0.92 }),
        );
        boulder.scale.set(1.15, 0.95, 1.15);
        boulder.position.y = 1.15;
        boulder.castShadow = true;
        boulder.receiveShadow = true;
        d.model.root.add(boulder);
        d.model.body.position.y = 2.05;
      }
      const marker = this.makeMarker(d.mh);
      d.model.root.add(marker.root);
      this.group.add(d.model.root);
      if (!d.roamCenter) {
        addCol(d.x, d.z, d.isDragon ? 2.1 : d.race === 'Giant' ? 1.8 : 0.65);
      }
      this.npcs.push({
        id: d.id,
        name: d.name,
        race: d.race,
        title: d.title,
        pos: new THREE.Vector3(d.x, y, d.z),
        radius: d.r,
        yaw: 0,
        isDragon: d.isDragon,
        roamCenter: d.roamCenter,
        roamRadius: d.roamRadius,
        roamSpeed: d.roamSpeed,
        roamPhase: d.roamPhase,
        model: d.model,
        marker,
      });
    }
  }

  update(dt: number, pPos: THREE.Vector3, qm: QuestManager): void {
    this.animTime += dt;
    for (const n of this.npcs) {
      const distToPlayer = Math.hypot(pPos.x - n.pos.x, pPos.z - n.pos.z);
      n.model.root.visible = distToPlayer < 135;
      if (!n.model.root.visible) continue;

      // Gentle patrol for roaming Demi-Human Steppes Beastfolk NPCs (pause when player approaches)
      if (n.roamCenter && n.roamRadius && n.roamSpeed && distToPlayer > 5.0) {
        const ang = (n.roamPhase ?? 0) + this.animTime * n.roamSpeed;
        const nx = n.roamCenter.x + Math.cos(ang) * n.roamRadius;
        const nz = n.roamCenter.z + Math.sin(ang) * n.roamRadius;
        const dx = nx - n.pos.x;
        const dz = nz - n.pos.z;
        if (Math.hypot(dx, dz) > 0.001) {
          n.yaw = lerpAngle(n.yaw, Math.atan2(dx, dz), dt * 4);
        }
        n.pos.set(nx, getTerrainHeight(nx, nz), nz);
        n.model.root.position.copy(n.pos);
        n.model.body.position.y = Math.abs(Math.sin(this.animTime * 6.5)) * 0.09;
      } else {
        n.model.body.position.y = n.id === 'npc_grog' ? 2.05 + Math.sin(this.animTime * 14) * 0.03 : 0;
      }

      if (n.isDragon && n.model.wingL && n.model.wingR) {
        const f = Math.sin(this.animTime * 1.6) * 0.16;
        n.model.wingL.rotation.z = 0.25 + f;
        n.model.wingR.rotation.z = -0.25 - f;
      }
      if (distToPlayer < 9.5) {
        n.yaw = lerpAngle(n.yaw, Math.atan2(pPos.x - n.pos.x, pPos.z - n.pos.z), dt * 4);
      }
      n.model.root.rotation.y = n.yaw;
      const ms = qm.getNPCMarkerState(n.id);
      n.marker.root.visible = Boolean(ms);
      if (ms) {
        n.marker.ex.visible = ms === '!';
        n.marker.qG.visible = ms === '?';
        n.marker.qD.visible = ms === '?dim';
        n.marker.root.position.y = n.marker.baseY + Math.sin(this.animTime * 3.2) * 0.16;
        n.marker.root.rotation.y += dt * 1.8;
      }
    }

    if (this.coalitionGroup.visible) {
      for (const rep of this.coalitionReps) {
        rep.body.position.y = Math.abs(Math.sin(this.animTime * 4.2 + rep.phase)) * 0.22;
      }
    }
  }
}

// =========================================================================
// COMBAT MANAGER (5 ENEMY ARCHETYPES, STAGGER, TELEGRAPHS, LOCK-ON & LOOT)
// =========================================================================
type EnemyKind =
  | 'stalker'
  | 'slime'
  | 'golem'
  | 'brute'
  | 'demon'
  | 'fairy_wisp'
  | 'steppe_raider'
  | 'boss_thaelor'
  | 'boss_lumeria'
  | 'boss_khaz9'
  | 'boss_brogmar'
  | 'boss_vexar'
  | 'boss_kaelen'
  | 'dragon_boss';

export interface EnemyEntity {
  id: string;
  kind: EnemyKind;
  bossId?: BossId;
  bossTitle?: string;
  sealId?: string;
  epicDropId?: string;
  name: string;
  level: number;
  isBoss?: boolean;
  phase: number;
  baseMaxHp: number;
  maxHp: number;
  hp: number;
  atk: number;
  speed: number;
  xp: number;
  gold: number;
  radius: number;
  attackRange: number;
  aggroRange: number;
  lootTable: string[];
  model: {
    root: THREE.Group;
    body: THREE.Group;
    hitMats: THREE.MeshStandardMaterial[];
    telegraphRing: THREE.Mesh;
    telegraphMat: THREE.MeshBasicMaterial;
    dangerGlint: THREE.Group;
    dangerGlintMat: THREE.MeshBasicMaterial;
    wingL?: THREE.Group;
    wingR?: THREE.Group;
    halo?: THREE.Group;
    barHeight: number;
  };
  bar: { wrap: HTMLDivElement; fill: HTMLDivElement } | null;
  pos: THREE.Vector3;
  home: THREE.Vector3;
  targetPos: THREE.Vector3;
  targetYaw: number;
  vel: THREE.Vector3;
  yaw: number;
  dead: boolean;
  permanentlySealed?: boolean;
  koTimer: number;
  respawnTimer: number;
  hitFlash: number;
  staggerTimer: number;
  aggroOverrideTimer: number;
  attackCooldown: number;
  windupTimer: number;
  windupDuration: number;
  fireballCooldown: number;
  specialCooldown: number;
  dashTimer: number;
  dashDir: THREE.Vector3;
  strafeSign: number;
}

export interface LootDrop {
  itemId: string;
  name: string;
  goldAmount?: number;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  radius: number;
  life: number;
}

interface Projectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  dmg: number;
  life: number;
  color: number;
  hitRadius: number;
  sourceName: string;
  homing?: boolean;
  gravity?: number;
}

interface GroundHazard {
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  fillMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  radius: number;
  elapsed: number;
  chargeTime: number;
  dmg: number;
  color: number;
  sourceName: string;
  attacker: EnemyEntity | null;
  kind: 'root_snare' | 'magma_vent' | 'leap_slam' | 'shadow_nova';
}

type PlayerProjectileKind = 'arrow' | 'piercing_arrow' | 'arcane_bolt' | 'fireball';

interface PlayerProjectile {
  kind: PlayerProjectileKind;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  atk: number;
  spec: AttackSpec;
  empowered: boolean;
  pierce: boolean;
  hitEnemyIds: Set<string>;
  homingTargetId: string | null;
  visualOnly: boolean;
}

interface ExpandingShockwave {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  maxScale: number;
}

export class CombatManager {
  readonly group = new THREE.Group();
  readonly enemies: EnemyEntity[] = [];
  readonly bosses: EnemyEntity[] = [];
  readonly projectiles: Projectile[] = [];
  readonly groundHazards: GroundHazard[] = [];
  readonly playerProjectiles: PlayerProjectile[] = [];
  readonly shockwaves: ExpandingShockwave[] = [];
  lootDrops: LootDrop[] = [];
  boss: EnemyEntity | null = null;
  private animTime = 0;
  private bonusCritChance = 0;

  private overlaysEl: HTMLElement;
  private audio: AudioManager;
  private particles: ParticlePool;
  private onEnemyKilled: (enemy: EnemyEntity) => void;
  private onPlayerHit: (rawDmg: number, src: string, attacker: EnemyEntity | null) => void;
  private onImpactJuice: (hitstop: number, shake: number) => void;
  private onSpawnPopup: (pos: THREE.Vector3, text: string, color: string) => void;
  private onWizardBoltHit?: () => void;

  constructor(
    worldGroup: THREE.Group,
    overlaysEl: HTMLElement,
    audio: AudioManager,
    particles: ParticlePool,
    onEnemyKilled: (enemy: EnemyEntity) => void,
    onPlayerHit: (rawDmg: number, src: string, attacker: EnemyEntity | null) => void,
    onImpactJuice: (hitstop: number, shake: number) => void,
    onSpawnPopup: (pos: THREE.Vector3, text: string, color: string) => void,
    onWizardBoltHit?: () => void,
  ) {
    worldGroup.add(this.group);
    this.overlaysEl = overlaysEl;
    this.audio = audio;
    this.particles = particles;
    this.onEnemyKilled = onEnemyKilled;
    this.onPlayerHit = onPlayerHit;
    this.onImpactJuice = onImpactJuice;
    this.onSpawnPopup = onSpawnPopup;
    this.onWizardBoltHit = onWizardBoltHit;
    this.spawnAllEnemies();
  }

  setBonusCritChance(bonus: number): void {
    this.bonusCritChance = clamp(bonus, 0, 0.5);
  }

  getActiveTargetCandidates(): TargetCandidate[] {
    const out: TargetCandidate[] = [];
    for (const e of this.enemies) {
      if (!e.dead) out.push({ id: e.id, x: e.pos.x, z: e.pos.z, radius: e.radius });
    }
    return out;
  }

  getEnemyById(id: string | null): EnemyEntity | null {
    if (!id) return null;
    const e = this.enemies.find((x) => x.id === id);
    return e && !e.dead ? e : null;
  }

  /**
   * Returns the nearest alive Boss within 38m of the player (any of the 6 Wing Bosses or Malakor).
   */
  getActiveBoss(localPos: THREE.Vector3): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestD = 38;
    for (const b of this.bosses) {
      if (b.dead) continue;
      const d = Math.hypot(localPos.x - b.pos.x, localPos.z - b.pos.z);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  /**
   * Marks previously defeated Wing Bosses as sealed/defeated on save load.
   */
  applyDefeatedBosses(defeatedIds: string[] = []): void {
    const defSet = new Set(defeatedIds);
    for (const b of this.bosses) {
      if (!b.bossId) continue;
      const isDefeated = defSet.has(b.bossId);
      b.permanentlySealed = isDefeated;
      if (isDefeated) {
        b.dead = true;
        b.hp = 0;
        b.koTimer = 0;
        b.respawnTimer = 999999;
        b.model.root.visible = false;
      }
    }
  }

  private createBarEl(name: string, lv: number) {
    const wrap = document.createElement('div');
    wrap.className = 'enemy-hp-tag';
    wrap.style.display = 'none';
    wrap.innerHTML = `<div class="enemy-hp-name">${name} <span style="color:#f6dc93">Lv.${lv}</span></div><div class="enemy-hp-bar-bg"><div class="enemy-hp-bar-fill"></div></div>`;
    this.overlaysEl.appendChild(wrap);
    return { wrap, fill: wrap.querySelector('.enemy-hp-bar-fill') as HTMLDivElement };
  }

  private buildMesh(kind: EnemyKind, attackRange: number) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const shadowRad =
      kind === 'dragon_boss'
        ? 2.8
        : kind === 'boss_brogmar' || kind === 'boss_khaz9'
          ? 2.1
          : kind.startsWith('boss_')
            ? 1.55
            : kind === 'brute'
              ? 1.3
              : 0.85;
    root.add(createContactShadow(shadowRad));

    const telegraphMat = new THREE.MeshBasicMaterial({
      color: 0xff4d4d,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const telegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(0.6, attackRange * 0.65), attackRange * 0.95, 24),
      telegraphMat,
    );
    telegraphRing.rotation.x = -Math.PI / 2;
    telegraphRing.position.y = 0.08;
    root.add(telegraphRing);

    const dangerGlintMat = new THREE.MeshBasicMaterial({
      color: 0xff5a22,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dangerGlint = new THREE.Group();
    const glintCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), dangerGlintMat);
    const glintCrossA = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.1), dangerGlintMat);
    const glintCrossB = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 0.1), dangerGlintMat);
    dangerGlint.add(glintCore, glintCrossA, glintCrossB);
    const glintY =
      kind === 'dragon_boss'
        ? 4.3
        : kind === 'boss_brogmar'
          ? 4.4
          : kind.startsWith('boss_')
            ? 3.1
            : kind === 'brute'
              ? 2.5
              : 1.75;
    const glintZ = kind === 'dragon_boss' ? 2.8 : kind.startsWith('boss_') ? 1.4 : 0.75;
    dangerGlint.position.set(0, glintY, glintZ);
    dangerGlint.visible = false;
    body.add(dangerGlint);

    const hitMats: THREE.MeshStandardMaterial[] = [];
    const M = (c: number, o: THREE.MeshStandardMaterialParameters = {}) => {
      const m = new THREE.MeshStandardMaterial({
        color: c,
        roughness: 0.72,
        ...o,
      });
      hitMats.push(m);
      return m;
    };

    if (kind === 'slime') {
      const jelly = M(0x52e87d, {
        emissive: 0x16803c,
        emissiveIntensity: 0.42,
        transparent: true,
        opacity: 0.86,
        roughness: 0.14,
      });
      const blob = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), jelly);
      blob.scale.set(1.15, 0.78, 1.15);
      blob.position.y = 0.34;
      blob.castShadow = true;
      const eyeM = new THREE.MeshStandardMaterial({ color: 0x111520, roughness: 0.2 });
      const eL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), eyeM);
      eL.position.set(0.14, 0.44, 0.42);
      const eR = eL.clone();
      eR.position.x = -0.14;
      body.add(blob, eL, eR);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, barHeight: 1.25 };
    }

    if (kind === 'stalker') {
      const d = M(0x281f38);
      const e = new THREE.MeshStandardMaterial({ color: 0xff6df5, emissive: 0xff2ce6, emissiveIntensity: 1.8 });
      const t = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 1), d);
      t.scale.set(0.85, 1.35, 0.8);
      t.position.y = 1.15;
      t.castShadow = true;
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.5), d);
      h.position.set(0, 1.85, 0.12);
      const eL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.06), e);
      eL.position.set(0.12, 1.88, 0.36);
      const eR = eL.clone();
      eR.position.x = -0.12;
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.65, 5), M(0x523970, { roughness: 0.3, metalness: 0.5 }));
      claw.position.set(-0.55, 1.1, 0.3);
      claw.rotation.x = 0.9;
      body.add(t, h, eL, eR, claw);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, barHeight: 2.55 };
    }

    if (kind === 'fairy_wisp') {
      const coreM = M(0x70f8ff, { emissive: 0x2cd4e8, emissiveIntensity: 1.4, roughness: 0.2 });
      const wingM = M(0xb896ff, { transparent: true, opacity: 0.72, side: THREE.DoubleSide, roughness: 0.25 });
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 1), coreM);
      core.position.y = 1.45;
      core.castShadow = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.055, 6, 18), wingM);
      ring.position.y = 1.45;
      ring.rotation.x = Math.PI * 0.35;
      const wGeo = new THREE.CircleGeometry(0.62, 6);
      const wingL = new THREE.Group();
      wingL.position.set(0.42, 1.55, -0.15);
      wingL.add(new THREE.Mesh(wGeo, wingM));
      const wingR = new THREE.Group();
      wingR.position.set(-0.42, 1.55, -0.15);
      wingR.add(new THREE.Mesh(wGeo, wingM));
      body.add(core, ring, wingL, wingR);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, wingL, wingR, barHeight: 2.45 };
    }

    if (kind === 'golem') {
      const r = M(0x5f6674, { roughness: 0.88 });
      const c = new THREE.MeshStandardMaterial({ color: 0xff8c38, emissive: 0xff5a12, emissiveIntensity: 1.9 });
      const t = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), r);
      t.position.y = 1.45;
      t.castShadow = true;
      const cm = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), c);
      cm.position.set(0, 1.45, 0.72);
      const aL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.3, 0.46), r);
      aL.position.set(1.05, 1.2, 0);
      aL.castShadow = true;
      const aR = aL.clone();
      aR.position.x = -1.05;
      body.add(t, cm, aL, aR);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, barHeight: 2.8 };
    }

    if (kind === 'brute') {
      const sk = M(0x8ea2b8);
      const ar = M(0x4b5c70, { roughness: 0.65, metalness: 0.25 });
      const e = new THREE.MeshStandardMaterial({ color: 0x99e2ff, emissive: 0x38aaff, emissiveIntensity: 1.6 });
      body.scale.setScalar(1.38);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.95, 0.55), ar);
      t.position.y = 1.25;
      t.castShadow = true;
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), sk);
      h.position.y = 1.98;
      const o = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.06), e);
      o.position.set(0, 2.02, 0.25);
      const cl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.09, 1.3, 7), ar);
      cl.position.set(-0.62, 1.15, 0.42);
      cl.rotation.x = 0.65;
      body.add(t, h, o, cl);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, barHeight: 3.45 };
    }

    if (kind === 'demon') {
      const sk = M(0xa62638);
      const d = M(0x1e1724, { metalness: 0.55, roughness: 0.35 });
      const g = new THREE.MeshStandardMaterial({ color: 0xff6e2c, emissive: 0xff3b0f, emissiveIntensity: 1.9 });
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.82, 0.4), d);
      t.position.y = 1.2;
      t.castShadow = true;
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), sk);
      h.position.y = 1.85;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.25, 0.08), g);
      b.position.set(-0.55, 1.25, 0.48);
      b.rotation.x = 0.7;
      body.add(t, h, b);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, barHeight: 2.8 };
    }

    if (kind === 'steppe_raider') {
      const fur = M(0x8c5630);
      const leather = M(0xb84028, { roughness: 0.76 });
      const bone = M(0xf0e6d2, { roughness: 0.55 });
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.86, 0.42), leather);
      t.position.y = 1.2;
      t.castShadow = true;
      const hd = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.52), fur);
      hd.position.set(0, 1.84, 0.08);
      const earL = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 4), fur);
      earL.position.set(0.16, 2.15, 0.02);
      const earR = earL.clone();
      earR.position.x = -0.16;
      const axe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.25, 0.24), bone);
      axe.position.set(-0.56, 1.25, 0.44);
      axe.rotation.x = 0.75;
      body.add(t, hd, earL, earR, axe);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, barHeight: 2.75 };
    }

    // =====================================================================
    // 6 UNIQUE WING BOSS SILHOUETTES
    // =====================================================================
    if (kind === 'boss_thaelor') {
      // Sylvan Warden Thaelor: tall emerald sylvan knight with stag antlers & twin leaf blades
      const armor = M(0x1f6147, { metalness: 0.52, roughness: 0.34 });
      const gold = M(0xdcc278, { metalness: 0.75, roughness: 0.28 });
      const blade = new THREE.MeshStandardMaterial({ color: 0x6bffbe, emissive: 0x24d184, emissiveIntensity: 1.65 });
      body.scale.setScalar(1.42);
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.95, 7), armor);
      legs.position.y = 0.48;
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.05, 0.5), armor);
      torso.position.y = 1.45;
      torso.castShadow = true;
      const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.65, 6), M(0x184231, { roughness: 0.82 }));
      cloak.position.set(0, 1.15, -0.35);
      const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 1), gold);
      head.position.y = 2.24;
      for (const s of [-1, 1]) {
        const antMain = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.95, 5), gold);
        antMain.position.set(s * 0.36, 2.75, -0.05);
        antMain.rotation.z = -s * 0.45;
        const antFork = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.55, 5), gold);
        antFork.position.set(s * 0.58, 2.95, 0.12);
        antFork.rotation.z = -s * 0.12;
        const sw = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.65, 0.22), blade);
        sw.position.set(s * 0.76, 1.25, 0.56);
        sw.rotation.x = 0.78;
        body.add(antMain, antFork, sw);
      }
      body.add(legs, torso, cloak, head);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, barHeight: 4.5 };
    }

    if (kind === 'boss_lumeria') {
      // Arch-Fae Lumeria: levitating radiant arch-fae with 4 crystal prism wings & starlight halo
      const robe = M(0x3a64b8, { emissive: 0x1a3875, emissiveIntensity: 0.55, roughness: 0.35 });
      const skin = M(0xf0e4ff, { roughness: 0.45 });
      const prism = new THREE.MeshStandardMaterial({
        color: 0x9cfaff,
        emissive: 0x45d8ff,
        emissiveIntensity: 1.5,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        roughness: 0.15,
      });
      body.scale.setScalar(1.38);
      const gown = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.1, 10), robe);
      gown.position.y = 1.4;
      gown.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), skin);
      head.position.y = 2.68;
      const halo = new THREE.Group();
      halo.position.set(0, 2.9, -0.15);
      const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.06, 6, 20), prism);
      halo.add(crownRing);
      const wGeo = new THREE.PlaneGeometry(1.75, 1.15);
      wGeo.translate(0.9, 0.15, 0);
      const wingL = new THREE.Group();
      wingL.position.set(0.32, 2.15, -0.35);
      wingL.add(new THREE.Mesh(wGeo, prism));
      const wingR = new THREE.Group();
      wingR.position.set(-0.32, 2.15, -0.35);
      const wR = new THREE.Mesh(wGeo, prism);
      wR.scale.x = -1;
      wingR.add(wR);
      const scepter = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), prism);
      scepter.position.set(-0.85, 2.1, 0.55);
      body.add(gown, head, halo, wingL, wingR, scepter);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, wingL, wingR, halo, barHeight: 4.8 };
    }

    if (kind === 'boss_khaz9') {
      // Runeforged Automaton Khaz-9: towering brass-and-iron steam-rune colossus with furnace core
      const brass = M(0x9e7742, { metalness: 0.78, roughness: 0.3 });
      const iron = M(0x464e5c, { metalness: 0.72, roughness: 0.42 });
      const furnace = new THREE.MeshStandardMaterial({ color: 0xffa638, emissive: 0xff4d00, emissiveIntensity: 2.1 });
      body.scale.setScalar(1.48);
      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.2, 0.58), iron);
      legL.position.set(0.52, 0.6, 0);
      const legR = legL.clone();
      legR.position.x = -0.52;
      const chest = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.45, 1.1), brass);
      chest.position.y = 1.9;
      chest.castShadow = true;
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), furnace);
      core.position.set(0, 1.9, 0.58);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.62, 8), iron);
      head.position.y = 2.9;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.14), furnace);
      visor.position.set(0, 2.92, 0.48);
      for (const s of [-1, 1]) {
        const pauldron = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.72, 6), brass);
        pauldron.position.set(s * 1.15, 2.45, 0);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.55, 0.52), iron);
        arm.position.set(s * 1.22, 1.45, 0.25);
        arm.castShadow = true;
        const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.85, 6), iron);
        chimney.position.set(s * 0.62, 2.95, -0.45);
        body.add(pauldron, arm, chimney);
      }
      body.add(legL, legR, chest, core, head, visor);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, barHeight: 5.1 };
    }

    if (kind === 'boss_brogmar') {
      // Titan Chieftain Brogmar: massive frost-furred mountain titan with monolithic warclub
      const skin = M(0x889fb8, { roughness: 0.72 });
      const fur = M(0xdce8f5, { roughness: 0.9 });
      const plate = M(0x3a4b5e, { metalness: 0.55, roughness: 0.42 });
      const clubMat = M(0x6c7c90, { roughness: 0.85 });
      const frostGlow = new THREE.MeshStandardMaterial({ color: 0x99e0ff, emissive: 0x3ea8ff, emissiveIntensity: 1.7 });
      body.scale.setScalar(1.75);
      const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.15, 7), plate);
      legL.position.set(0.42, 0.58, 0);
      const legR = legL.clone();
      legR.position.x = -0.42;
      const torso = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.25, 0.82), plate);
      torso.position.y = 1.72;
      torso.castShadow = true;
      const mantle = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.48, 0.96), fur);
      mantle.position.y = 2.28;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.58, 0.56), skin);
      head.position.y = 2.75;
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.08, 6, 12), frostGlow);
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 3.04;
      const club = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.14, 2.35, 7), clubMat);
      club.position.set(-0.98, 1.65, 0.65);
      club.rotation.x = 0.65;
      club.castShadow = true;
      body.add(legL, legR, torso, mantle, head, crown, club);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, barHeight: 5.8 };
    }

    if (kind === 'boss_vexar') {
      // Abyssal General Vexar: horned crimson-obsidian dread warlord with flaming greatsword
      const armor = M(0x211528, { metalness: 0.68, roughness: 0.28 });
      const crimson = M(0x9e1b2e, { roughness: 0.55 });
      const fireBlade = new THREE.MeshStandardMaterial({ color: 0xff7a33, emissive: 0xff2b0f, emissiveIntensity: 2.1 });
      body.scale.setScalar(1.48);
      const torso = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.18, 0.58), armor);
      torso.position.y = 1.55;
      torso.castShadow = true;
      const cape = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.85, 0.1), crimson);
      cape.position.set(0, 1.3, -0.38);
      cape.rotation.x = 0.16;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.52, 0.5), armor);
      head.position.y = 2.42;
      for (const s of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.72, 5), crimson);
        horn.position.set(s * 0.34, 2.82, 0);
        horn.rotation.z = -s * 0.48;
        const pauldron = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.65, 5), armor);
        pauldron.position.set(s * 0.74, 2.1, 0);
        pauldron.rotation.z = -s * 0.7;
        body.add(horn, pauldron);
      }
      const sword = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.25, 0.12), fireBlade);
      sword.position.set(-0.85, 1.55, 0.75);
      sword.rotation.x = 0.72;
      body.add(torso, cape, head, sword);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, barHeight: 4.8 };
    }

    if (kind === 'boss_kaelen') {
      // Warlord Kaelen the Fang: wolf-maned beastfolk warlord with dual jagged fang-axes & war-banner
      const fur = M(0x523622, { roughness: 0.85 });
      const armor = M(0x9e6426, { metalness: 0.45, roughness: 0.45 });
      const crimson = M(0xb32c24, { roughness: 0.76 });
      const fangMat = new THREE.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xd99226, emissiveIntensity: 0.95 });
      body.scale.setScalar(1.5);
      const torso = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.15, 0.62), armor);
      torso.position.y = 1.5;
      torso.castShadow = true;
      const mane = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 1), fur);
      mane.position.set(0, 2.18, -0.05);
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.56), fur);
      snout.position.set(0, 2.26, 0.32);
      // Back war-banner pole
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.2, 5), fur);
      pole.position.set(0, 2.65, -0.45);
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.15, 0.06), crimson);
      flag.position.set(0, 3.05, -0.5);
      for (const s of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 4), fur);
        ear.position.set(s * 0.28, 2.75, 0.08);
        const axe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.48, 0.36), fangMat);
        axe.position.set(s * 0.84, 1.35, 0.52);
        axe.rotation.x = 0.78;
        body.add(ear, axe);
      }
      body.add(torso, mane, snout, pole, flag);
      return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, barHeight: 5.0 };
    }

    // Dragon Boss: Malakor, Corrupted Wyrm
    const ob = M(0x1f1728, { metalness: 0.62, roughness: 0.28 });
    const cr = M(0xa81d3d, { emissive: 0x7a0d22, emissiveIntensity: 1.35, roughness: 0.32 });
    const wm = new THREE.MeshStandardMaterial({
      color: 0x3b1224,
      side: THREE.DoubleSide,
      roughness: 0.68,
    });
    hitMats.push(wm);
    body.scale.setScalar(1.38);
    const t = new THREE.Mesh(new THREE.DodecahedronGeometry(1.55, 1), ob);
    t.scale.set(1.05, 0.95, 1.65);
    t.position.set(0, 1.9, -0.3);
    t.castShadow = true;
    const ch = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 1), cr);
    ch.position.set(0, 1.85, 0.72);
    const nk = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.78, 2.2, 8), ob);
    nk.position.set(0, 3.15, 1.2);
    nk.rotation.x = 0.38;
    const hd = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 1.7), ob);
    hd.position.set(0, 4.15, 1.95);
    const tl = new THREE.Mesh(new THREE.ConeGeometry(0.62, 4.8, 7), ob);
    tl.position.set(0, 1.1, -3.5);
    tl.rotation.x = -Math.PI / 2.15;
    body.add(t, ch, nk, hd, tl);
    const wg = new THREE.PlaneGeometry(4.3, 2.7, 2, 1);
    wg.translate(2.15, 0.35, 0);
    const wingL = new THREE.Group();
    wingL.position.set(1.05, 2.7, -0.2);
    wingL.add(new THREE.Mesh(wg, wm));
    const wingR = new THREE.Group();
    wingR.position.set(-1.05, 2.7, -0.2);
    const wR = new THREE.Mesh(wg, wm);
    wR.scale.x = -1;
    wingR.add(wR);
    body.add(wingL, wingR);
    return { root, body, hitMats, telegraphRing, telegraphMat, dangerGlint, dangerGlintMat, wingL, wingR, barHeight: 6.5 };
  }

  private spawnEnemy(cfg: {
    customId?: string;
    kind: EnemyKind;
    bossId?: BossId;
    bossTitle?: string;
    sealId?: string;
    epicDropId?: string;
    name: string;
    level: number;
    isBoss?: boolean;
    x: number;
    z: number;
    maxHp: number;
    atk: number;
    speed: number;
    xp: number;
    gold: number;
    radius: number;
    attackRange: number;
    aggroRange: number;
    lootTable: string[];
  }): void {
    const id = cfg.customId ?? cfg.bossId ?? `e_${this.enemies.length}`;
    const model = this.buildMesh(cfg.kind, cfg.attackRange);
    const y = getTerrainHeight(cfg.x, cfg.z);
    model.root.position.set(cfg.x, y, cfg.z);
    this.group.add(model.root);
    const bar = cfg.isBoss ? null : this.createBarEl(cfg.name, cfg.level);
    const e: EnemyEntity = {
      id,
      ...cfg,
      phase: 1,
      baseMaxHp: cfg.maxHp,
      model,
      bar,
      pos: new THREE.Vector3(cfg.x, y, cfg.z),
      home: new THREE.Vector3(cfg.x, y, cfg.z),
      targetPos: new THREE.Vector3(cfg.x, y, cfg.z),
      targetYaw: 0,
      vel: new THREE.Vector3(),
      yaw: 0,
      hp: cfg.maxHp,
      dead: false,
      koTimer: 0,
      respawnTimer: 0,
      hitFlash: 0,
      staggerTimer: 0,
      aggroOverrideTimer: 0,
      attackCooldown: 0.6,
      windupTimer: 0,
      windupDuration: cfg.isBoss ? 0.58 : cfg.kind === 'golem' ? 0.58 : 0.42,
      fireballCooldown: 2.8,
      specialCooldown: 3.2,
      dashTimer: 0,
      dashDir: new THREE.Vector3(),
      strafeSign: this.enemies.length % 2 === 0 ? 1 : -1,
    };
    this.enemies.push(e);
    if (cfg.isBoss) {
      this.bosses.push(e);
      if (cfg.kind === 'dragon_boss') this.boss = e;
    }
  }

  private spawnAllEnemies(): void {
    // Wing 1A — Elf Forest Shadow Stalkers
    [
      { x: -76, z: -18, lv: 1 },
      { x: -112, z: -10, lv: 1 },
      { x: -102, z: 14, lv: 2 },
      { x: -78, z: 16, lv: 2 },
    ].forEach((p) =>
      this.spawnEnemy({
        kind: 'stalker',
        name: 'Shadow Stalker',
        level: p.lv,
        x: p.x,
        z: p.z,
        maxHp: 55 + p.lv * 18,
        atk: 9 + p.lv * 2,
        speed: 4.5,
        xp: 35 + p.lv * 10,
        gold: 12 + p.lv * 5,
        radius: 0.85,
        attackRange: 2.2,
        aggroRange: 14,
        lootTable: ['health_potion', 'shadow_essence', 'elven_cloak'],
      }),
    );

    // Wing 1B — Fairy Glade Moonlight Wisps
    [
      { x: -164, z: -4, lv: 2 },
      { x: -184, z: -38, lv: 2 },
      { x: -198, z: -6, lv: 3 },
      { x: -176, z: 6, lv: 3 },
    ].forEach((p) =>
      this.spawnEnemy({
        kind: 'fairy_wisp',
        name: 'Twilight Wisp',
        level: p.lv,
        x: p.x,
        z: p.z,
        maxHp: 72 + p.lv * 20,
        atk: 11 + p.lv * 3,
        speed: 4.8,
        xp: 48 + p.lv * 12,
        gold: 18 + p.lv * 6,
        radius: 0.85,
        attackRange: 2.5,
        aggroRange: 15,
        lootTable: ['health_potion', 'sunberry_elixir', 'shadow_essence'],
      }),
    );

    // Wing 2A — Dwarf Mountains Stone Golems
    [
      { x: 76, z: -18, lv: 2 },
      { x: 112, z: -12, lv: 3 },
      { x: 104, z: 14, lv: 3 },
      { x: 80, z: 16, lv: 2 },
    ].forEach((p) =>
      this.spawnEnemy({
        kind: 'golem',
        name: 'Stone Golem',
        level: p.lv,
        x: p.x,
        z: p.z,
        maxHp: 90 + p.lv * 26,
        atk: 13 + p.lv * 3,
        speed: 3.4,
        xp: 52 + p.lv * 14,
        gold: 20 + p.lv * 7,
        radius: 1.15,
        attackRange: 2.6,
        aggroRange: 14,
        lootTable: ['health_potion', 'dwarf_plate', 'shadow_essence'],
      }),
    );

    // Wing 2B — Giant Peaks Frostpeak Brutes (connected via stone bridge)
    [
      { x: 168, z: 48, lv: 3 },
      { x: 194, z: 40, lv: 4 },
      { x: 174, z: 72, lv: 3 },
      { x: 192, z: 68, lv: 4 },
    ].forEach((p) =>
      this.spawnEnemy({
        kind: 'brute',
        name: 'Frostpeak Brute',
        level: p.lv,
        x: p.x,
        z: p.z,
        maxHp: 120 + p.lv * 30,
        atk: 16 + p.lv * 3,
        speed: 4.2,
        xp: 70 + p.lv * 16,
        gold: 28 + p.lv * 8,
        radius: 1.25,
        attackRange: 2.9,
        aggroRange: 15,
        lootTable: ['sunberry_elixir', 'titan_cleaver', 'health_potion'],
      }),
    );

    // Wing 3A — Demon Wastes Abyssal Marauders
    [
      { x: 82, z: 82, lv: 4 },
      { x: 54, z: 98, lv: 5 },
      { x: 52, z: 72, lv: 4 },
      { x: 64, z: 108, lv: 5 },
    ].forEach((p) =>
      this.spawnEnemy({
        kind: 'demon',
        name: 'Abyssal Marauder',
        level: p.lv,
        x: p.x,
        z: p.z,
        maxHp: 145 + p.lv * 34,
        atk: 20 + p.lv * 4,
        speed: 5.1,
        xp: 90 + p.lv * 18,
        gold: 38 + p.lv * 10,
        radius: 0.95,
        attackRange: 2.5,
        aggroRange: 16,
        lootTable: ['abyssal_edge', 'sunberry_elixir', 'demon_aegis'],
      }),
    );

    // Wing 3B — Demi-Human Steppes Fangclaw Raiders
    [
      { x: -34, z: 118, lv: 4 },
      { x: -56, z: 100, lv: 4 },
      { x: -84, z: 122, lv: 5 },
      { x: -72, z: 150, lv: 5 },
    ].forEach((p) =>
      this.spawnEnemy({
        kind: 'steppe_raider',
        name: 'Fangclaw Raider',
        level: p.lv,
        x: p.x,
        z: p.z,
        maxHp: 148 + p.lv * 32,
        atk: 21 + p.lv * 4,
        speed: 5.4,
        xp: 95 + p.lv * 18,
        gold: 40 + p.lv * 10,
        radius: 1.0,
        attackRange: 2.5,
        aggroRange: 16,
        lootTable: ['sunberry_elixir', 'health_potion', 'titan_cleaver'],
      }),
    );

    // =====================================================================
    // 6 UNIQUE WING BOSSES
    // =====================================================================
    for (const bId of WING_BOSS_IDS) {
      const bd = BOSS_DEFS[bId];
      const isHeavy = bId === 'boss_khaz9' || bId === 'boss_brogmar';
      this.spawnEnemy({
        kind: bId,
        bossId: bId,
        bossTitle: bd.title,
        sealId: bd.sealId,
        epicDropId: bd.epicDropId,
        name: bd.name,
        level: bd.level,
        isBoss: true,
        x: bd.arenaPos.x,
        z: bd.arenaPos.z,
        maxHp: bd.maxHp,
        atk: bd.atk,
        speed: bd.speed,
        xp: bd.xpReward,
        gold: bd.goldReward,
        radius: isHeavy ? 1.85 : 1.35,
        attackRange: bId === 'boss_lumeria' ? 4.4 : isHeavy ? 4.2 : 3.5,
        aggroRange: 22,
        lootTable: [bd.epicDropId, 'sunberry_elixir'],
      });
    }

    // Endgame Boss — Malakor, Corrupted Wyrm (Multi-Phase Finale)
    const mal = BOSS_DEFS.boss_malakor;
    this.spawnEnemy({
      kind: 'dragon_boss',
      bossId: 'boss_malakor',
      bossTitle: mal.title,
      epicDropId: mal.epicDropId,
      name: mal.name,
      level: mal.level,
      isBoss: true,
      x: mal.arenaPos.x,
      z: mal.arenaPos.z,
      maxHp: mal.maxHp,
      atk: mal.atk,
      speed: mal.speed,
      xp: mal.xpReward,
      gold: mal.goldReward,
      radius: 2.6,
      attackRange: 4.8,
      aggroRange: 24,
      lootTable: ['dragonheart_blade', 'dragon_scale'],
    });

    // =====================================================================
    // PHASE 2B HILARIOUS SIDE-QUEST ENEMIES
    // =====================================================================
    // Side Quest #6 (Fairy Glade): Sir Bramble's Spark-Sprite Champion
    this.spawnEnemy({
      customId: 'sq_fairy_duelist',
      kind: 'fairy_wisp',
      name: "Bramble's Spark-Sprite",
      level: 2,
      x: -184,
      z: -2,
      maxHp: 58,
      atk: 8,
      speed: 4.5,
      xp: 45,
      gold: 25,
      radius: 0.78,
      attackRange: 2.3,
      aggroRange: 10,
      lootTable: ['health_potion'],
    });

    // Side Quest #8 (Giant Peaks): Totally Harmless Doorstep Slime terrifying Grog
    this.spawnEnemy({
      customId: 'sq_harmless_slime',
      kind: 'slime',
      name: 'Harmless Doorstep Slime',
      level: 1,
      x: 176,
      z: 48,
      maxHp: 30,
      atk: 2,
      speed: 1.9,
      xp: 25,
      gold: 15,
      radius: 0.55,
      attackRange: 1.8,
      aggroRange: 8,
      lootTable: ['health_potion'],
    });

    // Side Quest #12 (Dragon Realm): 3 Rogue Hoard Drakes dodging taxes
    [
      { id: 'drake_tax_1', x: 14, z: -78 },
      { id: 'drake_tax_2', x: -14, z: -78 },
      { id: 'drake_tax_3', x: 12, z: -96 },
    ].forEach((d) =>
      this.spawnEnemy({
        customId: d.id,
        kind: 'demon',
        name: 'Rogue Hoard Drake',
        level: 5,
        x: d.x,
        z: d.z,
        maxHp: 130,
        atk: 18,
        speed: 5.0,
        xp: 95,
        gold: 55,
        radius: 0.95,
        attackRange: 2.5,
        aggroRange: 14,
        lootTable: ['sunberry_elixir', 'health_potion'],
      }),
    );
  }

  setActivePartySize(activePlayerCount: number): void {
    for (const b of this.bosses) {
      const scaledMax = computeScaledBossMaxHp(b.baseMaxHp, activePlayerCount);
      if (scaledMax === b.maxHp) continue;
      const ratio = b.maxHp > 0 ? b.hp / b.maxHp : 1;
      b.maxHp = scaledMax;
      if (!b.dead) {
        b.hp = Math.max(1, Math.round(scaledMax * ratio));
      }
    }
  }

  getSnapshot(): Record<string, EnemyNetSnapshot> {
    const o: Record<string, EnemyNetSnapshot> = {};
    for (const e of this.enemies) {
      o[e.id] = {
        x: +e.pos.x.toFixed(2),
        z: +e.pos.z.toFixed(2),
        yaw: +e.yaw.toFixed(2),
        hp: Math.round(e.hp),
        maxHp: e.isBoss ? e.maxHp : undefined,
        phase: e.isBoss ? e.phase : undefined,
        dead: e.dead,
      };
    }
    return o;
  }

  applyRemoteSnapshot(snap?: Record<string, EnemyNetSnapshot>): void {
    if (!snap) return;
    for (const e of this.enemies) {
      const s = snap[e.id];
      if (!s) continue;
      const alive = !e.dead;
      if (typeof s.maxHp === 'number' && s.maxHp > 0) {
        e.maxHp = s.maxHp;
      }
      if (typeof s.phase === 'number') {
        e.phase = s.phase;
      }
      if (s.hp < e.hp) e.hitFlash = 0.2;
      e.hp = s.hp;
      e.dead = s.dead;
      e.targetPos.set(s.x, getTerrainHeight(s.x, s.z), s.z);
      e.targetYaw = s.yaw;
      if (!e.dead) {
        e.model.root.visible = true;
        e.model.body.rotation.z = 0;
      }
      if (e.dead && e.bar) e.bar.wrap.style.display = 'none';
      if (alive && e.dead) {
        e.koTimer = 0.4;
        if (e.isBoss) {
          if (e.kind === 'dragon_boss') {
            this.spawnLootOrb(e.pos.x - 1.2, e.pos.z, 'dragonheart_blade');
            this.spawnLootOrb(e.pos.x + 1.2, e.pos.z, 'dragon_scale');
          } else if (e.epicDropId) {
            this.spawnLootOrb(e.pos.x, e.pos.z, e.epicDropId);
          }
        } else if (Math.random() < 0.65) {
          this.spawnLootOrb(e.pos.x, e.pos.z, e.lootTable[Math.floor(Math.random() * e.lootTable.length)]);
        }
        this.onEnemyKilled(e);
      }
    }
  }

  applyDamageToEnemy(
    e: EnemyEntity,
    dmg: number,
    isCrit: boolean,
    fromPos: THREE.Vector3 | null,
    spec?: AttackSpec,
  ): void {
    if (!e || e.dead) return;
    e.hp -= dmg;
    e.hitFlash = 0.22;
    this.audio.playHit(isCrit);

    const isHeavy = spec?.kind === 'heavy';
    const isFinisher = spec?.kind === 'light3';
    const burstCount = isHeavy ? 24 : isCrit || isFinisher ? 18 : 12;
    const burstCol = isHeavy ? 0xffc852 : isCrit || isFinisher ? 0xffa847 : 0xffe999;
    if (fromPos) {
      this.particles.burstDirectional(
        e.pos.x,
        e.pos.y + 1.35,
        e.pos.z,
        e.pos.x - fromPos.x,
        e.pos.z - fromPos.z,
        burstCount,
        burstCol,
        isHeavy ? 7.6 : 6.2,
        isHeavy ? 1.25 : 0.95,
      );
    } else {
      this.particles.burst(e.pos.x, e.pos.y + 1.4, e.pos.z, burstCount, burstCol, 5.6, isHeavy ? 1.35 : 1.0);
    }

    // Stagger / Guard Break interrupt on enemy windup or heavy/finisher impact
    let interrupted = false;
    if (spec?.staggersEnemy && (!e.isBoss || e.windupTimer > 0)) {
      if (e.windupTimer > 0) {
        e.windupTimer = 0;
        e.model.telegraphMat.opacity = 0;
        e.model.dangerGlint.visible = false;
        interrupted = true;
      }
      e.staggerTimer = Math.max(e.staggerTimer, e.isBoss ? 0.42 : 0.8);
      if (interrupted || spec.breaksGuard) {
        this.audio.playStagger();
        this.onSpawnPopup(
          new THREE.Vector3(e.pos.x, e.pos.y + e.model.barHeight + 0.45, e.pos.z),
          spec.breaksGuard ? 'GUARD BREAK!' : 'STAGGER!',
          '#ffd25a',
        );
      }
    }

    if (fromPos) {
      const dx = e.pos.x - fromPos.x;
      const dz = e.pos.z - fromPos.z;
      const d = Math.hypot(dx, dz) || 1;
      const kbBase = e.isBoss ? 1.8 : 6.6;
      const kb = kbBase * (spec?.knockbackMult ?? 1.0);
      e.vel.x += (dx / d) * kb;
      e.vel.z += (dz / d) * kb;
    }

    const useCritStyle = isCrit || isHeavy || isFinisher;
    this.onSpawnPopup(
      new THREE.Vector3(e.pos.x, e.pos.y + e.model.barHeight * 0.85, e.pos.z),
      isCrit ? `CRIT -${dmg}!` : isHeavy ? `CLEAVE -${dmg}!` : isFinisher ? `FINISH -${dmg}!` : `-${dmg}`,
      useCritStyle ? '#ffd24d' : '#fff4d4',
    );
    const killed = e.hp <= 0;
    const hitstop = killed ? 0.055 : isCrit ? Math.max(0.038, spec?.hitstop ?? 0.03) : (spec?.hitstop ?? 0.02);
    const shake = killed ? 0.5 : isCrit ? Math.max(0.36, spec?.shake ?? 0.24) : (spec?.shake ?? 0.18);
    this.onImpactJuice(hitstop, shake);
    if (killed) this.killEnemy(e);
  }

  staggerEnemyFromParry(
    e: EnemyEntity | null,
    playerPos: THREE.Vector3,
    durationOverride = PARRY_STAGGER_DURATION,
  ): void {
    if (!e || e.dead) return;
    e.windupTimer = 0;
    e.model.telegraphMat.opacity = 0;
    e.model.dangerGlint.visible = false;
    e.staggerTimer = Math.max(e.staggerTimer, e.isBoss ? Math.min(1.1, durationOverride * 0.6) : durationOverride);
    e.hitFlash = 0.25;
    const dx = e.pos.x - playerPos.x;
    const dz = e.pos.z - playerPos.z;
    const d = Math.hypot(dx, dz) || 1;
    const kb = e.isBoss ? 2.5 : 8.2;
    e.vel.x += (dx / d) * kb;
    e.vel.z += (dz / d) * kb;
    this.particles.burstDirectional(
      (playerPos.x + e.pos.x) * 0.5,
      playerPos.y + 1.35,
      (playerPos.z + e.pos.z) * 0.5,
      dx,
      dz,
      22,
      0xffe066,
      7.4,
      1.15,
    );
    this.onSpawnPopup(
      new THREE.Vector3(e.pos.x, e.pos.y + e.model.barHeight + 0.45, e.pos.z),
      'STAGGERED!',
      '#ffe066',
    );
  }

  spawnShockwaveRing(x: number, y: number, z: number, colorHex: number, maxRadius: number, duration = 0.48): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.95, 28), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.14, z);
    this.group.add(mesh);
    this.shockwaves.push({
      mesh,
      mat,
      life: duration,
      maxLife: duration,
      maxScale: Math.max(1.2, maxRadius),
    });
  }

  private buildPlayerProjectileMesh(kind: PlayerProjectileKind): THREE.Group {
    const g = new THREE.Group();
    if (kind === 'arrow' || kind === 'piercing_arrow') {
      const isPiercing = kind === 'piercing_arrow';
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.022, 1.15, 6),
        new THREE.MeshStandardMaterial({
          color: isPiercing ? 0xffe484 : 0xa06b3b,
          emissive: isPiercing ? 0xffb830 : 0x000000,
          emissiveIntensity: isPiercing ? 1.5 : 0,
          roughness: 0.45,
        }),
      );
      shaft.rotation.x = Math.PI / 2;
      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.06, 0.24, 4),
        new THREE.MeshStandardMaterial({
          color: isPiercing ? 0xfff3c4 : 0xdbe6f4,
          emissive: isPiercing ? 0x67e8f9 : 0x38bdf8,
          emissiveIntensity: isPiercing ? 1.8 : 0.45,
          metalness: 0.85,
          roughness: 0.2,
        }),
      );
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 0.64;
      const fletch = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.02, 0.24),
        new THREE.MeshBasicMaterial({ color: isPiercing ? 0x67e8f9 : 0x4ade80 }),
      );
      fletch.position.z = -0.46;
      const fletchV = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.18, 0.24),
        new THREE.MeshBasicMaterial({ color: isPiercing ? 0x67e8f9 : 0x4ade80 }),
      );
      fletchV.position.z = -0.46;
      g.add(shaft, tip, fletch, fletchV);
    } else if (kind === 'arcane_bolt') {
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 1),
        new THREE.MeshStandardMaterial({
          color: 0xa5f3fc,
          emissive: 0x3b82f6,
          emissiveIntensity: 2.1,
          roughness: 0.15,
        }),
      );
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.04, 6, 16),
        new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.85 }),
      );
      g.add(core, halo);
    } else {
      // Wizard Explosive Fireball + dynamic emissive PointLight
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.46, 1),
        new THREE.MeshStandardMaterial({
          color: 0xffb347,
          emissive: 0xff4500,
          emissiveIntensity: 2.4,
          roughness: 0.2,
        }),
      );
      const corona = new THREE.Mesh(
        new THREE.SphereGeometry(0.64, 12, 10),
        new THREE.MeshBasicMaterial({
          color: 0xff7b24,
          transparent: true,
          opacity: 0.36,
          depthWrite: false,
        }),
      );
      const light = new THREE.PointLight(0xff6b24, 2.6, 12);
      g.add(core, corona, light);
    }
    return g;
  }

  spawnPlayerProjectile(opts: {
    kind: PlayerProjectileKind;
    origin: THREE.Vector3;
    dir: THREE.Vector3;
    atk: number;
    spec: AttackSpec;
    empowered: boolean;
    homingTargetId?: string | null;
    visualOnly?: boolean;
  }): void {
    const speed =
      opts.kind === 'piercing_arrow'
        ? 42
        : opts.kind === 'arrow'
          ? 36
          : opts.kind === 'arcane_bolt'
            ? 28
            : 23;
    const mesh = this.buildPlayerProjectileMesh(opts.kind);
    mesh.position.copy(opts.origin);
    const dirNorm = opts.dir.clone().normalize();
    mesh.lookAt(opts.origin.clone().add(dirNorm));
    this.group.add(mesh);

    this.playerProjectiles.push({
      kind: opts.kind,
      mesh,
      pos: opts.origin.clone(),
      vel: dirNorm.multiplyScalar(speed),
      life: opts.kind === 'fireball' ? 1.8 : 1.45,
      atk: opts.atk,
      spec: opts.spec,
      empowered: opts.empowered,
      pierce: opts.kind === 'piercing_arrow',
      hitEnemyIds: new Set<string>(),
      homingTargetId: opts.homingTargetId ?? null,
      visualOnly: Boolean(opts.visualOnly),
    });
  }

  spawnRemoteProjectileVisual(evt: RemoteProjectileEvent): void {
    const origin = new THREE.Vector3(evt.x, evt.y, evt.z);
    if (evt.kind === 'shield_slam') {
      this.spawnShockwaveRing(evt.x, evt.y, evt.z, 0xf6c959, TANK_SLAM_RADIUS, 0.5);
      this.particles.burst(evt.x, evt.y + 0.35, evt.z, 22, 0xffd268, 6.2, 1.15, 7.0);
      this.audio.playShieldSlam();
      return;
    }
    const dir = new THREE.Vector3(evt.dx, evt.dy, evt.dz);
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
    this.spawnPlayerProjectile({
      kind: evt.kind,
      origin,
      dir,
      atk: 1,
      spec: ATTACK_SPECS.light1,
      empowered: false,
      visualOnly: true,
    });
  }

  executeTankShieldSlam(
    playerPos: THREE.Vector3,
    facingYaw: number,
    atk: number,
    empowered: boolean,
    net: NetworkManager,
  ): boolean {
    const slamX = playerPos.x + Math.sin(facingYaw) * 1.65;
    const slamZ = playerPos.z + Math.cos(facingYaw) * 1.65;
    const slamY = getTerrainHeight(slamX, slamZ);
    const center = new THREE.Vector3(slamX, slamY, slamZ);
    this.spawnShockwaveRing(slamX, slamY, slamZ, 0xf6c959, TANK_SLAM_RADIUS, 0.52);
    this.particles.burst(slamX, slamY + 0.35, slamZ, 28, 0xffd268, 6.8, 1.25, 8.0);
    this.audio.playShieldSlam();
    this.onImpactJuice(0.042, 0.52);

    const spec = TANK_ATTACK_SPECS.heavy;
    let hitAny = false;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dist = Math.hypot(e.pos.x - slamX, e.pos.z - slamZ);
      if (dist > TANK_SLAM_RADIUS + e.radius) continue;
      hitAny = true;
      e.aggroOverrideTimer = 6.5;
      e.staggerTimer = Math.max(e.staggerTimer, e.isBoss ? 0.7 : TANK_SLAM_STUN_DURATION);
      e.windupTimer = 0;
      e.model.telegraphMat.opacity = 0;
      e.model.dangerGlint.visible = false;

      const { damage: dmg, isCrit } = computeAttackDamage(
        atk,
        spec,
        empowered,
        Math.random(),
        Math.random(),
        this.bonusCritChance,
      );
      if (net.connected && !net.isHost) {
        e.hitFlash = 0.22;
        this.audio.playHit(isCrit);
        this.onSpawnPopup(
          new THREE.Vector3(e.pos.x, e.pos.y + e.model.barHeight + 0.4, e.pos.z),
          'STUNNED!',
          '#ffd25a',
        );
        net.sendEnemyHit(e.id, dmg, isCrit);
      } else {
        this.applyDamageToEnemy(e, dmg, isCrit, center, spec);
        this.onSpawnPopup(
          new THREE.Vector3(e.pos.x, e.pos.y + e.model.barHeight + 0.55, e.pos.z),
          'STUNNED · TAUNTED!',
          '#ffd25a',
        );
      }
    }
    return hitAny;
  }

  executeArcaneParryPulse(playerPos: THREE.Vector3): void {
    this.spawnShockwaveRing(playerPos.x, playerPos.y, playerPos.z, 0x67e8f9, WIZARD_PARRY_KNOCKBACK_RADIUS, 0.45);
    this.particles.burst(playerPos.x, playerPos.y + 1.1, playerPos.z, 24, 0x7dd3fc, 7.2, 1.1, 4.0);
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.pos.x - playerPos.x;
      const dz = e.pos.z - playerPos.z;
      const d = Math.hypot(dx, dz);
      if (d > WIZARD_PARRY_KNOCKBACK_RADIUS + e.radius) continue;
      const inv = 1 / Math.max(0.01, d);
      const kb = e.isBoss ? 3.0 : 10.5;
      e.vel.x += dx * inv * kb;
      e.vel.z += dz * inv * kb;
      e.windupTimer = 0;
      e.model.telegraphMat.opacity = 0;
      e.model.dangerGlint.visible = false;
      e.staggerTimer = Math.max(e.staggerTimer, e.isBoss ? 0.8 : 1.4);
      this.onSpawnPopup(
        new THREE.Vector3(e.pos.x, e.pos.y + e.model.barHeight + 0.4, e.pos.z),
        'WARD PULSE!',
        '#7dd3fc',
      );
    }
  }

  private detonateFireball(p: PlayerProjectile, net?: NetworkManager): void {
    const splashRadius = 4.9;
    this.spawnShockwaveRing(p.pos.x, getTerrainHeight(p.pos.x, p.pos.z), p.pos.z, 0xff6b24, splashRadius, 0.48);
    this.particles.burst(p.pos.x, p.pos.y, p.pos.z, 30, 0xff7b24, 7.6, 1.35, 6.0);
    this.audio.playArcaneFireball();
    if (p.visualOnly) return;

    this.onImpactJuice(0.036, 0.42);
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dist = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
      if (dist > splashRadius + e.radius) continue;
      const { damage: dmg, isCrit } = computeAttackDamage(
        p.atk,
        p.spec,
        p.empowered,
        Math.random(),
        Math.random(),
        this.bonusCritChance,
      );
      if (net && net.connected && !net.isHost) {
        e.hitFlash = 0.22;
        this.audio.playHit(isCrit);
        this.onSpawnPopup(
          new THREE.Vector3(e.pos.x, e.pos.y + e.model.barHeight * 0.85, e.pos.z),
          isCrit ? `CRIT -${dmg}!` : `NOVA -${dmg}!`,
          '#ff9b42',
        );
        net.sendEnemyHit(e.id, dmg, isCrit);
      } else {
        this.applyDamageToEnemy(e, dmg, isCrit, p.pos, p.spec);
      }
    }
  }

  applyRemoteHit(id: string, dmg: number, isCrit: boolean): void {
    const e = this.enemies.find((x) => x.id === id);
    if (e && !e.dead) this.applyDamageToEnemy(e, dmg, isCrit, null);
  }

  /**
   * Frame-accurate swept-arc sword hit detection tied directly to active blade frames.
   * Each enemy can be struck at most once per swing via hitEnemyIds.
   */
  evaluatePlayerSwordSweep(
    playerPos: THREE.Vector3,
    facingYaw: number,
    atk: number,
    sweep: ActiveSweepSegment,
    hitEnemyIds: Set<string>,
    empowered: boolean,
    net: NetworkManager,
  ): boolean {
    let hitAny = false;
    const { spec, angleA, angleB } = sweep;
    for (const e of this.enemies) {
      if (e.dead || hitEnemyIds.has(e.id)) continue;
      if (
        !isEnemyInSweptArc(
          playerPos.x,
          playerPos.z,
          facingYaw,
          e.pos.x,
          e.pos.z,
          e.radius,
          spec.range,
          angleA,
          angleB,
        )
      ) {
        continue;
      }

      hitEnemyIds.add(e.id);
      hitAny = true;
      const { damage: dmg, isCrit } = computeAttackDamage(
        atk,
        spec,
        empowered,
        Math.random(),
        Math.random(),
        this.bonusCritChance,
      );
      if (net.connected && !net.isHost) {
        e.hitFlash = 0.2;
        this.audio.playHit(isCrit);
        this.particles.burstDirectional(
          e.pos.x,
          e.pos.y + 1.35,
          e.pos.z,
          e.pos.x - playerPos.x,
          e.pos.z - playerPos.z,
          isCrit ? 18 : 12,
          isCrit ? 0xffb84d : 0xffe999,
          6.0,
        );
        this.onSpawnPopup(
          new THREE.Vector3(e.pos.x, e.pos.y + e.model.barHeight * 0.85, e.pos.z),
          isCrit ? `CRIT -${dmg}!` : `-${dmg}`,
          isCrit ? '#ffd24d' : '#fff4d4',
        );
        this.onImpactJuice(spec.hitstop, spec.shake);
        net.sendEnemyHit(e.id, dmg, isCrit);
      } else {
        this.applyDamageToEnemy(e, dmg, isCrit, playerPos, spec);
      }
    }
    return hitAny;
  }

  private killEnemy(e: EnemyEntity): void {
    e.dead = true;
    e.hp = 0;
    e.koTimer = 0.42;
    e.windupTimer = 0;
    e.staggerTimer = 0;
    e.dashTimer = 0;
    e.model.telegraphMat.opacity = 0;
    e.model.dangerGlint.visible = false;
    if (e.bar) e.bar.wrap.style.display = 'none';
    if (e.isBoss && e.sealId) {
      e.permanentlySealed = true;
      e.respawnTimer = 999999;
    } else {
      e.respawnTimer = e.isBoss ? 120 : 35;
    }
    this.particles.burst(e.pos.x, e.pos.y + 1.4, e.pos.z, e.isBoss ? 40 : 22, e.isBoss ? 0xffb347 : 0xc9a0ff, 7.2, 1.4);

    if (e.isBoss) {
      if (e.kind === 'dragon_boss') {
        this.spawnLootOrb(e.pos.x - 1.4, e.pos.z, 'dragonheart_blade');
        this.spawnLootOrb(e.pos.x + 1.4, e.pos.z, 'dragon_scale');
        this.spawnGoldOrb(e.pos.x, e.pos.z + 1.4, 80);
      } else if (e.epicDropId) {
        this.spawnLootOrb(e.pos.x, e.pos.z, e.epicDropId);
        this.spawnGoldOrb(e.pos.x + 1.1, e.pos.z + 0.9, 35);
      }
    } else {
      this.spawnGoldOrb(e.pos.x + 0.65, e.pos.z - 0.4, Math.max(8, Math.round(e.gold * 0.4)));
      if (Math.random() < 0.72) {
        this.spawnLootOrb(e.pos.x - 0.55, e.pos.z + 0.35, e.lootTable[Math.floor(Math.random() * e.lootTable.length)]);
      }
    }
    this.onEnemyKilled(e);
  }

  spawnGoldOrb(x: number, z: number, amount: number): void {
    const goldVal = Math.max(1, Math.round(amount));
    const y = getTerrainHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const coin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.08, 12),
      new THREE.MeshStandardMaterial({
        color: 0xffd75e,
        emissive: 0xd4921c,
        emissiveIntensity: 1.1,
        roughness: 0.22,
        metalness: 0.85,
      }),
    );
    coin.rotation.x = Math.PI / 2;
    coin.position.y = 0.65;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.46, 16),
      new THREE.MeshBasicMaterial({ color: 0xffe073, side: THREE.DoubleSide, transparent: true, opacity: 0.7 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.07;
    g.add(coin, ring);
    this.group.add(g);
    this.lootDrops.push({
      itemId: '__gold__',
      name: `${goldVal} Gold`,
      goldAmount: goldVal,
      mesh: g,
      pos: new THREE.Vector3(x, y, z),
      radius: 2.6,
      life: 90,
    });
  }

  spawnLootOrb(x: number, z: number, itemId: string): void {
    const def = ITEM_DB[itemId];
    if (!def) return;
    const y = getTerrainHeight(x, z);
    const col = RARITY_COLOR[def.rarity] || 0xffffff;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.36, 0),
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 1.4,
        roughness: 0.2,
        metalness: 0.45,
      }),
    );
    orb.position.y = 0.72;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 18),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.75 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    g.add(orb, ring);
    this.group.add(g);
    this.lootDrops.push({ itemId, name: def.name, mesh: g, pos: new THREE.Vector3(x, y, z), radius: 2.5, life: 90 });
  }

  collectLoot(drop: LootDrop): void {
    this.particles.burst(drop.pos.x, drop.pos.y + 0.8, drop.pos.z, 12, 0xffe073, 3.6, 0.85, 4);
    this.group.remove(drop.mesh);
    this.lootDrops = this.lootDrops.filter((d) => d !== drop);
  }

  private spawnBossProjectile(opts: {
    origin: THREE.Vector3;
    vel: THREE.Vector3;
    dmg: number;
    color: number;
    emissive: number;
    size: number;
    hitRadius?: number;
    life?: number;
    sourceName: string;
    homing?: boolean;
    gravity?: number;
  }): void {
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(opts.size, 1),
      new THREE.MeshStandardMaterial({
        color: opts.color,
        emissive: opts.emissive,
        emissiveIntensity: 2.0,
        roughness: 0.25,
      }),
    );
    mesh.position.copy(opts.origin);
    this.group.add(mesh);
    this.audio.playFireball();
    this.projectiles.push({
      mesh,
      pos: opts.origin.clone(),
      vel: opts.vel.clone(),
      dmg: opts.dmg,
      life: opts.life ?? 3.4,
      color: opts.color,
      hitRadius: opts.hitRadius ?? 1.25,
      sourceName: opts.sourceName,
      homing: opts.homing,
      gravity: opts.gravity,
    });
  }

  private spawnGroundHazard(opts: {
    x: number;
    z: number;
    radius: number;
    chargeTime: number;
    dmg: number;
    color: number;
    sourceName: string;
    attacker: EnemyEntity | null;
    kind: GroundHazard['kind'];
  }): void {
    const y = getTerrainHeight(opts.x, opts.z);
    const group = new THREE.Group();
    group.position.set(opts.x, y + 0.1, opts.z);
    const ringMat = new THREE.MeshBasicMaterial({
      color: opts.color,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(opts.radius - 0.3, opts.radius, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    const fillMat = new THREE.MeshBasicMaterial({
      color: opts.color,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fillMesh = new THREE.Mesh(new THREE.CircleGeometry(opts.radius, 24), fillMat);
    fillMesh.rotation.x = -Math.PI / 2;
    fillMesh.scale.setScalar(0.05);
    group.add(ring, fillMesh);
    this.group.add(group);
    this.audio.playTelegraph();
    this.groundHazards.push({
      group,
      fillMesh,
      ringMat,
      fillMat,
      pos: new THREE.Vector3(opts.x, y, opts.z),
      radius: opts.radius,
      elapsed: 0,
      chargeTime: opts.chargeTime,
      dmg: opts.dmg,
      color: opts.color,
      sourceName: opts.sourceName,
      attacker: opts.attacker,
      kind: opts.kind,
    });
  }

  private triggerBossSpecial(e: EnemyEntity, tPos: THREE.Vector3, bDist: number, tLocal: boolean): void {
    const toTarget = _tmpV1.set(tPos.x - e.pos.x, 0, tPos.z - e.pos.z);
    const dist = Math.max(0.01, toTarget.length());
    toTarget.divideScalar(dist);

    if (e.kind === 'boss_thaelor') {
      // Sylvan Warden Thaelor: emerald dash + telegraphed Root-Snare zone
      e.specialCooldown = 4.4;
      e.dashDir.copy(toTarget);
      e.dashTimer = 0.34;
      this.particles.burst(e.pos.x, e.pos.y + 1.4, e.pos.z, 16, 0x45e39e, 5.5, 0.9);
      this.spawnGroundHazard({
        x: tPos.x,
        z: tPos.z,
        radius: 3.6,
        chargeTime: 0.95,
        dmg: Math.round(e.atk * 1.1),
        color: 0x45e39e,
        sourceName: 'Sylvan Root-Snare',
        attacker: e,
        kind: 'root_snare',
      });
      if (tLocal) {
        this.onSpawnPopup(new THREE.Vector3(e.pos.x, e.pos.y + 4.4, e.pos.z), 'ROOT SNARE!', '#6bffbe');
      }
      return;
    }

    if (e.kind === 'boss_lumeria') {
      // Arch-Fae Lumeria: prism beam bolt + 2 homing star orbs
      e.specialCooldown = 3.8;
      const origin = new THREE.Vector3(e.pos.x, e.pos.y + 2.8, e.pos.z);
      const aimDir = new THREE.Vector3(tPos.x - origin.x, tPos.y + 1.1 - origin.y, tPos.z - origin.z).normalize();
      // Fast Prism Beam Bolt
      this.spawnBossProjectile({
        origin,
        vel: aimDir.clone().multiplyScalar(22),
        dmg: Math.round(e.atk * 1.1),
        color: 0x8ef7ff,
        emissive: 0x38d8ff,
        size: 0.45,
        sourceName: 'Prism Beam',
      });
      // Flanking Homing Star Orbs
      for (const side of [-1, 1]) {
        const perp = new THREE.Vector3(-aimDir.z * side, 0.25, aimDir.x * side).normalize();
        const orbDir = aimDir.clone().multiplyScalar(0.7).addScaledVector(perp, 0.7).normalize();
        this.spawnBossProjectile({
          origin: origin.clone().addScaledVector(perp, 1.1),
          vel: orbDir.multiplyScalar(11.5),
          dmg: Math.round(e.atk * 0.85),
          color: 0xd09cff,
          emissive: 0x994dff,
          size: 0.36,
          life: 4.2,
          sourceName: 'Homing Star Orb',
          homing: true,
        });
      }
      return;
    }

    if (e.kind === 'boss_khaz9') {
      // Runeforged Automaton Khaz-9: heavy ground-slam shockwave + 2 erupting magma vents
      e.specialCooldown = 4.6;
      this.spawnShockwaveRing(e.pos.x, e.pos.y, e.pos.z, 0xffa638, 7.2, 0.55);
      this.particles.burst(e.pos.x, e.pos.y + 0.6, e.pos.z, 26, 0xff8024, 6.8, 1.25);
      this.audio.playShieldSlam();
      if (tLocal && bDist <= 6.8) {
        this.onPlayerHit(Math.round(e.atk * 1.15), 'Khaz-9 Ground Slam', e);
      }
      for (const offset of [
        { ox: 0, oz: 0 },
        { ox: (Math.random() - 0.5) * 6, oz: (Math.random() - 0.5) * 6 },
      ]) {
        this.spawnGroundHazard({
          x: tPos.x + offset.ox,
          z: tPos.z + offset.oz,
          radius: 3.4,
          chargeTime: 1.05,
          dmg: Math.round(e.atk * 1.2),
          color: 0xff6b1a,
          sourceName: 'Magma Vent',
          attacker: e,
          kind: 'magma_vent',
        });
      }
      return;
    }

    if (e.kind === 'boss_brogmar') {
      // Titan Chieftain Brogmar: telegraphed lobbed boulder throw!
      e.specialCooldown = 4.2;
      const origin = new THREE.Vector3(e.pos.x, e.pos.y + 4.0, e.pos.z);
      const flightT = clamp(bDist / 16.5, 0.55, 1.35);
      const grav = 18.0;
      const vx = (tPos.x - origin.x) / flightT;
      const vz = (tPos.z - origin.z) / flightT;
      const vy = (tPos.y + 0.8 - origin.y + 0.5 * grav * flightT * flightT) / flightT;
      this.spawnBossProjectile({
        origin,
        vel: new THREE.Vector3(vx, vy, vz),
        dmg: Math.round(e.atk * 1.25),
        color: 0x99b3cc,
        emissive: 0x4580b8,
        size: 0.92,
        hitRadius: 1.85,
        life: 3.0,
        sourceName: "Brogmar's Boulder",
        gravity: grav,
      });
      if (tLocal) {
        this.onSpawnPopup(new THREE.Vector3(e.pos.x, e.pos.y + 5.6, e.pos.z), 'BOULDER THROW!', '#99d0ff');
      }
      return;
    }

    if (e.kind === 'boss_vexar') {
      // Abyssal General Vexar: hellfire dash + sweeping triple flame waves
      e.specialCooldown = 4.0;
      e.dashDir.copy(toTarget);
      e.dashTimer = 0.36;
      const origin = new THREE.Vector3(e.pos.x, e.pos.y + 1.6, e.pos.z);
      const baseYaw = Math.atan2(toTarget.x, toTarget.z);
      for (const spread of [-0.34, 0, 0.34]) {
        const yAng = baseYaw + spread;
        this.spawnBossProjectile({
          origin,
          vel: new THREE.Vector3(Math.sin(yAng) * 16.5, 0, Math.cos(yAng) * 16.5),
          dmg: Math.round(e.atk * 0.95),
          color: 0xff5224,
          emissive: 0xff1e0a,
          size: 0.52,
          hitRadius: 1.45,
          life: 2.2,
          sourceName: 'Hellfire Wave',
        });
      }
      return;
    }

    if (e.kind === 'boss_kaelen') {
      // Warlord Kaelen the Fang: ferocious leap slam + battle-roar shockwave
      e.specialCooldown = 4.3;
      this.spawnShockwaveRing(e.pos.x, e.pos.y, e.pos.z, 0xf5c04e, 6.5, 0.48);
      if (tLocal && bDist <= 5.8) {
        this.onPlayerHit(Math.round(e.atk * 0.9), 'Battle-Roar Shockwave', e);
      }
      e.dashDir.copy(toTarget);
      e.dashTimer = 0.42;
      this.spawnGroundHazard({
        x: tPos.x,
        z: tPos.z,
        radius: 3.9,
        chargeTime: 0.9,
        dmg: Math.round(e.atk * 1.25),
        color: 0xf5c04e,
        sourceName: "Kaelen's Leap Slam",
        attacker: e,
        kind: 'leap_slam',
      });
      if (tLocal) {
        this.onSpawnPopup(new THREE.Vector3(e.pos.x, e.pos.y + 4.9, e.pos.z), 'FANG LEAP!', '#ffd268');
      }
      return;
    }

    if (e.kind === 'dragon_boss') {
      // Malakor, Corrupted Wyrm: Phase 1 fireball; Phase 2 (<50% HP) triple fireball spread + shadow nova!
      const isP2 = e.phase >= 2;
      e.specialCooldown = isP2 ? 2.7 : 3.4;
      const origin = new THREE.Vector3(
        e.pos.x + Math.sin(e.yaw) * 2.5,
        e.pos.y + 4.4,
        e.pos.z + Math.cos(e.yaw) * 2.5,
      );
      const aim = new THREE.Vector3(tPos.x - origin.x, tPos.y + 1.1 - origin.y, tPos.z - origin.z).normalize();
      const spreads = isP2 ? [-0.26, 0, 0.26] : [0];
      for (const sp of spreads) {
        const cos = Math.cos(sp);
        const sin = Math.sin(sp);
        const dir = new THREE.Vector3(aim.x * cos - aim.z * sin, aim.y, aim.x * sin + aim.z * cos).normalize();
        this.spawnBossProjectile({
          origin,
          vel: dir.multiplyScalar(isP2 ? 19.5 : 17.5),
          dmg: isP2 ? 32 : 28,
          color: isP2 ? 0xff3b52 : 0xff6b26,
          emissive: isP2 ? 0xd90f32 : 0xff3b0f,
          size: 0.58,
          sourceName: 'Dragon Fireball',
        });
      }
      if (isP2) {
        this.spawnGroundHazard({
          x: tPos.x,
          z: tPos.z,
          radius: 4.2,
          chargeTime: 1.0,
          dmg: 34,
          color: 0xd93870,
          sourceName: 'Malakor Shadow Nova',
          attacker: e,
          kind: 'shadow_nova',
        });
      }
    }
  }

  resetAll(): void {
    for (const e of this.enemies) {
      e.dead = false;
      e.permanentlySealed = false;
      e.phase = 1;
      e.koTimer = 0;
      e.staggerTimer = 0;
      e.dashTimer = 0;
      e.hp = e.maxHp;
      e.pos.copy(e.home);
      e.vel.set(0, 0, 0);
      e.windupTimer = 0;
      e.model.root.visible = true;
      e.model.body.rotation.set(0, 0, 0);
      e.model.telegraphMat.opacity = 0;
      e.model.dangerGlint.visible = false;
      e.model.root.position.copy(e.pos);
    }
    for (const p of this.projectiles) this.group.remove(p.mesh);
    this.projectiles.length = 0;
    for (const gh of this.groundHazards) this.group.remove(gh.group);
    this.groundHazards.length = 0;
    for (const pp of this.playerProjectiles) this.group.remove(pp.mesh);
    this.playerProjectiles.length = 0;
    for (const sw of this.shockwaves) this.group.remove(sw.mesh);
    this.shockwaves.length = 0;
    for (const d of this.lootDrops) this.group.remove(d.mesh);
    this.lootDrops = [];
  }

  hideAllBars(): void {
    for (const e of this.enemies) {
      if (e.bar) e.bar.wrap.style.display = 'none';
    }
  }

  dispose(): void {
    for (const e of this.enemies) {
      if (e.bar) e.bar.wrap.remove();
    }
  }

  update(
    dt: number,
    localPos: THREE.Vector3,
    remoteList: THREE.Vector3[],
    camera: THREE.PerspectiveCamera,
    isClient: boolean,
    net?: NetworkManager,
  ): { bossNear: boolean; activeBoss: EnemyEntity | null } {
    this.animTime += dt;
    let activeAttackers = 0;

    for (const e of this.enemies) {
      if (e.dead) {
        if (e.koTimer > 0) {
          e.koTimer = Math.max(0, e.koTimer - dt);
          const p = 1 - e.koTimer / 0.42;
          e.model.body.rotation.z = lerp(0, Math.PI * 0.48, p);
          e.model.body.position.y = lerp(0, -0.45, p);
          if (e.koTimer <= 0) {
            e.model.root.visible = false;
            e.model.body.rotation.z = 0;
            e.model.body.position.y = 0;
          }
        }
        if (!isClient && !e.permanentlySealed && (e.respawnTimer -= dt) <= 0) {
          e.dead = false;
          e.phase = 1;
          e.hp = e.maxHp;
          e.pos.copy(e.home);
          e.model.root.position.copy(e.pos);
          e.model.root.visible = true;
        }
        continue;
      }

      const dLoc = Math.hypot(localPos.x - e.pos.x, localPos.z - e.pos.z);
      const maxVisDist = e.isBoss ? 128 : 98;
      if (dLoc > maxVisDist) {
        e.model.root.visible = false;
        if (e.bar) e.bar.wrap.style.display = 'none';
        continue;
      }
      e.model.root.visible = true;

      // Malakor Phase 2 transition (< 50% HP)
      if (e.kind === 'dragon_boss' && e.phase === 1 && e.hp <= e.maxHp * 0.5) {
        e.phase = 2;
        this.spawnShockwaveRing(e.pos.x, e.pos.y, e.pos.z, 0xff2b52, 12.5, 0.72);
        this.particles.burst(e.pos.x, e.pos.y + 3.2, e.pos.z, 38, 0xff2b52, 8.2, 1.45);
        this.audio.playStagger();
        this.onSpawnPopup(
          new THREE.Vector3(e.pos.x, e.pos.y + 6.8, e.pos.z),
          'PHASE 2 · SHADOW ENRAGE!',
          '#ff5274',
        );
      }

      if (e.hitFlash > 0) {
        e.hitFlash = Math.max(0, e.hitFlash - dt);
        for (const m of e.model.hitMats) {
          if (m.emissive) {
            m.emissive.setHex(
              e.hitFlash > 0
                ? 0xff4433
                : e.kind === 'dragon_boss'
                  ? e.phase >= 2
                    ? 0x6b0b24
                    : 0x3b0716
                  : 0x000000,
            );
          }
        }
      }

      if (isClient) {
        e.pos.lerp(e.targetPos, 1 - Math.exp(-10 * dt));
        e.yaw = lerpAngle(e.yaw, e.targetYaw, 1 - Math.exp(-10 * dt));
      } else {
        e.vel.multiplyScalar(Math.exp(-8 * dt));
        e.pos.x += e.vel.x * dt;
        e.pos.z += e.vel.z * dt;
        if (e.attackCooldown > 0) e.attackCooldown -= dt;
        if (e.aggroOverrideTimer > 0) e.aggroOverrideTimer = Math.max(0, e.aggroOverrideTimer - dt);

        if (e.dashTimer > 0) {
          e.dashTimer = Math.max(0, e.dashTimer - dt);
          e.pos.x += e.dashDir.x * (e.speed * 2.55) * dt;
          e.pos.z += e.dashDir.z * (e.speed * 2.55) * dt;
        }

        if (e.staggerTimer > 0) {
          e.staggerTimer = Math.max(0, e.staggerTimer - dt);
          e.model.body.rotation.z = Math.sin(this.animTime * 28) * 0.16;
          e.model.telegraphMat.opacity = 0;
          e.model.dangerGlint.visible = false;
        } else {
          e.model.body.rotation.z = lerp(e.model.body.rotation.z, 0, dt * 10);
          let tPos = localPos;
          let bDist = dLoc;
          let tLocal = true;
          if (e.aggroOverrideTimer <= 0) {
            for (const rp of remoteList) {
              const d = Math.hypot(rp.x - e.pos.x, rp.z - e.pos.z);
              if (d < bDist) {
                bDist = d;
                tPos = rp;
                tLocal = false;
              }
            }
          }
          const dHome = Math.hypot(e.pos.x - e.home.x, e.pos.z - e.home.z);

          if (bDist < e.aggroRange && dHome < (e.isBoss ? 24 : 28)) {
            e.yaw = lerpAngle(e.yaw, Math.atan2(tPos.x - e.pos.x, tPos.z - e.pos.z), dt * 6);

            // Boss signature special abilities (all 6 Wing Bosses + Malakor)
            if (e.isBoss && e.windupTimer <= 0 && (e.specialCooldown -= dt) <= 0 && bDist < 24) {
              this.triggerBossSpecial(e, tPos, bDist, tLocal);
            }

            if (e.windupTimer > 0) {
              activeAttackers++;
              e.windupTimer -= dt;
              const prog = clamp(1 - e.windupTimer / e.windupDuration, 0, 1);
              e.model.body.rotation.x = lerp(0, -0.36, prog);
              e.model.telegraphMat.opacity = 0.28 + prog * 0.58;
              e.model.telegraphRing.scale.setScalar(0.85 + prog * 0.22);

              e.model.dangerGlint.visible = true;
              const glintScale = 0.55 + Math.sin(prog * Math.PI) * 1.15;
              e.model.dangerGlint.scale.setScalar(glintScale);
              e.model.dangerGlint.rotation.z = this.animTime * 9.5;
              e.model.dangerGlintMat.color.setHex(prog > 0.65 ? 0xffaa33 : 0xff3b24);
              e.model.dangerGlintMat.opacity = 0.5 + prog * 0.5;

              if (e.windupTimer <= 0) {
                e.model.body.rotation.x = 0.3;
                e.model.telegraphMat.opacity = 0;
                e.model.dangerGlint.visible = false;
                if (tLocal && bDist <= e.attackRange + 1.2) {
                  this.onPlayerHit(e.atk, e.name, e);
                }
                e.attackCooldown = e.isBoss ? (e.phase >= 2 ? 1.05 : 1.38) : e.kind === 'golem' ? 1.65 : 1.35;
              }
            } else if (bDist <= e.attackRange && e.attackCooldown <= 0 && activeAttackers < 3) {
              e.windupTimer = e.windupDuration;
              activeAttackers++;
              if (tLocal) this.audio.playTelegraph();
            } else if (bDist > e.attackRange * 0.85) {
              e.model.telegraphMat.opacity = 0;
              e.model.dangerGlint.visible = false;
              const dirX = (tPos.x - e.pos.x) / Math.max(0.01, bDist);
              const dirZ = (tPos.z - e.pos.z) / Math.max(0.01, bDist);
              if (e.kind === 'stalker' || e.kind === 'steppe_raider' || e.kind === 'boss_thaelor') {
                const flank = Math.sin(this.animTime * 2.8 + e.home.x) * 0.5 * e.strafeSign;
                e.pos.x += (dirX - dirZ * flank) * e.speed * dt;
                e.pos.z += (dirZ + dirX * flank) * e.speed * dt;
              } else if (e.kind === 'boss_lumeria') {
                // Arch-Fae Lumeria orbits gracefully at mid-range while casting
                const orbit = bDist < 9.5 ? 0.85 * e.strafeSign : 0.35 * e.strafeSign;
                const push = bDist < 6.5 ? -0.45 : 0.75;
                e.pos.x += (dirX * push - dirZ * orbit) * e.speed * dt;
                e.pos.z += (dirZ * push + dirX * orbit) * e.speed * dt;
              } else if (e.kind === 'golem') {
                const surge = Math.sin(this.animTime * 1.9 + e.home.z) > 0.35 ? 1.45 : 0.72;
                e.pos.x += dirX * e.speed * surge * dt;
                e.pos.z += dirZ * e.speed * surge * dt;
              } else if (e.kind === 'demon' || e.kind === 'fairy_wisp') {
                const orbit = bDist < 6.5 ? 0.65 * e.strafeSign : 0.15;
                e.pos.x += (dirX * 0.9 - dirZ * orbit) * e.speed * dt;
                e.pos.z += (dirZ * 0.9 + dirX * orbit) * e.speed * dt;
              } else {
                e.pos.x += dirX * e.speed * dt;
                e.pos.z += dirZ * e.speed * dt;
              }
            }
          } else {
            e.windupTimer = 0;
            e.model.telegraphMat.opacity = 0;
            e.model.dangerGlint.visible = false;
            e.model.body.rotation.x = lerp(e.model.body.rotation.x, 0, dt * 6);
            if (dHome > 2.2) {
              e.pos.x += ((e.home.x - e.pos.x) / dHome) * e.speed * 0.55 * dt;
              e.pos.z += ((e.home.z - e.pos.z) / dHome) * e.speed * 0.55 * dt;
            }
          }
        }
      }

      e.pos.y = getTerrainHeight(e.pos.x, e.pos.z);
      e.model.root.position.copy(e.pos);
      e.model.root.rotation.y = e.yaw;

      if (e.model.wingL && e.model.wingR) {
        const fl = Math.sin(this.animTime * (e.kind === 'boss_lumeria' ? 4.4 : 3.1)) * 0.34;
        e.model.wingL.rotation.z = 0.32 + fl;
        e.model.wingR.rotation.z = -0.32 - fl;
        e.model.body.position.y =
          (e.kind === 'boss_lumeria' ? 0.62 : 0) + Math.sin(this.animTime * 2.5) * 0.18;
      } else {
        e.model.body.position.y = Math.abs(Math.sin(this.animTime * 4.5 + e.home.x)) * 0.08;
      }
      if (e.model.halo) {
        e.model.halo.rotation.z += dt * 1.9;
      }

      if (e.bar) {
        if (dLoc < 22) {
          _projVec.set(e.pos.x, e.pos.y + e.model.barHeight, e.pos.z).project(camera);
          const inFront = _projVec.z >= -1 && _projVec.z <= 1;
          e.bar.wrap.style.display = inFront ? 'block' : 'none';
          if (inFront) {
            e.bar.wrap.style.left = `${(_projVec.x * 0.5 + 0.5) * window.innerWidth}px`;
            e.bar.wrap.style.top = `${(-_projVec.y * 0.5 + 0.5) * window.innerHeight}px`;
            e.bar.fill.style.width = `${clamp((e.hp / e.maxHp) * 100, 0, 100)}%`;
          }
        } else {
          e.bar.wrap.style.display = 'none';
        }
      }
    }

    const activeBoss = this.getActiveBoss(localPos);
    const bossNear = Boolean(activeBoss);

    // Update Telegraphed Ground Hazards (Root-Snare, Magma Vent, Leap Slam, Shadow Nova)
    for (let i = this.groundHazards.length - 1; i >= 0; i--) {
      const gh = this.groundHazards[i];
      gh.elapsed += dt;
      const prog = clamp(gh.elapsed / gh.chargeTime, 0, 1);
      gh.fillMesh.scale.setScalar(Math.max(0.05, prog));
      gh.fillMat.opacity = 0.16 + prog * 0.44;
      gh.ringMat.opacity = 0.55 + Math.sin(prog * Math.PI * 4) * 0.25;
      if (gh.elapsed >= gh.chargeTime) {
        this.spawnShockwaveRing(gh.pos.x, gh.pos.y, gh.pos.z, gh.color, gh.radius * 1.15, 0.45);
        this.particles.burst(gh.pos.x, gh.pos.y + 0.45, gh.pos.z, 24, gh.color, 6.2, 1.15);
        const distP = Math.hypot(localPos.x - gh.pos.x, localPos.z - gh.pos.z);
        if (distP <= gh.radius) {
          this.onPlayerHit(gh.dmg, gh.sourceName, gh.attacker);
        }
        this.group.remove(gh.group);
        this.groundHazards.splice(i, 1);
      }
    }

    // Update Boss Projectiles (Fireballs, Homing Star Orbs, Prism Bolts, Boulders, Flame Waves)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.homing) {
        const desired = _tmpV1
          .set(localPos.x - p.pos.x, localPos.y + 1.0 - p.pos.y, localPos.z - p.pos.z)
          .normalize();
        const spd = p.vel.length();
        p.vel.lerp(desired.multiplyScalar(spd), 1 - Math.exp(-3.4 * dt));
      }
      if (p.gravity) {
        p.vel.y -= p.gravity * dt;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.x += dt * 4.5;
      p.mesh.rotation.y += dt * 3.5;
      if (Math.random() < 0.55) {
        this.particles.burst(p.pos.x, p.pos.y, p.pos.z, 1, p.color, 1.4, 0.75, 1.5);
      }
      const dx = p.pos.x - localPos.x;
      const dy = p.pos.y - (localPos.y + 1.0);
      const dz = p.pos.z - localPos.z;
      const hit = Math.hypot(dx, dy, dz) < p.hitRadius;
      if (hit) {
        this.particles.burst(p.pos.x, p.pos.y, p.pos.z, 18, p.color, 5.8, 1.15);
        this.onPlayerHit(p.dmg, p.sourceName, null);
      }
      const hitGround = p.pos.y <= getTerrainHeight(p.pos.x, p.pos.z) + 0.25;
      if (hitGround && p.gravity && !hit) {
        this.spawnShockwaveRing(p.pos.x, getTerrainHeight(p.pos.x, p.pos.z), p.pos.z, p.color, 3.6, 0.42);
        if (Math.hypot(localPos.x - p.pos.x, localPos.z - p.pos.z) < 3.2) {
          this.onPlayerHit(Math.round(p.dmg * 0.85), p.sourceName, null);
        }
      }
      if (hit || hitGround || p.life <= 0) {
        this.group.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Update Player Class Projectiles (Arrows, Piercing Volley, Homing Arcane Bolts, Fireballs)
    for (let i = this.playerProjectiles.length - 1; i >= 0; i--) {
      const pp = this.playerProjectiles[i];
      pp.life -= dt;

      // Subtle homing steer for Wizard Arcane Bolt
      if (pp.kind === 'arcane_bolt' && !pp.visualOnly) {
        let target = this.getEnemyById(pp.homingTargetId);
        if (!target) {
          let bestD = 12;
          for (const e of this.enemies) {
            if (e.dead) continue;
            const d = Math.hypot(e.pos.x - pp.pos.x, e.pos.z - pp.pos.z);
            if (d < bestD) {
              bestD = d;
              target = e;
            }
          }
        }
        if (target) {
          const desired = _tmpV1
            .set(target.pos.x - pp.pos.x, target.pos.y + 1.2 - pp.pos.y, target.pos.z - pp.pos.z)
            .normalize();
          const speed = pp.vel.length();
          pp.vel.lerp(desired.multiplyScalar(speed), 1 - Math.exp(-7.5 * dt));
        }
      }

      if (pp.kind === 'arrow') {
        pp.vel.y -= 5.2 * dt; // subtle realistic arrow gravity drop
      }

      pp.pos.addScaledVector(pp.vel, dt);
      pp.mesh.position.copy(pp.pos);
      if (pp.kind === 'arrow' || pp.kind === 'piercing_arrow') {
        pp.mesh.lookAt(_tmpV2.copy(pp.pos).add(pp.vel));
      } else {
        pp.mesh.rotation.y += dt * 7.5;
        pp.mesh.rotation.x += dt * 4.5;
      }

      // Wind / spark / flame projectile trails
      if (Math.random() < (pp.kind === 'fireball' ? 0.85 : 0.45)) {
        const trailCol =
          pp.kind === 'fireball'
            ? 0xff7b24
            : pp.kind === 'arcane_bolt'
              ? 0x7dd3fc
              : pp.kind === 'piercing_arrow'
                ? 0xffe066
                : 0xc8f5e0;
        this.particles.burst(pp.pos.x, pp.pos.y, pp.pos.z, 1, trailCol, 1.3, pp.kind === 'fireball' ? 0.85 : 0.45, 0.8);
      }

      let remove = false;
      if (!pp.visualOnly) {
        for (const e of this.enemies) {
          if (e.dead || pp.hitEnemyIds.has(e.id)) continue;
          const hitRad = e.radius + (pp.kind === 'fireball' ? 0.95 : 0.65);
          const dx = e.pos.x - pp.pos.x;
          const dz = e.pos.z - pp.pos.z;
          const dy = e.pos.y + e.model.barHeight * 0.45 - pp.pos.y;
          if (Math.hypot(dx, dz) <= hitRad && Math.abs(dy) <= Math.max(1.8, e.model.barHeight * 0.65)) {
            pp.hitEnemyIds.add(e.id);
            if (pp.kind === 'fireball') {
              this.detonateFireball(pp, net);
              remove = true;
              break;
            }

            const { damage: dmg, isCrit } = computeAttackDamage(
              pp.atk,
              pp.spec,
              pp.empowered,
              Math.random(),
              Math.random(),
              this.bonusCritChance,
            );
            if (pp.kind === 'arcane_bolt') {
              this.onWizardBoltHit?.();
              this.particles.burst(pp.pos.x, pp.pos.y, pp.pos.z, 14, 0x7dd3fc, 5.2, 0.9, 3.0);
            }
            if (net && net.connected && !net.isHost) {
              e.hitFlash = 0.2;
              this.audio.playHit(isCrit);
              this.onSpawnPopup(
                new THREE.Vector3(e.pos.x, e.pos.y + e.model.barHeight * 0.85, e.pos.z),
                isCrit ? `CRIT -${dmg}!` : `-${dmg}`,
                isCrit ? '#ffd24d' : '#fff4d4',
              );
              net.sendEnemyHit(e.id, dmg, isCrit);
            } else {
              this.applyDamageToEnemy(e, dmg, isCrit, pp.pos, pp.spec);
            }

            if (!pp.pierce) {
              remove = true;
              break;
            }
          }
        }
      }

      const hitGround = pp.pos.y <= getTerrainHeight(pp.pos.x, pp.pos.z) + 0.12;
      if (hitGround && pp.kind === 'fireball' && !remove) {
        this.detonateFireball(pp, net);
        remove = true;
      }

      if (remove || hitGround || pp.life <= 0) {
        this.group.remove(pp.mesh);
        this.playerProjectiles.splice(i, 1);
      }
    }

    // Update Expanding Shockwave Rings (Fireball, Tank Shield Slam, Wizard Parry Pulse)
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.group.remove(sw.mesh);
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      sw.mesh.scale.setScalar(0.5 + p * sw.maxScale);
      sw.mat.opacity = (1 - p) * 0.82;
    }

    for (let i = this.lootDrops.length - 1; i >= 0; i--) {
      const d = this.lootDrops[i];
      d.life -= dt;
      d.mesh.children[0].position.y = 0.72 + Math.sin(this.animTime * 3.5 + d.pos.x) * 0.16;
      d.mesh.children[0].rotation.y += dt * 2.2;
      if (d.life <= 0) {
        this.group.remove(d.mesh);
        this.lootDrops.splice(i, 1);
      }
    }

    return { bossNear, activeBoss };
  }
}
