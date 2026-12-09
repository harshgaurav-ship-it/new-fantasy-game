import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { AudioManager } from './audio';
import {
  ARCHER_BACKSTEP_STAMINA_COST,
  ATTACK_BUFFER_WINDOW,
  CombatActionState,
  createCombatActionState,
  DODGE_COOLDOWN,
  DODGE_DURATION,
  DODGE_SPEED,
  DOUBLE_TAP_WINDOW,
  evaluateIncomingHitDefense,
  HEAVY_CHARGE_FULL,
  HEAVY_CHARGE_THRESHOLD,
  selectLockOnTarget,
  selectSoftAttackTarget,
  setBlockingState,
  stepCombatActionState,
  tryStartAttack,
  tryStartDodge,
  WIZARD_BOLT_MANA_GAIN,
  type ActiveSweepSegment,
} from './combatRules';
import { getClassDef, normalizePlayerClass, type PlayerClassId } from './classes';
import { CompanionManager } from './companions';
import {
  computeMaxAllowedCompanions,
  DOWNED_DURATION_SEC,
  MAX_PARTY_PLAYERS,
  REVIVE_HOLD_DURATION_SEC,
  REVIVE_HP_RATIO,
  REVIVE_RANGE_METERS,
} from './coopRules';
import { CombatManager, EnemyEntity, LootDrop, NPCEntity, ParticlePool, PlayerCharacter } from './entities';
import { NetworkManager } from './network';
import { PlayerStats } from './playerStats';
import { QuestManager } from './questManager';
import { SaveManager } from './saveManager';
import { openStoryDialogue } from './storyDialogues';
import { createProceduralTextureBank, type ProceduralTextureBank } from './textures';
import { BedroomScene, Collider, DayNightCycle, FantasyWorld, QuestPickup, WorldInteractable } from './worldScenes';
import { clamp, getTerrainHeight, getZoneAt, ITEM_DB, lerp, lerpAngle, normalizeAngle, TITLE_DB, ZONES } from './worldData';
import {
  clampTouchSensitivity,
  detectMobileEnvironment,
  GRAPHICS_PRESETS,
  loadMobileSettings,
  normalizeGraphicsQuality,
  normalizeTouchMode,
  resolveTouchControlsActive,
  saveMobileSettings,
  type GraphicsQuality,
  type MobileSettings,
  type TouchControlsMode,
} from './mobileSettings';
import { buildMountRig, buildPetRig, type MountRig, type PetRig } from './mountsAndPets3d';
import {
  canFastTravelToWaystone,
  computeMountedMoveSpeed,
  DEFAULT_MOUNT_ID,
  DEFAULT_PET_ID,
  DEFAULT_UNLOCKED_WAYSTONES,
  evaluatePhase5Unlocks,
  getPetPassiveBonuses,
  MOUNT_DEFS,
  normalizeMountId,
  normalizePetId,
  normalizeUnlockedMounts,
  normalizeUnlockedPets,
  normalizeUnlockedWaystones,
  PET_DEFS,
  WAYSTONE_DEFS,
  type MountDef,
  type MountId,
  type PetId,
} from './phase5Data';
import type {
  ChatMessage,
  CompassMarker,
  CoopTransportMode,
  DialogueState,
  GamePhase,
  HUDSnapshot,
  NetPlayerState,
  RunSummary,
  ZoneDef,
  ZoneId,
} from './types';

const _projVec = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _desiredCam = new THREE.Vector3();

interface DamagePopup {
  el: HTMLDivElement;
  pos: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface RemotePlayerVisual {
  char: PlayerCharacter;
  beacon: THREE.Group;
  pos: THREE.Vector3;
  targetPos: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  nameEl: HTMLDivElement;
  lastAnim: string;
  highLod: boolean;
  data: NetPlayerState;
  mountRig: MountRig | null;
  mountId: MountId | null;
  petRig: PetRig | null;
  petId: PetId | null;
  petPos: THREE.Vector3;
  petYaw: number;
}

export type ActiveModal =
  | 'none'
  | 'dialogue'
  | 'questlog'
  | 'inventory'
  | 'mp'
  | 'map'
  | 'pause'
  | 'class_select'
  | 'guild_board';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HUDSnapshot) => void;
  onChatUpdate: (messages: ChatMessage[]) => void;
  onModalChange: (modal: ActiveModal, dialogue: DialogueState | null) => void;
  onFocusChat: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

class InputManager {
  readonly keys = new Set<string>();
  readonly justPressed = new Set<string>();
  readonly justReleased = new Set<string>();
  mouseDX = 0;
  mouseDY = 0;
  wheelDelta = 0;
  pointerLocked = false;
  lightAttackRequested = false;
  heavyAttackRequested = false;
  lockOnRequested = false;
  doubleTapDodge: { mf: number; mr: number } | null = null;
  canLockPointer: () => boolean = () => false;
  allowPointerLock = true;
  virtualMoveX = 0;
  virtualMoveZ = 0;
  virtualSprint = false;

  private lmbDown = false;
  private lmbHoldTime = 0;
  private lmbHeavyFired = false;
  private rmbBlocking = false;
  private rmbJustPressed = false;
  private virtualAttackDown = false;
  private virtualBlockDown = false;
  private virtualInteractDown = false;
  private virtualDodgeRequested = false;
  private virtualJumpRequested = false;
  private pointerLockGraceFrames = 0;
  private mmbDown = false;
  private mmbDragDist = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private lastMoveTapTime: Record<string, number> = {};

  private canvas: HTMLCanvasElement;
  private onKeyDown: (e: KeyboardEvent) => void;
  private onKeyUp: (e: KeyboardEvent) => void;
  private onBlur: () => void;
  private onVisChange: () => void;
  private onPointerLockChange: () => void;
  private onMouseMove: (e: MouseEvent) => void;
  private onWheel: (e: WheelEvent) => void;
  private onMouseDown: (e: MouseEvent) => void;
  private onMouseUp: (e: MouseEvent) => void;
  private onContextMenu: (e: MouseEvent) => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    this.onKeyDown = (e) => {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        if (e.code === 'Escape') (document.activeElement as HTMLElement).blur();
        return;
      }
      if (
        [
          'Space',
          'Tab',
          'AltLeft',
          'AltRight',
          'F5',
          'F9',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
        ].includes(e.code)
      ) {
        e.preventDefault();
      }
      if (!this.keys.has(e.code)) {
        this.justPressed.add(e.code);
        // Double-tap WASD detection for snappy directional dodge roll
        if (e.code === 'KeyW' || e.code === 'KeyS' || e.code === 'KeyA' || e.code === 'KeyD') {
          const now = performance.now() / 1000;
          const prev = this.lastMoveTapTime[e.code] ?? -99;
          if (now - prev <= DOUBLE_TAP_WINDOW) {
            this.doubleTapDodge = {
              mf: e.code === 'KeyW' ? 1 : e.code === 'KeyS' ? -1 : 0,
              mr: e.code === 'KeyD' ? 1 : e.code === 'KeyA' ? -1 : 0,
            };
            this.lastMoveTapTime[e.code] = -99;
          } else {
            this.lastMoveTapTime[e.code] = now;
          }
        }
      }
      this.keys.add(e.code);
    };

    this.onKeyUp = (e) => {
      if (this.keys.has(e.code)) this.justReleased.add(e.code);
      this.keys.delete(e.code);
    };

    this.onBlur = () => this.clearHeld();
    this.onVisChange = () => {
      if (document.hidden) this.clearHeld();
    };
    this.onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      this.pointerLockGraceFrames = 3;
      this.mouseDX = 0;
      this.mouseDY = 0;
    };
    this.onMouseMove = (e) => {
      if (this.pointerLocked) {
        if (this.pointerLockGraceFrames > 0) return;
        this.mouseDX += clamp(e.movementX, -55, 55);
        this.mouseDY += clamp(e.movementY, -55, 55);
      } else if (this.mmbDown) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.mmbDragDist += Math.hypot(dx, dy);
        this.mouseDX += clamp(dx * 1.3, -55, 55);
        this.mouseDY += clamp(dy * 1.3, -55, 55);
      }
    };
    this.onWheel = (e) => {
      this.wheelDelta += Math.sign(e.deltaY);
    };
    this.onMouseDown = (e) => {
      if (!this.canLockPointer()) return;
      const targetEl = e.target as HTMLElement | null;
      // Never swallow clicks aimed at interactive HUD controls (buttons, chat input, etc.)
      if (targetEl && targetEl.closest('button, input, textarea, select, a, [data-ui-interactive]')) {
        return;
      }
      if (e.button === 0) {
        if (this.allowPointerLock && !this.pointerLocked) {
          this.canvas.requestPointerLock?.();
        }
        if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) {
          // Shift + LMB fires immediate Heavy Cleave
          this.heavyAttackRequested = true;
          this.lmbDown = false;
          this.lmbHoldTime = 0;
          this.lmbHeavyFired = true;
        } else {
          this.lmbDown = true;
          this.lmbHoldTime = 0;
          this.lmbHeavyFired = false;
        }
      } else if (e.button === 2) {
        // RMB raises defensive Block / Parry / Arcane Ward or Archer Focused Aim / Backstep
        if (!this.rmbBlocking) this.rmbJustPressed = true;
        this.rmbBlocking = true;
        this.lmbDown = false;
        this.lmbHoldTime = 0;
      } else if (e.button === 1) {
        e.preventDefault();
        if (this.pointerLocked) {
          this.lockOnRequested = true;
        } else {
          this.mmbDown = true;
          this.mmbDragDist = 0;
          this.lastMouseX = e.clientX;
          this.lastMouseY = e.clientY;
        }
      }
    };
    this.onMouseUp = (e) => {
      if (e.button === 0) {
        if (this.lmbDown && !this.lmbHeavyFired && this.canLockPointer()) {
          if (this.lmbHoldTime >= HEAVY_CHARGE_THRESHOLD) {
            this.heavyAttackRequested = true;
          } else {
            this.lightAttackRequested = true;
          }
        }
        this.lmbDown = false;
        this.lmbHoldTime = 0;
        this.lmbHeavyFired = false;
      } else if (e.button === 2) {
        this.rmbBlocking = false;
      } else if (e.button === 1 && this.mmbDown) {
        if (this.mmbDragDist < 8 && this.canLockPointer()) {
          this.lockOnRequested = true;
        }
        this.mmbDown = false;
        this.mmbDragDist = 0;
      }
    };
    this.onContextMenu = (e) => {
      if (this.canLockPointer()) e.preventDefault();
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('wheel', this.onWheel, { passive: true });
  }

  step(dt: number): { justReachedChargeThreshold: boolean } {
    if (this.pointerLockGraceFrames > 0) this.pointerLockGraceFrames--;
    let justReachedChargeThreshold = false;
    if (this.lmbDown && !this.lmbHeavyFired && this.canLockPointer()) {
      const prev = this.lmbHoldTime;
      this.lmbHoldTime += dt;
      if (prev < HEAVY_CHARGE_THRESHOLD && this.lmbHoldTime >= HEAVY_CHARGE_THRESHOLD) {
        justReachedChargeThreshold = true;
      }
      if (this.lmbHoldTime >= HEAVY_CHARGE_FULL) {
        this.heavyAttackRequested = true;
        this.lmbHeavyFired = true;
        this.lmbDown = false;
        this.lmbHoldTime = 0;
      }
    }
    return { justReachedChargeThreshold };
  }

  getChargeProgress(): number {
    if (!this.lmbDown || this.lmbHeavyFired || this.lmbHoldTime < 0.09) return 0;
    return clamp((this.lmbHoldTime - 0.09) / (HEAVY_CHARGE_FULL - 0.09), 0, 1);
  }

  isBlockingHeld(): boolean {
    return this.rmbBlocking && this.canLockPointer();
  }

  consumeRmbJustPressed(): boolean {
    const v = this.rmbJustPressed;
    this.rmbJustPressed = false;
    return v;
  }

  setVirtualMove(moveX: number, moveZ: number, sprinting: boolean): void {
    this.virtualMoveX = clamp(moveX, -1, 1);
    this.virtualMoveZ = clamp(moveZ, -1, 1);
    this.virtualSprint = sprinting;
  }

  addVirtualLook(dx: number, dy: number): void {
    this.mouseDX += clamp(dx, -90, 90);
    this.mouseDY += clamp(dy, -90, 90);
  }

  setVirtualAttackHeld(held: boolean): void {
    if (held) {
      if (!this.virtualAttackDown) {
        this.virtualAttackDown = true;
        this.lmbDown = true;
        this.lmbHoldTime = 0;
        this.lmbHeavyFired = false;
      }
    } else if (this.virtualAttackDown) {
      if (this.lmbDown && !this.lmbHeavyFired && this.canLockPointer()) {
        if (this.lmbHoldTime >= HEAVY_CHARGE_THRESHOLD) {
          this.heavyAttackRequested = true;
        } else {
          this.lightAttackRequested = true;
        }
      }
      this.virtualAttackDown = false;
      this.lmbDown = false;
      this.lmbHoldTime = 0;
      this.lmbHeavyFired = false;
    }
  }

  setVirtualBlockHeld(held: boolean): void {
    if (held) {
      if (!this.rmbBlocking) this.rmbJustPressed = true;
      this.virtualBlockDown = true;
      this.rmbBlocking = true;
      this.virtualAttackDown = false;
      this.lmbDown = false;
      this.lmbHoldTime = 0;
      this.lmbHeavyFired = false;
    } else if (this.virtualBlockDown) {
      this.virtualBlockDown = false;
      this.rmbBlocking = false;
    }
  }

  triggerVirtualDodge(): void {
    this.virtualDodgeRequested = true;
  }

  consumeVirtualDodge(): boolean {
    const v = this.virtualDodgeRequested;
    this.virtualDodgeRequested = false;
    return v;
  }

  triggerVirtualJump(): void {
    this.virtualJumpRequested = true;
  }

  consumeVirtualJump(): boolean {
    const v = this.virtualJumpRequested;
    this.virtualJumpRequested = false;
    return v;
  }

  triggerVirtualLockOn(): void {
    this.lockOnRequested = true;
  }

  setVirtualInteractHeld(held: boolean): void {
    if (held && !this.virtualInteractDown) {
      this.justPressed.add('KeyE');
    }
    this.virtualInteractDown = held;
  }

  isVirtualInteractHeld(): boolean {
    return this.virtualInteractDown;
  }

  clearHeld(): void {
    this.keys.clear();
    this.justPressed.clear();
    this.justReleased.clear();
    this.lightAttackRequested = false;
    this.heavyAttackRequested = false;
    this.lockOnRequested = false;
    this.doubleTapDodge = null;
    this.lmbDown = false;
    this.lmbHoldTime = 0;
    this.lmbHeavyFired = false;
    this.rmbBlocking = false;
    this.rmbJustPressed = false;
    this.virtualMoveX = 0;
    this.virtualMoveZ = 0;
    this.virtualSprint = false;
    this.virtualAttackDown = false;
    this.virtualBlockDown = false;
    this.virtualInteractDown = false;
    this.virtualDodgeRequested = false;
    this.virtualJumpRequested = false;
    this.mmbDown = false;
    this.mmbDragDist = 0;
  }

  isDown(c: string): boolean {
    return this.keys.has(c);
  }

  wasPressed(c: string): boolean {
    return this.justPressed.has(c);
  }

  wasReleased(c: string): boolean {
    return this.justReleased.has(c);
  }

  consumeMouse(): { dx: number; dy: number } {
    const r = { dx: this.mouseDX, dy: this.mouseDY };
    this.mouseDX = 0;
    this.mouseDY = 0;
    return r;
  }

  consumeWheel(): number {
    const w = this.wheelDelta;
    this.wheelDelta = 0;
    return w;
  }

  consumeLightAttack(): boolean {
    const a = this.lightAttackRequested;
    this.lightAttackRequested = false;
    return a;
  }

  consumeHeavyAttack(): boolean {
    const a = this.heavyAttackRequested;
    this.heavyAttackRequested = false;
    return a;
  }

  consumeLockOn(): boolean {
    const a = this.lockOnRequested;
    this.lockOnRequested = false;
    return a;
  }

  consumeDoubleTapDodge(): { mf: number; mr: number } | null {
    const d = this.doubleTapDodge;
    this.doubleTapDodge = null;
    return d;
  }

  endFrame(): void {
    this.justPressed.clear();
    this.justReleased.clear();
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('wheel', this.onWheel);
  }
}

class PlayerController {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  facingYaw = 0;
  isGrounded = true;
  camYaw = 0;
  camPitch = 0.3;
  camDistance = 5.6;
  targetCamDistance = 5.6;
  lastAnimState = 'idle';
  shakeTrauma = 0;

  private stepTimer = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private bufferedAttack: 'light' | 'heavy' | null = null;
  private attackBufferTimer = 0;
  private dodgeBufferTimer = 0;
  private bufferedDodgeDir: { x: number; z: number } | null = null;
  private attackTargetYaw: number | null = null;
  private currentCamPos = new THREE.Vector3(0, 3, 6);
  private currentLookAt = new THREE.Vector3(0, 1.3, 0);
  private character: PlayerCharacter;
  private camera: THREE.PerspectiveCamera;
  private audio: AudioManager;

  constructor(character: PlayerCharacter, camera: THREE.PerspectiveCamera, audio: AudioManager) {
    this.character = character;
    this.camera = camera;
    this.audio = audio;
  }

  teleportTo(x: number, y: number, z: number, yaw = 0): void {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.facingYaw = yaw;
    this.attackTargetYaw = null;
    this.character.root.position.copy(this.position);
    this.character.root.rotation.y = yaw;
    this.currentLookAt.set(x, y + 1.48, z);
  }

  snapCamera(): void {
    this.currentLookAt.set(this.position.x, this.position.y + 1.48, this.position.z);
    const hd = Math.cos(this.camPitch) * this.camDistance;
    const vd = Math.sin(this.camPitch) * this.camDistance;
    this.currentCamPos.set(
      this.currentLookAt.x + Math.sin(this.camYaw) * hd,
      this.currentLookAt.y + vd,
      this.currentLookAt.z + Math.cos(this.camYaw) * hd,
    );
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentLookAt);
  }

  addTrauma(amount: number): void {
    this.shakeTrauma = clamp(this.shakeTrauma + amount, 0, 1);
  }

  applyLunge(yaw: number, speed: number): void {
    this.attackTargetYaw = yaw;
    this.velocity.x = Math.sin(yaw) * speed;
    this.velocity.z = Math.cos(yaw) * speed;
  }

  private resolveCollisions(
    colliders: Collider[],
    bounds?: { minX: number; maxX: number; minZ: number; maxZ: number },
    radLimit?: number,
  ): void {
    const r = 0.42;
    for (const c of colliders) {
      if (c.type === 'circle') {
        const dx = this.position.x - c.x;
        const dz = this.position.z - c.z;
        const d = Math.hypot(dx, dz);
        const m = r + c.r;
        if (d < m && d > 0.0001) {
          const p = (m - d) / d;
          this.position.x += dx * p;
          this.position.z += dz * p;
        }
      } else {
        const cx = clamp(this.position.x, c.minX, c.maxX);
        const cz = clamp(this.position.z, c.minZ, c.maxZ);
        const dx = this.position.x - cx;
        const dz = this.position.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          const d = Math.sqrt(d2) || 0.001;
          const p = (r - d) / d;
          this.position.x += dx * p;
          this.position.z += dz * p;
        }
      }
    }
    if (bounds) {
      this.position.x = clamp(this.position.x, bounds.minX, bounds.maxX);
      this.position.z = clamp(this.position.z, bounds.minZ, bounds.maxZ);
    }
    if (radLimit) {
      const d = Math.hypot(this.position.x, this.position.z);
      if (d > radLimit) {
        this.position.x *= radLimit / d;
        this.position.z *= radLimit / d;
      }
    }
  }

  update(
    dt: number,
    realDt: number,
    input: InputManager,
    combatState: CombatActionState,
    env: {
      allowMovement: boolean;
      allowJump: boolean;
      getGroundY: (x: number, z: number) => number;
      colliders: Collider[];
      bounds?: { minX: number; maxX: number; minZ: number; maxZ: number };
      worldRadiusLimit?: number;
      isIndoor: boolean;
      canSprint: boolean;
      moveSpeedMult?: number;
      dodgeDistMult?: number;
      isAiming?: boolean;
      mounted?: boolean;
      mountDef?: MountDef | null;
      lockTargetPos?: THREE.Vector3 | null;
      onStartAttack: (kind: 'light' | 'heavy') => boolean;
      onStartDodge: (dirX: number, dirZ: number) => boolean;
    },
  ): { isSprinting: boolean; isAttacking: boolean; hSpeed: number } {
    const {
      allowMovement,
      allowJump,
      getGroundY,
      colliders,
      bounds,
      worldRadiusLimit,
      isIndoor,
      canSprint,
      moveSpeedMult = 1,
      dodgeDistMult = 1,
      isAiming = false,
      mounted = false,
      mountDef = null,
      lockTargetPos,
      onStartAttack,
      onStartDodge,
    } = env;

    const { dx, dy } = input.consumeMouse();
    if (allowMovement) {
      const sens = isAiming ? 0.002 : 0.0028;
      this.camYaw -= dx * sens;
      this.camPitch = clamp(this.camPitch + dy * (isAiming ? 0.0018 : 0.0024), isIndoor ? -0.12 : 0.06, 1.12);
    }

    // Gentle camera tracking toward locked-on enemy
    if (allowMovement && lockTargetPos) {
      const toTgtX = lockTargetPos.x - this.position.x;
      const toTgtZ = lockTargetPos.z - this.position.z;
      const desiredCamYaw = Math.atan2(-toTgtX, -toTgtZ);
      this.camYaw = lerpAngle(this.camYaw, desiredCamYaw, 1 - Math.exp(-5.5 * realDt));
    }

    const w = input.consumeWheel();
    if (w !== 0 && allowMovement) {
      this.targetCamDistance = clamp(
        this.targetCamDistance + w * 0.65,
        isIndoor ? 2.4 : 3.2,
        isIndoor ? 4.2 : 10.5,
      );
    }
    const mountDistBonus = mounted && !isIndoor ? 1.15 : 0;
    const desiredDist = isAiming
      ? 3.55
      : Math.min(this.targetCamDistance + mountDistBonus, isIndoor ? 3.8 : 11.6);
    this.camDistance = lerp(this.camDistance, desiredDist, 1 - Math.exp(-10 * realDt));

    let mf = 0;
    let mr = 0;
    if (allowMovement) {
      if (input.isDown('KeyW') || input.isDown('ArrowUp')) mf++;
      if (input.isDown('KeyS') || input.isDown('ArrowDown')) mf--;
      if (input.isDown('KeyD') || input.isDown('ArrowRight')) mr++;
      if (input.isDown('KeyA') || input.isDown('ArrowLeft')) mr--;
      mf += -input.virtualMoveZ;
      mr += input.virtualMoveX;
    }

    const inputMag = Math.min(1, Math.hypot(mf, mr));
    _moveDir.set(
      -Math.sin(this.camYaw) * mf + Math.cos(this.camYaw) * mr,
      0,
      -Math.cos(this.camYaw) * mf - Math.sin(this.camYaw) * mr,
    );
    const hasMove = _moveDir.lengthSq() > 0.001;
    if (hasMove) _moveDir.normalize();

    // Dodge Roll input (Alt, C, Left Ctrl, Touch Dodge, or Double-Tap WASD) with 180ms buffer
    const dtap = allowMovement && !isIndoor ? input.consumeDoubleTapDodge() : null;
    const touchDodge = allowMovement && !isIndoor ? input.consumeVirtualDodge() : false;
    if (
      allowMovement &&
      !isIndoor &&
      (input.wasPressed('AltLeft') ||
        input.wasPressed('AltRight') ||
        input.wasPressed('KeyC') ||
        input.wasPressed('ControlLeft') ||
        touchDodge ||
        dtap !== null)
    ) {
      this.dodgeBufferTimer = ATTACK_BUFFER_WINDOW;
      if (dtap) {
        const dx = -Math.sin(this.camYaw) * dtap.mf + Math.cos(this.camYaw) * dtap.mr;
        const dz = -Math.cos(this.camYaw) * dtap.mf - Math.sin(this.camYaw) * dtap.mr;
        this.bufferedDodgeDir = { x: dx, z: dz };
      } else {
        this.bufferedDodgeDir = null;
      }
    } else {
      this.dodgeBufferTimer = Math.max(0, this.dodgeBufferTimer - dt);
      if (this.dodgeBufferTimer <= 0) this.bufferedDodgeDir = null;
    }
    if (this.dodgeBufferTimer > 0 && allowMovement && !isIndoor) {
      const dX = this.bufferedDodgeDir ? this.bufferedDodgeDir.x : hasMove ? _moveDir.x : Math.sin(this.facingYaw);
      const dZ = this.bufferedDodgeDir ? this.bufferedDodgeDir.z : hasMove ? _moveDir.z : Math.cos(this.facingYaw);
      if (onStartDodge(dX, dZ)) {
        this.dodgeBufferTimer = 0;
        this.bufferedDodgeDir = null;
        this.attackTargetYaw = null;
        this.facingYaw = Math.atan2(combatState.dodgeDirX, combatState.dodgeDirZ);
      }
    }

    // Attack inputs: Light Combo (LMB / F) & Heavy Charged Cleave (Hold LMB / Shift+LMB / R) with 180ms buffer
    const clickedLight = input.consumeLightAttack();
    const clickedHeavy = input.consumeHeavyAttack();
    if (allowMovement && !isIndoor) {
      if (clickedHeavy || input.wasPressed('KeyR')) {
        this.bufferedAttack = 'heavy';
        this.attackBufferTimer = ATTACK_BUFFER_WINDOW;
      } else if (clickedLight || input.wasPressed('KeyF')) {
        this.bufferedAttack = 'light';
        this.attackBufferTimer = ATTACK_BUFFER_WINDOW;
      } else {
        this.attackBufferTimer = Math.max(0, this.attackBufferTimer - dt);
        if (this.attackBufferTimer <= 0) this.bufferedAttack = null;
      }
    }
    if (this.bufferedAttack && allowMovement && !isIndoor) {
      if (onStartAttack(this.bufferedAttack)) {
        this.bufferedAttack = null;
        this.attackBufferTimer = 0;
      }
    }

    const isDodging = combatState.dodgeTimer > 0;
    const isAttacking = Boolean(combatState.activeAttack);
    const isBlocking = combatState.isBlocking;
    const isCharging = combatState.chargeProgress > 0.05;
    const isSprinting =
      allowMovement &&
      !isIndoor &&
      !isDodging &&
      !isAttacking &&
      !isBlocking &&
      !isAiming &&
      !isCharging &&
      (input.isDown('ShiftLeft') || input.isDown('ShiftRight') || input.virtualSprint) &&
      hasMove &&
      canSprint;

    if (isDodging) {
      const t = combatState.dodgeTimer / DODGE_DURATION;
      const spd = DODGE_SPEED * dodgeDistMult * (0.45 + 0.75 * t);
      this.velocity.x = combatState.dodgeDirX * spd;
      this.velocity.z = combatState.dodgeDirZ * spd;
      this.facingYaw = lerpAngle(
        this.facingYaw,
        Math.atan2(combatState.dodgeDirX, combatState.dodgeDirZ),
        1 - Math.exp(-20 * dt),
      );
    } else if (isAttacking) {
      // Smoothly rotate hero toward soft-target assist yaw during active swing/cast!
      if (this.attackTargetYaw !== null) {
        this.facingYaw = lerpAngle(this.facingYaw, this.attackTargetYaw, 1 - Math.exp(-22 * dt));
      }
      this.velocity.x = lerp(this.velocity.x, hasMove ? _moveDir.x * 2.4 * moveSpeedMult : 0, 1 - Math.exp(-9 * dt));
      this.velocity.z = lerp(this.velocity.z, hasMove ? _moveDir.z * 2.4 * moveSpeedMult : 0, 1 - Math.exp(-9 * dt));
    } else {
      this.attackTargetYaw = null;
      const isRiding = mounted && Boolean(mountDef) && !isIndoor;
      const baseSpeed = isRiding && mountDef
        ? computeMountedMoveSpeed(6.2, 11.4, isSprinting, mountDef.id)
        : isBlocking || isCharging || isAiming
          ? 3.4
          : isSprinting
            ? 11.4
            : isIndoor
              ? 3.6
              : 6.2;
      const analogScale = isSprinting ? 1 : Math.max(0.32, inputMag);
      const speed = (isIndoor || isRiding ? baseSpeed : baseSpeed * moveSpeedMult) * analogScale;
      const turnRate = isRiding ? 7.8 : 12;
      const accelRate = isRiding ? 9.5 : 12;
      const camForwardYaw = Math.atan2(-Math.sin(this.camYaw), -Math.cos(this.camYaw));
      if (hasMove) {
        this.velocity.x = lerp(this.velocity.x, _moveDir.x * speed, 1 - Math.exp(-accelRate * dt));
        this.velocity.z = lerp(this.velocity.z, _moveDir.z * speed, 1 - Math.exp(-accelRate * dt));
        if (lockTargetPos && !isRiding) {
          const toTargetYaw = Math.atan2(lockTargetPos.x - this.position.x, lockTargetPos.z - this.position.z);
          this.facingYaw = lerpAngle(this.facingYaw, toTargetYaw, 1 - Math.exp(-12 * dt));
        } else if ((isBlocking || isCharging || isAiming) && !isRiding) {
          this.facingYaw = lerpAngle(this.facingYaw, camForwardYaw, 1 - Math.exp(-14 * dt));
        } else {
          this.facingYaw = lerpAngle(
            this.facingYaw,
            Math.atan2(_moveDir.x, _moveDir.z),
            1 - Math.exp(-turnRate * dt),
          );
        }
      } else {
        this.velocity.x = lerp(this.velocity.x, 0, 1 - Math.exp(-(isRiding ? 10 : 14) * dt));
        this.velocity.z = lerp(this.velocity.z, 0, 1 - Math.exp(-(isRiding ? 10 : 14) * dt));
        if (lockTargetPos && !isRiding) {
          const toTargetYaw = Math.atan2(lockTargetPos.x - this.position.x, lockTargetPos.z - this.position.z);
          this.facingYaw = lerpAngle(this.facingYaw, toTargetYaw, 1 - Math.exp(-12 * dt));
        } else if ((isBlocking || isCharging || isAiming) && !isRiding) {
          this.facingYaw = lerpAngle(this.facingYaw, camForwardYaw, 1 - Math.exp(-14 * dt));
        }
      }
    }

    // Coyote time & jump input buffering (Space Jump kept 100% intact)
    if (this.isGrounded) {
      this.coyoteTimer = 0.11;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    const touchJump = allowMovement && allowJump && !isDodging ? input.consumeVirtualJump() : false;
    if (allowMovement && allowJump && !isDodging && (input.wasPressed('Space') || touchJump)) {
      this.jumpBufferTimer = 0.13;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.velocity.y = 8.9 * (mounted && mountDef ? mountDef.jumpBoost : 1);
      this.isGrounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.character.triggerJumpSquash();
      if (mounted && mountDef?.isWinged) this.audio.playWingFlap();
      else this.audio.playJump();
    }

    if (input.wasReleased('Space') && this.velocity.y > 2.5) {
      this.velocity.y *= 0.5;
    }

    const wasGrounded = this.isGrounded;
    this.velocity.y -= 22 * dt;
    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt;
    this.position.z += this.velocity.z * dt;
    this.resolveCollisions(colliders, bounds, worldRadiusLimit);

    const gY = Math.max(getGroundY(this.position.x, this.position.z), -0.65);
    if (this.position.y <= gY) {
      if (!wasGrounded && this.velocity.y < -4) {
        this.character.triggerLandSquash();
        if (mounted && mountDef && !mountDef.isWinged) this.audio.playHoofbeat();
        else this.audio.playStep(true);
      }
      this.position.y = gY;
      this.velocity.y = 0;
      this.isGrounded = true;
    } else if (this.position.y > gY + 0.08) {
      this.isGrounded = false;
    }

    const hSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (mounted && mountDef?.isWinged && (hSpeed > 1.2 || !this.isGrounded)) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.audio.playWingFlap();
        this.stepTimer = isSprinting ? 0.34 : 0.48;
      }
    } else if (this.isGrounded && !isDodging && hSpeed > 1.2) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        if (mounted && mountDef) {
          this.audio.playHoofbeat();
          this.stepTimer = isSprinting ? 0.23 : 0.34;
        } else {
          this.audio.playStep(isSprinting);
          this.stepTimer = isSprinting ? 0.27 : 0.42;
        }
      }
    } else {
      this.stepTimer = 0.1;
    }

    const seatLift =
      mounted && mountDef && !isIndoor
        ? Math.max(0.32, mountDef.seatHeight - 0.72) + (mountDef.hovers ? mountDef.hoverHeight : 0)
        : 0;
    this.character.root.position.set(this.position.x, this.position.y + seatLift, this.position.z);
    this.character.root.rotation.y = this.facingYaw;
    this.character.setCombatVisuals({
      empowered: combatState.empoweredTimer > 0,
      blocking: combatState.isBlocking,
      aiming: isAiming,
      parryWindow: combatState.parryWindowTimer > 0,
      blockFlash: combatState.blockFlashTimer,
      chargeProgress: combatState.chargeProgress,
    });
    this.character.updateAnimation(dt, hSpeed, isSprinting, this.isGrounded, mounted && !isIndoor);
    this.lastAnimState = isAttacking
      ? 'attack'
      : isDodging
        ? 'sprint'
        : !this.isGrounded
          ? 'jump'
          : isSprinting
            ? 'sprint'
            : hSpeed > 0.25
              ? 'walk'
              : 'idle';

    // Smooth camera follow + trauma shake
    this.shakeTrauma = Math.max(0, this.shakeTrauma - realDt * 2.4);
    const shake = this.shakeTrauma * this.shakeTrauma;
    const shakeX = (Math.random() * 2 - 1) * 0.28 * shake;
    const shakeY = (Math.random() * 2 - 1) * 0.22 * shake;

    _lookTarget.set(this.position.x, this.position.y + 1.48 + (mounted ? 0.42 : 0), this.position.z);
    if (lockTargetPos) {
      _lookTarget.x = lerp(_lookTarget.x, lockTargetPos.x, 0.16);
      _lookTarget.z = lerp(_lookTarget.z, lockTargetPos.z, 0.16);
    }

    const hd = Math.cos(this.camPitch) * this.camDistance;
    const vd = Math.sin(this.camPitch) * this.camDistance;
    _desiredCam.set(
      _lookTarget.x + Math.sin(this.camYaw) * hd,
      _lookTarget.y + vd,
      _lookTarget.z + Math.cos(this.camYaw) * hd,
    );

    if (isIndoor && bounds) {
      _desiredCam.x = clamp(_desiredCam.x, bounds.minX - 0.15, bounds.maxX + 0.15);
      _desiredCam.z = clamp(_desiredCam.z, bounds.minZ - 0.15, bounds.maxZ + 0.15);
      _desiredCam.y = clamp(_desiredCam.y, 0.55, 3.45);
    } else {
      _desiredCam.y = Math.max(_desiredCam.y, getGroundY(_desiredCam.x, _desiredCam.z) + 0.65);
    }

    this.currentCamPos.lerp(_desiredCam, 1 - Math.exp(-14 * realDt));
    this.currentLookAt.lerp(_lookTarget, 1 - Math.exp(-14 * realDt));
    this.camera.position.set(
      this.currentCamPos.x + shakeX,
      this.currentCamPos.y + shakeY,
      this.currentCamPos.z,
    );
    this.camera.lookAt(this.currentLookAt);

    return { isSprinting, isAttacking: isAttacking || isDodging, hSpeed };
  }
}

export class GameEngine {
  private container: HTMLElement;
  private overlaysEl: HTMLElement;
  private compassTrackEl: HTMLElement | null = null;
  private compassDirs: Array<{ label: string; angle: number; el: HTMLDivElement }> = [];
  private compassMarkerEls: HTMLDivElement[] = [];

  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureBank;
  private isSoftwareGl: boolean;
  private input: InputManager;
  private audio: AudioManager;
  private character: PlayerCharacter;
  private stats: PlayerStats;
  private player: PlayerController;
  private combatAction: CombatActionState = createCombatActionState();
  private lockedTargetId: string | null = null;
  private bedroom: BedroomScene;
  private fantasyWorld: FantasyWorld;
  private dayNight: DayNightCycle;
  private particles: ParticlePool;
  private questManager: QuestManager;
  private combat: CombatManager;
  private companions: CompanionManager;
  private net: NetworkManager;
  private callbacks: EngineCallbacks;

  private remotePlayers = new Map<string, RemotePlayerVisual>();
  private localBeacon: THREE.Group;
  private localDowned = false;
  private localDownedTimer = 0;
  private localReviveProgress = 0;
  private revivingTarget: { uid: string; name: string; progress: number } | null = null;
  private lastReviveSendTime = 0;
  private damagePopups: DamagePopup[] = [];
  private chatMessages: ChatMessage[] = [];
  private chatIdSeq = 1;

  private phase: GamePhase = 'TITLE';
  private phaseBeforePause: GamePhase = 'FANTASY_PLAY';
  private activeModal: ActiveModal = 'none';
  private activeDialogue: DialogueState | null = null;
  private classSelectRequired = false;
  private isAiming = false;

  private stateTimer = 0;
  private worldSwapped = false;
  private currentZone: ZoneDef = ZONES.village;
  private discoveredZones = new Set<ZoneId>(['village']);
  private unlockedWaystones = new Set<ZoneId>(DEFAULT_UNLOCKED_WAYSTONES);
  private unlockedMounts = new Set<MountId>([DEFAULT_MOUNT_ID]);
  private unlockedPets = new Set<PetId>([DEFAULT_PET_ID]);
  private equippedMountId: MountId = DEFAULT_MOUNT_ID;
  private equippedPetId: PetId | null = DEFAULT_PET_ID;
  private isMounted = false;
  private activeMountRig: MountRig | null = null;
  private mountTrailTimer = 0;
  private activePetRig: PetRig | null = null;
  private petPos = new THREE.Vector3(1.8, 0, 1.8);
  private petYaw = 0;
  private petTargetDrop: LootDrop | null = null;
  private petSparkleTimer = 0;
  private fastTravelState: { targetZoneId: ZoneId; timer: number; swapped: boolean } | null = null;
  private phase5AnimElapsed = 0;

  private defeatedBosses = new Set<string>();
  private realmSeals = new Set<string>();
  private storyFlags: Record<string, boolean> = {};
  private unlockedTitles = new Set<string>();
  private activeTitleId: string | null = null;
  private activeBoss: EnemyEntity | null = null;
  private zoneBannerCD = 0;
  private autoSaveTimer = 45;
  private hitstopTimer = 0;
  private playTimeSeconds = 0;
  private enemiesSlain = 0;
  private runSummary: RunSummary | null = null;
  private defeatDelayTimer = 0;
  private defeatSource = '';

  private locationName = 'Elderbrook Village';
  private timeDisplay = '10:36 AM · Morning';
  private simpleObjective: { title: string; text: string } | null = null;
  private interactPrompt: string | null = null;
  private skipHintVisible = false;
  private controlsCollapsed = false;
  private toast: { tag: string; msg: string } | null = null;
  private toastTimer = 0;
  private caption: string | null = null;
  private captionTimer = 0;
  private zoneBanner: { title: string; subtitle: string } | null = null;
  private zoneBannerTimer = 0;
  private storyBeat: { actLabel: string; title: string; subtitle: string } | null = null;
  private storyBeatTimer = 0;
  private teleportOverlay = { opacity: 0, text: '' };
  private damageVignette = 0;
  private bossNear = false;

  private lastTickTime = performance.now();
  private frameId = 0;
  private disposed = false;
  private lastHudEmit = 0;
  private resizeObserver: ResizeObserver;
  private onContextLost: (e: Event) => void;
  private onContextRestored: () => void;
  private onFirstTouchUnlock: () => void;

  private mobileSettings: MobileSettings;
  private isMobileDevice: boolean;
  private touchControlsActive: boolean;
  private useBloom = false;

  constructor(container: HTMLElement, overlaysEl: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.overlaysEl = overlaysEl;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.dataset.testid = 'game-canvas';
    this.container.appendChild(canvas);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;
    this.renderer.setSize(initW, initH);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x141822);

    // Studio IBL reflections via RoomEnvironment on all devices
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(58, initW / Math.max(1, initH), 0.1, 560);

    // Subtle selective-threshold Bloom post-processing on hardware GPUs
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(initW * 0.5)), Math.max(1, Math.floor(initH * 0.5))),
        0.36, // subtle bloom strength
        0.34, // tight glow radius
        0.92, // high threshold: only emissives (magic, torches, fireballs, trails) bloom
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.textures = createProceduralTextureBank(this.renderer.capabilities.getMaxAnisotropy());
    this.input = new InputManager(canvas);
    this.audio = new AudioManager();

    // Detect mobile/touch device & load persisted Touch + Graphics preferences
    const env = detectMobileEnvironment();
    this.isMobileDevice = env.isMobileDevice;
    this.mobileSettings = loadMobileSettings(
      env.isMobileDevice,
      typeof window !== 'undefined' ? window.localStorage : null,
    );
    this.touchControlsActive = resolveTouchControlsActive(
      this.mobileSettings.touchMode,
      env.isCoarsePointer,
      initW,
      initH,
    );
    this.input.allowPointerLock = !this.touchControlsActive;

    // Cleanly unlock Web Audio on first tap (required on iOS Safari & Android Chrome)
    this.onFirstTouchUnlock = () => {
      this.audio.unlock();
    };
    window.addEventListener('touchstart', this.onFirstTouchUnlock, { passive: true });
    window.addEventListener('pointerdown', this.onFirstTouchUnlock, { passive: true });

    this.character = new PlayerCharacter(this.textures);
    this.scene.add(this.character.root);

    this.stats = new PlayerStats(
      (lv) => {
        this.audio.playLevelUp();
        this.character.triggerLevelUpAura();
        this.particles.burst(
          this.player.position.x,
          this.player.position.y + 1.2,
          this.player.position.z,
          28,
          0xffe073,
          5.5,
          1.1,
          3.2,
        );
        this.showToast('Level Up', `Reached Level ${lv} (+22 HP, +4 ATK)`);
        this.net.sendChat(`${this.net.playerName} reached Level ${lv}!`, true);
        this.saveGame(true);
      },
      (weapon, armor, playerClass) => this.character.applyEquipmentVisuals(weapon, armor, playerClass),
    );
    this.player = new PlayerController(this.character, this.camera, this.audio);

    this.bedroom = new BedroomScene(this.textures);
    this.bedroom.group.visible = false;
    this.scene.add(this.bedroom.group);

    this.fantasyWorld = new FantasyWorld(this.textures);
    this.fantasyWorld.group.visible = true;
    this.scene.add(this.fantasyWorld.group);

    this.particles = new ParticlePool(this.fantasyWorld.group);

    this.dayNight = new DayNightCycle(
      this.scene,
      this.fantasyWorld.nightGlowMats,
      this.fantasyWorld.lanternLights,
      this.isSoftwareGl,
    );
    this.dayNight.group.visible = true;
    this.scene.add(this.dayNight.group);
    this.applyGraphicsPresetInternal(this.mobileSettings.graphicsQuality);

    this.questManager = new QuestManager(
      (tag, msg) => {
        this.audio.playQuest();
        this.showToast(tag, msg);
        this.syncCoalitionState();
        if (this.phase === 'FANTASY_PLAY') this.saveGame(true);
        this.emitHUD(true);
      },
      (r) => {
        if (r.xp) this.stats.gainXP(r.xp);
        if (r.gold) this.stats.gold += r.gold;
        if (r.item && ITEM_DB[r.item]) {
          const qty = r.itemQty ?? 1;
          this.stats.addItem(r.item, qty);
          this.audio.playLoot();
          const itemDef = ITEM_DB[r.item];
          this.showCaption(
            `Received ${qty > 1 ? `${qty}x ` : ''}${itemDef.name}. Press [I] to inspect or equip.`,
            4.5,
          );
        }
        if (r.titleId && TITLE_DB[r.titleId]) {
          this.unlockTitle(r.titleId);
        }
        this.checkPhase5Unlocks();
        this.syncCoalitionState();
        this.emitHUD(true);
      },
      (qState) => this.net.broadcastQuests(qState),
      (beat) => {
        this.showStoryBeat(beat.actLabel, beat.title, beat.subtitle, 4.8);
        this.syncCoalitionState();
        this.emitHUD(true);
      },
    );

    this.combat = new CombatManager(
      this.fantasyWorld.group,
      this.overlaysEl,
      this.audio,
      this.particles,
      (enemy) => {
        this.enemiesSlain++;
        if (this.lockedTargetId === enemy.id) this.lockedTargetId = null;
        this.stats.gainXP(enemy.xp);
        const goldReward = Math.max(1, Math.round(enemy.gold * this.stats.petGoldMult));
        this.stats.gold += goldReward;

        if (enemy.kind === 'dragon_boss' || enemy.bossId === 'boss_malakor') {
          this.defeatedBosses.add('boss_malakor');
          this.audio.playLevelUp();
          this.questManager.onBossDefeated();
          this.unlockTitle('title_hero_aethelgaard');
          this.checkPhase5Unlocks();
          this.showToast('Dragon Slain', `+${enemy.xp} XP · +${goldReward}g`);
          this.net.sendChat(`${this.net.playerName}'s party vanquished MALAKOR!`, true);
          this.saveGame(true);
          this.triggerVictory();
        } else if (enemy.isBoss && enemy.bossId && enemy.sealId) {
          this.defeatedBosses.add(enemy.bossId);
          this.realmSeals.add(enemy.sealId);
          this.fantasyWorld.setLitRealmSeals(Array.from(this.realmSeals));
          this.questManager.onWingBossDefeated(enemy.bossId);
          this.syncCoalitionState();
          this.net.broadcastRealmSeals({
            realmSeals: Array.from(this.realmSeals),
            defeatedBosses: Array.from(this.defeatedBosses),
          });
          this.audio.playLevelUp();
          this.particles.burst(
            this.player.position.x,
            this.player.position.y + 1.4,
            this.player.position.z,
            32,
            0xffe073,
            6.0,
            1.2,
            3.0,
          );
          this.showToast(
            'Realm Seal Claimed',
            `${enemy.name} vanquished · ${this.realmSeals.size}/6 Seals lit (+${enemy.xp} XP)`,
            4.5,
          );
          const dropName = enemy.epicDropId ? ITEM_DB[enemy.epicDropId]?.name : null;
          if (dropName) {
            this.showCaption(
              `Epic Drop: ${dropName} nearby [E]! Realm Seal Pedestal lit at Dragon Ascent (${this.realmSeals.size}/6).`,
              5.2,
            );
          }
          this.net.sendChat(
            `${this.net.playerName} vanquished ${enemy.name} and lit a Realm Seal (${this.realmSeals.size}/6)!`,
            true,
          );
          this.checkPhase5Unlocks();
          this.saveGame(true);
        } else {
          // Phase 2B hilarious side-quest kill trackers
          if (enemy.id === 'sq_harmless_slime') {
            this.questManager.incrementObjective('sq_colossal_coward', 'slay_doorstep_slime', 1);
          } else if (enemy.id === 'sq_fairy_duelist') {
            this.questManager.incrementObjective('sq_size_matters', 'defeat_bramble_sprite', 1);
          } else if (enemy.id.startsWith('drake_tax_')) {
            this.questManager.incrementObjective('sq_hoard_audit', 'slay_rogue_drakes', 1);
          }
          // Shadowclaw's Dramatic Rival counts any non-boss wild monster defeat
          this.questManager.incrementObjective('sq_dramatic_rival', 'slay_beasts_rival', 1);
          this.showToast('Enemy Defeated', `+${enemy.xp} XP · +${goldReward}g`);
        }
        this.emitHUD(true);
      },
      (rawDmg, src, attacker: EnemyEntity | null) => {
        if (this.phase !== 'FANTASY_PLAY') return;
        const defense = evaluateIncomingHitDefense(
          this.combatAction,
          this.stats.stamina,
          this.stats.playerClass,
          this.stats.mana,
        );
        if (defense.outcome === 'dodge') {
          if (defense.perfectDodge) {
            this.stats.stamina = Math.min(this.stats.maxStamina, this.stats.stamina + defense.staminaRefund);
            this.audio.playPerfectDodge();
            this.hitstopTimer = 0.036;
            this.particles.burst(
              this.player.position.x,
              this.player.position.y + 1.1,
              this.player.position.z,
              18,
              0xffe066,
              4.6,
              1.0,
              3.5,
            );
            this.spawnDamagePopup(
              new THREE.Vector3(this.player.position.x, this.player.position.y + 2.25, this.player.position.z),
              'PERFECT DODGE!',
              '#ffe066',
            );
            this.showToast('Counter Ready', 'Next attack deals +35% damage!', 2.2);
          }
          this.emitHUD(true);
          return;
        }

        if (defense.outcome === 'parry') {
          this.stats.stamina = Math.min(this.stats.maxStamina, this.stats.stamina + defense.staminaRefund);
          this.hitstopTimer = 0.045;
          this.player.addTrauma(0.3);
          if (defense.triggersWardPulse) {
            this.audio.playArcaneWard(true);
            this.combat.executeArcaneParryPulse(this.player.position);
            this.spawnDamagePopup(
              new THREE.Vector3(this.player.position.x, this.player.position.y + 2.3, this.player.position.z),
              'ARCANE PARRY!',
              '#7dd3fc',
            );
            this.showToast('Arcane Parry Pulse', 'Knockback wave staggered nearby foes!', 2.4);
          } else {
            if (this.stats.playerClass === 'tank') {
              this.audio.playShieldClang(true);
            } else {
              this.audio.playParry();
            }
            this.combat.staggerEnemyFromParry(attacker, this.player.position, defense.parryStaggerDuration);
            this.spawnDamagePopup(
              new THREE.Vector3(this.player.position.x, this.player.position.y + 2.3, this.player.position.z),
              this.stats.playerClass === 'tank' ? 'SHIELD PARRY!' : 'PARRY!',
              '#ffe066',
            );
            this.showToast('Parry Counter', 'Attacker staggered · Next attack +35% damage!', 2.4);
          }
          this.emitHUD(true);
          return;
        }

        if (defense.outcome === 'block') {
          if (defense.manaCost) {
            this.stats.spendMana(defense.manaCost);
            this.audio.playArcaneWard(false);
          } else {
            this.stats.spendStamina(defense.staminaCost);
            if (this.stats.playerClass === 'tank') this.audio.playShieldClang(false);
            else this.audio.playBlock();
          }
          const reduced = Math.max(1, Math.round(rawDmg * defense.damageMult));
          const taken = this.stats.takeDamage(reduced);
          this.player.addTrauma(this.stats.playerClass === 'tank' ? 0.12 : 0.22);
          this.particles.burst(
            this.player.position.x + Math.sin(this.player.facingYaw) * 0.65,
            this.player.position.y + 1.25,
            this.player.position.z + Math.cos(this.player.facingYaw) * 0.65,
            12,
            defense.manaCost ? 0x67e8f9 : 0x8ad8ff,
            4.5,
            0.85,
            6,
          );
          this.spawnDamagePopup(
            new THREE.Vector3(this.player.position.x, this.player.position.y + 2.15, this.player.position.z),
            defense.manaCost ? `WARDED -${taken}` : `BLOCKED -${taken}`,
            defense.manaCost ? '#7dd3fc' : '#8ad8ff',
          );
          if (this.stats.hp <= 0) {
            this.audio.playDefeat();
            this.defeatDelayTimer = 0.55;
            this.defeatSource = src;
          }
          this.emitHUD(true);
          return;
        }

        const taken = this.stats.takeDamage(rawDmg);
        if (this.isMounted && (attacker?.isBoss || taken >= this.stats.maxHp * 0.18)) {
          this.dismount(false);
          this.showToast('Unseated!', 'Heavy impact knocked you from your mount!', 2.4);
        }
        this.audio.playHurt();
        this.damageVignette = 1.0;
        const resistFactor = 1 - this.stats.classDef.staggerResist * 0.65;
        this.player.addTrauma(0.55 * resistFactor);
        this.spawnDamagePopup(
          new THREE.Vector3(this.player.position.x, this.player.position.y + 2.1, this.player.position.z),
          `-${taken}`,
          '#ff5c5c',
        );
        if (this.stats.hp <= 0) {
          this.audio.playDefeat();
          if (this.net.connected && this.net.getHumanTeammatesCount() > 0) {
            if (!this.localDowned) {
              this.enterLocalDownedState(src);
            }
          } else {
            this.defeatDelayTimer = 0.55;
            this.defeatSource = src;
          }
        }
        this.emitHUD(true);
      },
      (hitstop, shake) => {
        this.hitstopTimer = Math.max(this.hitstopTimer, hitstop);
        this.player.addTrauma(shake);
      },
      (pos, text, color) => this.spawnDamagePopup(pos, text, color),
      () => {
        this.stats.restoreMana(WIZARD_BOLT_MANA_GAIN);
        this.emitHUD(true);
      },
    );

    this.applyActivePetBonuses();
    this.fantasyWorld.syncWaystones(this.unlockedWaystones);

    this.companions = new CompanionManager(
      this.fantasyWorld.group,
      this.overlaysEl,
      this.textures,
      this.particles,
    );

    this.localBeacon = this.createDownedBeacon();
    this.localBeacon.visible = false;
    this.fantasyWorld.group.add(this.localBeacon);

    this.net = new NetworkManager({
      getLocalPlayerState: (uid, name, isHost) => this.buildLocalNetState(uid, name, isHost),
      onPlayersChanged: (players) => {
        this.syncRemotePlayers(players);
        const humanCount = this.net.getPlayerCount();
        this.combat.setActivePartySize(humanCount);
        const dismissed = this.companions.enforcePartyCap(computeMaxAllowedCompanions(humanCount));
        if (dismissed.length > 0) {
          this.showToast('Party Adjusted', `${dismissed.join(', ')} stepped aside for joining heroes.`);
        }
        this.emitHUD(true);
      },
      onStatusChanged: (status, detail) => {
        if (status === 'host_disconnected') {
          this.combat.setActivePartySize(1);
          this.showToast('Host Disconnected', detail, 4.8);
        }
        this.emitHUD(true);
      },
      onChatMessage: (sender, text, sys) => this.pushChat(sender, text, sys),
      onRemoteQuests: (state) => {
        this.questManager.applyRemoteState(state);
        this.syncCoalitionState();
        this.emitHUD(true);
      },
      onRemoteEnemies: (snap) => this.combat.applyRemoteSnapshot(snap),
      onRemoteHitOnEnemy: (enemyId, dmg, isCrit) => this.combat.applyRemoteHit(enemyId, dmg, isCrit),
      onRemoteProjectile: (evt) => this.combat.spawnRemoteProjectileVisual(evt),
      onRemoteRealmSeals: (payload) => {
        let changed = false;
        for (const s of payload.realmSeals) {
          if (!this.realmSeals.has(s)) {
            this.realmSeals.add(s);
            changed = true;
          }
        }
        for (const b of payload.defeatedBosses) {
          if (!this.defeatedBosses.has(b)) {
            this.defeatedBosses.add(b);
            changed = true;
          }
        }
        if (changed) {
          this.fantasyWorld.setLitRealmSeals(Array.from(this.realmSeals));
          this.syncCoalitionState();
          this.emitHUD(true);
        }
      },
      onReviveProgress: (targetUid, progress) => {
        if (targetUid === this.net.uid && this.localDowned) {
          this.localReviveProgress = clamp(progress, 0, 1);
          this.emitHUD(true);
        }
      },
      onReviveComplete: (targetUid, reviverName) => {
        if (targetUid === this.net.uid && this.localDowned) {
          this.completeLocalRevive(reviverName);
        }
      },
      getQuestSnapshot: () => this.questManager.serialize(),
      getEnemySnapshot: () => this.combat.getSnapshot(),
      getRealmSealSnapshot: () => ({
        realmSeals: Array.from(this.realmSeals),
        defeatedBosses: Array.from(this.defeatedBosses),
      }),
    });

    this.input.canLockPointer = () =>
      this.activeModal === 'none' &&
      document.activeElement?.tagName !== 'INPUT' &&
      (this.phase === 'BEDROOM_MORNING' ||
        this.phase === 'BEDROOM_NIGHT' ||
        this.phase === 'FANTASY_PLAY');

    this.resizeObserver = new ResizeObserver(() => {
      const cw = this.container.clientWidth || window.innerWidth;
      const ch = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = cw / Math.max(1, ch);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(cw, ch);
      if (this.composer) this.composer.setSize(cw, ch);
      if (this.bloomPass) {
        this.bloomPass.resolution.set(Math.max(1, Math.floor(cw * 0.5)), Math.max(1, Math.floor(ch * 0.5)));
      }
      const nextEnv = detectMobileEnvironment();
      this.isMobileDevice = nextEnv.isMobileDevice;
      const nextTouchActive = resolveTouchControlsActive(
        this.mobileSettings.touchMode,
        nextEnv.isCoarsePointer,
        cw,
        ch,
      );
      if (nextTouchActive !== this.touchControlsActive) {
        this.touchControlsActive = nextTouchActive;
        this.input.allowPointerLock = !nextTouchActive;
        this.emitHUD(true);
      }
    });
    this.resizeObserver.observe(this.container);

    this.onContextLost = (e) => {
      e.preventDefault();
      this.stopLoop();
    };
    this.onContextRestored = () => {
      this.startLoop();
    };
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      this.enterFantasyWorldInstant(true);
    } else {
      this.setPhase('TITLE');
    }

    (window as unknown as Record<string, unknown>).__aethelgaard = {
      teleport: (x: number, z: number, yaw = 0) => this.debugTeleport(x, z, yaw),
      getState: () => ({
        phase: this.phase,
        zone: this.currentZone.id,
        pos: { x: +this.player.position.x.toFixed(2), y: +this.player.position.y.toFixed(2), z: +this.player.position.z.toFixed(2) },
        camYaw: +this.player.camYaw.toFixed(3),
        camPitch: +this.player.camPitch.toFixed(3),
        discoveredZones: Array.from(this.discoveredZones),
        defeatedBosses: Array.from(this.defeatedBosses),
        realmSeals: Array.from(this.realmSeals),
        unlockedTitles: Array.from(this.unlockedTitles),
        activeTitleId: this.activeTitleId,
        activeBoss: this.activeBoss ? { id: this.activeBoss.bossId, name: this.activeBoss.name, hp: Math.ceil(this.activeBoss.hp), maxHp: this.activeBoss.maxHp, phase: this.activeBoss.phase } : null,
        malakorMaxHp: this.combat.boss?.maxHp ?? 0,
        party: {
          connected: this.net.connected,
          mode: this.net.mode,
          status: this.net.status,
          roomCode: this.net.roomCode,
          isHost: this.net.isHost,
          playerCount: this.net.getPlayerCount(),
          companions: this.companions.getActiveIds(),
          downed: this.localDowned,
        },
        settings: {
          touchMode: this.mobileSettings.touchMode,
          touchSensitivity: this.mobileSettings.touchSensitivity,
          graphicsQuality: this.mobileSettings.graphicsQuality,
          touchControlsActive: this.touchControlsActive,
          isMobileDevice: this.isMobileDevice,
          useBloom: this.useBloom,
          cameraFar: this.camera.far,
          shadowMapSize: this.dayNight.sunLight.shadow.mapSize.x,
        },
        hp: Math.ceil(this.stats.hp),
        maxHp: this.stats.maxHp,
        level: this.stats.level,
        gold: this.stats.gold,
        lootDrops: this.combat.lootDrops.length,
        unlockedWaystones: Array.from(this.unlockedWaystones),
        fastTraveling: Boolean(this.fastTravelState),
        mounts: {
          mounted: this.isMounted,
          equippedMountId: this.equippedMountId,
          unlockedMounts: Array.from(this.unlockedMounts),
        },
        pets: {
          equippedPetId: this.equippedPetId,
          unlockedPets: Array.from(this.unlockedPets),
          petPos: { x: +this.petPos.x.toFixed(2), y: +this.petPos.y.toFixed(2), z: +this.petPos.z.toFixed(2) },
        },
      }),
      setActiveTitle: (titleId: string | null) => this.setActiveTitle(titleId),
      setTouchMode: (mode: TouchControlsMode) => this.setTouchMode(mode),
      setTouchSensitivity: (val: number) => this.setTouchSensitivity(val),
      setGraphicsQuality: (q: GraphicsQuality) => this.setGraphicsQuality(q),
      recruitCompanion: (id: string) => this.recruitCompanion(id),
      dismissCompanion: (id: string) => this.dismissCompanion(id),
      warpToHost: () => this.warpToHost(),
      toggleMount: () => this.toggleMount(),
      equipMount: (id: MountId) => this.equipMount(id),
      equipPet: (id: PetId | null) => this.equipPet(id),
      attuneWaystone: (zoneId: ZoneId) => this.attuneWaystone(zoneId),
      fastTravel: (zoneId: ZoneId) => this.fastTravelToWaystone(zoneId),
      spawnTestLoot: () => {
        const px = this.player.position.x + 5.2;
        const pz = this.player.position.z + 2.4;
        this.combat.spawnGoldOrb(px, pz, 50);
        this.combat.spawnLootOrb(px - 1.4, pz + 1.6, 'health_potion');
      },
      setBossPartyScale: (count: number) => {
        this.combat.setActivePartySize(count);
        this.emitHUD(true);
      },
      damageActiveBoss: (dmg: number) => {
        if (this.activeBoss && !this.activeBoss.dead) {
          this.combat.applyRemoteHit(this.activeBoss.id, dmg, true);
        }
      },
      healPlayer: () => {
        this.stats.hp = this.stats.maxHp;
        this.stats.stamina = this.stats.maxStamina;
        this.stats.mana = this.stats.maxMana;
      },
    };

    this.emitHUD(true);
    this.lastTickTime = performance.now();
    this.startLoop();
  }

  private debugTeleport(x: number, z: number, yaw = 0): void {
    const y = getTerrainHeight(x, z) + 0.08;
    this.player.teleportTo(x, y, z, yaw);
    this.player.camYaw = yaw + Math.PI;
    this.player.snapCamera();
    const zn = getZoneAt(x, z);
    this.currentZone = zn;
    this.locationName = zn.name;
    this.discoveredZones.add(zn.id);
    this.emitHUD(true);
  }

  attachCompassTrack(el: HTMLElement | null): void {
    this.compassTrackEl = el;
    this.compassDirs = [];
    this.compassMarkerEls = [];
    if (!el) return;
    el.innerHTML = '';

    const dirs = [
      { label: 'N', angle: 0, c: true },
      { label: 'NE', angle: Math.PI * 0.25, c: false },
      { label: 'E', angle: Math.PI * 0.5, c: true },
      { label: 'SE', angle: Math.PI * 0.75, c: false },
      { label: 'S', angle: Math.PI, c: true },
      { label: 'SW', angle: -Math.PI * 0.75, c: false },
      { label: 'W', angle: -Math.PI * 0.5, c: true },
      { label: 'NW', angle: -Math.PI * 0.25, c: false },
    ];
    for (const d of dirs) {
      const div = document.createElement('div');
      div.style.position = 'absolute';
      div.style.top = '50%';
      div.style.transform = 'translate(-50%, -50%)';
      div.style.fontWeight = '700';
      div.style.fontSize = d.c ? '0.8rem' : '0.7rem';
      div.style.color = d.c ? '#f0cf82' : '#9fb0cc';
      div.textContent = d.label;
      el.appendChild(div);
      this.compassDirs.push({ label: d.label, angle: d.angle, el: div });
    }
    for (let i = 0; i < 6; i++) {
      const div = document.createElement('div');
      div.style.position = 'absolute';
      div.style.top = '50%';
      div.style.transform = 'translate(-50%, -50%)';
      div.style.fontSize = '0.7rem';
      div.style.fontWeight = '700';
      div.style.padding = '1px 6px';
      div.style.borderRadius = '3px';
      div.style.zIndex = '2';
      div.style.display = 'none';
      el.appendChild(div);
      this.compassMarkerEls.push(div);
    }
  }

  private updateCompassDOM(markers: CompassMarker[]): void {
    if (!this.compassTrackEl) return;
    const camBearing = -this.player.camYaw;
    const span = Math.PI * 0.65;

    for (const d of this.compassDirs) {
      const n = normalizeAngle(d.angle - camBearing) / span;
      d.el.style.display = Math.abs(n) <= 1.08 ? 'block' : 'none';
      d.el.style.left = `${50 + n * 50}%`;
    }

    for (let i = 0; i < this.compassMarkerEls.length; i++) {
      const el = this.compassMarkerEls[i];
      if (i < markers.length) {
        const m = markers[i];
        const dx = m.x - this.player.position.x;
        const dz = m.z - this.player.position.z;
        const cl = clamp(normalizeAngle(Math.atan2(dx, -dz) - camBearing) / span, -0.94, 0.94);
        el.style.display = 'block';
        el.style.background =
          m.type === 'boss'
            ? 'rgba(220, 56, 68, 0.95)'
            : m.type === 'main'
              ? 'rgba(232, 187, 84, 0.95)'
              : 'rgba(84, 198, 232, 0.95)';
        el.style.color = m.type === 'boss' ? '#fff' : '#13100a';
        el.textContent = `${m.label} ${Math.round(Math.hypot(dx, dz))}m`;
        el.style.left = `${50 + cl * 50}%`;
      } else {
        el.style.display = 'none';
      }
    }
  }

  private setPhase(p: GamePhase): void {
    this.phase = p;
    this.stateTimer = 0;
    const bodyState =
      p === 'TITLE'
        ? 'title'
        : p === 'PAUSED'
          ? 'paused'
          : p === 'VICTORY' || p === 'DEFEAT'
            ? 'gameover'
            : 'playing';
    document.body.dataset.state = bodyState;
    this.audio.setPaused(p === 'PAUSED');

    if (p === 'TITLE' || p === 'PAUSED' || p === 'VICTORY' || p === 'DEFEAT') {
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.input.clearHeld();
    }
    this.emitHUD(true);
  }

  private setModal(modal: ActiveModal, dialogue: DialogueState | null = null): void {
    this.activeModal = modal;
    this.activeDialogue = dialogue;
    if (modal !== 'none') {
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.input.clearHeld();
    }
    this.callbacks.onModalChange(modal, dialogue);
    this.emitHUD(true);
  }

  // =========================================================================
  // PUBLIC ACTIONS CALLED BY REACT UI
  // =========================================================================
  startNewStory(): void {
    this.audio.unlock();
    this.audio.playUI();
    this.net.disconnect();
    this.stats.reset();
    this.combatAction = createCombatActionState();
    this.lockedTargetId = null;
    this.activeBoss = null;
    this.discoveredZones = new Set<ZoneId>(['village']);
    this.unlockedWaystones = new Set<ZoneId>(DEFAULT_UNLOCKED_WAYSTONES);
    this.unlockedMounts = new Set<MountId>([DEFAULT_MOUNT_ID]);
    this.unlockedPets = new Set<PetId>([DEFAULT_PET_ID]);
    this.equippedMountId = DEFAULT_MOUNT_ID;
    this.equippedPetId = DEFAULT_PET_ID;
    this.dismount(true);
    this.fastTravelState = null;
    this.applyActivePetBonuses();
    this.defeatedBosses.clear();
    this.realmSeals.clear();
    this.storyFlags = {};
    this.unlockedTitles.clear();
    this.activeTitleId = null;
    this.storyBeat = null;
    this.storyBeatTimer = 0;
    this.fantasyWorld.setLitRealmSeals([]);
    this.fantasyWorld.setCoalitionVisible(false);
    this.fantasyWorld.syncWaystones(this.unlockedWaystones);
    this.questManager.defineQuests();
    this.fantasyWorld.applyUsedPickups([]);
    this.combat.resetAll();
    this.enemiesSlain = 0;
    this.playTimeSeconds = 0;
    this.runSummary = null;
    this.defeatDelayTimer = 0;
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.startBedroomMorning();
  }

  loadSavedGame(): boolean {
    const data = SaveManager.load();
    if (!data) {
      this.showToast('Load Failed', 'No saved game found.');
      return false;
    }
    this.audio.unlock();
    this.audio.playSave();
    if (data.heroName) this.net.playerName = data.heroName;
    this.enterFantasyWorldInstant(false);
    this.stats.deserialize(data.stats);
    this.questManager.deserialize(data.quests);
    if (data.trackedQuestId) this.questManager.trackedQuestId = data.trackedQuestId;
    this.fantasyWorld.applyUsedPickups(data.usedPickups || []);
    this.discoveredZones = new Set<ZoneId>(
      data.discoveredZones && data.discoveredZones.length > 0 ? data.discoveredZones : ['village'],
    );
    this.discoveredZones.add('village');
    this.unlockedWaystones = new Set<ZoneId>(normalizeUnlockedWaystones(data.unlockedWaystones));
    this.unlockedMounts = new Set<MountId>(normalizeUnlockedMounts(data.unlockedMounts));
    this.unlockedPets = new Set<PetId>(normalizeUnlockedPets(data.unlockedPets));
    const savedMount = normalizeMountId(data.equippedMountId);
    this.equippedMountId = this.unlockedMounts.has(savedMount) ? savedMount : DEFAULT_MOUNT_ID;
    if (data.equippedPetId === null) {
      this.equippedPetId = null;
    } else {
      const savedPet = normalizePetId(data.equippedPetId);
      this.equippedPetId = this.unlockedPets.has(savedPet) ? savedPet : DEFAULT_PET_ID;
    }
    this.dismount(true);
    this.fastTravelState = null;
    this.defeatedBosses = new Set<string>(data.defeatedBosses || []);
    this.realmSeals = new Set<string>(data.realmSeals || []);
    this.storyFlags = { ...(data.storyFlags || {}) };
    this.unlockedTitles = new Set<string>((data.unlockedTitles || []).filter((t) => Boolean(TITLE_DB[t])));
    this.activeTitleId =
      data.activeTitleId && this.unlockedTitles.has(data.activeTitleId) ? data.activeTitleId : null;
    this.combat.applyDefeatedBosses(Array.from(this.defeatedBosses));
    this.fantasyWorld.setLitRealmSeals(Array.from(this.realmSeals));
    this.fantasyWorld.syncWaystones(this.unlockedWaystones);
    this.applyActivePetBonuses();
    this.rebuildActivePetRig();
    this.checkPhase5Unlocks(true);
    this.syncCoalitionState();
    if (typeof data.timeHours === 'number') this.dayNight.timeHours = data.timeHours;
    if (typeof data.enemiesSlain === 'number') this.enemiesSlain = data.enemiesSlain;
    if (typeof data.playTimeSeconds === 'number') this.playTimeSeconds = data.playTimeSeconds;
    if (data.pos) {
      this.player.teleportTo(
        data.pos.x,
        Math.max(data.pos.y, getTerrainHeight(data.pos.x, data.pos.z)),
        data.pos.z,
        data.pos.yaw || 0,
      );
      this.player.snapCamera();
      this.petPos.set(this.player.position.x + 1.6, this.player.position.y + 0.4, this.player.position.z + 1.2);
    }
    this.currentZone = getZoneAt(this.player.position.x, this.player.position.z);
    this.discoveredZones.add(this.currentZone.id);
    this.locationName = this.currentZone.name;
    this.setModal('none');
    this.showToast(
      'Save Loaded',
      `Welcome back, ${this.net.playerName} (Lv.${this.stats.level} ${this.stats.classDef.shortName})`,
    );
    this.emitHUD(true);
    return true;
  }

  saveGame(silent = false): boolean {
    if (this.phase !== 'FANTASY_PLAY' && this.phase !== 'PAUSED') return false;
    if (!this.fantasyWorld.group.visible) return false;
    const ok = SaveManager.save({
      heroName: this.net.playerName,
      pos: {
        x: +this.player.position.x.toFixed(2),
        y: +this.player.position.y.toFixed(2),
        z: +this.player.position.z.toFixed(2),
        yaw: +this.player.facingYaw.toFixed(2),
      },
      zoneName: this.currentZone.name,
      timeHours: this.dayNight.timeHours,
      stats: this.stats.serialize(),
      quests: this.questManager.serialize(),
      trackedQuestId: this.questManager.trackedQuestId,
      usedPickups: this.fantasyWorld.questPickups.filter((p) => p.used).map((p) => p.id),
      discoveredZones: Array.from(this.discoveredZones),
      unlockedWaystones: Array.from(this.unlockedWaystones),
      unlockedMounts: Array.from(this.unlockedMounts),
      unlockedPets: Array.from(this.unlockedPets),
      equippedMountId: this.equippedMountId,
      equippedPetId: this.equippedPetId,
      defeatedBosses: Array.from(this.defeatedBosses),
      realmSeals: Array.from(this.realmSeals),
      storyFlags: { ...this.storyFlags },
      unlockedTitles: Array.from(this.unlockedTitles),
      activeTitleId: this.activeTitleId,
      enemiesSlain: this.enemiesSlain,
      playTimeSeconds: Math.round(this.playTimeSeconds),
    });
    if (ok && !silent) {
      this.audio.playSave();
      this.showToast('Game Saved', `${this.currentZone.name} · Lv.${this.stats.level}`);
    }
    this.emitHUD(true);
    return ok;
  }

  // =========================================================================
  // PHASE 5: WAYSTONES, MOUNTS & LOOT PETS
  // =========================================================================
  private applyActivePetBonuses(): void {
    const bonuses = getPetPassiveBonuses(this.equippedPetId);
    this.stats.setPetBonuses(bonuses);
    this.combat.setBonusCritChance(bonuses.critChanceBonus);
  }

  private rebuildActivePetRig(): void {
    if (this.activePetRig) {
      this.fantasyWorld.group.remove(this.activePetRig.root);
      this.activePetRig = null;
    }
    this.petTargetDrop = null;
    if (!this.equippedPetId || !this.fantasyWorld.group.visible) return;
    const rig = buildPetRig(this.equippedPetId, false);
    const px = this.player.position.x + Math.cos(this.player.facingYaw) * 1.45;
    const pz = this.player.position.z - Math.sin(this.player.facingYaw) * 1.45;
    const py = getTerrainHeight(px, pz);
    this.petPos.set(px, py, pz);
    this.petYaw = this.player.facingYaw;
    rig.root.position.set(px, py + rig.hoverHeight, pz);
    this.fantasyWorld.group.add(rig.root);
    this.activePetRig = rig;
  }

  toggleMount(): void {
    if (this.phase !== 'FANTASY_PLAY' || this.activeModal !== 'none' || this.localDowned || this.fastTravelState) {
      return;
    }
    if (this.isMounted) {
      this.dismount(false);
    } else {
      this.summonMount();
    }
  }

  private summonMount(): void {
    const def = MOUNT_DEFS[this.equippedMountId];
    if (!def || !this.fantasyWorld.group.visible) return;
    if (this.activeMountRig) {
      this.fantasyWorld.group.remove(this.activeMountRig.root);
      this.activeMountRig = null;
    }
    const rig = buildMountRig(def.id, false);
    rig.root.position.copy(this.player.position);
    rig.root.rotation.y = this.player.facingYaw;
    this.fantasyWorld.group.add(rig.root);
    this.activeMountRig = rig;
    this.isMounted = true;
    this.isAiming = false;
    this.combatAction = createCombatActionState();
    this.audio.playMountSummon(def.isWinged);
    this.particles.burst(
      this.player.position.x,
      this.player.position.y + 0.9,
      this.player.position.z,
      this.mobileSettings.graphicsQuality === 'mobile_lite' ? 10 : 20,
      def.trailColor,
      4.8,
      1.05,
      2.6,
    );
    this.showToast('Mount Summoned', `${def.name} ready — press [H] to dismount`, 2.4);
    this.emitHUD(true);
  }

  private dismount(silent = false): void {
    if (!this.isMounted && !this.activeMountRig) return;
    const def = MOUNT_DEFS[this.equippedMountId];
    if (this.activeMountRig) {
      this.fantasyWorld.group.remove(this.activeMountRig.root);
      this.activeMountRig = null;
    }
    this.isMounted = false;
    this.character.root.position.copy(this.player.position);
    if (!silent) {
      this.audio.playUI();
      this.particles.burst(
        this.player.position.x,
        this.player.position.y + 0.65,
        this.player.position.z,
        this.mobileSettings.graphicsQuality === 'mobile_lite' ? 6 : 12,
        def?.trailColor ?? 0xd8c8a2,
        3.2,
        0.75,
        2.5,
      );
    }
    this.emitHUD(true);
  }

  equipMount(id: MountId): void {
    const normalized = normalizeMountId(id);
    if (!this.unlockedMounts.has(normalized)) {
      this.showToast('Mount Locked', MOUNT_DEFS[normalized].unlockHint);
      return;
    }
    this.equippedMountId = normalized;
    const def = MOUNT_DEFS[normalized];
    if (this.isMounted) {
      if (this.activeMountRig) {
        this.fantasyWorld.group.remove(this.activeMountRig.root);
        this.activeMountRig = null;
      }
      const rig = buildMountRig(def.id, false);
      rig.root.position.copy(this.player.position);
      rig.root.rotation.y = this.player.facingYaw;
      this.fantasyWorld.group.add(rig.root);
      this.activeMountRig = rig;
      this.audio.playMountSummon(def.isWinged);
    } else {
      this.audio.playUI();
    }
    this.showToast('Mount Equipped', `${def.name} · Press [H] to summon`, 2.6);
    this.saveGame(true);
    this.emitHUD(true);
  }

  equipPet(id: PetId | null): void {
    if (id !== null) {
      const normalized = normalizePetId(id);
      if (!this.unlockedPets.has(normalized)) {
        this.showToast('Pet Locked', PET_DEFS[normalized].unlockHint);
        return;
      }
      this.equippedPetId = normalized;
      this.applyActivePetBonuses();
      this.rebuildActivePetRig();
      this.audio.playPetSparkle();
      const def = PET_DEFS[normalized];
      this.showToast('Loot Pet Active', `${def.name} (${def.perkLabel})`, 2.8);
    } else {
      this.equippedPetId = null;
      this.applyActivePetBonuses();
      this.rebuildActivePetRig();
      this.audio.playUI();
      this.showToast('Loot Pet Stowed', 'You can re-equip a Loot Pet anytime in [I].', 2.2);
    }
    this.saveGame(true);
    this.emitHUD(true);
  }

  attuneWaystone(zoneId: ZoneId): void {
    const def = WAYSTONE_DEFS[zoneId];
    if (!def) return;
    if (this.unlockedWaystones.has(zoneId)) {
      this.setModal('map');
      return;
    }
    this.unlockedWaystones.add(zoneId);
    this.discoveredZones.add(zoneId);
    this.fantasyWorld.syncWaystones(this.unlockedWaystones, zoneId);
    this.audio.playWaystoneAttune();
    const gy = getTerrainHeight(def.x, def.z);
    this.particles.burst(def.x, gy + 2.4, def.z, 34, def.runeColor, 6.2, 1.4, 1.6);
    this.particles.burst(def.x, gy + 4.4, def.z, 22, 0xfff0aa, 5.2, 1.15, 0.9);
    this.showToast('Waystone Attuned!', `${def.name} unlocked for Fast-Travel [M]`, 4.2);
    this.showCaption(`${def.name} is now bound to your leyline map. Press [M] to fast-travel anytime.`, 4.5);
    this.checkPhase5Unlocks();
    this.saveGame(true);
    this.emitHUD(true);
  }

  fastTravelToWaystone(zoneId: ZoneId): boolean {
    const check = canFastTravelToWaystone({
      targetZoneId: zoneId,
      unlockedWaystones: this.unlockedWaystones,
      inBossFight: Boolean(this.bossNear && this.activeBoss && !this.activeBoss.dead),
      isDowned: this.localDowned,
      fastTravelInProgress: Boolean(this.fastTravelState),
    });
    if (!check.allowed) {
      this.audio.playUI();
      this.showToast('Fast-Travel Blocked', check.reason || 'Cannot fast-travel right now.', 3.2);
      return false;
    }
    const def = WAYSTONE_DEFS[zoneId];
    if (!def) return false;
    this.setModal('none');
    this.audio.playFastTravel();
    this.particles.burst(
      this.player.position.x,
      this.player.position.y + 1.3,
      this.player.position.z,
      26,
      def.runeColor,
      5.5,
      1.15,
      1.5,
    );
    this.fastTravelState = { targetZoneId: zoneId, timer: 0, swapped: false };
    this.emitHUD(true);
    return true;
  }

  private checkPhase5Unlocks(silent = false): void {
    const qSnap = this.questManager.serialize();
    const completedQuests = Object.values(qSnap)
      .filter((q) => q.status === 'completed')
      .map((q) => q.id);
    const { newMounts, newPets } = evaluatePhase5Unlocks(
      {
        unlockedWaystones: this.unlockedWaystones,
        defeatedBosses: this.defeatedBosses,
        completedQuests,
      },
      this.unlockedMounts,
      this.unlockedPets,
    );
    for (const mId of newMounts) {
      this.unlockedMounts.add(mId);
      if (!silent) {
        this.audio.playQuest();
        this.showToast('Mount Unlocked!', `${MOUNT_DEFS[mId].name} — Equip in [I] Mounts & Pets`, 4.2);
      }
    }
    for (const pId of newPets) {
      this.unlockedPets.add(pId);
      if (!silent) {
        this.audio.playQuest();
        this.showToast('Loot Pet Unlocked!', `${PET_DEFS[pId].name} — Equip in [I] Mounts & Pets`, 4.2);
      }
    }
  }

  private collectLootDrop(drop: LootDrop, collectedByPet: boolean): void {
    if (drop.goldAmount && drop.goldAmount > 0) {
      const gained = Math.max(1, Math.round(drop.goldAmount * this.stats.petGoldMult));
      this.stats.gold += gained;
      this.combat.collectLoot(drop);
      if (collectedByPet) this.audio.playPetSparkle();
      else this.audio.playLoot();
      this.spawnDamagePopup(
        new THREE.Vector3(drop.pos.x, drop.pos.y + 1.2, drop.pos.z),
        `+${gained}g`,
        '#ffd966',
      );
      if (collectedByPet) {
        const petName = this.equippedPetId ? PET_DEFS[this.equippedPetId].name : 'Loot Pet';
        this.showToast(`${petName} Looted`, `+${gained} Gold`, 2.0);
      } else {
        this.showToast('Collected Gold', `+${gained} Gold`, 2.0);
      }
    } else {
      this.stats.addItem(drop.itemId, 1);
      this.combat.collectLoot(drop);
      if (collectedByPet) this.audio.playPetSparkle();
      else this.audio.playLoot();
      this.spawnDamagePopup(
        new THREE.Vector3(drop.pos.x, drop.pos.y + 1.2, drop.pos.z),
        `+ ${drop.name}`,
        '#7ef2b8',
      );
      if (collectedByPet) {
        const petName = this.equippedPetId ? PET_DEFS[this.equippedPetId].name : 'Loot Pet';
        this.showToast(`${petName} Collected`, drop.name, 2.3);
      } else {
        this.showToast('Looted', drop.name);
      }
    }
    this.emitHUD(true);
  }

  private updateLocalMountAndPet(dt: number, hSpeed: number, isSprinting: boolean): void {
    this.phase5AnimElapsed += dt;
    const isLite = this.mobileSettings.graphicsQuality === 'mobile_lite';

    // 1. Active Mount positioning, animation & trail particles
    if (this.isMounted && this.activeMountRig) {
      const def = MOUNT_DEFS[this.equippedMountId];
      const maxRefSpeed = computeMountedMoveSpeed(6.2, 11.4, true, def.id);
      const speedRatio = clamp(hSpeed / Math.max(1, maxRefSpeed), 0, 1.15);
      const hoverLift = def.hovers ? def.hoverHeight : 0;
      this.activeMountRig.root.position.set(
        this.player.position.x,
        this.player.position.y + hoverLift,
        this.player.position.z,
      );
      this.activeMountRig.root.rotation.y = this.player.facingYaw;
      this.activeMountRig.animate(this.phase5AnimElapsed, speedRatio, !this.player.isGrounded);

      this.mountTrailTimer -= dt;
      if (this.mountTrailTimer <= 0 && (hSpeed > 2.2 || def.hovers)) {
        this.mountTrailTimer = isLite ? 0.24 : isSprinting ? 0.075 : 0.13;
        const backX = this.player.position.x - Math.sin(this.player.facingYaw) * 1.1;
        const backZ = this.player.position.z - Math.cos(this.player.facingYaw) * 1.1;
        this.particles.burst(
          backX,
          this.player.position.y + (def.hovers ? 0.85 : 0.2),
          backZ,
          isLite ? 1 : isSprinting ? 3 : 2,
          def.trailColor,
          def.hovers ? 1.8 : 2.2,
          0.55,
          def.hovers ? 0.8 : 3.2,
        );
      }
    }

    // 2. Active Loot Pet follow & auto-loot zipping
    if (this.equippedPetId && this.activePetRig && this.fantasyWorld.group.visible) {
      const petDef = PET_DEFS[this.equippedPetId];
      // Validate current target drop still exists & within generous leash
      if (this.petTargetDrop && !this.combat.lootDrops.includes(this.petTargetDrop)) {
        this.petTargetDrop = null;
      }
      if (!this.petTargetDrop && this.combat.lootDrops.length > 0 && !this.localDowned) {
        let bestDrop: LootDrop | null = null;
        let bestD = petDef.pickupRadius;
        for (const d of this.combat.lootDrops) {
          const dist = Math.hypot(d.pos.x - this.player.position.x, d.pos.z - this.player.position.z);
          if (dist <= bestD) {
            bestD = dist;
            bestDrop = d;
          }
        }
        this.petTargetDrop = bestDrop;
      }

      let isZipping = false;
      if (this.petTargetDrop) {
        isZipping = true;
        const dx = this.petTargetDrop.pos.x - this.petPos.x;
        const dz = this.petTargetDrop.pos.z - this.petPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 1.25) {
          const collected = this.petTargetDrop;
          this.petTargetDrop = null;
          this.particles.burst(
            collected.pos.x,
            collected.pos.y + 0.85,
            collected.pos.z,
            isLite ? 6 : 14,
            petDef.accentColor,
            4.2,
            0.9,
            2.2,
          );
          this.collectLootDrop(collected, true);
        } else {
          const step = Math.min(dist, petDef.zipSpeed * dt);
          this.petPos.x += (dx / dist) * step;
          this.petPos.z += (dz / dist) * step;
          this.petYaw = lerpAngle(this.petYaw, Math.atan2(dx, dz), 1 - Math.exp(-14 * dt));
        }
      } else {
        // Orbit / heel gracefully beside the hero's right shoulder
        const sideOffset = this.isMounted ? 2.05 : 1.55;
        const backOffset = this.isMounted ? 0.9 : 0.75;
        const targetX =
          this.player.position.x +
          Math.cos(this.player.facingYaw) * sideOffset -
          Math.sin(this.player.facingYaw) * backOffset;
        const targetZ =
          this.player.position.z -
          Math.sin(this.player.facingYaw) * sideOffset -
          Math.cos(this.player.facingYaw) * backOffset;
        const distToHome = Math.hypot(targetX - this.petPos.x, targetZ - this.petPos.z);
        if (distToHome > 24) {
          this.petPos.x = targetX;
          this.petPos.z = targetZ;
        } else {
          const followRate = this.isMounted ? 8.5 : 6.2;
          this.petPos.x = lerp(this.petPos.x, targetX, 1 - Math.exp(-followRate * dt));
          this.petPos.z = lerp(this.petPos.z, targetZ, 1 - Math.exp(-followRate * dt));
          if (distToHome > 0.35) {
            this.petYaw = lerpAngle(
              this.petYaw,
              Math.atan2(targetX - this.petPos.x, targetZ - this.petPos.z),
              1 - Math.exp(-9 * dt),
            );
          } else {
            this.petYaw = lerpAngle(this.petYaw, this.player.facingYaw, 1 - Math.exp(-6 * dt));
          }
        }
      }

      const petGroundY = getTerrainHeight(this.petPos.x, this.petPos.z);
      this.petPos.y = lerp(this.petPos.y, petGroundY, 1 - Math.exp(-12 * dt));
      this.activePetRig.root.position.set(this.petPos.x, this.petPos.y + this.activePetRig.hoverHeight, this.petPos.z);
      this.activePetRig.root.rotation.y = this.petYaw;
      this.activePetRig.animate(this.phase5AnimElapsed, isZipping, dt);

      this.petSparkleTimer -= dt;
      if (this.petSparkleTimer <= 0 && !isLite && (isZipping || petDef.id === 'fairy_lantern' || petDef.id === 'ember_wyrm')) {
        this.petSparkleTimer = isZipping ? 0.09 : 0.28;
        this.particles.burst(
          this.petPos.x,
          this.petPos.y + this.activePetRig.hoverHeight + 0.35,
          this.petPos.z,
          1,
          petDef.accentColor,
          1.2,
          0.45,
          0.6,
        );
      }
    }
  }

  setCoopMode(mode: CoopTransportMode): void {
    this.net.setMode(mode);
    this.emitHUD(true);
  }

  async connectCoop(
    roomCode: string,
    heroName: string,
    asHost: boolean,
    fromTitle = false,
    mode: CoopTransportMode = this.net.mode,
  ): Promise<string | null> {
    this.audio.unlock();
    this.audio.playUI();
    try {
      await this.net.connect(roomCode, heroName, asHost, mode);
      if (fromTitle) {
        if (SaveManager.getMeta()) {
          this.loadSavedGame();
        } else {
          this.enterFantasyWorldInstant(true);
        }
      } else if (this.phase !== 'FANTASY_PLAY') {
        this.enterFantasyWorldInstant(true);
      }
      const humanCount = this.net.getPlayerCount();
      this.combat.setActivePartySize(humanCount);
      this.companions.enforcePartyCap(computeMaxAllowedCompanions(humanCount));
      this.setModal('none');
      this.showToast(
        mode === 'peerjs' ? 'Online Co-op Active' : 'Local Multi-Tab Active',
        `Room ${this.net.roomCode} (${asHost ? 'Host' : 'Joined'} · ${humanCount}/${MAX_PARTY_PLAYERS})`,
      );
      this.emitHUD(true);
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to join room.';
      this.showToast('Co-op Error', msg);
      this.emitHUD(true);
      return msg;
    }
  }

  disconnectCoop(): void {
    this.audio.playUI();
    this.net.disconnect();
    this.localDowned = false;
    this.localDownedTimer = 0;
    this.localReviveProgress = 0;
    this.localBeacon.visible = false;
    this.revivingTarget = null;
    this.combat.setActivePartySize(1);
    this.showToast('Disconnected', 'Returned to Solo play');
    this.emitHUD(true);
  }

  warpToHost(): void {
    if (!this.net.connected || this.net.isHost) return;
    const host = this.net.getHostPlayer();
    if (!host) {
      this.showToast('Rally Unavailable', 'Waiting for Host location...');
      return;
    }
    const tx = (host.x || 0) + 2.2;
    const tz = (host.z || 0) + 2.2;
    const ty = getTerrainHeight(tx, tz) + 0.12;
    this.player.teleportTo(tx, ty, tz, host.yaw || 0);
    this.player.snapCamera();
    this.companions.teleportAllNear(this.player.position);
    const destZone = getZoneAt(tx, tz);
    this.currentZone = destZone;
    this.locationName = destZone.name;
    this.discoveredZones.add(destZone.id);
    this.audio.playTeleport();
    this.particles.burst(tx, ty + 1.2, tz, 24, 0x7dd3fc, 5.2, 1.0, 3.0);
    if (this.phase === 'PAUSED') {
      this.resumeFromPause();
    } else if (this.activeModal !== 'none') {
      this.setModal('none');
    }
    this.showToast('Warped to Host', `Rallied to ${host.name} in ${destZone.name}`);
    this.emitHUD(true);
  }

  recruitCompanion(templateId: string): { ok: boolean; reason?: string } {
    const maxAllowed = computeMaxAllowedCompanions(this.net.getPlayerCount());
    const res = this.companions.recruit(templateId, this.player.position, this.stats.level, maxAllowed);
    if (res.ok) {
      this.audio.playQuest();
      const recruited = this.companions.getHUDStates().find((c) => c.id === templateId);
      if (recruited) {
        this.showToast('Companion Recruited', `${recruited.name} (${recruited.title}) joined your party!`);
      }
    } else if (res.reason) {
      this.audio.playUI();
      this.showToast('Guild Board', res.reason);
    }
    this.emitHUD(true);
    return res;
  }

  dismissCompanion(templateId: string): void {
    if (this.companions.dismiss(templateId)) {
      this.audio.playUI();
      this.showToast('Companion Dismissed', 'Mercenary returned to Elderbrook Tavern.');
      this.emitHUD(true);
    }
  }

  sendQuickCallout(callout: string): void {
    const clean = callout.trim();
    if (!clean) return;
    this.audio.playUI();
    this.net.sendChat(`[${this.currentZone.shortName}] ${clean}`, false);
  }

  toggleMusic(): void {
    this.audio.toggleMusic();
    this.audio.playUI();
    this.emitHUD(true);
  }

  toggleSFX(): void {
    this.audio.toggleSFX();
    this.audio.playUI();
    this.emitHUD(true);
  }

  private applyGraphicsPresetInternal(quality: GraphicsQuality): void {
    const preset = GRAPHICS_PRESETS[normalizeGraphicsQuality(quality)];
    const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, preset.maxDpr);
    this.renderer.setPixelRatio(dpr);
    const cw = this.container.clientWidth || window.innerWidth;
    const ch = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(cw, ch);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(cw, ch);
    }
    this.camera.far = preset.cameraFar;
    this.camera.updateProjectionMatrix();
    this.useBloom = !this.isSoftwareGl && preset.bloomEnabled && Boolean(this.composer);
    this.dayNight.applyGraphicsQuality(preset, this.isSoftwareGl);
    this.fantasyWorld.applyGraphicsQuality(preset);
  }

  setTouchMode(mode: TouchControlsMode): void {
    const normalized = normalizeTouchMode(mode);
    this.mobileSettings = { ...this.mobileSettings, touchMode: normalized };
    saveMobileSettings(this.mobileSettings, typeof window !== 'undefined' ? window.localStorage : null);
    const cw = this.container.clientWidth || window.innerWidth;
    const ch = this.container.clientHeight || window.innerHeight;
    const isCoarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    this.touchControlsActive = resolveTouchControlsActive(normalized, isCoarse, cw, ch);
    this.input.allowPointerLock = !this.touchControlsActive;
    if (this.touchControlsActive && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.audio.playUI();
    this.emitHUD(true);
  }

  setTouchSensitivity(value: number): void {
    const clamped = clampTouchSensitivity(value);
    this.mobileSettings = { ...this.mobileSettings, touchSensitivity: clamped };
    saveMobileSettings(this.mobileSettings, typeof window !== 'undefined' ? window.localStorage : null);
    this.emitHUD(true);
  }

  setGraphicsQuality(quality: GraphicsQuality): void {
    const normalized = normalizeGraphicsQuality(quality);
    this.mobileSettings = { ...this.mobileSettings, graphicsQuality: normalized };
    saveMobileSettings(this.mobileSettings, typeof window !== 'undefined' ? window.localStorage : null);
    this.applyGraphicsPresetInternal(normalized);
    this.audio.playUI();
    const label = GRAPHICS_PRESETS[normalized].label;
    this.showToast('Graphics Preset', `${label} applied`);
    this.emitHUD(true);
  }

  setVirtualMove(moveX: number, moveZ: number, sprinting: boolean): void {
    this.input.setVirtualMove(moveX, moveZ, sprinting);
  }

  addTouchLook(dx: number, dy: number): void {
    const scale = this.mobileSettings.touchSensitivity * 1.45;
    this.input.addVirtualLook(dx * scale, dy * scale);
  }

  setTouchAttack(held: boolean): void {
    this.audio.unlock();
    this.input.setVirtualAttackHeld(held);
  }

  setTouchBlock(held: boolean): void {
    this.audio.unlock();
    this.input.setVirtualBlockHeld(held);
  }

  triggerTouchDodge(): void {
    this.audio.unlock();
    this.input.triggerVirtualDodge();
  }

  triggerTouchJump(): void {
    this.audio.unlock();
    this.input.triggerVirtualJump();
  }

  triggerTouchLockOn(): void {
    this.audio.unlock();
    this.input.triggerVirtualLockOn();
  }

  setTouchInteract(held: boolean): void {
    this.audio.unlock();
    this.input.setVirtualInteractHeld(held);
  }

  useQuickPotion(): void {
    if (this.phase !== 'FANTASY_PLAY' || this.activeModal !== 'none' || this.localDowned) return;
    this.audio.unlock();
    const res = this.stats.useQuickPotion();
    if (res) {
      this.audio.playPotion();
      this.particles.burst(
        this.player.position.x,
        this.player.position.y + 1.1,
        this.player.position.z,
        14,
        0x58e08a,
        3.2,
        0.85,
        3,
      );
      this.showToast('Potion', res);
    } else {
      this.showToast('No Potions', 'Defeat monsters to find Health Potions.');
    }
    this.emitHUD(true);
  }

  openPauseMenu(): void {
    if (this.phase === 'TITLE' || this.phase === 'VICTORY' || this.phase === 'DEFEAT') return;
    this.audio.playUI();
    if (this.phase !== 'PAUSED') {
      this.phaseBeforePause = this.phase;
    }
    this.setPhase('PAUSED');
    this.setModal('pause');
  }

  resumeFromPause(): void {
    if (this.phase !== 'PAUSED') return;
    this.audio.playUI();
    this.setModal('none');
    this.setPhase(this.phaseBeforePause);
  }

  openModal(modal: ActiveModal): void {
    this.audio.playUI();
    if (modal === 'pause') {
      this.openPauseMenu();
      return;
    }
    if (this.phase === 'PAUSED' && modal === 'none') {
      this.resumeFromPause();
      return;
    }
    this.setModal(modal);
  }

  isClassSelectRequired(): boolean {
    return this.classSelectRequired;
  }

  openClassSelect(required = false): void {
    this.classSelectRequired = required;
    this.isAiming = false;
    this.setModal('class_select');
  }

  selectPlayerClass(cls: PlayerClassId): void {
    const def = getClassDef(cls);
    const wasFirstSelection = this.classSelectRequired;
    this.stats.setPlayerClass(cls, true);
    this.combatAction = createCombatActionState();
    this.isAiming = false;
    this.classSelectRequired = false;
    this.audio.playClassSelect();
    this.particles.burst(
      this.player.position.x,
      this.player.position.y + 1.15,
      this.player.position.z,
      26,
      def.accentColor,
      5.4,
      1.05,
      3.5,
    );
    this.setModal('none');
    this.saveGame(true);
    this.showToast("Hero's Blessing", `Class set to ${def.name} (${def.archetype})`);
    if (wasFirstSelection) {
      this.showCaption(`Armed as a ${def.name}! Speak with Elder Rowan ahead [E] to begin your journey.`, 5.2);
    }
    this.emitHUD(true);
  }

  closeAllModals(): void {
    if (this.activeModal === 'class_select' && this.classSelectRequired) {
      return;
    }
    this.audio.playUI();
    if (this.phase === 'PAUSED') {
      this.resumeFromPause();
      return;
    }
    this.setModal('none');
  }

  returnToTitle(): void {
    this.audio.playUI();
    this.saveGame(true);
    this.net.disconnect();
    this.combat.hideAllBars();
    this.lockedTargetId = null;
    this.classSelectRequired = false;
    this.isAiming = false;
    this.setModal('none');
    this.fantasyWorld.group.visible = true;
    this.dayNight.group.visible = true;
    this.bedroom.group.visible = false;
    this.runSummary = null;
    this.setPhase('TITLE');
  }

  continueAfterVictory(): void {
    this.audio.playUI();
    this.runSummary = null;
    this.setPhase('FANTASY_PLAY');
    this.showToast('Free Roam', 'Continue exploring Aethelgaard or completing side quests!');
  }

  respawnAtElderbrook(): void {
    this.audio.playUI();
    this.stats.hp = this.stats.maxHp;
    this.stats.stamina = this.stats.maxStamina;
    this.stats.mana = this.stats.maxMana;
    this.combatAction = createCombatActionState();
    this.isAiming = false;
    this.lockedTargetId = null;
    this.runSummary = null;
    this.defeatDelayTimer = 0;
    this.localDowned = false;
    this.localDownedTimer = 0;
    this.localReviveProgress = 0;
    this.localBeacon.visible = false;
    this.character.root.rotation.z = 0;
    this.player.teleportTo(0, 0.3, 2.5, Math.PI);
    this.companions.teleportAllNear(this.player.position);
    this.currentZone = ZONES.village;
    this.locationName = ZONES.village.name;
    this.setPhase('FANTASY_PLAY');
    this.showToast('Revived', 'Returned safely to Elderbrook Village.');
  }

  useInventoryItem(itemId: string): void {
    const res = this.stats.useItem(itemId);
    if (res) {
      const def = ITEM_DB[itemId];
      if (def?.type === 'consumable') this.audio.playPotion();
      else this.audio.playUI();
      this.showToast('Inventory', res);
      this.emitHUD(true);
    }
  }

  trackQuest(questId: string): void {
    this.audio.playUI();
    this.questManager.setTrackedQuest(questId);
    this.emitHUD(true);
  }

  setActiveTitle(titleId: string | null): void {
    this.audio.playUI();
    if (titleId === null) {
      this.activeTitleId = null;
      this.showToast('Title Cleared', 'Active hero title hidden from HUD.');
    } else if (this.unlockedTitles.has(titleId) && TITLE_DB[titleId]) {
      this.activeTitleId = titleId;
      this.showToast('Title Equipped', `« ${TITLE_DB[titleId].name} »`);
    }
    this.saveGame(true);
    this.emitHUD(true);
  }

  private unlockTitle(titleId: string): void {
    const def = TITLE_DB[titleId];
    if (!def) return;
    const isNew = !this.unlockedTitles.has(titleId);
    this.unlockedTitles.add(titleId);
    if (!this.activeTitleId) {
      this.activeTitleId = titleId;
    }
    if (isNew) {
      this.showToast('Title Unlocked', `« ${def.name} »`, 4.2);
    }
  }

  private syncCoalitionState(): void {
    const mainStage = this.questManager.getQuest('main_summoning')?.stage ?? 0;
    this.fantasyWorld.setCoalitionVisible(this.realmSeals.size >= 6 || mainStage >= 2);
  }

  sendChat(text: string): void {
    const clean = text.trim();
    if (!clean) return;
    this.audio.playUI();
    this.net.sendChat(clean, false);
  }

  skipBedroomIntro(): void {
    if (this.phase === 'BEDROOM_MORNING' || this.phase === 'BEDROOM_NIGHT' || this.phase === 'TELEPORTING') {
      this.audio.unlock();
      this.audio.playTeleport();
      this.enterFantasyWorldInstant(true, true);
    }
  }

  // =========================================================================
  // SCENE TRANSITIONS
  // =========================================================================
  private startBedroomMorning(): void {
    this.worldSwapped = false;
    this.bedroom.group.visible = true;
    this.fantasyWorld.group.visible = false;
    this.dayNight.group.visible = false;
    this.combat.hideAllBars();
    this.scene.fog = null;
    this.scene.background = new THREE.Color(0x141822);
    this.character.setSwordVisible(false);
    this.character.poseOverride = null;
    this.player.teleportTo(-0.5, 0, -1.6, Math.PI * 0.35);
    this.player.camYaw = -0.75;
    this.player.camPitch = 0.3;
    this.player.camDistance = 3.4;
    this.player.targetCamDistance = 3.4;
    this.bedroom.setTime(0);
    this.bedroom.updateMagic(0, 0);
    this.audio.setMusicMode('bedroom');
    this.locationName = 'Modern Bedroom';
    this.timeDisplay = '07:30 AM · Morning';
    this.simpleObjective = {
      title: 'Ordinary Morning',
      text: 'Check your desk [E] (or press [Tab] to skip intro)',
    };
    this.skipHintVisible = true;
    this.teleportOverlay = { opacity: 0, text: '' };
    this.setPhase('BEDROOM_MORNING');
    this.showCaption('Another quiet morning before work. Head over to your desk [E].', 4.5);
  }

  enterFantasyWorldInstant(showBanner = true, openClassModal = false): void {
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.enterFantasyWorld(false);
    this.setPhase('FANTASY_PLAY');
    this.teleportOverlay = { opacity: 0, text: '' };
    if (showBanner) {
      this.showZoneBanner(ZONES.village.name, ZONES.village.subtitle, 3.6);
    }
    if (openClassModal) {
      this.openClassSelect(true);
    } else {
      this.showCaption('Speak with Elder Rowan ahead [E] or visit the Class Shrine to your left.', 4.5);
    }
    this.emitHUD(true);
  }

  private enterFantasyWorld(playWakeup = true): void {
    this.worldSwapped = true;
    this.bedroom.group.visible = false;
    this.fantasyWorld.group.visible = true;
    this.dayNight.group.visible = true;
    this.character.setWeaponVisible(true);
    this.character.applyEquipmentVisuals(
      this.stats.equippedWeapon,
      this.stats.equippedArmor,
      this.stats.playerClass,
    );
    this.combatAction = createCombatActionState();
    this.isAiming = false;
    this.lockedTargetId = null;

    this.player.teleportTo(0, getTerrainHeight(0, 1.8) + 0.05, 1.8, Math.PI);
    this.player.camYaw = 0;
    this.player.camPitch = 0.28;
    this.player.targetCamDistance = 5.8;
    this.player.camDistance = 5.8;
    this.player.snapCamera();
    this.character.poseOverride = playWakeup ? 'wakeup' : null;
    this.character.wakeupProgress = 0;
    if (!playWakeup) {
      this.character.bodyGroup.rotation.x = 0;
      this.character.bodyGroup.position.y = 0;
    }

    this.caption = null;
    this.captionTimer = 0;
    this.currentZone = ZONES.village;
    this.discoveredZones.add('village');
    this.fantasyWorld.setLitRealmSeals(Array.from(this.realmSeals));
    this.fantasyWorld.syncWaystones(this.unlockedWaystones);
    this.applyActivePetBonuses();
    this.rebuildActivePetRig();
    this.locationName = ZONES.village.name;
    this.simpleObjective = null;
    this.skipHintVisible = false;
    this.audio.setMusicMode('calm');
    if (this.chatMessages.length === 0) {
      this.pushChat(
        'System',
        'Welcome to Aethelgaard! [LMB/F] Combo · [Hold LMB/R] Heavy · [RMB] Guard · [H] Mount · [M] Fast-Travel Map · [O] Co-op',
        true,
      );
    }
  }

  private triggerVictory(): void {
    this.runSummary = {
      outcome: 'victory',
      level: this.stats.level,
      enemiesSlain: this.enemiesSlain,
      questsCompleted: this.questManager.getCompletedCount(),
      totalQuests: this.questManager.getTotalCount(),
      gold: this.stats.gold,
      playTimeSeconds: Math.round(this.playTimeSeconds),
    };
    this.setPhase('VICTORY');
  }

  private triggerDefeat(cause: string): void {
    this.runSummary = {
      outcome: 'defeat',
      cause,
      level: this.stats.level,
      enemiesSlain: this.enemiesSlain,
      questsCompleted: this.questManager.getCompletedCount(),
      totalQuests: this.questManager.getTotalCount(),
      gold: this.stats.gold,
      playTimeSeconds: Math.round(this.playTimeSeconds),
    };
    this.setPhase('DEFEAT');
  }

  // =========================================================================
  // INTERACTIONS & DIALOGUE (DELEGATED TO STORYDIALOGUES.TS)
  // =========================================================================
  private openNPCDialogue(npc: NPCEntity): void {
    this.audio.playUI();
    this.storyBeat = null;
    this.storyBeatTimer = 0;
    openStoryDialogue(npc, {
      qm: this.questManager,
      discoveredZonesCount: this.discoveredZones.size,
      realmSealsCount: this.realmSeals.size,
      defeatedBosses: this.defeatedBosses,
      storyFlags: this.storyFlags,
      setStoryFlag: (key, val) => {
        this.storyFlags[key] = val;
      },
      showDialogue: (state) => this.setModal('dialogue', state),
      closeDialogue: () => {
        this.audio.playUI();
        this.setModal('none');
      },
      healPlayer: (title, msg, burstHex) => {
        this.stats.hp = this.stats.maxHp;
        this.stats.mana = this.stats.maxMana;
        this.stats.stamina = this.stats.maxStamina;
        this.audio.playPotion();
        this.particles.burst(
          this.player.position.x,
          this.player.position.y + 1.2,
          this.player.position.z,
          20,
          burstHex,
          4.2,
          0.9,
          2.5,
        );
        this.showToast(title, msg);
      },
      showToast: (tag, msg, dur) => this.showToast(tag, msg, dur),
    });
  }

  private findNearestFantasyInteractable():
    | { type: 'loot'; label: string; drop: LootDrop }
    | { type: 'npc'; label: string; npc: NPCEntity }
    | { type: 'pickup'; label: string; pickup: QuestPickup }
    | { type: 'prop'; label: string; prop: WorldInteractable }
    | null {
    let best:
      | { type: 'loot'; label: string; drop: LootDrop }
      | { type: 'npc'; label: string; npc: NPCEntity }
      | { type: 'pickup'; label: string; pickup: QuestPickup }
      | { type: 'prop'; label: string; prop: WorldInteractable }
      | null = null;
    let bestD = Infinity;
    const px = this.player.position.x;
    const pz = this.player.position.z;

    for (const d of this.combat.lootDrops) {
      const dist = Math.hypot(px - d.pos.x, pz - d.pos.z);
      if (dist <= d.radius && dist < bestD) {
        bestD = dist;
        best = { type: 'loot', label: `Loot ${d.name}`, drop: d };
      }
    }
    for (const n of this.fantasyWorld.npcManager.npcs) {
      const dist = Math.hypot(px - n.pos.x, pz - n.pos.z);
      if (dist <= n.radius && dist < bestD) {
        bestD = dist;
        best = { type: 'npc', label: `Talk to ${n.name} (${n.race})`, npc: n };
      }
    }
    for (const qp of this.fantasyWorld.questPickups) {
      if (qp.used || this.questManager.getQuest(qp.questId)?.status !== 'active') continue;
      const dist = Math.hypot(px - qp.pos.x, pz - qp.pos.z);
      if (dist <= qp.radius && dist < bestD) {
        bestD = dist;
        best = { type: 'pickup', label: qp.label, pickup: qp };
      }
    }
    for (const p of this.fantasyWorld.interactables) {
      const dist = Math.hypot(px - p.pos.x, pz - p.pos.z);
      if (dist <= p.radius && dist < bestD) {
        bestD = dist;
        let label = p.label;
        if (p.action === 'waystone' && p.zoneId) {
          const ws = WAYSTONE_DEFS[p.zoneId];
          label = this.unlockedWaystones.has(p.zoneId)
            ? `Fast-Travel Map (${ws.name})`
            : `Attune ${ws.name}`;
        }
        best = { type: 'prop', label, prop: p };
      }
    }
    return best;
  }

  // =========================================================================
  // OVERLAYS, POPUPS & NETWORK SYNC
  // =========================================================================
  private pushChat(sender: string, text: string, sys: boolean): void {
    this.chatMessages = [
      ...this.chatMessages.slice(-39),
      { id: this.chatIdSeq++, sender, text, sys },
    ];
    this.callbacks.onChatUpdate(this.chatMessages);
  }

  private showToast(tag: string, msg: string, dur = 3.5): void {
    if (this.storyBeat && this.storyBeatTimer < 4.2) {
      this.storyBeat = null;
      this.storyBeatTimer = 0;
    }
    this.toast = { tag, msg };
    this.toastTimer = dur;
  }

  private showCaption(text: string, dur = 4.5): void {
    this.caption = text;
    this.captionTimer = dur;
  }

  private showZoneBanner(title: string, subtitle: string, dur = 3.5): void {
    this.zoneBanner = { title, subtitle };
    this.zoneBannerTimer = dur;
  }

  private showStoryBeat(actLabel: string, title: string, subtitle: string, dur = 4.2): void {
    this.toast = null;
    this.toastTimer = 0;
    this.storyBeat = { actLabel, title, subtitle };
    this.storyBeatTimer = dur;
  }

  private spawnDamagePopup(worldPos: THREE.Vector3, text: string, color = '#ffe580'): void {
    const el = document.createElement('div');
    el.className = 'dmg-popup';
    el.textContent = text;
    el.style.color = color;
    this.overlaysEl.appendChild(el);
    this.damagePopups.push({ el, pos: worldPos.clone(), life: 0.9, maxLife: 0.9 });
  }

  private updateWorldPopups(dt: number): void {
    for (let i = this.damagePopups.length - 1; i >= 0; i--) {
      const p = this.damagePopups[i];
      p.life -= dt;
      p.pos.y += dt * 1.6;
      if (p.life <= 0) {
        p.el.remove();
        this.damagePopups.splice(i, 1);
        continue;
      }
      _projVec.copy(p.pos).project(this.camera);
      const inFront = _projVec.z >= -1 && _projVec.z <= 1;
      p.el.style.display = inFront ? 'block' : 'none';
      if (inFront) {
        p.el.style.left = `${(_projVec.x * 0.5 + 0.5) * window.innerWidth}px`;
        p.el.style.top = `${(-_projVec.y * 0.5 + 0.5) * window.innerHeight}px`;
        p.el.style.opacity = String(clamp(p.life / p.maxLife, 0, 1));
      }
    }
  }

  private createDownedBeacon(): THREE.Group {
    const g = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.55, 9.5, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd76a,
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beam.position.y = 4.8;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.52, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffe48a,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    g.add(beam, ring);
    return g;
  }

  private enterLocalDownedState(src: string): void {
    this.dismount(true);
    this.localDowned = true;
    this.localDownedTimer = DOWNED_DURATION_SEC;
    this.localReviveProgress = 0;
    this.combatAction = createCombatActionState();
    this.isAiming = false;
    this.lockedTargetId = null;
    this.localBeacon.visible = true;
    this.localBeacon.position.copy(this.player.position);
    this.net.sendChat(
      `${this.net.playerName} is DOWN in ${this.currentZone.name} (${src})! Approach & hold [E] to revive!`,
      true,
    );
    this.showToast('Downed!', 'Teammates can hold [E] near your golden beacon to revive you!', 4.5);
  }

  private completeLocalRevive(reviverName: string): void {
    this.localDowned = false;
    this.localDownedTimer = 0;
    this.localReviveProgress = 0;
    this.localBeacon.visible = false;
    this.character.root.rotation.z = 0;
    this.stats.hp = Math.max(1, Math.round(this.stats.maxHp * REVIVE_HP_RATIO));
    this.stats.stamina = this.stats.maxStamina;
    this.audio.playLevelUp();
    this.particles.burst(
      this.player.position.x,
      this.player.position.y + 1.2,
      this.player.position.z,
      26,
      0xffe073,
      5.2,
      1.1,
      3.0,
    );
    this.showToast('Revived!', `${reviverName} revived you at 40% HP!`, 4.2);
    this.net.sendChat(`${reviverName} revived ${this.net.playerName}!`, true);
    this.emitHUD(true);
  }

  private buildLocalNetState(
    uid = this.net.uid,
    name = this.net.playerName,
    isHost = this.net.isHost,
  ): NetPlayerState {
    let anim = this.player.lastAnimState;
    if (this.localDowned) anim = 'downed';
    else if (this.combatAction.dodgeTimer > 0) anim = 'dodge';
    else if (this.combatAction.isBlocking) anim = 'block';
    else if (this.combatAction.activeAttack?.kind === 'heavy') anim = 'heavy';
    else if (this.combatAction.activeAttack) anim = 'attack';

    return {
      uid,
      name,
      isHost,
      x: +this.player.position.x.toFixed(2),
      y: +this.player.position.y.toFixed(2),
      z: +this.player.position.z.toFixed(2),
      yaw: +this.player.facingYaw.toFixed(2),
      anim,
      level: this.stats.level,
      hp: Math.max(0, Math.ceil(this.stats.hp)),
      maxHp: this.stats.maxHp,
      zoneName: this.currentZone.shortName,
      titleName: this.activeTitleId ? TITLE_DB[this.activeTitleId]?.name ?? null : null,
      weaponId: this.stats.equippedWeapon?.id || 'iron_sword',
      armorId: this.stats.equippedArmor?.id || 'hoodie',
      playerClass: this.stats.playerClass,
      downed: this.localDowned,
      downedTimer: Math.ceil(this.localDownedTimer),
      reviveProgress: +this.localReviveProgress.toFixed(2),
      mounted: this.isMounted,
      mountId: this.isMounted ? this.equippedMountId : undefined,
      petId: this.equippedPetId,
    };
  }

  private syncRemotePlayers(players: Record<string, NetPlayerState>): void {
    for (const [uid, rp] of this.remotePlayers.entries()) {
      if (!players[uid]) {
        this.fantasyWorld.group.remove(rp.char.root);
        this.fantasyWorld.group.remove(rp.beacon);
        if (rp.mountRig) this.fantasyWorld.group.remove(rp.mountRig.root);
        if (rp.petRig) this.fantasyWorld.group.remove(rp.petRig.root);
        rp.nameEl.remove();
        this.remotePlayers.delete(uid);
      }
    }
    for (const [uid, data] of Object.entries(players)) {
      if (uid === this.net.uid) continue;
      let rp = this.remotePlayers.get(uid);
      const remoteClass = normalizePlayerClass(data.playerClass);
      if (!rp) {
        const ch = new PlayerCharacter(this.textures);
        ch.setWeaponVisible(true);
        ch.applyClassVisuals(remoteClass);
        ch.root.position.set(data.x || 0, data.y || 0, data.z || 0);
        this.fantasyWorld.group.add(ch.root);

        const beacon = this.createDownedBeacon();
        beacon.visible = false;
        this.fantasyWorld.group.add(beacon);

        const nameEl = document.createElement('div');
        nameEl.className = 'remote-name-tag';
        this.overlaysEl.appendChild(nameEl);
        rp = {
          char: ch,
          beacon,
          pos: new THREE.Vector3(data.x || 0, data.y || 0, data.z || 0),
          targetPos: new THREE.Vector3(data.x || 0, data.y || 0, data.z || 0),
          yaw: data.yaw || 0,
          targetYaw: data.yaw || 0,
          nameEl,
          lastAnim: 'idle',
          highLod: true,
          data,
          mountRig: null,
          mountId: null,
          petRig: null,
          petId: null,
          petPos: new THREE.Vector3((data.x || 0) + 1.5, data.y || 0, (data.z || 0) + 1.2),
          petYaw: data.yaw || 0,
        };
        this.remotePlayers.set(uid, rp);
      }
      rp.data = data;
      rp.targetPos.set(data.x || 0, data.y || 0, data.z || 0);
      rp.targetYaw = data.yaw || 0;
      const clsShort = getClassDef(remoteClass).shortName;
      const titleSuffix = data.titleName ? ` · «${data.titleName}»` : '';
      const downedPrefix = data.downed ? '⚠ DOWNED · ' : '';
      rp.nameEl.textContent = `${downedPrefix}${data.isHost ? '★ ' : ''}${data.name} · Lv.${data.level || 1} ${clsShort}${titleSuffix}`;
      rp.nameEl.style.borderColor = data.downed ? 'rgba(255, 212, 92, 0.92)' : '';
      rp.char.applyEquipmentVisuals(ITEM_DB[data.weaponId], ITEM_DB[data.armorId], remoteClass);

      // Sync lightweight remote 3D Mount mesh
      const desiredMount: MountId | null = data.mounted && !data.downed ? normalizeMountId(data.mountId) : null;
      if (desiredMount !== rp.mountId) {
        if (rp.mountRig) {
          this.fantasyWorld.group.remove(rp.mountRig.root);
          rp.mountRig = null;
        }
        rp.mountId = desiredMount;
        if (desiredMount) {
          const mRig = buildMountRig(desiredMount, true);
          mRig.root.position.copy(rp.pos);
          mRig.root.rotation.y = rp.yaw;
          this.fantasyWorld.group.add(mRig.root);
          rp.mountRig = mRig;
        }
      }

      // Sync lightweight remote 3D Loot Pet mesh
      const desiredPet: PetId | null = data.petId ? normalizePetId(data.petId) : null;
      if (desiredPet !== rp.petId) {
        if (rp.petRig) {
          this.fantasyWorld.group.remove(rp.petRig.root);
          rp.petRig = null;
        }
        rp.petId = desiredPet;
        if (desiredPet) {
          const pRig = buildPetRig(desiredPet, true);
          rp.petPos.set(rp.pos.x + 1.5, rp.pos.y, rp.pos.z + 1.1);
          pRig.root.position.set(rp.petPos.x, rp.petPos.y + pRig.hoverHeight, rp.petPos.z);
          this.fantasyWorld.group.add(pRig.root);
          rp.petRig = pRig;
        }
      }

      const anim = data.anim || 'idle';
      if (anim !== rp.lastAnim) {
        if (anim === 'attack') rp.char.triggerAttack('light1');
        else if (anim === 'heavy') rp.char.triggerAttack('heavy');
        else if (anim === 'dodge') rp.char.triggerDodgeAnim(0.32);
        rp.lastAnim = anim;
      }
      rp.char.setBlocking(anim === 'block');
    }
  }

  private updateRemotePlayers(dt: number): void {
    const camDistSqThreshold = 28 * 28;
    for (const rp of this.remotePlayers.values()) {
      // Snap on large warp (> 18m) so Teleport to Host feels instant; smooth interpolate otherwise
      if (rp.pos.distanceToSquared(rp.targetPos) > 18 * 18) {
        rp.pos.copy(rp.targetPos);
      } else {
        rp.pos.lerp(rp.targetPos, 1 - Math.exp(-14 * dt));
      }
      rp.yaw = lerpAngle(rp.yaw, rp.targetYaw, 1 - Math.exp(-14 * dt));

      const isMounted = Boolean(rp.mountRig && rp.mountId && !rp.data.downed);
      const seatLift = isMounted && rp.mountRig
        ? Math.max(0.32, rp.mountRig.seatHeight - 0.72) + (rp.mountRig.hovers ? rp.mountRig.hoverHeight : 0)
        : 0;
      rp.char.root.position.set(rp.pos.x, rp.pos.y + seatLift, rp.pos.z);
      rp.char.root.rotation.y = rp.yaw;
      rp.char.root.rotation.z = rp.data.downed ? 1.35 : 0;

      const a = rp.data.anim || 'idle';
      if (rp.mountRig) {
        rp.mountRig.root.visible = this.fantasyWorld.group.visible;
        const hoverLift = rp.mountRig.hovers ? rp.mountRig.hoverHeight : 0;
        rp.mountRig.root.position.set(rp.pos.x, rp.pos.y + hoverLift, rp.pos.z);
        rp.mountRig.root.rotation.y = rp.yaw;
        rp.mountRig.animate(
          this.phase5AnimElapsed,
          a === 'sprint' ? 1 : a === 'walk' ? 0.55 : 0,
          a === 'jump',
        );
      }

      if (rp.petRig) {
        rp.petRig.root.visible = this.fantasyWorld.group.visible;
        const tx = rp.pos.x + Math.cos(rp.yaw) * 1.65 - Math.sin(rp.yaw) * 0.7;
        const tz = rp.pos.z - Math.sin(rp.yaw) * 1.65 - Math.cos(rp.yaw) * 0.7;
        if (Math.hypot(tx - rp.petPos.x, tz - rp.petPos.z) > 22) {
          rp.petPos.set(tx, rp.pos.y, tz);
        } else {
          rp.petPos.x = lerp(rp.petPos.x, tx, 1 - Math.exp(-6 * dt));
          rp.petPos.z = lerp(rp.petPos.z, tz, 1 - Math.exp(-6 * dt));
          rp.petPos.y = lerp(rp.petPos.y, getTerrainHeight(rp.petPos.x, rp.petPos.z), 1 - Math.exp(-10 * dt));
        }
        rp.petYaw = lerpAngle(rp.petYaw, rp.yaw, 1 - Math.exp(-7 * dt));
        rp.petRig.root.position.set(rp.petPos.x, rp.petPos.y + rp.petRig.hoverHeight, rp.petPos.z);
        rp.petRig.root.rotation.y = rp.petYaw;
        rp.petRig.animate(this.phase5AnimElapsed, false, dt);
      }

      // Golden downed beacon
      rp.beacon.visible = Boolean(rp.data.downed) && this.fantasyWorld.group.visible;
      if (rp.beacon.visible) {
        rp.beacon.position.copy(rp.pos);
        rp.beacon.rotation.y += dt * 2.1;
      }

      // Distance-based LOD for 10-player performance: disable shadow casting on distant teammates
      const distSq = rp.pos.distanceToSquared(this.player.position);
      const wantHighLod = distSq < camDistSqThreshold;
      if (wantHighLod !== rp.highLod) {
        rp.highLod = wantHighLod;
        rp.char.root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = wantHighLod;
          }
        });
      }

      rp.char.updateAnimation(
        dt,
        a === 'sprint' ? 10 : a === 'walk' ? 5 : 0,
        a === 'sprint',
        a !== 'jump',
        isMounted,
      );
      _projVec.set(rp.pos.x, rp.pos.y + 2.4 + seatLift * 0.7, rp.pos.z).project(this.camera);
      const inFront = _projVec.z >= -1 && _projVec.z <= 1 && this.fantasyWorld.group.visible && distSq < 70 * 70;
      rp.nameEl.style.display = inFront ? 'block' : 'none';
      if (inFront) {
        rp.nameEl.style.left = `${(_projVec.x * 0.5 + 0.5) * window.innerWidth}px`;
        rp.nameEl.style.top = `${(-_projVec.y * 0.5 + 0.5) * window.innerHeight}px`;
      }
    }
  }

  private evaluateActiveSweep(sweep: ActiveSweepSegment): void {
    const empowered = this.combatAction.empoweredTimer > 0;
    const hitAny = this.combat.evaluatePlayerSwordSweep(
      this.player.position,
      this.player.facingYaw,
      this.stats.attackPower,
      sweep,
      this.combatAction.hitEnemyIdsThisSwing,
      empowered,
      this.net,
    );
    if (hitAny && empowered) {
      this.combatAction.empoweredTimer = 0;
    }
  }

  // =========================================================================
  // MAIN SIMULATION LOOP (CLAMPED DT + HITSTOP + SOFTWARE-WEBGL AFTERDRAW)
  // =========================================================================
  private emitHUD(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmit < 90) return;
    this.lastHudEmit = now;

    const boss = this.activeBoss ?? this.combat.boss;
    const lockedEnemy = this.combat.getEnemyById(this.lockedTargetId);
    let lockTarget: HUDSnapshot['combat']['lockTarget'] = null;
    if (lockedEnemy && this.phase === 'FANTASY_PLAY') {
      _projVec
        .set(lockedEnemy.pos.x, lockedEnemy.pos.y + lockedEnemy.model.barHeight * 0.55, lockedEnemy.pos.z)
        .project(this.camera);
      const visible = _projVec.z >= -1 && _projVec.z <= 1;
      lockTarget = {
        id: lockedEnemy.id,
        name: lockedEnemy.name,
        level: lockedEnemy.level,
        hp: Math.ceil(lockedEnemy.hp),
        maxHp: lockedEnemy.maxHp,
        screenX: (_projVec.x * 0.5 + 0.5) * window.innerWidth,
        screenY: (-_projVec.y * 0.5 + 0.5) * window.innerHeight,
        visible,
      };
    }

    const snapshot: HUDSnapshot = {
      phase: this.phase,
      fantasyHudVisible:
        this.phase === 'FANTASY_PLAY' ||
        (this.phase === 'PAUSED' && this.phaseBeforePause === 'FANTASY_PLAY'),
      locationName: this.locationName,
      timeDisplay: this.timeDisplay,
      simpleObjective: this.simpleObjective,
      trackedQuest: this.questManager.getTrackedQuest(),
      pointerLocked: this.input.pointerLocked,
      canLockPointer: this.input.canLockPointer(),
      interactPrompt: this.interactPrompt,
      skipHintVisible: this.skipHintVisible,
      controlsCollapsed: this.controlsCollapsed,
      stats: {
        playerClass: this.stats.playerClass,
        className: this.stats.classDef.name,
        level: this.stats.level,
        xp: this.stats.xp,
        xpToNext: this.stats.xpToNext,
        hp: Math.ceil(this.stats.hp),
        maxHp: this.stats.maxHp,
        stamina: Math.floor(this.stats.stamina),
        maxStamina: this.stats.maxStamina,
        mana: Math.floor(this.stats.mana),
        maxMana: this.stats.maxMana,
        usesMana: this.stats.classDef.usesMana,
        attackPower: this.stats.attackPower,
        defense: this.stats.defense,
        gold: this.stats.gold,
        potions: this.stats.getPotionCount(),
        weaponName: this.stats.equippedWeapon?.name || 'Unarmed',
        armorName: this.stats.equippedArmor?.name || 'None',
        weaponAtk: this.stats.equippedWeapon?.atk ?? 0,
        armorDef: this.stats.equippedArmor?.def ?? 0,
        armorHpBonus: this.stats.equippedArmor?.hpBonus ?? 0,
        weaponId: this.stats.equippedWeapon?.id || 'iron_sword',
        armorId: this.stats.equippedArmor?.id || 'hoodie',
        inventory: this.stats.inventory.map((e) => ({ ...e })),
      },
      boss: {
        visible: Boolean(this.bossNear && boss && !boss.dead && this.phase === 'FANTASY_PLAY'),
        id: boss?.bossId || 'boss_malakor',
        name: boss?.name || 'MALAKOR, CORRUPTED WYRM',
        title: boss?.bossTitle || 'Corrupted Dragon of the Summit',
        level: boss?.level || 8,
        hp: Math.ceil(boss?.hp ?? 0),
        maxHp: boss?.maxHp ?? 680,
        phase: boss?.phase ?? 1,
      },
      world: {
        currentZoneId: this.currentZone.id,
        discoveredZones: Array.from(this.discoveredZones),
        unlockedWaystones: Array.from(this.unlockedWaystones),
        defeatedBosses: Array.from(this.defeatedBosses),
        realmSeals: Array.from(this.realmSeals),
        playerX: +this.player.position.x.toFixed(1),
        playerZ: +this.player.position.z.toFixed(1),
        playerYaw: +this.player.facingYaw.toFixed(2),
      },
      mounts: {
        mounted: this.isMounted,
        equippedMountId: this.equippedMountId,
        unlockedMounts: Array.from(this.unlockedMounts),
      },
      pets: {
        equippedPetId: this.equippedPetId,
        unlockedPets: Array.from(this.unlockedPets),
      },
      party: {
        connected: this.net.connected,
        mode: this.net.mode,
        status: this.net.status,
        statusDetail: this.net.statusDetail,
        roomCode: this.net.roomCode,
        isHost: this.net.isHost,
        localUid: this.net.uid,
        playerName: this.net.playerName,
        maxPlayers: MAX_PARTY_PLAYERS,
        playerCount: this.net.getPlayerCount(),
        hostDisconnected: this.net.hostDisconnected,
        canWarpToHost: Boolean(this.net.connected && !this.net.isHost && this.net.getHostPlayer()),
        modeShort: this.net.getShortMode(),
        modeDesc: this.net.getModeDescription(),
        players: { ...this.net.players },
        companions: this.companions.getHUDStates(),
        maxAllowedCompanions: computeMaxAllowedCompanions(this.net.getPlayerCount()),
      },
      downed: {
        active: this.localDowned,
        timer: Math.max(0, Math.ceil(this.localDownedTimer)),
        maxTimer: DOWNED_DURATION_SEC,
        reviveProgress: this.localReviveProgress,
      },
      revivingTarget: this.revivingTarget ? { ...this.revivingTarget } : null,
      audio: {
        musicEnabled: this.audio.musicEnabled,
        sfxEnabled: this.audio.sfxEnabled,
      },
      toast: this.toast,
      caption: this.caption,
      zoneBanner: this.zoneBanner,
      storyBeat: this.storyBeat,
      titles: {
        activeTitleId: this.activeTitleId,
        activeTitleName: this.activeTitleId ? TITLE_DB[this.activeTitleId]?.name ?? null : null,
        activeTitleColor: this.activeTitleId ? TITLE_DB[this.activeTitleId]?.colorHex ?? '#f0cf82' : '#f0cf82',
        unlockedTitles: Array.from(this.unlockedTitles),
      },
      teleport: this.teleportOverlay,
      damageVignette: this.damageVignette,
      lowHpPulse: this.phase === 'FANTASY_PLAY' && this.stats.hp > 0 && this.stats.hp / this.stats.maxHp < 0.28,
      saveMeta: SaveManager.getMeta(),
      runSummary: this.runSummary,
      enemiesSlain: this.enemiesSlain,
      questsMap: this.questManager.serialize(),
      trackedQuestId: this.questManager.trackedQuestId,
      combat: {
        comboStep: this.combatAction.comboCount,
        activeAttackLabel: this.combatAction.activeAttack?.label ?? null,
        dodgeCooldownPct: clamp(this.combatAction.dodgeCooldown / DODGE_COOLDOWN, 0, 1),
        isDodging: this.combatAction.dodgeTimer > 0,
        isBlocking: this.combatAction.isBlocking,
        isAiming: this.isAiming,
        parryWindowActive: this.combatAction.parryWindowTimer > 0,
        chargeProgress: this.combatAction.chargeProgress,
        empoweredTimer: this.combatAction.empoweredTimer,
        lockTarget,
      },
      settings: {
        touchMode: this.mobileSettings.touchMode,
        touchSensitivity: this.mobileSettings.touchSensitivity,
        graphicsQuality: this.mobileSettings.graphicsQuality,
        touchControlsActive: this.touchControlsActive,
        isMobileDevice: this.isMobileDevice,
      },
    };

    this.callbacks.onHudUpdate(snapshot);
  }

  private update(rawDt: number): void {
    const realDt = Math.min(rawDt, 0.05);
    const uiDt = Math.min(rawDt, 0.5);
    this.stateTimer += realDt;

    if (this.toastTimer > 0 && (this.toastTimer -= uiDt) <= 0) this.toast = null;
    if (this.captionTimer > 0 && (this.captionTimer -= uiDt) <= 0) this.caption = null;
    if (this.zoneBannerTimer > 0 && (this.zoneBannerTimer -= uiDt) <= 0) this.zoneBanner = null;
    if (this.storyBeatTimer > 0 && (this.storyBeatTimer -= uiDt) <= 0) this.storyBeat = null;
    if (this.damageVignette > 0) this.damageVignette = Math.max(0, this.damageVignette - realDt * 2.8);

    // Title Screen shortcuts & scenic flyover over sunlit Elderbrook Village
    if (this.phase === 'TITLE') {
      if (this.input.wasPressed('Enter') || this.input.wasPressed('Space')) {
        if (SaveManager.getMeta()) this.loadSavedGame();
        else this.startNewStory();
        this.input.endFrame();
        return;
      }
      const ang = this.stateTimer * 0.14;
      const cx = Math.cos(ang) * 28;
      const cz = Math.sin(ang) * 28 - 4;
      this.camera.position.set(cx, 12.2 + Math.sin(this.stateTimer * 0.35) * 1.2, cz);
      this.camera.lookAt(0, 3.0, -14);
      this.dayNight.update(realDt * 0.35, _lookTarget.set(0, 0, 0), ZONES.village);
      this.fantasyWorld.update(realDt, _lookTarget.set(0, 0, 0), this.questManager, this.dayNight, ZONES.village);
      this.input.endFrame();
      this.emitHUD();
      return;
    }

    // Dialogue numeric shortcuts [1-4] and Escape
    if (this.activeModal === 'dialogue' && this.activeDialogue) {
      if (this.input.wasPressed('Escape')) {
        this.closeAllModals();
      } else {
        for (let i = 0; i < Math.min(4, this.activeDialogue.choices.length); i++) {
          if (this.input.wasPressed(`Digit${i + 1}`)) {
            this.activeDialogue.choices[i].onSelect();
            break;
          }
        }
      }
      this.input.endFrame();
      this.emitHUD();
      return;
    }

    // Global modal & utility hotkeys (locked while initial required Class Selection is open)
    if (
      this.phase !== 'VICTORY' &&
      this.phase !== 'DEFEAT' &&
      !(this.activeModal === 'class_select' && this.classSelectRequired)
    ) {
      if (this.input.wasPressed('KeyG')) {
        this.controlsCollapsed = !this.controlsCollapsed;
        this.emitHUD(true);
      }
      if (this.input.wasPressed('KeyP')) {
        if (this.phase === 'PAUSED') this.resumeFromPause();
        else this.openPauseMenu();
      } else if (this.input.wasPressed('Escape')) {
        if (this.activeModal !== 'none') this.closeAllModals();
        else if (this.phase === 'FANTASY_PLAY' || this.phase === 'BEDROOM_MORNING' || this.phase === 'BEDROOM_NIGHT') {
          this.openPauseMenu();
        }
      }
    }

    if (this.phase === 'PAUSED' || this.phase === 'VICTORY' || this.phase === 'DEFEAT') {
      this.input.endFrame();
      this.emitHUD();
      return;
    }

    if (this.defeatDelayTimer > 0) {
      this.defeatDelayTimer -= realDt;
      this.particles.update(realDt);
      this.updateWorldPopups(realDt);
      if (this.defeatDelayTimer <= 0) {
        this.triggerDefeat(this.defeatSource);
      }
      this.input.endFrame();
      this.emitHUD();
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - realDt);
      this.particles.update(realDt);
      this.updateWorldPopups(realDt);
      this.input.endFrame();
      this.emitHUD();
      return;
    }

    const simDt = realDt;

    // =========================================================================
    // BEDROOM MORNING & NIGHT INTRO STATES
    // =========================================================================
    if (this.phase === 'BEDROOM_MORNING' || this.phase === 'BEDROOM_NIGHT') {
      if (this.input.wasPressed('Tab')) {
        this.skipBedroomIntro();
        this.input.endFrame();
        return;
      }
      const allowMove = this.activeModal === 'none';
      this.player.update(simDt, realDt, this.input, this.combatAction, {
        allowMovement: allowMove,
        allowJump: false,
        getGroundY: () => 0,
        colliders: this.bedroom.colliders,
        bounds: this.bedroom.bounds,
        isIndoor: true,
        canSprint: false,
        onStartAttack: () => false,
        onStartDodge: () => false,
      });

      const targetId = this.phase === 'BEDROOM_MORNING' ? 'desk' : 'bed';
      const target = this.bedroom.interactables.find((x) => x.id === targetId);
      const near =
        target && Math.hypot(this.player.position.x - target.pos.x, this.player.position.z - target.pos.z) <= target.radius;
      this.interactPrompt = near && allowMove ? target.label : null;

      if (near && allowMove && this.input.wasPressed('KeyE')) {
        this.audio.playUI();
        if (this.phase === 'BEDROOM_MORNING') {
          this.bedroom.setTime(1);
          this.timeDisplay = '11:45 PM · Late Night';
          this.simpleObjective = {
            title: 'Long Day Complete',
            text: 'Go to sleep in your bed [E]',
          };
          this.showCaption('Hours slip away. Exhausted, you decide to turn in for the night.', 4.5);
          this.setPhase('BEDROOM_NIGHT');
        } else {
          this.character.poseOverride = 'sleep';
          this.player.teleportTo(-2.35, 0.25, -2.55, 0);
          this.interactPrompt = null;
          this.skipHintVisible = false;
          this.audio.playTeleport();
          this.setPhase('TELEPORTING');
        }
      }

      this.input.endFrame();
      this.emitHUD();
      return;
    }

    // =========================================================================
    // TELEPORT SEQUENCE -> ELDERBROOK VILLAGE
    // =========================================================================
    if (this.phase === 'TELEPORTING') {
      const t = this.stateTimer;
      if (t < 2.2) {
        this.bedroom.updateMagic(simDt, clamp(t / 1.8, 0, 1));
        this.camera.position.lerp(_desiredCam.set(0.4, 2.8, 0.2), 1 - Math.exp(-3 * simDt));
        this.camera.lookAt(-2.35, 0.7, -2.55);
        this.teleportOverlay = {
          opacity: clamp((t - 1.1) / 1.1, 0, 1),
          text: t > 1.35 ? 'A distant voice calls across worlds: "Awaken, Traveler of Aethelgaard..."' : '',
        };
      } else if (t < 3.4) {
        if (!this.worldSwapped) this.enterFantasyWorld();
        this.teleportOverlay = {
          opacity: 1,
          text: 'A distant voice calls across worlds: "Awaken, Traveler of Aethelgaard..."',
        };
      } else if (t < 4.6) {
        const fade = 1 - (t - 3.4) / 1.2;
        this.teleportOverlay = { opacity: clamp(fade, 0, 1), text: '' };
        this.dayNight.update(simDt, this.player.position, this.currentZone);
        this.fantasyWorld.update(simDt, this.player.position, this.questManager, this.dayNight, this.currentZone);
        this.character.updateAnimation(simDt, 0, false, true);
      } else {
        this.teleportOverlay = { opacity: 0, text: '' };
        this.setPhase('FANTASY_PLAY');
        this.showZoneBanner(ZONES.village.name, ZONES.village.subtitle, 3.8);
        this.openClassSelect(true);
      }

      this.input.endFrame();
      this.emitHUD();
      return;
    }

    // =========================================================================
    // MAIN FANTASY WORLD PLAY
    // =========================================================================
    if (this.phase === 'FANTASY_PLAY') {
      this.playTimeSeconds += simDt;

      // Active Waystone Fast-Travel Swirl (~1.2s smooth leyline warp)
      if (this.fastTravelState) {
        const ft = this.fastTravelState;
        const ws = WAYSTONE_DEFS[ft.targetZoneId];
        ft.timer += simDt;
        if (ft.timer < 0.55) {
          this.teleportOverlay = {
            opacity: clamp(ft.timer / 0.52, 0, 1),
            text: `Attuning Leyline to ${ws.name}...`,
          };
          this.particles.burst(
            this.player.position.x + Math.cos(ft.timer * 14) * 1.1,
            this.player.position.y + 0.8 + ft.timer * 1.4,
            this.player.position.z + Math.sin(ft.timer * 14) * 1.1,
            2,
            ws.runeColor,
            2.8,
            0.55,
            1.2,
          );
        } else if (!ft.swapped) {
          ft.swapped = true;
          const destY = getTerrainHeight(ws.arrivalX, ws.arrivalZ) + 0.08;
          this.player.teleportTo(ws.arrivalX, destY, ws.arrivalZ, ws.arrivalYaw);
          this.player.camYaw = ws.arrivalYaw + Math.PI;
          this.player.snapCamera();
          this.petPos.set(ws.arrivalX + 1.5, destY, ws.arrivalZ + 1.2);
          this.petTargetDrop = null;
          this.lockedTargetId = null;
          const destZone = ZONES[ft.targetZoneId];
          this.currentZone = destZone;
          this.discoveredZones.add(destZone.id);
          this.locationName = destZone.name;
          this.particles.burst(ws.arrivalX, destY + 1.4, ws.arrivalZ, 28, ws.runeColor, 5.8, 1.1, 1.6);
          this.teleportOverlay = { opacity: 1, text: `Arriving at ${destZone.name}` };
        } else if (ft.timer < 1.2) {
          const fade = 1 - (ft.timer - 0.55) / 0.65;
          this.teleportOverlay = { opacity: clamp(fade, 0, 1), text: '' };
        } else {
          this.teleportOverlay = { opacity: 0, text: '' };
          const destZone = ZONES[ft.targetZoneId];
          this.fastTravelState = null;
          this.showZoneBanner(destZone.name, destZone.subtitle, 3.2);
          this.emitHUD(true);
        }
        this.updateLocalMountAndPet(simDt, 0, false);
        this.dayNight.update(simDt, this.player.position, this.currentZone);
        this.fantasyWorld.update(simDt, this.player.position, this.questManager, this.dayNight, this.currentZone);
        this.particles.update(simDt);
        this.updateWorldPopups(realDt);
        this.input.endFrame();
        this.emitHUD();
        return;
      }

      const classSelectLocked = this.activeModal === 'class_select' && this.classSelectRequired;
      if (!classSelectLocked) {
        if (this.input.wasPressed('KeyI')) {
          this.setModal(this.activeModal === 'inventory' ? 'none' : 'inventory');
        } else if (this.input.wasPressed('KeyJ')) {
          this.setModal(this.activeModal === 'questlog' ? 'none' : 'questlog');
        } else if (this.input.wasPressed('KeyM') || this.input.wasPressed('KeyN')) {
          this.setModal(this.activeModal === 'map' ? 'none' : 'map');
        } else if (this.input.wasPressed('KeyO')) {
          this.setModal(this.activeModal === 'mp' ? 'none' : 'mp');
        } else if (this.input.wasPressed('KeyH') && this.activeModal === 'none' && !this.localDowned) {
          this.toggleMount();
        } else if (this.input.wasPressed('KeyY') && this.activeModal === 'none') {
          this.dayNight.fastMode = !this.dayNight.fastMode;
          this.showToast('Time Scale', this.dayNight.fastMode ? '10x Fast Time' : 'Normal Time');
        } else if (this.input.wasPressed('KeyQ') && this.activeModal === 'none' && !this.localDowned) {
          this.useQuickPotion();
        } else if (this.input.wasPressed('F5')) {
          this.saveGame(false);
        } else if (this.input.wasPressed('F9')) {
          this.loadSavedGame();
        } else if ((this.input.wasPressed('Enter') || this.input.wasPressed('KeyT')) && this.activeModal === 'none') {
          this.input.clearHeld();
          if (document.pointerLockElement) document.exitPointerLock?.();
          this.callbacks.onFocusChat();
        }
      }

      // Downed state countdown (Co-op 20s golden beacon -> safe respawn at Elderbrook if not revived)
      if (this.localDowned) {
        this.localDownedTimer -= simDt;
        this.localBeacon.visible = true;
        this.localBeacon.position.copy(this.player.position);
        this.localBeacon.rotation.y += simDt * 2.1;
        this.character.root.rotation.z = 1.35;
        if (this.localDownedTimer <= 0) {
          this.respawnAtElderbrook();
        }
      } else {
        this.localBeacon.visible = false;
      }

      const allowMove = this.activeModal === 'none' && !this.localDowned;
      const playerClass = this.stats.playerClass;
      const classDef = this.stats.classDef;

      // Target Lock-On toggle [V or Middle Mouse]
      const lockPressed = this.input.consumeLockOn() || this.input.wasPressed('KeyV');
      if (allowMove && lockPressed) {
        const chosen = selectLockOnTarget(
          this.player.position.x,
          this.player.position.z,
          this.player.camYaw,
          this.combat.getActiveTargetCandidates(),
          this.lockedTargetId,
        );
        this.lockedTargetId = chosen ? chosen.id : null;
        this.audio.playLockOn(Boolean(chosen));
      }

      // Drop lock-on if target died or wandered > 30m away
      let lockedEnemy = this.combat.getEnemyById(this.lockedTargetId);
      if (lockedEnemy) {
        const dLock = Math.hypot(
          lockedEnemy.pos.x - this.player.position.x,
          lockedEnemy.pos.z - this.player.position.z,
        );
        if (dLock > 30) {
          this.lockedTargetId = null;
          lockedEnemy = null;
        }
      } else {
        this.lockedTargetId = null;
      }

      // Step LMB Hold-Charge & RMB Class Defensive / Aim Skill
      const { justReachedChargeThreshold } = this.input.step(simDt);
      if (justReachedChargeThreshold && allowMove) {
        this.audio.playChargeReady();
      }
      this.combatAction.chargeProgress = allowMove ? this.input.getChargeProgress() : 0;

      const rmbJustPressed = this.input.consumeRmbJustPressed();
      const rmbHeld = allowMove && this.input.isBlockingHeld();

      if (playerClass === 'archer' && allowMove) {
        const movingBackward = this.input.isDown('KeyS') || this.input.isDown('ArrowDown');
        if (rmbJustPressed && movingBackward) {
          // Archer Rapid Backstep Disengage
          const backX = Math.sin(this.player.camYaw);
          const backZ = Math.cos(this.player.camYaw);
          const backRes = tryStartDodge(
            this.combatAction,
            backX,
            backZ,
            this.stats.stamina,
            ARCHER_BACKSTEP_STAMINA_COST,
          );
          if (backRes.started) {
            this.stats.spendStamina(backRes.staminaSpent);
            this.character.triggerDodgeAnim(DODGE_DURATION);
            this.audio.playDodge();
            this.particles.burst(
              this.player.position.x,
              this.player.position.y + 0.4,
              this.player.position.z,
              12,
              0x6ee7b7,
              4.2,
              0.75,
              3.5,
            );
          }
        }
        this.isAiming = rmbHeld && this.combatAction.dodgeTimer <= 0;
      } else {
        this.isAiming = false;
      }

      const { justRaisedGuard } = setBlockingState(
        this.combatAction,
        rmbHeld,
        this.stats.stamina,
        playerClass,
        this.stats.mana,
      );
      if (justRaisedGuard) {
        if (playerClass === 'wizard') this.audio.playArcaneWard(false);
        else this.audio.playUI();
        this.emitHUD(true);
      }

      // Advance combat timers and execute melee swept-arc or Tank Shield Slam AoE
      const { activeSweep, heavyImpactJustLanded } = stepCombatActionState(this.combatAction, simDt);
      if (heavyImpactJustLanded) {
        if (playerClass === 'tank') {
          const empowered = this.combatAction.empoweredTimer > 0;
          const hitAny = this.combat.executeTankShieldSlam(
            this.player.position,
            this.player.facingYaw,
            this.stats.attackPower,
            empowered,
            this.net,
          );
          if (hitAny && empowered) this.combatAction.empoweredTimer = 0;
          const sx = this.player.position.x + Math.sin(this.player.facingYaw) * 1.65;
          const sz = this.player.position.z + Math.cos(this.player.facingYaw) * 1.65;
          this.net.broadcastProjectile({
            kind: 'shield_slam',
            x: +sx.toFixed(2),
            y: +getTerrainHeight(sx, sz).toFixed(2),
            z: +sz.toFixed(2),
            dx: 0,
            dy: 0,
            dz: 0,
          });
        } else if (playerClass === 'swordsman') {
          const fx = this.player.position.x + Math.sin(this.player.facingYaw) * 1.9;
          const fz = this.player.position.z + Math.cos(this.player.facingYaw) * 1.9;
          this.particles.burst(fx, this.player.position.y + 0.4, fz, 18, 0xffd268, 5.2, 1.1, 6.5);
        }
      }
      if (activeSweep && (playerClass === 'swordsman' || (playerClass === 'tank' && activeSweep.spec.kind !== 'heavy'))) {
        this.evaluateActiveSweep(activeSweep);
      }

      const activeMountDef = this.isMounted ? MOUNT_DEFS[this.equippedMountId] : null;
      const { isSprinting, isAttacking, hSpeed } = this.player.update(simDt, realDt, this.input, this.combatAction, {
        allowMovement: allowMove,
        allowJump: true,
        getGroundY: (x, z) => getTerrainHeight(x, z),
        colliders: this.fantasyWorld.colliders,
        worldRadiusLimit: 248,
        isIndoor: false,
        canSprint: this.stats.stamina > 6,
        moveSpeedMult: classDef.moveSpeedMult,
        dodgeDistMult: classDef.dodgeDistMult,
        isAiming: this.isAiming,
        mounted: this.isMounted,
        mountDef: activeMountDef,
        lockTargetPos: lockedEnemy ? lockedEnemy.pos : null,
        onStartAttack: (kind) => {
          if (this.isMounted) {
            this.dismount(true);
          }
          const res = tryStartAttack(
            this.combatAction,
            kind,
            this.stats.stamina,
            playerClass,
            this.stats.mana,
          );
          if (!res.started) {
            if (res.notEnoughMana) {
              this.showToast('Not Enough Mana', 'Hit foes with Arcane Bolt or wait briefly to recharge Mana.', 2.0);
            }
            return false;
          }
          this.stats.spendStamina(res.staminaSpent);
          if (res.manaSpent > 0) this.stats.spendMana(res.manaSpent);

          const spec = res.started;
          const camForwardYaw = Math.atan2(-Math.sin(this.player.camYaw), -Math.cos(this.player.camYaw));
          const isRanged = playerClass === 'archer' || playerClass === 'wizard';
          let aimYaw = camForwardYaw;
          let targetEnemy: EnemyEntity | null = lockedEnemy;

          if (lockedEnemy) {
            aimYaw = Math.atan2(
              lockedEnemy.pos.x - this.player.position.x,
              lockedEnemy.pos.z - this.player.position.z,
            );
          } else {
            const soft = selectSoftAttackTarget(
              this.player.position.x,
              this.player.position.z,
              camForwardYaw,
              this.combat.getActiveTargetCandidates(),
              isRanged ? 26 : 5.8,
              isRanged ? 0.55 : 1.25,
            );
            if (soft) {
              aimYaw = soft.yawToTarget;
              targetEnemy = this.combat.getEnemyById(soft.target.id);
            }
          }

          this.player.applyLunge(aimYaw, spec.lungeSpeed);
          this.character.triggerAttackAnim(spec);

          if (isRanged) {
            const empowered = this.combatAction.empoweredTimer > 0;
            if (empowered) this.combatAction.empoweredTimer = 0;

            const origin = new THREE.Vector3(
              this.player.position.x + Math.sin(aimYaw) * 0.72,
              this.player.position.y + 1.36,
              this.player.position.z + Math.cos(aimYaw) * 0.72,
            );

            let baseDir: THREE.Vector3;
            if (targetEnemy) {
              baseDir = new THREE.Vector3(
                targetEnemy.pos.x - origin.x,
                targetEnemy.pos.y + Math.max(1.0, targetEnemy.model.barHeight * 0.44) - origin.y,
                targetEnemy.pos.z - origin.z,
              ).normalize();
            } else {
              const pitchLift = playerClass === 'archer' ? 0.05 : 0.0;
              baseDir = new THREE.Vector3(
                Math.sin(aimYaw),
                clamp(-Math.sin(this.player.camPitch) * 0.42 + pitchLift, -0.32, 0.28),
                Math.cos(aimYaw),
              ).normalize();
            }

            if (playerClass === 'archer') {
              if (spec.kind === 'heavy') {
                // Charged 3-Arrow Piercing Fan Volley
                const angles = [-0.14, 0, 0.14];
                this.audio.playBowShot(true);
                for (const off of angles) {
                  const cos = Math.cos(off);
                  const sin = Math.sin(off);
                  const dir = new THREE.Vector3(
                    baseDir.x * cos - baseDir.z * sin,
                    baseDir.y,
                    baseDir.x * sin + baseDir.z * cos,
                  ).normalize();
                  this.combat.spawnPlayerProjectile({
                    kind: 'piercing_arrow',
                    origin,
                    dir,
                    atk: this.stats.attackPower,
                    spec,
                    empowered,
                  });
                  this.net.broadcastProjectile({
                    kind: 'piercing_arrow',
                    x: +origin.x.toFixed(2),
                    y: +origin.y.toFixed(2),
                    z: +origin.z.toFixed(2),
                    dx: +dir.x.toFixed(3),
                    dy: +dir.y.toFixed(3),
                    dz: +dir.z.toFixed(3),
                  });
                }
              } else {
                this.audio.playBowShot(false);
                this.combat.spawnPlayerProjectile({
                  kind: 'arrow',
                  origin,
                  dir: baseDir,
                  atk: this.stats.attackPower,
                  spec,
                  empowered,
                });
                this.net.broadcastProjectile({
                  kind: 'arrow',
                  x: +origin.x.toFixed(2),
                  y: +origin.y.toFixed(2),
                  z: +origin.z.toFixed(2),
                  dx: +baseDir.x.toFixed(3),
                  dy: +baseDir.y.toFixed(3),
                  dz: +baseDir.z.toFixed(3),
                });
              }
            } else {
              // Wizard: Homing Arcane Bolt (Light) or Explosive Fireball Nova (Heavy)
              const projKind = spec.kind === 'heavy' ? 'fireball' : 'arcane_bolt';
              if (projKind === 'fireball') this.audio.playArcaneFireball();
              else this.audio.playArcaneBolt();
              this.combat.spawnPlayerProjectile({
                kind: projKind,
                origin,
                dir: baseDir,
                atk: this.stats.attackPower,
                spec,
                empowered,
                homingTargetId: targetEnemy ? targetEnemy.id : null,
              });
              this.net.broadcastProjectile({
                kind: projKind,
                x: +origin.x.toFixed(2),
                y: +origin.y.toFixed(2),
                z: +origin.z.toFixed(2),
                dx: +baseDir.x.toFixed(3),
                dy: +baseDir.y.toFixed(3),
                dz: +baseDir.z.toFixed(3),
              });
            }
          } else {
            if (spec.kind === 'heavy') {
              this.audio.playHeavySlash();
            } else {
              this.audio.playSlash(spec.comboStep);
            }
          }
          this.emitHUD(true);
          return true;
        },
        onStartDodge: (dirX, dirZ) => {
          if (this.isMounted) {
            this.dismount(true);
          }
          const res = tryStartDodge(this.combatAction, dirX, dirZ, this.stats.stamina);
          if (!res.started) return false;
          this.stats.spendStamina(res.staminaSpent);
          this.character.triggerDodgeAnim(DODGE_DURATION);
          this.audio.playDodge();
          this.particles.burst(
            this.player.position.x,
            this.player.position.y + 0.35,
            this.player.position.z,
            10,
            classDef.accentColor,
            3.2,
            0.75,
            4,
          );
          this.emitHUD(true);
          return true;
        },
      });

      const staminaDrainScale = activeMountDef ? activeMountDef.staminaDrainScale : 1;
      this.stats.update(simDt, isSprinting, isAttacking, staminaDrainScale);
      this.updateLocalMountAndPet(simDt, hSpeed, isSprinting);

      // Zone detection & zone transition banner
      const newZone = getZoneAt(this.player.position.x, this.player.position.z);
      if (this.zoneBannerCD > 0) this.zoneBannerCD -= simDt;
      if (newZone.id !== this.currentZone.id) {
        this.currentZone = newZone;
        this.locationName = newZone.name;
        const isNewDiscovery = !this.discoveredZones.has(newZone.id);
        this.discoveredZones.add(newZone.id);
        if (this.zoneBannerCD <= 0 || isNewDiscovery) {
          this.showZoneBanner(newZone.name, newZone.subtitle, 3.6);
          this.zoneBannerCD = 1.6;
        }
        if (isNewDiscovery) {
          this.audio.playQuest();
          this.showToast('Realm Discovered', `${newZone.name} (${this.discoveredZones.size}/8 Realms)`);
          this.saveGame(true);
        }
        this.emitHUD(true);
      }

      // Check for nearby downed co-op teammate to revive [Hold E for 2.5s]
      let downedTeammate: { uid: string; name: string; pos: THREE.Vector3 } | null = null;
      if (allowMove && this.net.connected) {
        let bestD = REVIVE_RANGE_METERS;
        for (const [uid, rp] of this.remotePlayers.entries()) {
          if (!rp.data.downed) continue;
          const d = Math.hypot(rp.pos.x - this.player.position.x, rp.pos.z - this.player.position.z);
          if (d < bestD) {
            bestD = d;
            downedTeammate = { uid, name: rp.data.name, pos: rp.pos };
          }
        }
      }

      if (downedTeammate) {
        this.interactPrompt = this.touchControlsActive
          ? `Hold Revive · ${downedTeammate.name}`
          : `[Hold E] Revive ${downedTeammate.name}`;
        if (this.input.isDown('KeyE') || this.input.isVirtualInteractHeld()) {
          const prevProg =
            this.revivingTarget && this.revivingTarget.uid === downedTeammate.uid
              ? this.revivingTarget.progress
              : 0;
          const nextProg = clamp(prevProg + simDt / REVIVE_HOLD_DURATION_SEC, 0, 1);
          this.revivingTarget = {
            uid: downedTeammate.uid,
            name: downedTeammate.name,
            progress: nextProg,
          };
          const now = performance.now();
          if (now - this.lastReviveSendTime > 120) {
            this.lastReviveSendTime = now;
            this.net.sendReviveProgress(downedTeammate.uid, nextProg);
          }
          if (nextProg >= 1) {
            this.net.sendReviveComplete(downedTeammate.uid);
            this.audio.playLevelUp();
            this.particles.burst(downedTeammate.pos.x, downedTeammate.pos.y + 1.2, downedTeammate.pos.z, 24, 0xffe073, 5.0, 1.0, 3);
            this.showToast('Teammate Revived', `You revived ${downedTeammate.name}!`);
            this.revivingTarget = null;
          }
          this.emitHUD(true);
        } else if (this.revivingTarget) {
          this.net.sendReviveProgress(this.revivingTarget.uid, 0);
          this.revivingTarget = null;
          this.emitHUD(true);
        }
      } else {
        if (this.revivingTarget) {
          this.net.sendReviveProgress(this.revivingTarget.uid, 0);
          this.revivingTarget = null;
        }
        // Standard World interactions [E]
        const nearest = allowMove ? this.findNearestFantasyInteractable() : null;
        this.interactPrompt = nearest ? nearest.label : null;
        if (nearest && this.input.wasPressed('KeyE')) {
          if (nearest.type === 'loot') {
            this.collectLootDrop(nearest.drop, false);
          } else if (nearest.type === 'npc') {
            this.openNPCDialogue(nearest.npc);
          } else if (nearest.type === 'pickup') {
            const qp = nearest.pickup;
            qp.used = true;
            if (qp.kind === 'collect') qp.mesh.visible = false;
            else {
              qp.crystalMat.color.setHex(qp.color);
              qp.crystalMat.emissiveIntensity = 1.8;
            }
            this.particles.burst(qp.pos.x, qp.pos.y + 1.0, qp.pos.z, 16, qp.color, 4.2, 0.95, 3);
            this.audio.playLoot();
            this.questManager.incrementObjective(qp.questId, qp.objId, 1);
          } else if (nearest.type === 'prop' && nearest.prop.action === 'waystone' && nearest.prop.zoneId) {
            if (this.unlockedWaystones.has(nearest.prop.zoneId)) {
              this.audio.playUI();
              this.setModal('map');
            } else {
              this.attuneWaystone(nearest.prop.zoneId);
            }
          } else if (nearest.type === 'prop' && nearest.prop.action === 'class_shrine') {
            this.audio.playUI();
            this.openClassSelect(false);
          } else if (nearest.type === 'prop' && nearest.prop.action === 'guild_board') {
            this.audio.playUI();
            this.setModal('guild_board');
          } else if (nearest.type === 'prop' && nearest.prop.action === 'heal') {
            this.stats.hp = this.stats.maxHp;
            this.stats.stamina = this.stats.maxStamina;
            this.stats.mana = this.stats.maxMana;
            this.audio.playPotion();
            this.particles.burst(
              this.player.position.x,
              this.player.position.y + 1.1,
              this.player.position.z,
              18,
              0xffb45c,
              3.8,
              0.95,
              2.5,
            );
            this.saveGame(false);
            this.showToast('Rested & Saved', 'Health, Stamina & Mana fully restored.');
          }
        }
      }

      // Periodic auto-save
      this.autoSaveTimer -= simDt;
      if (this.autoSaveTimer <= 0) {
        this.autoSaveTimer = 45;
        this.saveGame(true);
      }

      // Remote players, AI Companions, Combat AI, Day/Night, Particles & Compass
      this.updateRemotePlayers(simDt);
      this.companions.update(
        simDt,
        this.player.position,
        this.player.facingYaw,
        this.stats.level,
        this.combat,
        this.camera,
        this.fantasyWorld.group.visible,
        this.net,
      );
      const remotePositions = [
        ...Array.from(this.remotePlayers.values())
          .filter((r) => !r.data.downed)
          .map((r) => r.pos),
        ...this.companions.getPositions(),
      ];
      const isClient = this.net.connected && !this.net.isHost;
      const { bossNear, activeBoss } = this.combat.update(
        simDt,
        this.player.position,
        remotePositions,
        this.camera,
        isClient,
        this.net,
      );
      this.bossNear = bossNear;
      this.activeBoss = activeBoss;
      this.audio.setMusicMode(bossNear ? 'boss' : 'calm');

      this.dayNight.update(simDt, this.player.position, this.currentZone);
      this.timeDisplay = this.dayNight.formatTime();
      this.fantasyWorld.update(simDt, this.player.position, this.questManager, this.dayNight, this.currentZone);
      this.particles.update(simDt);
      this.updateWorldPopups(realDt);
      this.updateCompassDOM(this.questManager.getCompassMarkers());

      if (this.net.connected) {
        this.net.sendPlayerState(this.buildLocalNetState());
        if (this.net.isHost) {
          this.net.broadcastEnemies(this.combat.getSnapshot());
        }
      }
    }

    this.input.endFrame();
    this.emitHUD();
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.max(0.001, (now - this.lastTickTime) / 1000);
    this.lastTickTime = now;
    this.update(dt);
    if (this.useBloom && this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private startLoop(): void {
    this.lastTickTime = performance.now();
    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(this.tick, 16);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private stopLoop(): void {
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  }

  dispose(): void {
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver.disconnect();
    this.net.disconnect();
    this.input.dispose();
    this.audio.dispose();
    this.combat.dispose();
    this.companions.dispose();
    this.textures.dispose();
    this.composer?.dispose();
    for (const p of this.damagePopups) p.el.remove();
    for (const rp of this.remotePlayers.values()) rp.nameEl.remove();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    window.removeEventListener('touchstart', this.onFirstTouchUnlock);
    window.removeEventListener('pointerdown', this.onFirstTouchUnlock);
    delete (window as unknown as Record<string, unknown>).__aethelgaard;
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
