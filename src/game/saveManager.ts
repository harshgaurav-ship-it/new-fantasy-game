import { getClassDef, normalizePlayerClass } from './classes';
import {
  DEFAULT_MOUNT_ID,
  DEFAULT_PET_ID,
  normalizeMountId,
  normalizePetId,
  normalizeUnlockedMounts,
  normalizeUnlockedPets,
  normalizeUnlockedWaystones,
} from './phase5Data';
import { ALL_ZONE_IDS } from './worldData';
import type { SaveMeta, SavePayload, ZoneId } from './types';

export const SAVE_KEY = 'aethelgaard_save_v1';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getStorage(custom?: StorageLike): StorageLike | null {
  if (custom) return custom;
  if (typeof localStorage !== 'undefined') return localStorage;
  return null;
}

const VALID_ZONES = new Set<string>(ALL_ZONE_IDS);

function normalizeZones(zones?: ZoneId[] | string[]): ZoneId[] {
  const set = new Set<ZoneId>(['village']);
  if (Array.isArray(zones)) {
    for (const z of zones) {
      if (typeof z === 'string' && VALID_ZONES.has(z)) {
        set.add(z as ZoneId);
      }
    }
  }
  return Array.from(set);
}

function normalizeStringList(items?: string[]): string[] {
  if (!Array.isArray(items)) return [];
  return Array.from(new Set(items.filter((x): x is string => typeof x === 'string' && x.length > 0)));
}

function normalizeStoryFlags(flags?: Record<string, boolean>): Record<string, boolean> {
  if (!flags || typeof flags !== 'object') return {};
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(flags)) {
    if (typeof v === 'boolean') out[k] = v;
  }
  return out;
}

export const SaveManager = {
  save(payload: SavePayload, storage?: StorageLike): boolean {
    const store = getStorage(storage);
    if (!store) return false;
    try {
      const normalizedClass = normalizePlayerClass(payload.playerClass ?? payload.stats?.playerClass);
      const unlockedWaystones = normalizeUnlockedWaystones(payload.unlockedWaystones);
      const unlockedMounts = normalizeUnlockedMounts(payload.unlockedMounts);
      const unlockedPets = normalizeUnlockedPets(payload.unlockedPets);
      const equippedMountId = normalizeMountId(payload.equippedMountId);
      const safeEquippedMount = unlockedMounts.includes(equippedMountId) ? equippedMountId : DEFAULT_MOUNT_ID;
      const equippedPetId =
        payload.equippedPetId === null
          ? null
          : unlockedPets.includes(normalizePetId(payload.equippedPetId))
            ? normalizePetId(payload.equippedPetId)
            : DEFAULT_PET_ID;

      const record: SavePayload = {
        ...payload,
        playerClass: normalizedClass,
        discoveredZones: normalizeZones(payload.discoveredZones),
        defeatedBosses: normalizeStringList(payload.defeatedBosses),
        realmSeals: normalizeStringList(payload.realmSeals),
        storyFlags: normalizeStoryFlags(payload.storyFlags),
        unlockedTitles: normalizeStringList(payload.unlockedTitles),
        activeTitleId: typeof payload.activeTitleId === 'string' && payload.activeTitleId.length > 0 ? payload.activeTitleId : null,
        unlockedWaystones,
        unlockedMounts,
        unlockedPets,
        equippedMountId: safeEquippedMount,
        equippedPetId,
        stats: {
          ...payload.stats,
          playerClass: normalizedClass,
        },
        savedAt: payload.savedAt ?? Date.now(),
      };
      store.setItem(SAVE_KEY, JSON.stringify(record));
      return true;
    } catch {
      return false;
    }
  },

  load(storage?: StorageLike): SavePayload | null {
    const store = getStorage(storage);
    if (!store) return null;
    try {
      const raw = store.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SavePayload;
      const playerClass = normalizePlayerClass(parsed.playerClass ?? parsed.stats?.playerClass);
      const unlockedTitles = normalizeStringList(parsed.unlockedTitles);
      const activeTitleId =
        typeof parsed.activeTitleId === 'string' && unlockedTitles.includes(parsed.activeTitleId)
          ? parsed.activeTitleId
          : null;
      const unlockedWaystones = normalizeUnlockedWaystones(parsed.unlockedWaystones);
      const unlockedMounts = normalizeUnlockedMounts(parsed.unlockedMounts);
      const unlockedPets = normalizeUnlockedPets(parsed.unlockedPets);
      const rawMount = normalizeMountId(parsed.equippedMountId);
      const equippedMountId = unlockedMounts.includes(rawMount) ? rawMount : DEFAULT_MOUNT_ID;
      const equippedPetId =
        parsed.equippedPetId === null
          ? null
          : unlockedPets.includes(normalizePetId(parsed.equippedPetId))
            ? normalizePetId(parsed.equippedPetId)
            : DEFAULT_PET_ID;

      return {
        ...parsed,
        playerClass,
        discoveredZones: normalizeZones(parsed.discoveredZones),
        defeatedBosses: normalizeStringList(parsed.defeatedBosses),
        realmSeals: normalizeStringList(parsed.realmSeals),
        storyFlags: normalizeStoryFlags(parsed.storyFlags),
        unlockedTitles,
        activeTitleId,
        unlockedWaystones,
        unlockedMounts,
        unlockedPets,
        equippedMountId,
        equippedPetId,
        stats: parsed.stats ? { ...parsed.stats, playerClass } : parsed.stats,
      };
    } catch {
      return null;
    }
  },

  clear(storage?: StorageLike): void {
    const store = getStorage(storage);
    if (!store) return;
    try {
      store.removeItem(SAVE_KEY);
    } catch {
      // ignore storage errors
    }
  },

  getMeta(storage?: StorageLike): SaveMeta | null {
    const d = this.load(storage);
    if (!d) return null;
    const playerClass = normalizePlayerClass(d.playerClass ?? d.stats?.playerClass);
    const clsDef = getClassDef(playerClass);
    const when = d.savedAt
      ? new Date(d.savedAt).toLocaleString([], {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Recently';
    return {
      level: d.stats?.level || 1,
      playerClass,
      className: clsDef.shortName,
      zoneName: d.zoneName || 'Elderbrook Village',
      name: d.heroName || 'Hero',
      when,
      realmSealsCount: d.realmSeals?.length ?? 0,
      discoveredCount: d.discoveredZones?.length ?? 1,
    };
  },
};
