import * as THREE from 'three';
import { getClassDef } from './classes';
import { ATTACK_SPECS } from './combatRules';
import { getCompanionTemplate, type CompanionTemplate } from './coopRules';
import { CombatManager, type EnemyEntity, ParticlePool, PlayerCharacter } from './entities';
import type { NetworkManager } from './network';
import type { ProceduralTextureBank } from './textures';
import type { CompanionHUDState } from './types';
import { getTerrainHeight, getZoneAt, ITEM_DB, lerpAngle } from './worldData';

interface CompanionEntity {
  id: string;
  template: CompanionTemplate;
  char: PlayerCharacter;
  pos: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  attackCD: number;
  specialCD: number;
  dodgeCD: number;
  dodgeTimer: number;
  dodgeDir: THREE.Vector3;
  tauntTimer: number;
  downedTimer: number;
  strafeSign: number;
  stateLabel: string;
  nameEl: HTMLDivElement;
}

const _proj = new THREE.Vector3();

export class CompanionManager {
  private group: THREE.Group;
  private overlaysEl: HTMLElement;
  private textures: ProceduralTextureBank;
  private particles: ParticlePool;
  private companions: CompanionEntity[] = [];

  constructor(
    worldGroup: THREE.Group,
    overlaysEl: HTMLElement,
    textures: ProceduralTextureBank,
    particles: ParticlePool,
  ) {
    this.group = worldGroup;
    this.overlaysEl = overlaysEl;
    this.textures = textures;
    this.particles = particles;
  }

  getActiveIds(): string[] {
    return this.companions.map((c) => c.id);
  }

  getCount(): number {
    return this.companions.length;
  }

  isRecruited(id: string): boolean {
    return this.companions.some((c) => c.id === id);
  }

  recruit(
    templateId: string,
    playerPos: THREE.Vector3,
    playerLevel: number,
    maxAllowed: number,
  ): { ok: boolean; reason?: string } {
    if (this.isRecruited(templateId)) {
      return { ok: false, reason: 'Already in your party.' };
    }
    if (this.companions.length >= maxAllowed) {
      return {
        ok: false,
        reason:
          maxAllowed === 0
            ? 'Human party is full (4+ players) — AI companions stand aside for real heroes!'
            : `Party companion limit reached (${maxAllowed}). Dismiss one first.`,
      };
    }
    const tpl = getCompanionTemplate(templateId);
    if (!tpl) return { ok: false, reason: 'Unknown mercenary.' };

    const char = new PlayerCharacter(this.textures);
    char.setWeaponVisible(true);
    char.applyEquipmentVisuals(ITEM_DB[tpl.weaponId], ITEM_DB[tpl.armorId], tpl.playerClass);

    const slot = this.companions.length;
    const angle = (slot - 1) * 1.15 + Math.PI;
    const sx = playerPos.x + Math.sin(angle) * 3.2;
    const sz = playerPos.z + Math.cos(angle) * 3.2;
    const sy = getTerrainHeight(sx, sz);
    const pos = new THREE.Vector3(sx, sy, sz);
    char.root.position.copy(pos);
    this.group.add(char.root);

    const maxHp = 110 + tpl.maxHpBonus + (playerLevel - 1) * 20;
    const clsShort = getClassDef(tpl.playerClass).shortName;
    const nameEl = document.createElement('div');
    nameEl.className = 'remote-name-tag';
    nameEl.style.borderColor = 'rgba(116, 224, 178, 0.65)';
    nameEl.style.color = '#d9ffec';
    nameEl.textContent = `[AI] ${tpl.name} · ${clsShort}`;
    this.overlaysEl.appendChild(nameEl);

    this.particles.burst(sx, sy + 1.1, sz, 18, getClassDef(tpl.playerClass).accentColor, 4.2, 0.9, 2.5);

    this.companions.push({
      id: tpl.id,
      template: tpl,
      char,
      pos,
      yaw: 0,
      hp: maxHp,
      maxHp,
      attackCD: 0.4,
      specialCD: 2.2,
      dodgeCD: 0,
      dodgeTimer: 0,
      dodgeDir: new THREE.Vector3(),
      tauntTimer: 0,
      downedTimer: 0,
      strafeSign: slot % 2 === 0 ? 1 : -1,
      stateLabel: 'Following',
      nameEl,
    });
    return { ok: true };
  }

  dismiss(templateId: string): boolean {
    const idx = this.companions.findIndex((c) => c.id === templateId);
    if (idx < 0) return false;
    const [removed] = this.companions.splice(idx, 1);
    this.group.remove(removed.char.root);
    removed.nameEl.remove();
    return true;
  }

  dismissAll(): void {
    for (const c of this.companions) {
      this.group.remove(c.char.root);
      c.nameEl.remove();
    }
    this.companions = [];
  }

  enforcePartyCap(maxAllowed: number): string[] {
    const dismissedNames: string[] = [];
    while (this.companions.length > maxAllowed) {
      const removed = this.companions.pop()!;
      this.group.remove(removed.char.root);
      removed.nameEl.remove();
      dismissedNames.push(removed.template.name);
    }
    return dismissedNames;
  }

  getPositions(): THREE.Vector3[] {
    return this.companions.filter((c) => c.downedTimer <= 0).map((c) => c.pos);
  }

  getHUDStates(): CompanionHUDState[] {
    return this.companions.map((c) => ({
      id: c.id,
      name: c.template.name,
      title: c.template.title,
      playerClass: c.template.playerClass,
      hp: Math.max(0, Math.ceil(c.hp)),
      maxHp: c.maxHp,
      zoneName: getZoneAt(c.pos.x, c.pos.z).shortName,
      stateLabel: c.stateLabel,
      downed: c.downedTimer > 0,
    }));
  }

  teleportAllNear(pos: THREE.Vector3): void {
    this.companions.forEach((c, idx) => {
      const a = idx * 1.6 + Math.PI * 0.75;
      const nx = pos.x + Math.sin(a) * 3.0;
      const nz = pos.z + Math.cos(a) * 3.0;
      c.pos.set(nx, getTerrainHeight(nx, nz), nz);
      c.char.root.position.copy(c.pos);
    });
  }

  hideAllTags(): void {
    for (const c of this.companions) {
      c.nameEl.style.display = 'none';
    }
  }

  dispose(): void {
    this.dismissAll();
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    playerLevel: number,
    combat: CombatManager,
    camera: THREE.PerspectiveCamera,
    worldVisible: boolean,
    net: NetworkManager,
  ): void {
    if (this.companions.length === 0) return;

    for (let i = 0; i < this.companions.length; i++) {
      const c = this.companions[i];
      const desiredMaxHp = 110 + c.template.maxHpBonus + (playerLevel - 1) * 20;
      if (desiredMaxHp !== c.maxHp) {
        const ratio = c.hp / Math.max(1, c.maxHp);
        c.maxHp = desiredMaxHp;
        c.hp = Math.round(desiredMaxHp * ratio);
      }

      if (c.attackCD > 0) c.attackCD -= dt;
      if (c.specialCD > 0) c.specialCD -= dt;
      if (c.dodgeCD > 0) c.dodgeCD -= dt;
      if (c.tauntTimer > 0) c.tauntTimer -= dt;

      // Downed recovery (10s self-rally so companions stay fun & low-friction)
      if (c.downedTimer > 0) {
        c.downedTimer -= dt;
        c.stateLabel = `Recovering (${Math.ceil(c.downedTimer)}s)`;
        c.char.root.rotation.z = 1.25;
        if (c.downedTimer <= 0) {
          c.hp = Math.round(c.maxHp * 0.6);
          c.char.root.rotation.z = 0;
          this.particles.burst(c.pos.x, c.pos.y + 1.0, c.pos.z, 14, 0x67f5a5, 3.6, 0.85, 2);
        }
        this.updateCompanionTag(c, camera, worldVisible);
        continue;
      }

      c.char.root.rotation.z = 0;

      // Hard leash back to player if too far away (> 24m) so companions never get stuck behind cliffs/walls
      const distToPlayer = Math.hypot(playerPos.x - c.pos.x, playerPos.z - c.pos.z);
      if (distToPlayer > 24) {
        const angle = playerYaw + Math.PI + (i - 1) * 0.9;
        const nx = playerPos.x + Math.sin(angle) * 3.4;
        const nz = playerPos.z + Math.cos(angle) * 3.4;
        c.pos.set(nx, getTerrainHeight(nx, nz), nz);
        this.particles.burst(nx, c.pos.y + 1.0, nz, 12, 0x8ad8ff, 3.0, 0.7, 2);
      }

      // Acquire nearest living enemy within 18m of player (or 15m of companion)
      let target: EnemyEntity | null = null;
      let bestScore = Infinity;
      for (const e of combat.enemies) {
        if (e.dead) continue;
        const dp = Math.hypot(e.pos.x - playerPos.x, e.pos.z - playerPos.z);
        if (dp > 20) continue;
        const dc = Math.hypot(e.pos.x - c.pos.x, e.pos.z - c.pos.z);
        const score = dc + (e.isBoss ? -3.0 : 0);
        if (score < bestScore) {
          bestScore = score;
          target = e;
        }
      }

      let moveSpeed = 0;
      const cls = c.template.playerClass;
      const isRanged = cls === 'archer' || cls === 'wizard';
      const baseAtk = Math.round((13 + playerLevel * 3.2) * c.template.atkMult);

      // Active dodge movement
      if (c.dodgeTimer > 0) {
        c.dodgeTimer -= dt;
        c.pos.x += c.dodgeDir.x * 11.5 * dt;
        c.pos.z += c.dodgeDir.z * 11.5 * dt;
        moveSpeed = 10;
        c.stateLabel = 'Dodging';
      } else if (target) {
        const dx = target.pos.x - c.pos.x;
        const dz = target.pos.z - c.pos.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        c.yaw = lerpAngle(c.yaw, Math.atan2(dx, dz), dt * 9);

        // Telegraph dodge: evade imminent melee windup!
        if (
          c.dodgeCD <= 0 &&
          target.windupTimer > 0 &&
          target.windupTimer < 0.36 &&
          dist < target.attackRange + 2.6
        ) {
          c.dodgeTimer = 0.28;
          c.dodgeCD = 2.6;
          c.dodgeDir.set(-nz * c.strafeSign - nx * 0.4, 0, nx * c.strafeSign - nz * 0.4).normalize();
          c.strafeSign *= -1;
          c.char.triggerDodgeAnim(0.32);
          this.particles.burst(c.pos.x, c.pos.y + 0.4, c.pos.z, 8, getClassDef(cls).accentColor, 2.8, 0.65, 2);
          c.stateLabel = 'Dodging';
        } else if (isRanged) {
          c.stateLabel = cls === 'wizard' ? 'Casting' : 'Skirmishing';
          const idealMin = cls === 'wizard' ? 9.5 : 8.5;
          const idealMax = cls === 'wizard' ? 14.5 : 13.5;
          if (dist > idealMax) {
            c.pos.x += nx * 6.8 * dt;
            c.pos.z += nz * 6.8 * dt;
            moveSpeed = 6.8;
          } else if (dist < idealMin) {
            // Kite back & strafe
            c.pos.x += (-nx * 0.75 + -nz * c.strafeSign * 0.5) * 6.2 * dt;
            c.pos.z += (-nz * 0.75 + nx * c.strafeSign * 0.5) * 6.2 * dt;
            moveSpeed = 6.2;
          } else {
            // Light strafe
            c.pos.x += -nz * c.strafeSign * 2.4 * dt;
            c.pos.z += nx * c.strafeSign * 2.4 * dt;
            moveSpeed = 2.4;
          }

          if (c.attackCD <= 0 && dist <= 18) {
            const origin = new THREE.Vector3(c.pos.x, c.pos.y + 1.35, c.pos.z);
            const aim = new THREE.Vector3(
              target.pos.x - origin.x,
              target.pos.y + target.model.barHeight * 0.45 - origin.y,
              target.pos.z - origin.z,
            ).normalize();

            const useHeavy = c.specialCD <= 0;
            if (cls === 'wizard') {
              const kind = useHeavy ? 'fireball' : 'arcane_bolt';
              c.char.triggerAttack(useHeavy ? 'heavy' : 'light1');
              combat.spawnPlayerProjectile({
                kind,
                origin,
                dir: aim,
                atk: baseAtk,
                spec: useHeavy ? ATTACK_SPECS.heavy : ATTACK_SPECS.light1,
                empowered: false,
                homingTargetId: target.id,
              });
              c.attackCD = useHeavy ? 1.5 : 1.05;
              if (useHeavy) c.specialCD = 6.5;
            } else {
              const kind = useHeavy ? 'piercing_arrow' : 'arrow';
              c.char.triggerAttack(useHeavy ? 'heavy' : 'light1');
              combat.spawnPlayerProjectile({
                kind,
                origin,
                dir: aim,
                atk: baseAtk,
                spec: useHeavy ? ATTACK_SPECS.heavy : ATTACK_SPECS.light1,
                empowered: false,
              });
              c.attackCD = useHeavy ? 1.25 : 0.85;
              if (useHeavy) c.specialCD = 5.5;
            }
          }
        } else {
          // Melee Tank or Swordsman
          c.stateLabel = cls === 'tank' ? 'Tanking' : 'Fighting';
          const meleeRange = target.radius + 2.35;
          if (dist > meleeRange) {
            const spd = cls === 'tank' ? 6.6 : 7.6;
            c.pos.x += nx * spd * dt;
            c.pos.z += nz * spd * dt;
            moveSpeed = spd;
          }

          // Tank raises shield between attacks
          c.char.setBlocking(cls === 'tank' && c.attackCD > 0.35 && dist < meleeRange + 2.5);

          // Tank Shield Taunt & Slam
          if (cls === 'tank' && c.specialCD <= 0 && dist < 6.5) {
            c.specialCD = 7.0;
            c.tauntTimer = 5.0;
            c.attackCD = 0.8;
            c.char.triggerAttack('heavy');
            combat.spawnShockwaveRing(c.pos.x, c.pos.y, c.pos.z, 0xf6c959, 5.2, 0.45);
            this.particles.burst(c.pos.x, c.pos.y + 0.9, c.pos.z, 16, 0xffd268, 4.8, 0.9, 3);
            for (const e of combat.enemies) {
              if (e.dead) continue;
              if (Math.hypot(e.pos.x - c.pos.x, e.pos.z - c.pos.z) <= 6.2 + e.radius) {
                const dmg = Math.round(baseAtk * 1.15);
                if (net.connected && !net.isHost) {
                  net.sendEnemyHit(e.id, dmg, false);
                } else {
                  combat.applyDamageToEnemy(e, dmg, false, c.pos, ATTACK_SPECS.heavy);
                }
              }
            }
          } else if (c.attackCD <= 0 && dist <= meleeRange + 0.85) {
            const isFinisher = Math.random() < 0.25;
            c.char.triggerAttack(isFinisher ? 'light3' : 'light1');
            const dmg = Math.round(baseAtk * (isFinisher ? 1.3 : 0.9));
            if (net.connected && !net.isHost) {
              net.sendEnemyHit(target.id, dmg, isFinisher);
            } else {
              combat.applyDamageToEnemy(target, dmg, isFinisher, c.pos, isFinisher ? ATTACK_SPECS.light3 : ATTACK_SPECS.light1);
            }
            c.attackCD = cls === 'tank' ? 1.15 : 0.78;
          }
        }

        // Light incidental damage when standing directly in enemy strike zone
        if (target.windupTimer <= 0 && target.attackCooldown > 1.1 && dist < target.attackRange + 0.6 && c.dodgeTimer <= 0) {
          const dmgMult = cls === 'tank' ? 0.35 : 0.65;
          c.hp -= target.atk * dmgMult * dt * 0.45;
          if (c.hp <= 0) {
            c.hp = 0;
            c.downedTimer = 10;
          }
        }
      } else {
        // Out of combat: follow in formation + passive regen
        c.char.setBlocking(false);
        c.stateLabel = 'Following';
        c.hp = Math.min(c.maxHp, c.hp + dt * 14);
        const formAngle = playerYaw + Math.PI + (i - (this.companions.length - 1) * 0.5) * 0.85;
        const desiredX = playerPos.x + Math.sin(formAngle) * 3.6;
        const desiredZ = playerPos.z + Math.cos(formAngle) * 3.6;
        const fx = desiredX - c.pos.x;
        const fz = desiredZ - c.pos.z;
        const fd = Math.hypot(fx, fz);
        if (fd > 0.75) {
          const spd = Math.min(10.2, fd > 6 ? 9.8 : 6.4);
          c.pos.x += (fx / fd) * spd * dt;
          c.pos.z += (fz / fd) * spd * dt;
          c.yaw = lerpAngle(c.yaw, Math.atan2(fx, fz), dt * 8);
          moveSpeed = spd;
        }
      }

      // Soft separation between companions so they never stack inside each other
      for (let j = i + 1; j < this.companions.length; j++) {
        const other = this.companions[j];
        const sx = c.pos.x - other.pos.x;
        const sz = c.pos.z - other.pos.z;
        const sd = Math.hypot(sx, sz);
        if (sd > 0.001 && sd < 1.35) {
          const push = (1.35 - sd) * 0.5;
          c.pos.x += (sx / sd) * push;
          c.pos.z += (sz / sd) * push;
          other.pos.x -= (sx / sd) * push;
          other.pos.z -= (sz / sd) * push;
        }
      }

      c.pos.y = getTerrainHeight(c.pos.x, c.pos.z);
      c.char.root.position.copy(c.pos);
      c.char.root.rotation.y = c.yaw;
      c.char.updateAnimation(dt, moveSpeed, moveSpeed > 8.5, true);
      this.updateCompanionTag(c, camera, worldVisible);
    }
  }

  private updateCompanionTag(
    c: CompanionEntity,
    camera: THREE.PerspectiveCamera,
    worldVisible: boolean,
  ): void {
    _proj.set(c.pos.x, c.pos.y + 2.35, c.pos.z).project(camera);
    const dist = camera.position.distanceTo(c.pos);
    const show = worldVisible && _proj.z >= -1 && _proj.z <= 1 && dist < 44;
    c.nameEl.style.display = show ? 'block' : 'none';
    if (show) {
      c.nameEl.style.left = `${(_proj.x * 0.5 + 0.5) * window.innerWidth}px`;
      c.nameEl.style.top = `${(-_proj.y * 0.5 + 0.5) * window.innerHeight}px`;
      const clsShort = getClassDef(c.template.playerClass).shortName;
      const pct = Math.round((c.hp / Math.max(1, c.maxHp)) * 100);
      c.nameEl.textContent = `[AI] ${c.template.name} · ${clsShort} (${pct}%)`;
    }
  }
}
