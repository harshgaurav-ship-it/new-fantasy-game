import { clamp, ITEM_DB } from './worldData';
import { DEFAULT_PLAYER_CLASS, getClassDef, normalizePlayerClass, type PlayerClassDef, type PlayerClassId } from './classes';
import type { InventoryEntry, ItemDef, SerializedStats } from './types';
import type { PetPassiveBonuses } from './phase5Data';

export class PlayerStats {
  playerClass: PlayerClassId = DEFAULT_PLAYER_CLASS;
  level = 1;
  xp = 0;
  xpToNext = 80;
  gold = 25;
  baseMaxHp = 100;
  baseMaxStamina = 100;
  baseAtk = 8;
  equippedWeapon: ItemDef = ITEM_DB.iron_sword;
  equippedArmor: ItemDef = ITEM_DB.hoodie;
  hp = 100;
  stamina = 100;
  mana = 100;
  timeSinceHit = 10;
  inventory: InventoryEntry[] = [];
  petDefenseMult = 1;
  petRegenMult = 1;
  petGoldMult = 1;
  petCritChanceBonus = 0;

  private onLevelUp: (level: number) => void;
  private onEquipVisuals: (weapon: ItemDef, armor: ItemDef, playerClass: PlayerClassId) => void;

  constructor(
    onLevelUp: (level: number) => void,
    onEquipVisuals: (weapon: ItemDef, armor: ItemDef, playerClass: PlayerClassId) => void,
  ) {
    this.onLevelUp = onLevelUp;
    this.onEquipVisuals = onEquipVisuals;
    this.reset();
  }

  get classDef(): PlayerClassDef {
    return getClassDef(this.playerClass);
  }

  reset(): void {
    this.playerClass = DEFAULT_PLAYER_CLASS;
    this.level = 1;
    this.xp = 0;
    this.xpToNext = 80;
    this.gold = 25;
    this.baseMaxHp = 100;
    this.baseMaxStamina = 100;
    this.baseAtk = 8;
    this.equippedWeapon = ITEM_DB.iron_sword;
    this.equippedArmor = ITEM_DB.hoodie;
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
    this.mana = this.maxMana;
    this.timeSinceHit = 10;
    this.inventory = [
      { itemId: 'iron_sword', qty: 1 },
      { itemId: 'hoodie', qty: 1 },
      { itemId: 'health_potion', qty: 3 },
    ];
    this.onEquipVisuals(this.equippedWeapon, this.equippedArmor, this.playerClass);
  }

  setPlayerClass(nextClass: PlayerClassId, fullRestore = true): void {
    const normalized = normalizePlayerClass(nextClass);
    const prevMaxHp = Math.max(1, this.maxHp);
    const hpRatio = clamp(this.hp / prevMaxHp, 0.1, 1);
    this.playerClass = normalized;
    if (fullRestore) {
      this.hp = this.maxHp;
      this.stamina = this.maxStamina;
      this.mana = this.maxMana;
    } else {
      this.hp = clamp(Math.round(this.maxHp * hpRatio), 10, this.maxHp);
      this.mana = this.maxMana;
    }
    this.onEquipVisuals(this.equippedWeapon, this.equippedArmor, this.playerClass);
  }

  serialize(): SerializedStats {
    return {
      level: this.level,
      xp: this.xp,
      xpToNext: this.xpToNext,
      gold: this.gold,
      baseMaxHp: this.baseMaxHp,
      baseMaxStamina: this.baseMaxStamina,
      baseAtk: this.baseAtk,
      hp: Math.ceil(this.hp),
      stamina: Math.floor(this.stamina),
      mana: Math.floor(this.mana),
      playerClass: this.playerClass,
      weaponId: this.equippedWeapon?.id || 'iron_sword',
      armorId: this.equippedArmor?.id || 'hoodie',
      inventory: this.inventory.map((e) => ({ ...e })),
    };
  }

  deserialize(d?: SerializedStats | null): void {
    if (!d) return;
    this.playerClass = normalizePlayerClass(d.playerClass);
    this.level = d.level || 1;
    this.xp = d.xp || 0;
    this.xpToNext = d.xpToNext || 80;
    this.gold = d.gold ?? 25;
    this.baseMaxHp = d.baseMaxHp || 100;
    this.baseMaxStamina = d.baseMaxStamina || 100;
    this.baseAtk = d.baseAtk || 8;
    this.equippedWeapon = ITEM_DB[d.weaponId] || ITEM_DB.iron_sword;
    this.equippedArmor = ITEM_DB[d.armorId] || ITEM_DB.hoodie;
    this.inventory =
      Array.isArray(d.inventory) && d.inventory.length
        ? d.inventory.map((e) => ({ ...e }))
        : [
            { itemId: 'iron_sword', qty: 1 },
            { itemId: 'hoodie', qty: 1 },
          ];
    this.hp = clamp(d.hp || this.maxHp, 10, this.maxHp);
    this.stamina = clamp(d.stamina ?? this.maxStamina, 0, this.maxStamina);
    this.mana = clamp(d.mana ?? this.maxMana, 0, this.maxMana);
    this.onEquipVisuals(this.equippedWeapon, this.equippedArmor, this.playerClass);
  }

  get maxHp(): number {
    return Math.max(40, this.baseMaxHp + this.classDef.hpBonus + (this.equippedArmor?.hpBonus ?? 0));
  }

  get maxStamina(): number {
    return this.baseMaxStamina;
  }

  get maxMana(): number {
    if (!this.classDef.usesMana) return 0;
    return this.classDef.baseMaxMana + (this.level - 1) * 12;
  }

  get attackPower(): number {
    return Math.max(6, this.baseAtk + this.classDef.atkBonus + (this.equippedWeapon?.atk ?? 0));
  }

  setPetBonuses(bonuses: PetPassiveBonuses): void {
    this.petDefenseMult = bonuses.defenseMult;
    this.petRegenMult = bonuses.regenMult;
    this.petGoldMult = bonuses.goldMult;
    this.petCritChanceBonus = bonuses.critChanceBonus;
  }

  get defense(): number {
    const baseDef = Math.max(0, this.classDef.defBonus + (this.equippedArmor?.def ?? 0));
    return Math.round(baseDef * this.petDefenseMult);
  }

  addItem(itemId: string, qty = 1): void {
    if (!ITEM_DB[itemId] || qty <= 0) return;
    const ex = this.inventory.find((e) => e.itemId === itemId);
    if (ex) ex.qty += qty;
    else this.inventory.push({ itemId, qty });
  }

  getPotionCount(): number {
    const hpPot = this.inventory.find((e) => e.itemId === 'health_potion')?.qty || 0;
    const elixir = this.inventory.find((e) => e.itemId === 'sunberry_elixir')?.qty || 0;
    return hpPot + elixir;
  }

  useQuickPotion(): string | null {
    const p = this.inventory.find(
      (e) => (e.itemId === 'health_potion' || e.itemId === 'sunberry_elixir') && e.qty > 0,
    );
    return p ? this.useItem(p.itemId) : null;
  }

  useItem(itemId: string): string | null {
    const entry = this.inventory.find((e) => e.itemId === itemId && e.qty > 0);
    const def = ITEM_DB[itemId];
    if (!entry || !def) return null;

    if (def.type === 'weapon') {
      this.equippedWeapon = def;
      this.onEquipVisuals(def, this.equippedArmor, this.playerClass);
      return `Equipped ${def.name} (+${def.atk ?? 0} ATK)`;
    }
    if (def.type === 'armor') {
      this.equippedArmor = def;
      this.hp = Math.min(this.maxHp, this.hp + (def.hpBonus ?? 0) * 0.5);
      this.onEquipVisuals(this.equippedWeapon, def, this.playerClass);
      return `Equipped ${def.name} (+${def.def ?? 0} DEF)`;
    }
    if (def.type === 'consumable') {
      entry.qty--;
      if (entry.qty <= 0) {
        this.inventory = this.inventory.filter((e) => e.qty > 0);
      }
      if (def.heal) this.hp = Math.min(this.maxHp, this.hp + def.heal);
      if (def.stamina) {
        this.stamina = Math.min(this.maxStamina, this.stamina + def.stamina);
        if (this.classDef.usesMana) {
          this.mana = Math.min(this.maxMana, this.mana + Math.round(def.stamina * 0.75));
        }
      }
      return `Used ${def.name}`;
    }
    return null;
  }

  gainXP(amount: number): boolean {
    if (amount <= 0) return false;
    this.xp += amount;
    let lvUp = false;
    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level++;
      this.xpToNext = Math.round(80 + (this.level - 1) * 70);
      this.baseMaxHp += 22;
      this.baseMaxStamina += 10;
      this.baseAtk += 4;
      this.hp = this.maxHp;
      this.stamina = this.maxStamina;
      this.mana = this.maxMana;
      lvUp = true;
    }
    if (lvUp) this.onLevelUp(this.level);
    return lvUp;
  }

  takeDamage(raw: number): number {
    const dmg = Math.max(2, Math.round(raw - this.defense * 0.75));
    this.hp = Math.max(0, this.hp - dmg);
    this.timeSinceHit = 0;
    return dmg;
  }

  spendStamina(cost: number): boolean {
    if (this.stamina < cost) return false;
    this.stamina = Math.max(0, this.stamina - cost);
    return true;
  }

  spendMana(cost: number): boolean {
    if (!this.classDef.usesMana) return true;
    if (this.mana < cost) return false;
    this.mana = Math.max(0, this.mana - cost);
    return true;
  }

  restoreMana(amount: number): void {
    if (!this.classDef.usesMana || amount <= 0) return;
    this.mana = Math.min(this.maxMana, this.mana + amount);
  }

  update(dt: number, isSprinting: boolean, isAttacking: boolean, staminaDrainScale = 1): void {
    this.timeSinceHit += dt;
    if (isSprinting) {
      this.stamina = Math.max(0, this.stamina - 17 * staminaDrainScale * dt);
    } else if (!isAttacking) {
      this.stamina = Math.min(this.maxStamina, this.stamina + 23 * this.petRegenMult * dt);
    }
    if (this.classDef.usesMana) {
      this.mana = Math.min(this.maxMana, this.mana + this.classDef.manaRegen * this.petRegenMult * dt);
    }
    if (this.timeSinceHit > 7.5 && this.hp > 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 3 * dt);
    }
  }
}
