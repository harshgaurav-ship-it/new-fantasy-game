export type TouchControlsMode = 'auto' | 'on' | 'off';
export type GraphicsQuality = 'high' | 'medium' | 'mobile_lite';

export interface MobileSettings {
  touchMode: TouchControlsMode;
  touchSensitivity: number;
  graphicsQuality: GraphicsQuality;
}

export interface GraphicsPresetSpec {
  id: GraphicsQuality;
  label: string;
  shortDesc: string;
  maxDpr: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  bloomEnabled: boolean;
  cameraFar: number;
  maxPointLights: number;
  propCullDist: number;
}

export const SETTINGS_STORAGE_KEY = 'aethelgaard_settings_v1';

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsPresetSpec> = {
  high: {
    id: 'high',
    label: 'High',
    shortDesc: 'Full shadows (2048px), bloom & max view distance',
    maxDpr: 2.0,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    bloomEnabled: true,
    cameraFar: 560,
    maxPointLights: 8,
    propCullDist: 280,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    shortDesc: 'Balanced 1024px shadows, no bloom, 1.5x pixel cap',
    maxDpr: 1.5,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    bloomEnabled: false,
    cameraFar: 380,
    maxPointLights: 4,
    propCullDist: 170,
  },
  mobile_lite: {
    id: 'mobile_lite',
    label: 'Mobile Lite',
    shortDesc: '512px shadows, 1.25x DPR cap, no bloom & tight culling',
    maxDpr: 1.25,
    shadowMapSize: 512,
    shadowsEnabled: true,
    bloomEnabled: false,
    cameraFar: 260,
    maxPointLights: 2,
    propCullDist: 96,
  },
};

export const GRAPHICS_PRESET_LIST: GraphicsPresetSpec[] = [
  GRAPHICS_PRESETS.high,
  GRAPHICS_PRESETS.medium,
  GRAPHICS_PRESETS.mobile_lite,
];

export interface VirtualJoystickOutput {
  moveX: number; // -1 (left) .. +1 (right)
  moveZ: number; // -1 (forward/up) .. +1 (back/down)
  magnitude: number; // 0..1
  sprinting: boolean;
  clampedX: number; // px offset for visual knob
  clampedY: number; // px offset for visual knob
}

export function computeVirtualJoystickVector(
  dx: number,
  dy: number,
  maxRadius: number,
  deadzone = 0.14,
  sprintThreshold = 0.78,
): VirtualJoystickOutput {
  const safeMax = Math.max(1, maxRadius);
  const rawDist = Math.hypot(dx, dy);
  const clampedDist = Math.min(rawDist, safeMax);
  const normDist = clampedDist / safeMax;

  if (rawDist < 1e-4 || normDist < deadzone) {
    return {
      moveX: 0,
      moveZ: 0,
      magnitude: 0,
      sprinting: false,
      clampedX: rawDist > 1e-4 ? (dx / rawDist) * clampedDist : 0,
      clampedY: rawDist > 1e-4 ? (dy / rawDist) * clampedDist : 0,
    };
  }

  const dirX = dx / rawDist;
  const dirY = dy / rawDist;
  const scaledMag = Math.min(1, (normDist - deadzone) / Math.max(0.05, 1 - deadzone));

  return {
    moveX: dirX * scaledMag,
    moveZ: dirY * scaledMag,
    magnitude: scaledMag,
    sprinting: normDist >= sprintThreshold,
    clampedX: dirX * clampedDist,
    clampedY: dirY * clampedDist,
  };
}

export function clampTouchSensitivity(value: number): number {
  if (!Number.isFinite(value)) return 1.0;
  return Math.round(Math.max(0.4, Math.min(2.2, value)) * 100) / 100;
}

export function normalizeTouchMode(raw: unknown): TouchControlsMode {
  if (raw === 'on' || raw === 'off' || raw === 'auto') return raw;
  return 'auto';
}

export function normalizeGraphicsQuality(raw: unknown, fallback: GraphicsQuality = 'high'): GraphicsQuality {
  if (raw === 'high' || raw === 'medium' || raw === 'mobile_lite') return raw;
  return fallback;
}

export function detectMobileEnvironment(): { isCoarsePointer: boolean; isMobileDevice: boolean; viewportWidth: number } {
  if (typeof window === 'undefined') {
    return { isCoarsePointer: false, isMobileDevice: false, viewportWidth: 1280 };
  }
  const viewportWidth = window.innerWidth || 1280;
  const viewportHeight = window.innerHeight || 720;
  const isCoarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua);
  const smallViewport = Math.min(viewportWidth, viewportHeight) <= 768 && (maxTouchPoints > 0 || isCoarsePointer || viewportWidth <= 920);
  const isMobileDevice = isCoarsePointer || uaMobile || smallViewport;
  return { isCoarsePointer: isCoarsePointer || maxTouchPoints > 0, isMobileDevice, viewportWidth };
}

export function resolveTouchControlsActive(
  mode: TouchControlsMode,
  isCoarsePointer: boolean,
  viewportWidth: number,
  viewportHeight = 720,
): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return isCoarsePointer || Math.min(viewportWidth, viewportHeight) <= 640 || viewportWidth <= 820;
}

export function getDefaultGraphicsQuality(isMobileDevice: boolean): GraphicsQuality {
  return isMobileDevice ? 'mobile_lite' : 'high';
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadMobileSettings(
  isMobileDevice: boolean,
  storage?: StorageLike | null,
): MobileSettings {
  const defaultQuality = getDefaultGraphicsQuality(isMobileDevice);
  const defaults: MobileSettings = {
    touchMode: 'auto',
    touchSensitivity: 1.0,
    graphicsQuality: defaultQuality,
  };
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return defaults;
  try {
    const raw = store.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<MobileSettings>;
    return {
      touchMode: normalizeTouchMode(parsed.touchMode),
      touchSensitivity: clampTouchSensitivity(parsed.touchSensitivity ?? 1.0),
      graphicsQuality: normalizeGraphicsQuality(parsed.graphicsQuality, defaultQuality),
    };
  } catch {
    return defaults;
  }
}

export function saveMobileSettings(
  settings: MobileSettings,
  storage?: StorageLike | null,
): boolean {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return false;
  try {
    const normalized: MobileSettings = {
      touchMode: normalizeTouchMode(settings.touchMode),
      touchSensitivity: clampTouchSensitivity(settings.touchSensitivity),
      graphicsQuality: normalizeGraphicsQuality(settings.graphicsQuality, 'high'),
    };
    store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}
