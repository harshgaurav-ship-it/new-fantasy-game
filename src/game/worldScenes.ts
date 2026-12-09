import * as THREE from 'three';
import {
  BOSS_DEFS,
  clamp,
  createRNG,
  formatTimeHours,
  getTerrainHeight,
  getZoneAt,
  lerp,
  pointSegmentDistance,
  smoothstep,
  WING_BOSS_IDS,
  ZONES,
} from './worldData';
import { NPCManager } from './entities';
import { buildWaystoneVisual, type WaystoneVisual } from './mountsAndPets3d';
import { DEFAULT_UNLOCKED_WAYSTONES, WAYSTONE_LIST } from './phase5Data';
import type { ProceduralTextureBank } from './textures';
import type { GraphicsPresetSpec } from './mobileSettings';
import type { ZoneDef, ZoneId } from './types';
import type { QuestManager } from './questManager';

export type Collider =
  | { type: 'circle'; x: number; z: number; r: number }
  | { type: 'aabb'; minX: number; maxX: number; minZ: number; maxZ: number };

export interface WorldInteractable {
  id: string;
  label: string;
  pos: THREE.Vector3;
  radius: number;
  action?: 'heal' | 'class_shrine' | 'guild_board' | 'waystone';
  zoneId?: ZoneId;
}

export interface QuestPickup {
  id: string;
  questId: string;
  objId: string;
  kind: 'collect' | 'activate';
  label: string;
  color: number;
  x: number;
  z: number;
  mesh: THREE.Group;
  crystalMat: THREE.MeshStandardMaterial;
  pos: THREE.Vector3;
  radius: number;
  used: boolean;
}

// =========================================================================
// PROCEDURAL REALISTIC SKY DOME SHADER (Horizon Gradient + Sun/Moon + Clouds)
// =========================================================================
function createSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: {
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uNightFactor: { value: number };
    uTime: { value: number };
  };
} {
  const uniforms = {
    uTopColor: { value: new THREE.Color(0x2864b8) },
    uMidColor: { value: new THREE.Color(0x5fa2e6) },
    uHorizonColor: { value: new THREE.Color(0xcde2f5) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.4).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1c4) },
    uNightFactor: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.52;
        for (int i = 0; i < 4; i++) {
          v += amp * noise2D(p);
          p = p * 2.06 + vec2(13.1, 7.7);
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -0.15, 1.0);

        // Multi-band atmospheric gradient
        float horizonMix = smoothstep(-0.04, 0.24, h);
        float zenithMix = smoothstep(0.18, 0.85, h);
        vec3 col = mix(uHorizonColor, uMidColor, horizonMix);
        col = mix(col, uTopColor, zenithMix);

        // Sun disc + Mie scattering halo
        vec3 sDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sDir), 0.0);
        float sunGlow = pow(sunDot, 10.0) * 0.32 * (1.0 - uNightFactor * 0.85);
        float sunHalo = pow(sunDot, 96.0) * 0.65 * (1.0 - uNightFactor);
        float sunDisc = smoothstep(0.9978, 0.9992, sunDot) * (1.0 - uNightFactor);
        col += uSunColor * (sunGlow + sunHalo + sunDisc * 1.4);

        // Moon disc & soft glow opposite the sun
        float moonDot = max(dot(dir, -sDir), 0.0);
        float moonDisc = smoothstep(0.9985, 0.9994, moonDot) * uNightFactor;
        float moonHalo = pow(moonDot, 42.0) * 0.25 * uNightFactor;
        col += vec3(0.78, 0.88, 1.0) * (moonDisc * 1.2 + moonHalo);

        // Subtle drifting procedural clouds above horizon
        if (dir.y > 0.02) {
          vec2 cloudUV = dir.xz / (dir.y + 0.24) * 1.35 + vec2(uTime * 0.012, uTime * 0.005);
          float cNoise = fbm(cloudUV);
          float cloudMask = smoothstep(0.49, 0.78, cNoise) * smoothstep(0.02, 0.22, dir.y) * smoothstep(0.98, 0.35, dir.y);
          vec3 cloudLight = mix(vec3(0.98, 0.96, 0.92), uSunColor, 0.25);
          cloudLight = mix(cloudLight, vec3(0.18, 0.23, 0.36), uNightFactor * 0.82);
          col = mix(col, cloudLight, cloudMask * 0.42);
        }

        // Crisp starfield at night
        if (uNightFactor > 0.15 && dir.y > 0.06) {
          vec2 starUV = floor(dir.xz / (dir.y + 0.35) * 90.0);
          float sVal = hash21(starUV);
          float star = smoothstep(0.992, 0.999, sVal) * uNightFactor * smoothstep(0.06, 0.35, dir.y);
          col += vec3(0.88, 0.93, 1.0) * star * 0.95;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(285, 32, 20), mat);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

// =========================================================================
// CUSTOM WATER & LAVA SHADERS (Ripples, Fresnel Sky Reflection, Specular Glint)
// =========================================================================
function createWaterMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSkyColor: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
  };
} {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.4).normalize() },
    uSkyColor: { value: new THREE.Color(0x7fc4f5) },
    uFogColor: { value: new THREE.Color(0xa6cde8) },
    uFogDensity: { value: 0.0028 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.z += sin(p.x * 1.4 + uTime * 2.1) * 0.035 + cos(p.y * 1.7 + uTime * 1.6) * 0.03;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSkyColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vWorldPos.xz;
        float r1 = sin(p.x * 2.3 + uTime * 2.2) * cos(p.y * 2.1 - uTime * 1.8);
        float r2 = sin((p.x + p.y) * 3.1 - uTime * 2.6);
        vec3 normal = normalize(vec3((r1 + r2) * 0.075, 1.0, (r1 - r2) * 0.075));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);

        vec3 deepCol = vec3(0.08, 0.34, 0.50);
        vec3 shallowCol = vec3(0.20, 0.58, 0.68);
        float radial = length(vUv - 0.5) * 2.0;
        vec3 baseCol = mix(deepCol, shallowCol, smoothstep(0.45, 0.96, radial));
        vec3 col = mix(baseCol, uSkyColor * 0.95, clamp(fresnel * 0.72 + 0.12, 0.0, 0.82));

        // Sun specular sparkle
        vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
        float spec = pow(max(dot(normal, halfVec), 0.0), 84.0);
        col += vec3(1.0, 0.96, 0.85) * spec * 1.15;

        // Subtle shoreline foam ring
        float foam = smoothstep(0.84, 0.96, radial + r1 * 0.04);
        col = mix(col, vec3(0.88, 0.95, 0.98), foam * 0.55);

        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

        float alpha = mix(0.88, 0.35, smoothstep(0.88, 1.0, radial));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  return { material, uniforms };
}

function createLavaMaterial(): { material: THREE.ShaderMaterial; uniforms: { uTime: { value: number } } } {
  const uniforms = { uTime: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vec2 p = vWorldPos.xz * 0.45;
        float wave = sin(p.x * 2.4 + uTime * 1.3) * cos(p.y * 2.1 - uTime * 1.1)
                   + sin((p.x - p.y) * 1.8 + uTime * 0.9) * 0.6;
        float glow = smoothstep(-0.4, 0.85, wave);
        vec3 crust = vec3(0.24, 0.05, 0.06);
        vec3 magma = vec3(1.0, 0.36, 0.06);
        vec3 core = vec3(1.4, 0.88, 0.28);
        vec3 col = mix(crust, magma, glow);
        col = mix(col, core, smoothstep(0.62, 0.98, wave));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return { material, uniforms };
}

/**
 * Injects gentle wind sway into an instanced foliage MeshStandardMaterial via onBeforeCompile
 * so foliage keeps full PBR lighting & shadows while swaying naturally in the breeze.
 */
function applyWindSway(
  mat: THREE.MeshStandardMaterial,
  windUniform: { value: number },
  strength = 0.14,
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 worldInst = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
         float swayPhase = uWindTime * 1.65 + worldInst.x * 0.25 + worldInst.z * 0.21;
         float swayFactor = max(0.0, transformed.y + 0.5);
         transformed.x += sin(swayPhase) * ${strength.toFixed(3)} * swayFactor;
         transformed.z += cos(swayPhase * 0.85) * ${(strength * 0.72).toFixed(3)} * swayFactor;`,
      );
  };
  mat.customProgramCacheKey = () => `wind_sway_${strength.toFixed(3)}`;
}

// =========================================================================
// MODERN BEDROOM SCENE (UPGRADED WITH PBR WOOD, PLASTER & CRISP LIGHTING)
// =========================================================================
export class BedroomScene {
  readonly group = new THREE.Group();
  readonly colliders: Collider[] = [];
  readonly bounds = { minX: -3.55, maxX: 3.55, minZ: -3.55, maxZ: 3.55 };
  readonly interactables: WorldInteractable[];
  readonly windowSkyMat: THREE.MeshBasicMaterial;
  readonly roomAmbient: THREE.HemisphereLight;
  readonly windowSun: THREE.DirectionalLight;
  readonly lampLight: THREE.PointLight;
  readonly magicGroup = new THREE.Group();
  readonly runeMat: THREE.MeshBasicMaterial;
  readonly innerRuneMat: THREE.MeshBasicMaterial;

  constructor(textures: ProceduralTextureBank) {
    const fM = new THREE.MeshStandardMaterial({
      color: 0xc29872,
      map: textures.timberWood.map,
      bumpMap: textures.timberWood.bumpMap,
      bumpScale: 0.06,
      roughnessMap: textures.timberWood.roughnessMap,
      roughness: 0.76,
    });
    const wM = new THREE.MeshStandardMaterial({
      color: 0xe6e2d8,
      map: textures.plasterWall.map,
      bumpMap: textures.plasterWall.bumpMap,
      bumpScale: 0.03,
      roughness: 0.9,
    });
    const accentWallM = new THREE.MeshStandardMaterial({
      color: 0x5c708a,
      map: textures.plasterWall.map,
      bumpMap: textures.plasterWall.bumpMap,
      bumpScale: 0.03,
      roughness: 0.88,
    });
    const wd = new THREE.MeshStandardMaterial({
      color: 0x7a563c,
      map: textures.timberWood.map,
      bumpMap: textures.timberWood.bumpMap,
      bumpScale: 0.05,
      roughness: 0.68,
    });

    const fl = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.2, 8.2), fM);
    fl.position.y = -0.1;
    fl.receiveShadow = true;

    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(3.3, 0.03, 2.5),
      new THREE.MeshStandardMaterial({ color: 0x354966, roughness: 0.95 }),
    );
    rug.position.set(0.3, 0.015, 0.4);
    rug.receiveShadow = true;
    const rugBorder = new THREE.Mesh(
      new THREE.BoxGeometry(3.42, 0.022, 2.62),
      new THREE.MeshStandardMaterial({ color: 0xc7a76c, roughness: 0.92 }),
    );
    rugBorder.position.set(0.3, 0.011, 0.4);

    const bw = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.8, 0.25), accentWallM);
    bw.position.set(0, 1.9, -4.05);
    bw.receiveShadow = true;
    const fw = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.8, 0.25), wM);
    fw.position.set(0, 1.9, 4.05);
    const rw = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.8, 8.2), wM);
    rw.position.set(4.05, 1.9, 0);
    const lw1 = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.1, 8.2), wM);
    lw1.position.set(-4.05, 0.55, 0);
    const lw2 = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 8.2), wM);
    lw2.position.set(-4.05, 3.35, 0);
    // Window side jambs + sill
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 4.6), wd);
    sill.position.set(-3.95, 1.12, 0);
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 0.08), wd);
    mullion.position.set(-4.0, 2.0, 0);

    const ceiling = new THREE.Mesh(
      new THREE.BoxGeometry(8.4, 0.2, 8.4),
      new THREE.MeshStandardMaterial({ color: 0xeae7df, roughness: 0.92 }),
    );
    ceiling.position.y = 3.85;

    this.windowSkyMat = new THREE.MeshBasicMaterial({ color: 0x89c7ff });
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 4.2), this.windowSkyMat);
    sky.position.set(-5.2, 2.1, 0);
    sky.rotation.y = Math.PI / 2;

    // Composite Bed (frame, headboard, mattress, pillow, blanket)
    const bedGroup = new THREE.Group();
    bedGroup.position.set(-2.35, 0, -2.55);
    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.3, 2.46), wd);
    bedFrame.position.y = 0.15;
    bedFrame.castShadow = true;
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.1, 0.16), wd);
    headboard.position.set(0, 0.58, -1.18);
    headboard.castShadow = true;
    const mattress = new THREE.Mesh(
      new THREE.BoxGeometry(1.74, 0.26, 2.3),
      new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.9 }),
    );
    mattress.position.y = 0.42;
    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(1.78, 0.17, 1.56),
      new THREE.MeshStandardMaterial({ color: 0x325a8c, roughness: 0.85 }),
    );
    blanket.position.set(0, 0.5, 0.35);
    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.17, 0.48),
      new THREE.MeshStandardMaterial({ color: 0xf9f7f0, roughness: 0.92 }),
    );
    pillow.position.set(0, 0.6, -0.78);
    bedGroup.add(bedFrame, headboard, mattress, blanket, pillow);

    // Nightstand + Lamp
    const nightstand = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.62, 0.62), wd);
    nightstand.position.set(-0.95, 0.31, -3.35);
    nightstand.castShadow = true;
    const lampBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 0.26, 10),
      new THREE.MeshStandardMaterial({ color: 0xc29b54, metalness: 0.78, roughness: 0.28 }),
    );
    lampBase.position.set(-0.95, 0.74, -3.35);
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.3, 12),
      new THREE.MeshStandardMaterial({ color: 0xf8e7c2, emissive: 0xffb45c, emissiveIntensity: 0.65 }),
    );
    lampShade.position.set(-0.95, 0.98, -3.35);

    // Composite Desk + Monitor + Bookshelf accent
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 2.05), wd);
    desk.position.set(3.25, 0.42, -1.2);
    desk.castShadow = true;
    const monStand = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.2, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x1c222e, metalness: 0.72, roughness: 0.28 }),
    );
    monStand.position.set(3.45, 0.94, -1.2);
    const mon = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.54, 0.9),
      new THREE.MeshStandardMaterial({
        color: 0x20324a,
        emissive: 0x56b0ff,
        emissiveIntensity: 1.05,
        roughness: 0.22,
      }),
    );
    mon.position.set(3.45, 1.26, -1.2);

    this.roomAmbient = new THREE.HemisphereLight(0xd8e8ff, 0x6e5a49, 0.95);
    this.windowSun = new THREE.DirectionalLight(0xfff1d6, 1.45);
    this.windowSun.position.set(-7, 5, 1.5);
    this.lampLight = new THREE.PointLight(0xffb45c, 0.35, 9);
    this.lampLight.position.set(-0.95, 1.28, -3.2);

    this.magicGroup.position.set(-2.35, 0.06, -2.55);
    this.magicGroup.visible = false;
    this.runeMat = new THREE.MeshBasicMaterial({
      color: 0x6ce5ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    this.innerRuneMat = new THREE.MeshBasicMaterial({
      color: 0xf6dc93,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.62, 32), this.runeMat);
    ring.rotation.x = -Math.PI / 2;
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.04, 6), this.innerRuneMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.02;
    this.magicGroup.add(ring, innerRing);

    this.group.add(
      fl,
      rugBorder,
      rug,
      bw,
      fw,
      rw,
      lw1,
      lw2,
      sill,
      mullion,
      ceiling,
      sky,
      bedGroup,
      nightstand,
      lampBase,
      lampShade,
      desk,
      monStand,
      mon,
      this.roomAmbient,
      this.windowSun,
      this.lampLight,
      this.magicGroup,
    );

    this.colliders.push(
      { type: 'aabb', minX: -3.3, maxX: -1.4, minZ: -3.8, maxZ: -1.3 },
      { type: 'aabb', minX: 2.6, maxX: 3.9, minZ: -2.25, maxZ: -0.15 },
    );
    this.interactables = [
      { id: 'desk', label: 'Work at Desk', pos: new THREE.Vector3(2.4, 0, -1.2), radius: 2.2 },
      { id: 'bed', label: 'Go to Sleep', pos: new THREE.Vector3(-1.3, 0, -2.2), radius: 2.3 },
    ];
  }

  setTime(p: number): void {
    this.windowSkyMat.color.setHex(0x89c7ff).lerp(new THREE.Color(0x0c1326), clamp(p, 0, 1));
    this.windowSun.intensity = lerp(1.45, 0.25, p);
    this.roomAmbient.intensity = lerp(0.95, 0.34, p);
    this.lampLight.intensity = lerp(0.35, 2.4, smoothstep(0.45, 0.9, p));
  }

  updateMagic(dt: number, intensity: number): void {
    this.magicGroup.visible = intensity > 0.01;
    this.magicGroup.rotation.y += dt * 2.4;
    this.runeMat.opacity = clamp(intensity, 0, 1);
    this.innerRuneMat.opacity = clamp(intensity * 0.85, 0, 1);
  }
}

// =========================================================================
// LAYERED LIGHTING RIG, DYNAMIC 2048 SHADOW FRUSTUM & REALISTIC SKY DOME
// =========================================================================
export class DayNightCycle {
  readonly group = new THREE.Group();
  readonly sunLight: THREE.DirectionalLight;
  readonly rimLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly skyDome: ReturnType<typeof createSkyDome>;
  readonly currentSunDir = new THREE.Vector3(0.4, 0.7, -0.4).normalize();
  readonly currentSkyColor = new THREE.Color(0x5fa2e6);
  readonly currentFogColor = new THREE.Color(0xb8daf2);
  timeHours = 10.6;
  fastMode = false;

  private scene: THREE.Scene;
  private nightGlowMats: THREE.MeshStandardMaterial[];
  private lanternLights: THREE.PointLight[];
  private topColor = new THREE.Color();
  private midColor = new THREE.Color();
  private horizonColor = new THREE.Color();
  private sunCol = new THREE.Color();
  private hemiGround = new THREE.Color();
  private zoneTint = new THREE.Color();
  private targetTint = new THREE.Color();
  private tempColor = new THREE.Color();
  private lightOffset = new THREE.Vector3();
  private zoneW = 0;
  private elapsed = 0;
  private maxPointLights = 8;

  private readonly kf = [
    {
      h: 0,
      top: 0x070c1e,
      mid: 0x101936,
      hor: 0x182344,
      sun: 0x89aef0,
      ground: 0x182032,
      s: 0.45,
      he: 0.42,
      rim: 0.35,
    },
    {
      h: 6.5,
      top: 0x2c5698,
      mid: 0x8f8bb8,
      hor: 0xf2a572,
      sun: 0xffc688,
      ground: 0x4f4438,
      s: 1.25,
      he: 0.65,
      rim: 0.45,
    },
    {
      h: 12,
      top: 0x1e5cb3,
      mid: 0x569ce2,
      hor: 0xbad9f2,
      sun: 0xfff3d4,
      ground: 0x4c623d,
      s: 1.75,
      he: 0.76,
      rim: 0.52,
    },
    {
      h: 18.8,
      top: 0x233873,
      mid: 0x9b6476,
      hor: 0xe68456,
      sun: 0xffa663,
      ground: 0x4a3b34,
      s: 1.15,
      he: 0.58,
      rim: 0.45,
    },
    {
      h: 21,
      top: 0x0b1228,
      mid: 0x162040,
      hor: 0x202b4d,
      sun: 0x8fb2f0,
      ground: 0x1a2234,
      s: 0.45,
      he: 0.44,
      rim: 0.35,
    },
    {
      h: 24,
      top: 0x070c1e,
      mid: 0x101936,
      hor: 0x182344,
      sun: 0x89aef0,
      ground: 0x182032,
      s: 0.45,
      he: 0.42,
      rim: 0.35,
    },
  ];

  constructor(
    scene: THREE.Scene,
    nightGlowMats: THREE.MeshStandardMaterial[],
    lanternLights: THREE.PointLight[],
    isSoftwareGl: boolean,
  ) {
    this.scene = scene;
    this.nightGlowMats = nightGlowMats;
    this.lanternLights = lanternLights;

    // Primary Sun / Moon directional key light with tight 2048x2048 PCFSoft shadow map
    this.sunLight = new THREE.DirectionalLight(0xfff3d4, 1.75);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const d = 38;
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 155;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;

    // Subtle cool/sky rim directional light for crisp 3D silhouettes (no shadow cost)
    this.rimLight = new THREE.DirectionalLight(0x8ec5ff, 0.5);
    this.rimLight.castShadow = false;

    this.hemiLight = new THREE.HemisphereLight(0x9bd2ff, 0x4c623d, 0.76);
    this.skyDome = createSkyDome();

    this.group.add(
      this.sunLight,
      this.sunLight.target,
      this.rimLight,
      this.rimLight.target,
      this.hemiLight,
      this.skyDome.mesh,
    );
  }

  formatTime(): string {
    return formatTimeHours(this.timeHours, this.fastMode);
  }

  applyGraphicsQuality(preset: GraphicsPresetSpec, isSoftwareGl: boolean): void {
    this.maxPointLights = preset.maxPointLights;
    this.sunLight.castShadow = !isSoftwareGl;
    const frustumHalf = preset.id === 'mobile_lite' ? 24 : preset.id === 'medium' ? 32 : 38;
    this.sunLight.shadow.camera.left = -frustumHalf;
    this.sunLight.shadow.camera.right = frustumHalf;
    this.sunLight.shadow.camera.top = frustumHalf;
    this.sunLight.shadow.camera.bottom = -frustumHalf;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    if (!isSoftwareGl) {
      const sz = preset.shadowMapSize;
      if (this.sunLight.shadow.mapSize.x !== sz || this.sunLight.shadow.mapSize.y !== sz) {
        this.sunLight.shadow.mapSize.set(sz, sz);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
        this.sunLight.shadow.needsUpdate = true;
      }
    }
  }

  update(dt: number, pPos: THREE.Vector3, zone?: ZoneDef): void {
    this.elapsed += dt;
    this.timeHours = (this.timeHours + (dt * 24 * (this.fastMode ? 10 : 1)) / 260) % 24;

    let a = this.kf[0];
    let b = this.kf[this.kf.length - 1];
    for (let i = 0; i < this.kf.length - 1; i++) {
      if (this.timeHours >= this.kf[i].h && this.timeHours <= this.kf[i + 1].h) {
        a = this.kf[i];
        b = this.kf[i + 1];
        break;
      }
    }
    const t = (this.timeHours - a.h) / Math.max(0.001, b.h - a.h);

    this.topColor.setHex(a.top).lerp(this.tempColor.setHex(b.top), t);
    this.midColor.setHex(a.mid).lerp(this.tempColor.setHex(b.mid), t);
    this.horizonColor.setHex(a.hor).lerp(this.tempColor.setHex(b.hor), t);
    this.sunCol.setHex(a.sun).lerp(this.tempColor.setHex(b.sun), t);
    this.hemiGround.setHex(a.ground).lerp(this.tempColor.setHex(b.ground), t);

    if (zone) {
      this.targetTint.setHex(zone.fogTint);
      this.zoneTint.lerp(this.targetTint, 1 - Math.exp(-1.5 * dt));
      this.zoneW = lerp(this.zoneW, zone.fogTintWeight, 1 - Math.exp(-1.5 * dt));
      if (this.zoneW > 0.005) {
        this.horizonColor.lerp(this.zoneTint, this.zoneW * 0.78);
        this.midColor.lerp(this.zoneTint, this.zoneW * 0.42);
        this.topColor.lerp(this.zoneTint, this.zoneW * 0.22);
      }
    }

    this.currentSkyColor.copy(this.midColor);
    this.currentFogColor.copy(this.horizonColor);

    // Keep sky dome centered on player so horizon never clips
    this.skyDome.mesh.position.set(pPos.x, 0, pPos.z);

    // Gentle realm-tinted distance fog preserving crisp mid-range clarity
    const targetDensity =
      zone?.id === 'demon' ? 0.0044 : zone?.id === 'dragon' ? 0.0036 : 0.0025;
    if (!this.scene.fog) {
      this.scene.fog = new THREE.FogExp2(this.horizonColor.getHex(), targetDensity);
    } else if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.horizonColor);
      this.scene.fog.density = lerp(this.scene.fog.density, targetDensity, 1 - Math.exp(-2 * dt));
    }
    this.scene.background = this.horizonColor;

    // Solar & lunar elevation
    const ang = ((this.timeHours - 6) / 24) * Math.PI * 2;
    const sx = Math.cos(ang);
    const sy = Math.sin(ang);
    const sz = -0.34;
    this.currentSunDir.set(sx, sy, sz).normalize();

    const nightFactor = clamp(1 - smoothstep(-0.08, 0.16, sy), 0, 1);

    // Update sky dome shader uniforms
    this.skyDome.uniforms.uTopColor.value.copy(this.topColor);
    this.skyDome.uniforms.uMidColor.value.copy(this.midColor);
    this.skyDome.uniforms.uHorizonColor.value.copy(this.horizonColor);
    this.skyDome.uniforms.uSunDir.value.copy(this.currentSunDir);
    this.skyDome.uniforms.uSunColor.value.copy(this.sunCol);
    this.skyDome.uniforms.uNightFactor.value = nightFactor;
    this.skyDome.uniforms.uTime.value = this.elapsed;

    // Position directional shadow light tracking player with subtle texel snapping to avoid shadow shimmer
    const snap = 0.5;
    const snapX = Math.round(pPos.x / snap) * snap;
    const snapZ = Math.round(pPos.z / snap) * snap;

    if (sy >= 0) {
      this.lightOffset.set(sx, Math.max(0.28, sy), sz);
    } else {
      this.lightOffset.set(-sx, Math.max(0.32, -sy), -sz);
    }
    this.lightOffset.normalize().multiplyScalar(62);

    this.sunLight.position.set(
      snapX + this.lightOffset.x,
      pPos.y + this.lightOffset.y,
      snapZ + this.lightOffset.z,
    );
    this.sunLight.target.position.set(snapX, pPos.y, snapZ);
    this.sunLight.color.copy(this.sunCol);
    this.sunLight.intensity = lerp(a.s, b.s, t);

    // Rim light on opposite azimuth for clean character edge separation
    this.rimLight.position.set(
      pPos.x - this.lightOffset.x * 0.7,
      pPos.y + 24,
      pPos.z - this.lightOffset.z * 0.7,
    );
    this.rimLight.target.position.copy(pPos);
    this.rimLight.color.copy(this.midColor).lerp(this.tempColor.setHex(0xffffff), 0.35);
    this.rimLight.intensity = lerp(a.rim, b.rim, t);

    this.hemiLight.color.copy(this.midColor).lerp(this.tempColor.setHex(0xffffff), 0.25);
    this.hemiLight.groundColor.copy(this.hemiGround);
    this.hemiLight.intensity = lerp(a.he, b.he, t);

    // Warm glowing windows & village lanterns brighten smoothly at dusk/night
    for (const m of this.nightGlowMats) {
      m.emissiveIntensity = lerp(0.45, 1.85, nightFactor);
    }
    for (let i = 0; i < this.lanternLights.length; i++) {
      const l = this.lanternLights[i];
      l.visible = i < this.maxPointLights;
      l.intensity = lerp(0.65, 2.5, nightFactor);
    }
  }
}

// =========================================================================
// FANTASY WORLD (6 REALMS, DETAILED MEDIEVAL ARCHITECTURE, FLORA & DRESSING)
// =========================================================================
export class FantasyWorld {
  readonly group = new THREE.Group();
  readonly colliders: Collider[] = [];
  readonly interactables: WorldInteractable[] = [];
  readonly questPickups: QuestPickup[] = [];
  readonly nightGlowMats: THREE.MeshStandardMaterial[] = [];
  readonly lanternLights: THREE.PointLight[] = [];
  readonly npcManager: NPCManager;
  readonly waystones: Partial<Record<ZoneId, WaystoneVisual>> = {};

  private textures: ProceduralTextureBank;
  private zoneGroups: Record<ZoneId, THREE.Group>;
  private culledLights: Array<{
    light: THREE.PointLight;
    worldPos: THREE.Vector3;
    baseIntensity: number;
    maxDist: number;
  }> = [];
  private propCullScale = 1.0;
  private maxPointLights = 8;
  private mobileLiteMode = false;
  private sealPedestals: Record<
    string,
    {
      crystal: THREE.Mesh;
      crystalMat: THREE.MeshStandardMaterial;
      ringMat: THREE.MeshBasicMaterial;
      sealColor: number;
      baseY: number;
      lit: boolean;
    }
  > = {};
  private fairyFireflies: THREE.Points | null = null;
  private fairyFireflyBase: Float32Array = new Float32Array(0);
  private giantClouds: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; speed: number; phase: number }> = [];
  private fairyWaterUniforms: ReturnType<typeof createWaterMaterial>['uniforms'] | null = null;

  private flameParts: THREE.Mesh[] = [];
  private plazaRuneMat!: THREE.MeshStandardMaterial;
  private shrineCrystal: THREE.Group | null = null;
  private campfireLight: THREE.PointLight | null = null;
  private waterUniforms: ReturnType<typeof createWaterMaterial>['uniforms'] | null = null;
  private lavaUniforms: ReturnType<typeof createLavaMaterial>['uniforms'] | null = null;
  private windUniform = { value: 0 };
  private ambientMotes!: THREE.Points;
  private ambientMoteBase: Float32Array = new Float32Array(0);
  private ambientMoteMat!: THREE.PointsMaterial;
  private animTime = 0;

  constructor(textures: ProceduralTextureBank) {
    this.textures = textures;
    this.zoneGroups = {
      village: new THREE.Group(),
      elf: new THREE.Group(),
      fairy: new THREE.Group(),
      dwarf: new THREE.Group(),
      giant: new THREE.Group(),
      demon: new THREE.Group(),
      demihuman: new THREE.Group(),
      dragon: new THREE.Group(),
    };
    for (const g of Object.values(this.zoneGroups)) {
      this.group.add(g);
    }

    this.buildTerrain();
    this.buildVillage();
    this.buildZones();
    this.buildBorderLandmarks();
    this.buildEnvironmentDressing();
    this.buildAmbientMotes();
    this.buildPickups();
    this.buildWaystones();
    this.npcManager = new NPCManager(this.group, (x, z, r) => this.addCol(x, z, r), textures);
  }

  private buildWaystones(): void {
    const defaultSet = new Set<ZoneId>(DEFAULT_UNLOCKED_WAYSTONES);
    for (const def of WAYSTONE_LIST) {
      const y = getTerrainHeight(def.x, def.z);
      const unlocked = defaultSet.has(def.zoneId);
      const vis = buildWaystoneVisual(def, y, unlocked);
      this.zoneGroups[def.zoneId].add(vis.group);
      this.waystones[def.zoneId] = vis;
      this.addCol(def.x, def.z, 1.45);
      this.interactables.push({
        id: `waystone_${def.zoneId}`,
        label: unlocked ? `Fast-Travel · ${def.name}` : `Attune ${def.name}`,
        pos: new THREE.Vector3(def.x, y, def.z),
        radius: 4.3,
        action: 'waystone',
        zoneId: def.zoneId,
      });
    }
  }

  syncWaystones(unlockedZones: Iterable<ZoneId>, flashZone?: ZoneId): void {
    const set = new Set<ZoneId>(unlockedZones);
    for (const def of WAYSTONE_LIST) {
      const vis = this.waystones[def.zoneId];
      const unlocked = set.has(def.zoneId);
      if (vis) {
        vis.setUnlocked(unlocked, flashZone === def.zoneId);
      }
      const inter = this.interactables.find((x) => x.id === `waystone_${def.zoneId}`);
      if (inter) {
        inter.label = unlocked ? `Fast-Travel · ${def.name}` : `Attune ${def.name}`;
      }
    }
  }

  private addCol(x: number, z: number, r: number): void {
    this.colliders.push({ type: 'circle', x, z, r });
  }

  private registerCulledLight(
    parent: THREE.Object3D,
    color: number,
    intensity: number,
    distance: number,
    localX: number,
    localY: number,
    localZ: number,
    worldPos: THREE.Vector3,
    maxDist = 62,
  ): THREE.PointLight {
    const pt = new THREE.PointLight(color, intensity, distance);
    pt.position.set(localX, localY, localZ);
    parent.add(pt);
    this.culledLights.push({ light: pt, worldPos, baseIntensity: intensity, maxDist });
    return pt;
  }

  private buildTerrain(): void {
    const geo = new THREE.PlaneGeometry(560, 560, 176, 176);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const c = new THREE.Color();

    // Connected wing roads & arena spurs
    const roadSegments: Array<[number, number, number, number, number]> = [
      // Village -> Dragon Peak (North)
      [0, -4, 0, -112, 3.1],
      // Wing 1: Village -> Elf Forest -> Vine Archway -> Fairy Glade
      [-4, -2, -92, -4, 3.0],
      [-92, -4, -140, -10, 3.0],
      [-140, -10, -188, -16, 2.9],
      [-92, -4, -106, -34, 2.2],
      [-188, -16, -208, -22, 2.2],
      // Wing 2: Village -> Dwarf Mountains -> Stone Bridge -> Giant Peaks
      [4, -2, 92, -4, 3.0],
      [92, -4, 118, 8, 3.0],
      [118, 8, 162, 40, 3.4],
      [162, 40, 184, 54, 3.1],
      [92, -4, 108, -36, 2.2],
      [184, 54, 206, 74, 2.4],
      // Wing 3: Village -> Demon Wastes -> Obsidian Gate -> Demi-Human Steppes
      [3, 4, 66, 86, 3.1],
      [66, 86, 0, 108, 3.2],
      [0, 108, -68, 122, 3.1],
      [66, 86, 86, 114, 2.3],
      [-68, 122, -92, 146, 2.4],
    ];

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const d = Math.hypot(x, z);
      const n =
        Math.sin(x * 0.21) * Math.cos(z * 0.19) * 0.032 +
        Math.sin((x + z) * 0.07) * 0.02;
      const zn = getZoneAt(x, z);

      let onRoad = false;
      for (let rIdx = 0; rIdx < roadSegments.length; rIdx++) {
        const [ax, az, bx, bz, halfW] = roadSegments[rIdx];
        if (pointSegmentDistance(x, z, ax, az, bx, bz) < halfW) {
          onRoad = true;
          break;
        }
      }

      if (Math.hypot(x + 22, z - 14) < 9.4) {
        // Elderbrook pond bank
        c.setRGB(0.58 + n, 0.53 + n, 0.37 + n);
      } else if (Math.hypot(x + 182, z + 28) < 11.4) {
        // Fairy Glade shimmering crystal pond bank
        c.setRGB(0.32 + n, 0.64 + n, 0.68 + n);
      } else if (d < 9.2) {
        // Elderbrook central stone courtyard
        c.setRGB(0.56 + n, 0.54 + n, 0.5 + n);
      } else if (onRoad) {
        if (zn.id === 'dwarf' || zn.id === 'giant' || zn.id === 'dragon') {
          // Carved pale mountain cobble road
          c.setRGB(0.58 + n, 0.58 + n, 0.61 + n);
        } else if (zn.id === 'demon') {
          // Scorched basalt cinder road
          c.setRGB(0.32 + n, 0.24 + n, 0.25 + n);
        } else if (zn.id === 'fairy') {
          // Soft luminous moon-moss path
          c.setRGB(0.45 + n, 0.55 + n, 0.52 + n);
        } else {
          // Packed warm dirt & cobble road
          c.setRGB(0.55 + n, 0.44 + n, 0.31 + n);
        }
      } else if (zn.id === 'village') {
        c.setRGB(0.24 + n, 0.51 + n, 0.2 + n);
      } else if (zn.id === 'elf') {
        c.setRGB(0.14 + n, 0.43 + n, 0.29 + n);
      } else if (zn.id === 'fairy') {
        // Twilight emerald-violet bioluminescent glade floor
        const shimmer = Math.sin(x * 0.08) * Math.cos(z * 0.08) * 0.04;
        c.setRGB(0.14 + n + shimmer, 0.41 + n, 0.39 + n - shimmer * 0.5);
      } else if (zn.id === 'dwarf') {
        const snow = smoothstep(8.2, 11.4, y);
        c.setRGB(
          lerp(0.44 + n, 0.85, snow),
          lerp(0.45 + n, 0.89, snow),
          lerp(0.5 + n, 0.94, snow),
        );
      } else if (zn.id === 'giant') {
        // High-altitude snowy peaks with slate blue-grey granite ridges
        const snow = smoothstep(7.2, 10.6, y);
        c.setRGB(
          lerp(0.44 + n, 0.88 + n * 0.4, snow),
          lerp(0.49 + n, 0.92 + n * 0.4, snow),
          lerp(0.57 + n, 0.97 + n * 0.3, snow),
        );
      } else if (zn.id === 'demon') {
        const nearLava = smoothstep(14, 8, Math.hypot(x - 76, z - 94));
        c.setRGB(
          lerp(0.2 + n, 0.88, nearLava),
          lerp(0.16 + n, 0.26, nearLava),
          lerp(0.19 + n, 0.14, nearLava),
        );
      } else if (zn.id === 'demihuman') {
        // Warm golden-ochre highland savannah
        const ochrePatch = smoothstep(-0.3, 0.45, Math.sin(x * 0.055) * Math.cos(z * 0.05));
        c.setRGB(
          lerp(0.66 + n, 0.76 + n, ochrePatch),
          lerp(0.54 + n, 0.52 + n, ochrePatch),
          lerp(0.26 + n, 0.23 + n, ochrePatch),
        );
      } else {
        const arena = Math.hypot(x, z + 118) < 16.5;
        const snow = smoothstep(9.5, 13.0, y);
        c.setRGB(
          arena ? 0.3 : lerp(0.38, 0.78, snow),
          arena ? 0.26 : lerp(0.4, 0.82, snow),
          arena ? 0.33 : lerp(0.46, 0.89, snow),
        );
      }

      // Convert intuitive sRGB biome tones into physically accurate linear vertex colors
      c.setRGB(clamp(c.r, 0, 1), clamp(c.g, 0, 1), clamp(c.b, 0, 1)).convertSRGBToLinear();
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.textures.terrainDetail.map,
      bumpMap: this.textures.terrainDetail.bumpMap,
      bumpScale: 0.14,
      roughnessMap: this.textures.terrainDetail.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
    });
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    this.group.add(m);
  }

  /**
   * Builds a composite medieval cottage with stone masonry plinth, timber framing,
   * gabled overhanging shingled roof, recessed wooden door, mullioned warm windows & stone chimney.
   */
  private buildMedievalCottage(
    x: number,
    z: number,
    rotY: number,
    cw: number,
    cd: number,
    ch: number,
    roofColorHex: number,
    mats: {
      stone: THREE.MeshStandardMaterial;
      plaster: THREE.MeshStandardMaterial;
      timber: THREE.MeshStandardMaterial;
    },
  ): void {
    const g = new THREE.Group();
    g.position.set(x, getTerrainHeight(x, z), z);
    g.rotation.y = rotY;

    const winGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd98a,
      emissive: 0xff9e38,
      emissiveIntensity: 0.5,
      roughness: 0.22,
      metalness: 0.15,
    });
    this.nightGlowMats.push(winGlowMat);

    // 1. Stone Masonry Foundation Plinth
    const baseH = 0.56;
    const base = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.36, baseH, cd + 0.36), mats.stone);
    base.position.y = baseH * 0.5;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    // 2. Wattle-and-daub Plaster Wall Body
    const wallY = baseH + ch * 0.5;
    const body = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, cd), mats.plaster);
    body.position.y = wallY;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // 3. Exposed Timber Corner Posts & Horizontal Eave Beams
    const postGeo = new THREE.BoxGeometry(0.22, ch + 0.06, 0.22);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, mats.timber);
        post.position.set(sx * (cw * 0.5 - 0.04), wallY, sz * (cd * 0.5 - 0.04));
        post.castShadow = true;
        g.add(post);
      }
    }
    const frontBeam = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.16, 0.2, 0.2), mats.timber);
    frontBeam.position.set(0, baseH + ch - 0.1, cd * 0.5 + 0.02);
    const backBeam = frontBeam.clone();
    backBeam.position.z = -cd * 0.5 - 0.02;
    const midBeam = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.12, 0.16, 0.16), mats.timber);
    midBeam.position.set(0, baseH + ch * 0.52, cd * 0.5 + 0.01);
    g.add(frontBeam, backBeam, midBeam);

    // 4. Pitched Gable Shingled Roof with Overhanging Eaves
    const roofH = Math.max(2.0, cd * 0.52);
    const halfSpan = cd * 0.5 + 0.65;
    const roofLen = cw + 1.1;
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-halfSpan, 0);
    gableShape.lineTo(0, roofH);
    gableShape.lineTo(halfSpan, 0);
    gableShape.closePath();

    const roofGeo = new THREE.ExtrudeGeometry(gableShape, {
      depth: roofLen,
      bevelEnabled: false,
    });
    roofGeo.translate(0, 0, -roofLen * 0.5);
    roofGeo.rotateY(Math.PI / 2);

    const roofMat = new THREE.MeshStandardMaterial({
      color: roofColorHex,
      map: this.textures.roofShingles.map,
      bumpMap: this.textures.roofShingles.bumpMap,
      bumpScale: 0.12,
      roughnessMap: this.textures.roofShingles.roughnessMap,
      roughness: 0.8,
    });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = baseH + ch - 0.12;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    // Ridge beam & gable plaster end-caps
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(roofLen + 0.18, 0.22, 0.24), mats.timber);
    ridge.position.y = baseH + ch + roofH - 0.1;
    ridge.castShadow = true;
    g.add(ridge);

    // 5. Recessed Door with Jamb Frame, Porch Awning & Stone Step
    const doorX = -cw * 0.2;
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.32, 2.08, 0.2), mats.timber);
    doorFrame.position.set(doorX, baseH + 1.04, cd * 0.5 + 0.04);
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.04, 1.9, 0.22), mats.timber);
    doorPanel.position.set(doorX, baseH + 0.96, cd * 0.5 + 0.06);
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 0.65), mats.stone);
    step.position.set(doorX, 0.14, cd * 0.5 + 0.34);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.12, 0.72), roofMat);
    awning.position.set(doorX, baseH + 2.15, cd * 0.5 + 0.34);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    g.add(doorFrame, doorPanel, step, awning);

    // 6. Mullioned Emissive Windows (front & side) with Timber Frames
    const addWindow = (wx: number, wy: number, wz: number, ry = 0) => {
      const wg = new THREE.Group();
      wg.position.set(wx, wy, wz);
      wg.rotation.y = ry;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.08, 1.02, 0.14), mats.timber);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.8, 0.16), winGlowMat);
      const barH = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.07, 0.18), mats.timber);
      const barV = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.82, 0.18), mats.timber);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.1, 0.24), mats.stone);
      sill.position.y = -0.52;
      wg.add(frame, pane, barH, barV, sill);
      g.add(wg);
    };
    addWindow(cw * 0.24, baseH + ch * 0.56, cd * 0.5 + 0.04, 0);
    if (cw >= 7.5) {
      addWindow(0, baseH + ch * 0.56, cd * 0.5 + 0.04, 0);
    }
    addWindow(cw * 0.5 + 0.04, baseH + ch * 0.56, 0, Math.PI / 2);

    // 7. Tapered Stone Masonry Chimney
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.82, 2.35, 0.82), mats.stone);
    chimney.position.set(cw * 0.28, baseH + ch + roofH * 0.55, -cd * 0.2);
    chimney.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.18, 0.98), mats.stone);
    cap.position.set(cw * 0.28, baseH + ch + roofH * 0.55 + 1.22, -cd * 0.2);
    g.add(chimney, cap);

    this.group.add(g);
    this.addCol(x, z, Math.max(cw, cd) * 0.56);
  }

  private buildLanternPost(x: number, z: number, withPointLight: boolean): void {
    const g = new THREE.Group();
    g.position.set(x, getTerrainHeight(x, z), z);

    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x262a33,
      metalness: 0.82,
      roughness: 0.34,
    });
    const lanternGlow = new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: 0xffa438,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });
    this.nightGlowMats.push(lanternGlow);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.4, 8), ironMat);
    base.position.y = 0.2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.09, 3.2, 8), ironMat);
    pole.position.y = 1.8;
    pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.08, 0.08), ironMat);
    arm.position.set(0.32, 3.32, 0);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.22, 6), ironMat);
    cap.position.set(0.62, 3.16, 0);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.34, 6), lanternGlow);
    glass.position.set(0.62, 2.9, 0);

    g.add(base, pole, arm, cap, glass);
    if (withPointLight) {
      const pt = new THREE.PointLight(0xffaa4d, 1.1, 14);
      pt.position.set(0.62, 2.85, 0);
      g.add(pt);
      this.lanternLights.push(pt);
    }
    this.group.add(g);
    this.addCol(x, z, 0.28);
  }

  private buildVillage(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xd0d4dc,
      map: this.textures.stoneMasonry.map,
      bumpMap: this.textures.stoneMasonry.bumpMap,
      bumpScale: 0.14,
      roughnessMap: this.textures.stoneMasonry.roughnessMap,
      roughness: 0.88,
    });
    const plasterMat = new THREE.MeshStandardMaterial({
      color: 0xf4ead6,
      map: this.textures.plasterWall.map,
      bumpMap: this.textures.plasterWall.bumpMap,
      bumpScale: 0.06,
      roughnessMap: this.textures.plasterWall.roughnessMap,
      roughness: 0.9,
    });
    const timberMat = new THREE.MeshStandardMaterial({
      color: 0x7a563c,
      map: this.textures.timberWood.map,
      bumpMap: this.textures.timberWood.bumpMap,
      bumpScale: 0.09,
      roughnessMap: this.textures.timberWood.roughnessMap,
      roughness: 0.78,
    });
    const cobbleMat = new THREE.MeshStandardMaterial({
      color: 0xd8dce4,
      map: this.textures.cobblestone.map,
      bumpMap: this.textures.cobblestone.bumpMap,
      bumpScale: 0.15,
      roughnessMap: this.textures.cobblestone.roughnessMap,
      roughness: 0.86,
    });

    // Animated Pond Water Shader
    const water = createWaterMaterial();
    this.waterUniforms = water.uniforms;
    const pond = new THREE.Mesh(new THREE.CircleGeometry(8.2, 32), water.material);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(-22, -0.32, 14);
    this.group.add(pond);

    // Cobblestone Summoning Dais with carved stone rim & glowing rune ring
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(4.35, 4.9, 0.28, 24), cobbleMat);
    dais.position.y = 0.14;
    dais.receiveShadow = true;
    const daisRim = new THREE.Mesh(
      new THREE.TorusGeometry(4.35, 0.12, 8, 28),
      stoneMat,
    );
    daisRim.rotation.x = Math.PI / 2;
    daisRim.position.y = 0.26;
    this.plazaRuneMat = new THREE.MeshStandardMaterial({
      color: 0x70e4ff,
      emissive: 0x38b9ff,
      emissiveIntensity: 1.15,
      roughness: 0.2,
    });
    const rr = new THREE.Mesh(new THREE.RingGeometry(2.62, 2.98, 32), this.plazaRuneMat);
    rr.rotation.x = -Math.PI / 2;
    rr.position.y = 0.3;
    const rrInner = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.72, 6), this.plazaRuneMat);
    rrInner.rotation.x = -Math.PI / 2;
    rrInner.position.y = 0.305;
    this.group.add(dais, daisRim, rr, rrInner);

    // Grand Carved Waystone Arch north of plaza (Spawn Vista Landmark)
    const archGroup = new THREE.Group();
    archGroup.position.set(0, getTerrainHeight(0, -13), -13);
    const makePillar = (px: number) => {
      const pg = new THREE.Group();
      pg.position.x = px;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.65, 1.3), stoneMat);
      plinth.position.y = 0.32;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.94, 4.8, 0.94), stoneMat);
      shaft.position.y = 3.0;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.42, 1.26), stoneMat);
      cap.position.y = 5.45;
      cap.castShadow = true;
      pg.add(plinth, shaft, cap);
      return pg;
    };
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.92, 1.18), stoneMat);
    lintel.position.set(0, 5.95, 0);
    lintel.castShadow = true;
    const keystone = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.18, 1.32), stoneMat);
    keystone.position.set(0, 6.02, 0);
    const crest = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.56, 0),
      new THREE.MeshStandardMaterial({
        color: 0xffe49e,
        emissive: 0xe6ad3e,
        emissiveIntensity: 1.2,
        metalness: 0.45,
        roughness: 0.2,
      }),
    );
    crest.position.set(0, 7.05, 0);
    archGroup.add(makePillar(-3.5), makePillar(3.5), lintel, keystone, crest);
    this.group.add(archGroup);
    this.addCol(-3.5, -13, 0.8);
    this.addCol(3.5, -13, 0.8);

    // 6 Detailed Medieval Cottages & Elderbrook Guild Hall
    const cottages: Array<[number, number, number, number, number, number, number]> = [
      [0, -23.5, 0, 9.4, 6.4, 4.1, 0x873c32],
      [-16.2, -13.8, 0.65, 5.6, 4.6, 3.1, 0xb85239],
      [16.5, -12.8, -0.7, 5.9, 4.7, 3.2, 0x45627d],
      [17.8, 9.8, -2.1, 5.4, 4.5, 3.0, 0x9e5e32],
      [11.8, 18.4, -2.65, 5.7, 4.6, 3.1, 0x4b6e52],
      [-12.8, 18.8, 2.55, 5.5, 4.5, 3.1, 0xa84840],
    ];
    for (const [x, z, r, cw, cd, ch, rc] of cottages) {
      this.buildMedievalCottage(x, z, r, cw, cd, ch, rc, {
        stone: stoneMat,
        plaster: plasterMat,
        timber: timberMat,
      });
    }

    // Wrought-iron village lantern posts framing plaza & road (2 with real PointLights)
    this.buildLanternPost(-5.8, -8.2, true);
    this.buildLanternPost(5.8, -8.2, true);
    this.buildLanternPost(-6.5, 6.5, false);
    this.buildLanternPost(7.8, -16.8, false);

    // Crossroads Signpost pointing to realms
    const signGroup = new THREE.Group();
    signGroup.position.set(4.8, getTerrainHeight(4.8, -2.8), -2.8);
    const sPost = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.6, 7), timberMat);
    sPost.position.y = 1.3;
    sPost.castShadow = true;
    const armN = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 1.15), timberMat);
    armN.position.set(0, 2.2, -0.35);
    const armE = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.24, 0.12), timberMat);
    armE.position.set(0.35, 1.88, 0);
    const armW = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.24, 0.12), timberMat);
    armW.position.set(-0.35, 1.56, 0);
    signGroup.add(sPost, armN, armE, armW);
    this.group.add(signGroup);
    this.addCol(4.8, -2.8, 0.35);

    this.makeFire(8.6, 3.5, 1.0);
    this.interactables.push({
      id: 'campfire_rest',
      label: 'Rest & Save at Campfire (Full Heal)',
      pos: new THREE.Vector3(8.6, 0, 3.5),
      radius: 2.8,
      action: 'heal',
    });

    // Class Shrine Pedestal beside the Summoning Dais so players can switch starter classes anytime
    this.buildClassShrine(-4.7, 0.2, stoneMat, cobbleMat);

    // Mercenary Guild Board opposite the Class Shrine for recruiting AI Party Companions
    const guildRoofMat = new THREE.MeshStandardMaterial({
      color: 0x3b6e56,
      roughness: 0.76,
    });
    this.buildMercenaryGuildBoard(5.4, 0.2, timberMat, guildRoofMat, cobbleMat);
  }

  private buildMercenaryGuildBoard(
    x: number,
    z: number,
    woodMat: THREE.MeshStandardMaterial,
    roofMat: THREE.MeshStandardMaterial,
    cobbleMat: THREE.MeshStandardMaterial,
  ): void {
    const y = getTerrainHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = -0.32;

    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 1.05), cobbleMat);
    base.position.y = 0.08;
    base.receiveShadow = true;
    base.castShadow = true;

    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.55, 0.18), woodMat);
    postL.position.set(-1.05, 1.35, 0);
    postL.castShadow = true;
    const postR = postL.clone();
    postR.position.x = 1.05;

    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 1.35, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x5c3d24, roughness: 0.88 }),
    );
    board.position.set(0, 1.58, 0);
    board.castShadow = true;
    board.receiveShadow = true;

    // Pinned parchment mercenary contracts
    const paperColors = [0xf6e8c8, 0xead8b1, 0xf2dfbe, 0xe8f1d4];
    const posterOffsets: Array<[number, number, number]> = [
      [-0.62, 1.78, -0.05],
      [0.02, 1.82, 0.04],
      [0.62, 1.74, -0.03],
      [-0.32, 1.28, 0.06],
      [0.36, 1.26, -0.04],
    ];
    posterOffsets.forEach(([px, py, rot], idx) => {
      const poster = new THREE.Mesh(
        new THREE.PlaneGeometry(0.46, 0.56),
        new THREE.MeshStandardMaterial({
          color: paperColors[idx % paperColors.length],
          roughness: 0.92,
          side: THREE.DoubleSide,
        }),
      );
      poster.position.set(px, py, 0.072);
      poster.rotation.z = rot;
      g.add(poster);
      const backPoster = poster.clone();
      backPoster.position.z = -0.072;
      g.add(backPoster);
    });

    // Small pitched shelter roof over noticeboard
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.1, 0.72), roofMat);
    roofL.position.set(0, 2.56, 0.25);
    roofL.rotation.x = 0.42;
    roofL.castShadow = true;
    const roofR = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.1, 0.72), roofMat);
    roofR.position.set(0, 2.56, -0.25);
    roofR.rotation.x = -0.42;
    roofR.castShadow = true;

    // Warm emerald-gold guild lantern hanging on side post
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xb7ffcf,
      emissive: 0x52e098,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), lanternMat);
    lantern.position.set(-1.05, 2.28, 0.28);

    const groundRing = new THREE.Mesh(
      new THREE.RingGeometry(1.42, 1.62, 24),
      new THREE.MeshBasicMaterial({
        color: 0x5ae6a2,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = 0.05;

    g.add(base, postL, postR, board, roofL, roofR, lantern, groundRing);
    this.group.add(g);
    this.addCol(x, z, 1.05);
    this.interactables.push({
      id: 'guild_board',
      label: 'Mercenary Guild Board — Recruit AI Companions',
      pos: new THREE.Vector3(x, y, z),
      radius: 3.4,
      action: 'guild_board',
    });
  }

  private buildClassShrine(
    x: number,
    z: number,
    stoneMat: THREE.MeshStandardMaterial,
    cobbleMat: THREE.MeshStandardMaterial,
  ): void {
    const y = getTerrainHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe6bc60,
      metalness: 0.85,
      roughness: 0.25,
    });
    const baseStep = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.38, 0.24, 8), cobbleMat);
    baseStep.position.y = 0.12;
    baseStep.receiveShadow = true;
    baseStep.castShadow = true;

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 1.25, 8), stoneMat);
    plinth.position.y = 0.86;
    plinth.castShadow = true;
    plinth.receiveShadow = true;

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.66, 0.2, 8), stoneMat);
    cap.position.y = 1.56;
    cap.castShadow = true;

    const goldTrim = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.045, 8, 20), goldMat);
    goldTrim.rotation.x = Math.PI / 2;
    goldTrim.position.y = 1.66;

    const crystalGroup = new THREE.Group();
    crystalGroup.position.y = 2.38;
    const coreCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.38, 0),
      new THREE.MeshStandardMaterial({
        color: 0xffe49e,
        emissive: 0xf0b842,
        emissiveIntensity: 1.45,
        metalness: 0.35,
        roughness: 0.18,
      }),
    );
    const orbitRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.032, 8, 24),
      new THREE.MeshStandardMaterial({
        color: 0x76e0ff,
        emissive: 0x38b9ff,
        emissiveIntensity: 1.35,
        roughness: 0.2,
      }),
    );
    orbitRing.rotation.x = Math.PI * 0.32;
    crystalGroup.add(coreCrystal, orbitRing);
    this.shrineCrystal = crystalGroup;

    const groundRune = new THREE.Mesh(
      new THREE.RingGeometry(1.38, 1.58, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf6cf74,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    groundRune.rotation.x = -Math.PI / 2;
    groundRune.position.y = 0.05;

    g.add(baseStep, plinth, cap, goldTrim, crystalGroup, groundRune);
    this.group.add(g);
    this.addCol(x, z, 0.92);
    this.interactables.push({
      id: 'class_shrine',
      label: 'Class Shrine — Switch Hero Class',
      pos: new THREE.Vector3(x, y, z),
      radius: 3.2,
      action: 'class_shrine',
    });
  }

  private makeFire(x: number, z: number, s: number, parent: THREE.Object3D = this.group): void {
    const g = new THREE.Group();
    const y = getTerrainHeight(x, z);
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x6f737c,
      map: this.textures.stoneMasonry.map,
      bumpMap: this.textures.stoneMasonry.bumpMap,
      bumpScale: 0.1,
      roughness: 0.92,
    });
    const logMat = new THREE.MeshStandardMaterial({
      color: 0x4d311d,
      map: this.textures.treeBark.map,
      roughness: 0.9,
    });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), stoneMat);
      st.position.set(Math.cos(a) * 0.76, 0.14, Math.sin(a) * 0.76);
      g.add(st);
    }
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.0, 6), logMat);
      log.position.y = 0.14;
      log.rotation.z = Math.PI / 2 - 0.22;
      log.rotation.y = (i / 3) * Math.PI;
      g.add(log);
    }
    const f1 = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 1.18, 7),
      new THREE.MeshBasicMaterial({ color: 0xff6b1a }),
    );
    f1.position.y = 0.62;
    const f2 = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.78, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe478 }),
    );
    f2.position.y = 0.48;
    g.add(f1, f2);
    this.flameParts.push(f1, f2);
    if (s <= 1.1) {
      this.campfireLight = new THREE.PointLight(0xff8c36, 3.0, 17);
      this.campfireLight.position.y = 1.25;
      g.add(this.campfireLight);
    } else {
      this.registerCulledLight(
        g,
        0xff8c36,
        3.2,
        26,
        0,
        1.5,
        0,
        new THREE.Vector3(x, y + 2.5, z),
        68,
      );
    }
    parent.add(g);
    this.addCol(x, z, 0.9 * s);
  }

  /**
   * Builds instanced multi-tiered realistic-stylized trees (bark trunks + 3-tier swaying foliage).
   */
  private buildInstancedForest(
    positions: Array<{ x: number; y: number; z: number; sc: number; rot: number }>,
    opts: {
      trunkColor: number;
      foliageBaseHue: number;
      foliageSat: number;
      foliageLight: number;
      isPine: boolean;
      flatTop?: boolean;
      parent?: THREE.Object3D;
    },
  ): void {
    if (positions.length === 0) return;
    const parent = opts.parent ?? this.group;
    const trunkMat = new THREE.MeshStandardMaterial({
      color: opts.trunkColor,
      map: this.textures.treeBark.map,
      bumpMap: this.textures.treeBark.bumpMap,
      bumpScale: 0.14,
      roughnessMap: this.textures.treeBark.roughnessMap,
      roughness: 0.88,
    });
    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.02,
    });
    applyWindSway(foliageMat, this.windUniform, opts.isPine ? 0.09 : 0.14);

    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.36, 3.8, 7);
    const tierGeo = opts.isPine
      ? new THREE.ConeGeometry(1.65, 2.35, 8)
      : opts.flatTop
        ? new THREE.CylinderGeometry(1.95, 1.3, 0.72, 9)
        : new THREE.IcosahedronGeometry(1.42, 1);

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, positions.length);
    const foliageInst = new THREE.InstancedMesh(tierGeo, foliageMat, positions.length * 3);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;
    foliageInst.castShadow = true;
    foliageInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const rng = createRNG(opts.isPine ? 701 : opts.flatTop ? 907 : 301);

    positions.forEach((tp, idx) => {
      dummy.position.set(tp.x, tp.y + 1.85 * tp.sc, tp.z);
      dummy.rotation.set(0, tp.rot, 0);
      dummy.scale.set(tp.sc, tp.sc, tp.sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);

      for (let tier = 0; tier < 3; tier++) {
        const fIdx = idx * 3 + tier;
        if (opts.isPine) {
          const yOff = (2.5 + tier * 1.35) * tp.sc;
          const scXZ = tp.sc * (1.15 - tier * 0.26);
          const scY = tp.sc * (1.05 - tier * 0.12);
          dummy.position.set(tp.x, tp.y + yOff, tp.z);
          dummy.rotation.set(0, tp.rot + tier * 0.7, 0);
          dummy.scale.set(scXZ, scY, scXZ);
        } else if (opts.flatTop) {
          const ang = tp.rot + tier * 2.1;
          const rad = tier === 2 ? 0.15 : 0.92 * tp.sc;
          const yOff = (tier === 2 ? 4.05 : 3.55 + tier * 0.2) * tp.sc;
          const sc = tp.sc * (tier === 2 ? 1.1 : 0.85);
          dummy.position.set(tp.x + Math.cos(ang) * rad, tp.y + yOff, tp.z + Math.sin(ang) * rad);
          dummy.rotation.set(0, tp.rot + tier, 0);
          dummy.scale.set(sc * 1.22, sc * 0.75, sc * 1.15);
        } else {
          const ang = tp.rot + tier * 2.1;
          const rad = tier === 2 ? 0.12 : 0.62 * tp.sc;
          const yOff = (tier === 2 ? 4.45 : 3.55 + tier * 0.35) * tp.sc;
          const sc = tp.sc * (tier === 2 ? 0.92 : 1.05 - tier * 0.1);
          dummy.position.set(tp.x + Math.cos(ang) * rad, tp.y + yOff, tp.z + Math.sin(ang) * rad);
          dummy.rotation.set(tier * 0.3, tp.rot + tier, 0);
          dummy.scale.set(sc * 1.08, sc * 0.86, sc * 1.04);
        }
        dummy.updateMatrix();
        foliageInst.setMatrixAt(fIdx, dummy.matrix);

        tint.setHSL(
          opts.foliageBaseHue + (rng() - 0.5) * 0.045,
          opts.foliageSat,
          opts.foliageLight + tier * 0.032 + (rng() - 0.5) * 0.04,
        );
        foliageInst.setColorAt(fIdx, tint);
      }
    });

    trunkInst.instanceMatrix.needsUpdate = true;
    foliageInst.instanceMatrix.needsUpdate = true;
    if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    foliageInst.computeBoundingSphere();
    parent.add(trunkInst, foliageInst);
  }

  private buildBossArenaRing(
    parent: THREE.Object3D,
    cx: number,
    cz: number,
    radius: number,
    pillarCount: number,
    stoneMat: THREE.Material,
    accentHex: number,
    pillarHeight = 4.2,
  ): void {
    const cy = getTerrainHeight(cx, cz);
    const ringMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.55, radius, 40), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(cx, cy + 0.09, cz);
    parent.add(ring);

    const glowMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 1.45,
      roughness: 0.25,
    });

    for (let i = 0; i < pillarCount; i++) {
      const a = (i / pillarCount) * Math.PI * 2;
      // Leave generous entry gap facing the road
      if (i === 0) continue;
      const px = cx + Math.cos(a) * (radius + 0.9);
      const pz = cz + Math.sin(a) * (radius + 0.9);
      const py = getTerrainHeight(px, pz);
      const pg = new THREE.Group();
      pg.position.set(px, py, pz);
      pg.rotation.y = -a;
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.62, pillarHeight, 6),
        stoneMat,
      );
      shaft.position.y = pillarHeight * 0.5;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), glowMat);
      gem.position.y = pillarHeight + 0.55;
      pg.add(shaft, gem);
      parent.add(pg);
      this.addCol(px, pz, 0.72);
    }
  }

  private buildZones(): void {
    const rng = createRNG(301);

    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x7c828e,
      map: this.textures.stoneMasonry.map,
      bumpMap: this.textures.stoneMasonry.bumpMap,
      bumpScale: 0.16,
      roughnessMap: this.textures.stoneMasonry.roughnessMap,
      roughness: 0.86,
    });
    const timberMat = new THREE.MeshStandardMaterial({
      color: 0x765238,
      map: this.textures.timberWood.map,
      bumpMap: this.textures.timberWood.bumpMap,
      bumpScale: 0.1,
      roughness: 0.84,
    });

    // =====================================================================
    // 1. ELDERBROOK VILLAGE MEADOW OAKS & PINES (CENTER HUB)
    // =====================================================================
    const villageOaks: Array<{ x: number; y: number; z: number; sc: number; rot: number }> = [];
    const villagePines: Array<{ x: number; y: number; z: number; sc: number; rot: number }> = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + (rng() - 0.5) * 0.14;
      const d = 24 + rng() * 17;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (Math.abs(x) < 6.5 && z < 0) continue;
      if (Math.abs(z + 2) < 5.5) continue;
      if (Math.hypot(x + 22, z - 14) < 11) continue;
      if (Math.hypot(x, z + 23.5) < 9.5) continue;
      if (pointSegmentDistance(x, z, 3, 4, 66, 86) < 6.5) continue;
      const sc = 0.85 + rng() * 0.55;
      const entry = { x, y: getTerrainHeight(x, z), z, sc, rot: rng() * Math.PI * 2 };
      if (i % 3 === 0) villagePines.push(entry);
      else villageOaks.push(entry);
      this.addCol(x, z, 0.45 * sc);
    }
    this.buildInstancedForest(villageOaks, {
      trunkColor: 0x73523a,
      foliageBaseHue: 0.3,
      foliageSat: 0.48,
      foliageLight: 0.31,
      isPine: false,
      parent: this.zoneGroups.village,
    });
    this.buildInstancedForest(villagePines, {
      trunkColor: 0x624432,
      foliageBaseHue: 0.37,
      foliageSat: 0.46,
      foliageLight: 0.24,
      isPine: true,
      parent: this.zoneGroups.village,
    });

    // =====================================================================
    // 2. WING 1A — ELF FOREST (SILVERLEAF WOODS + THAELOR BOSS ARENA)
    // =====================================================================
    const elfTrees: Array<{ x: number; y: number; z: number; sc: number; rot: number }> = [];
    for (let i = 0; i < 52; i++) {
      const a = rng() * Math.PI * 2;
      const d = 11 + rng() * 40;
      const x = -92 + Math.cos(a) * d;
      const z = -4 + Math.sin(a) * d;
      if (pointSegmentDistance(x, z, -4, -2, -140, -10) < 6.5) continue;
      if (Math.hypot(x + 106, z + 34) < 16) continue;
      const sc = 1.05 + rng() * 0.8;
      elfTrees.push({ x, y: getTerrainHeight(x, z), z, sc, rot: rng() * Math.PI * 2 });
      this.addCol(x, z, 0.48 * sc);
    }
    this.buildInstancedForest(elfTrees, {
      trunkColor: 0xe3e8e4,
      foliageBaseHue: 0.44,
      foliageSat: 0.56,
      foliageLight: 0.34,
      isPine: false,
      parent: this.zoneGroups.elf,
    });
    const mossyStoneMat = new THREE.MeshStandardMaterial({
      color: 0x5d7a69,
      map: this.textures.stoneMasonry.map,
      bumpMap: this.textures.stoneMasonry.bumpMap,
      bumpScale: 0.14,
      roughness: 0.88,
    });
    this.buildBossArenaRing(this.zoneGroups.elf, -106, -34, 12.2, 8, mossyStoneMat, 0x45e39e, 3.8);

    // =====================================================================
    // 3. WING 1B — FAIRY GLADE (NEW: MUSHROOMS, CRYSTAL POND, COTTAGES, LUMERIA)
    // =====================================================================
    this.buildFairyGlade(rng);

    // =====================================================================
    // 4. WING 2A — DWARF MOUNTAINS (IRONFORGE HALL, CRAGS & KHAZ-9 ARENA)
    // =====================================================================
    const em = new THREE.MeshStandardMaterial({
      color: 0xff7029,
      emissive: 0xff4500,
      emissiveIntensity: 1.9,
      roughness: 0.3,
    });
    const hallY = getTerrainHeight(92, -4);
    const hallGroup = new THREE.Group();
    hallGroup.position.set(99.5, hallY, -4);
    const hallBody = new THREE.Mesh(new THREE.BoxGeometry(11.4, 7.6, 8.2), stoneMat);
    hallBody.position.y = 3.8;
    hallBody.castShadow = true;
    hallBody.receiveShadow = true;
    const hallRoof = new THREE.Mesh(new THREE.BoxGeometry(12.2, 1.1, 9.0), stoneMat);
    hallRoof.position.y = 7.9;
    const buttressL = new THREE.Mesh(new THREE.BoxGeometry(2.0, 7.4, 1.8), stoneMat);
    buttressL.position.set(-5.8, 3.7, 3.3);
    const buttressR = buttressL.clone();
    buttressR.position.z = -3.3;
    const forgeGate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 3.4, 2.8), em);
    forgeGate.position.set(-5.7, 1.8, 0);
    hallGroup.add(hallBody, hallRoof, buttressL, buttressR, forgeGate);
    this.registerCulledLight(
      hallGroup,
      0xff6b24,
      3.2,
      22,
      -6.8,
      2.5,
      0,
      new THREE.Vector3(92.7, hallY + 2.5, -4),
      64,
    );
    this.zoneGroups.dwarf.add(hallGroup);
    this.addCol(99.5, -4, 5.4);

    for (let i = 0; i < 24; i++) {
      const a = rng() * Math.PI * 2;
      const d = 14 + rng() * 34;
      const x = 92 + Math.cos(a) * d;
      const z = -4 + Math.sin(a) * d;
      const h = 4 + rng() * 6;
      if (pointSegmentDistance(x, z, 4, -2, 92, -4) < 6.5) continue;
      if (pointSegmentDistance(x, z, 92, -4, 162, 40) < 9.5) continue;
      if (Math.hypot(x - 108, z + 36) < 16) continue;
      const cr = new THREE.Mesh(new THREE.ConeGeometry(2.3, h, 6), stoneMat);
      cr.position.set(x, getTerrainHeight(x, z) + h * 0.4, z);
      cr.castShadow = true;
      this.zoneGroups.dwarf.add(cr);
      this.addCol(x, z, 1.6);
    }
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0x7c6244,
      metalness: 0.72,
      roughness: 0.36,
    });
    this.buildBossArenaRing(this.zoneGroups.dwarf, 108, -36, 12.6, 8, brassMat, 0xffb347, 4.4);
    const foundryFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(12.2, 12.8, 0.25, 24),
      stoneMat,
    );
    foundryFloor.position.set(108, getTerrainHeight(108, -36) + 0.04, -36);
    foundryFloor.receiveShadow = true;
    this.zoneGroups.dwarf.add(foundryFloor);

    // =====================================================================
    // 5. WING 2B — GIANT PEAKS (UPGRADED & CONNECTED TO DWARF VIA BRIDGE)
    // =====================================================================
    this.buildGiantPeaks(rng, stoneMat);

    // =====================================================================
    // 6. WING 3A — DEMON WASTES (OBSIDIAN SPIRES, MAGMA POOL & VEXAR ARENA)
    // =====================================================================
    const ob = new THREE.MeshStandardMaterial({
      color: 0x2c2434,
      bumpMap: this.textures.stoneMasonry.bumpMap,
      bumpScale: 0.14,
      roughness: 0.42,
      metalness: 0.42,
    });
    const lava = createLavaMaterial();
    this.lavaUniforms = lava.uniforms;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(7.8, 28), lava.material);
    pool.rotation.x = -Math.PI / 2;
    const lavaY = getTerrainHeight(76, 94);
    pool.position.set(76, lavaY + 0.55, 94);
    this.zoneGroups.demon.add(pool);
    this.registerCulledLight(
      this.zoneGroups.demon,
      0xff4c1c,
      3.0,
      24,
      76,
      lavaY + 3.2,
      94,
      new THREE.Vector3(76, lavaY + 3.2, 94),
      64,
    );

    for (let i = 0; i < 24; i++) {
      const a = rng() * Math.PI * 2;
      const d = 12 + rng() * 34;
      const x = 66 + Math.cos(a) * d;
      const z = 86 + Math.sin(a) * d;
      const h = 4 + rng() * 6.5;
      if (Math.hypot(x - 76, z - 94) < 9.5) continue;
      if (pointSegmentDistance(x, z, 66, 86, 0, 108) < 7.5) continue;
      if (Math.hypot(x - 86, z - 114) < 16) continue;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(1.35, h, 5), ob);
      sp.position.set(x, getTerrainHeight(x, z) + h * 0.45, z);
      sp.castShadow = true;
      this.zoneGroups.demon.add(sp);
      this.addCol(x, z, 1.0);
    }
    this.buildBossArenaRing(this.zoneGroups.demon, 86, 114, 12.6, 8, ob, 0xff524d, 4.8);

    // =====================================================================
    // 7. WING 3B — DEMI-HUMAN STEPPES (NEW: WAR-TENTS, WATCHTOWERS, KAELEN)
    // =====================================================================
    this.buildDemiHumanSteppes(rng, timberMat);

    // =====================================================================
    // 8. ENDGAME — DRAGON REALM (6 SEAL PEDESTALS + SKYREND SUMMIT ARENA)
    // =====================================================================
    this.buildDragonRealm(stoneMat);
  }

  private buildFairyGlade(rng: () => number): void {
    const fg = this.zoneGroups.fairy;

    // 1. Shimmering Crystal Pond at (-182, -28)
    const fw = createWaterMaterial();
    this.fairyWaterUniforms = fw.uniforms;
    const pondY = getTerrainHeight(-182, -28);
    const pond = new THREE.Mesh(new THREE.CircleGeometry(9.6, 32), fw.material);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(-182, pondY + 0.62, -28);
    fg.add(pond);

    // Luminous crystal spires around pond edge
    const pondCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x8ef9ff,
      emissive: 0x3ad8e8,
      emissiveIntensity: 1.35,
      roughness: 0.16,
      metalness: 0.25,
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const cx = -182 + Math.cos(a) * 9.8;
      const cz = -28 + Math.sin(a) * 9.8;
      const cy = getTerrainHeight(cx, cz);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.2 + (i % 3) * 0.6, 5), pondCrystalMat);
      spire.position.set(cx, cy + 1.0, cz);
      spire.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.18;
      fg.add(spire);
    }
    this.registerCulledLight(
      fg,
      0x58f2e8,
      2.6,
      24,
      -182,
      pondY + 2.8,
      -28,
      new THREE.Vector3(-182, pondY + 2.8, -28),
      65,
    );

    // 2. Giant Bioluminescent Mushrooms (16 composite mushrooms)
    const stalkMat = new THREE.MeshStandardMaterial({
      color: 0xe6e0d4,
      roughness: 0.72,
    });
    const capPalette = [
      { col: 0x45e8c2, em: 0x1eb898 },
      { col: 0x9c7aff, em: 0x6242d6 },
      { col: 0x66e6ff, em: 0x22a8cc },
      { col: 0xff8ad8, em: 0xc23e9b },
    ];
    const spotMat = new THREE.MeshStandardMaterial({
      color: 0xf4fffe,
      emissive: 0xb8fff6,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (rng() - 0.5) * 0.22;
      const d = 14 + rng() * 28;
      const mx = -188 + Math.cos(a) * d;
      const mz = -16 + Math.sin(a) * d;
      if (Math.hypot(mx + 182, mz + 28) < 12.2) continue;
      if (Math.hypot(mx + 208, mz + 22) < 15.2) continue;
      if (pointSegmentDistance(mx, mz, -140, -10, -208, -22) < 5.2) continue;
      const my = getTerrainHeight(mx, mz);
      const sc = 0.85 + rng() * 0.95;
      const pal = capPalette[i % capPalette.length];

      const mg = new THREE.Group();
      mg.position.set(mx, my, mz);
      mg.scale.setScalar(sc);
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 3.6, 8), stalkMat);
      stalk.position.y = 1.8;
      stalk.rotation.z = (rng() - 0.5) * 0.14;
      stalk.castShadow = true;
      const capMat = new THREE.MeshStandardMaterial({
        color: pal.col,
        emissive: pal.em,
        emissiveIntensity: 0.82,
        roughness: 0.32,
      });
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(2.15, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
        capMat,
      );
      cap.position.y = 3.25;
      cap.scale.y = 0.62;
      cap.castShadow = true;
      const gills = new THREE.Mesh(
        new THREE.CircleGeometry(1.95, 14),
        new THREE.MeshBasicMaterial({ color: pal.col, side: THREE.DoubleSide }),
      );
      gills.rotation.x = Math.PI / 2;
      gills.position.y = 3.22;
      mg.add(stalk, cap, gills);
      for (let s = 0; s < 4; s++) {
        const sa = s * 1.55 + i;
        const spot = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 5), spotMat);
        spot.position.set(Math.cos(sa) * 1.15, 3.92, Math.sin(sa) * 1.15);
        spot.scale.y = 0.45;
        mg.add(spot);
      }
      fg.add(mg);
      this.addCol(mx, mz, 0.55 * sc);
    }

    // 3. Whimsical Lantern-Lit Fairy Cottages (3 composite acorn-dome cottages)
    const fairyWallMat = new THREE.MeshStandardMaterial({
      color: 0xe6e0f2,
      map: this.textures.plasterWall.map,
      roughness: 0.85,
    });
    const fairyRoofMat = new THREE.MeshStandardMaterial({
      color: 0x3b788e,
      emissive: 0x16384a,
      emissiveIntensity: 0.45,
      roughness: 0.6,
    });
    const fairyWinMat = new THREE.MeshStandardMaterial({
      color: 0xa8fff4,
      emissive: 0x52f2e2,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });
    const cottages: Array<[number, number, number]> = [
      [-174, -2, 0.5],
      [-186, -4, -0.4],
      [-168, -22, 1.15],
    ];
    for (const [cx, cz, ry] of cottages) {
      const cg = new THREE.Group();
      cg.position.set(cx, getTerrainHeight(cx, cz), cz);
      cg.rotation.y = ry;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.35, 2.8, 10), fairyWallMat);
      body.position.y = 1.4;
      body.castShadow = true;
      body.receiveShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.95, 2.8, 10), fairyRoofMat);
      roof.position.y = 4.1;
      roof.castShadow = true;
      const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), fairyWinMat);
      finial.position.y = 5.65;
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.65, 0.25), fairyWinMat);
      door.position.set(0, 0.85, 2.18);
      const winL = new THREE.Mesh(new THREE.CircleGeometry(0.38, 12), fairyWinMat);
      winL.position.set(-1.35, 1.65, 1.75);
      winL.rotation.y = -0.65;
      const winR = new THREE.Mesh(new THREE.CircleGeometry(0.38, 12), fairyWinMat);
      winR.position.set(1.35, 1.65, 1.75);
      winR.rotation.y = 0.65;
      // Hanging lantern arm
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), fairyWinMat);
      lantern.position.set(1.45, 2.35, 2.3);
      cg.add(body, roof, finial, door, winL, winR, lantern);
      fg.add(cg);
      this.addCol(cx, cz, 2.5);
    }

    // 4. Dedicated Floating Fairy Fireflies / Pollen Field
    const ffCount = 72;
    const ffPos = new Float32Array(ffCount * 3);
    this.fairyFireflyBase = new Float32Array(ffCount * 3);
    for (let i = 0; i < ffCount; i++) {
      const a = rng() * Math.PI * 2;
      const d = 4 + rng() * 34;
      const fx = -188 + Math.cos(a) * d;
      const fz = -16 + Math.sin(a) * d;
      const fy = getTerrainHeight(fx, fz) + 1.0 + rng() * 5.2;
      this.fairyFireflyBase[i * 3] = fx;
      this.fairyFireflyBase[i * 3 + 1] = fy;
      this.fairyFireflyBase[i * 3 + 2] = fz;
      ffPos[i * 3] = fx;
      ffPos[i * 3 + 1] = fy;
      ffPos[i * 3 + 2] = fz;
    }
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
    const ffMat = new THREE.PointsMaterial({
      color: 0x8effeb,
      map: this.textures.softGlowSprite,
      size: 0.55,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.fairyFireflies = new THREE.Points(ffGeo, ffMat);
    fg.add(this.fairyFireflies);

    // 5. Arch-Fae Lumeria's Starlight Ring Arena at (-208, -22)
    this.buildBossArenaRing(fg, -208, -22, 12.6, 8, pondCrystalMat, 0x6bf5ff, 4.6);
  }

  private buildGiantPeaks(rng: () => number, stoneMat: THREE.MeshStandardMaterial): void {
    const gg = this.zoneGroups.giant;
    const frostStoneMat = new THREE.MeshStandardMaterial({
      color: 0xa4b8cc,
      map: this.textures.stoneMasonry.map,
      bumpMap: this.textures.stoneMasonry.bumpMap,
      bumpScale: 0.16,
      roughness: 0.82,
    });
    const runeGlowMat = new THREE.MeshStandardMaterial({
      color: 0x99d9ff,
      emissive: 0x4da8ff,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });

    // 1. Giant Hearth Campfire near Bramm (190, 50)
    this.makeFire(190, 50, 2.35, gg);

    // 2. Towering Rune Monoliths (8 huge carved monoliths ringing the Giant Peaks plateau)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const mx = 184 + Math.cos(a) * 18.5;
      const mz = 54 + Math.sin(a) * 18.5;
      if (pointSegmentDistance(mx, mz, 162, 40, 206, 74) < 7.0) continue;
      const my = getTerrainHeight(mx, mz);
      const h = 8.4 + (i % 3) * 1.4;
      const mg = new THREE.Group();
      mg.position.set(mx, my, mz);
      mg.rotation.y = -a;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(2.4, h, 1.65), frostStoneMat);
      slab.position.y = h * 0.48;
      slab.castShadow = true;
      slab.receiveShadow = true;
      const runeStrip = new THREE.Mesh(new THREE.BoxGeometry(0.32, h * 0.56, 1.72), runeGlowMat);
      runeStrip.position.y = h * 0.5;
      mg.add(slab, runeStrip);
      gg.add(mg);
      this.addCol(mx, mz, 1.35);
    }

    // 3. Oversized Glacial Boulders around the peaks
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2;
      const d = 14 + rng() * 34;
      const bx = 184 + Math.cos(a) * d;
      const bz = 54 + Math.sin(a) * d;
      if (pointSegmentDistance(bx, bz, 152, 34, 206, 74) < 8.5) continue;
      if (Math.hypot(bx - 206, bz - 74) < 16.5) continue;
      const sc = 1.8 + rng() * 2.1;
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(sc, 1), frostStoneMat);
      b.position.set(bx, getTerrainHeight(bx, bz) + sc * 0.45, bz);
      b.scale.set(1.15, 0.78, 1.0);
      b.rotation.set(rng(), rng(), rng());
      b.castShadow = true;
      b.receiveShadow = true;
      gg.add(b);
      this.addCol(bx, bz, sc * 0.82);
    }

    // 4. Giant Footprints in the Snow trailing from the Bridge Pass toward Brogmar's Arena
    const footprintMat = new THREE.MeshStandardMaterial({
      color: 0x6c8299,
      roughness: 0.95,
    });
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const side = i % 2 === 0 ? 1 : -1;
      const fx = lerp(164, 198, t) + side * 1.45;
      const fz = lerp(42, 68, t) - side * 1.1;
      const fy = getTerrainHeight(fx, fz);
      const print = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.08, 10), footprintMat);
      print.scale.set(0.72, 1, 1.38);
      print.position.set(fx, fy + 0.04, fz);
      print.rotation.y = Math.atan2(34, 26) + side * 0.14;
      gg.add(print);
    }

    // 5. Dramatic High-Altitude Drifting Cloud Layer around Giant Peaks
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xeef5ff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const dist = 28 + (i % 3) * 14;
      const cx = 188 + Math.cos(a) * dist;
      const cz = 58 + Math.sin(a) * dist;
      const cloud = new THREE.Mesh(new THREE.CircleGeometry(14 + (i % 3) * 5, 12), cloudMat);
      cloud.rotation.x = -Math.PI / 2;
      cloud.position.set(cx, 8.8 + (i % 2) * 3.8, cz);
      gg.add(cloud);
      this.giantClouds.push({
        mesh: cloud,
        baseX: cx,
        baseZ: cz,
        speed: 0.18 + (i % 3) * 0.06,
        phase: i * 1.1,
      });
    }

    // 6. Titan Chieftain Brogmar's Frost Arena at (206, 74)
    this.buildBossArenaRing(gg, 206, 74, 13.5, 8, stoneMat, 0x99d0ff, 5.2);
  }

  private buildDemiHumanSteppes(rng: () => number, timberMat: THREE.MeshStandardMaterial): void {
    const dg = this.zoneGroups.demihuman;

    // 1. Golden-Olive Flat-Top Savannah Acacia Trees
    const acacias: Array<{ x: number; y: number; z: number; sc: number; rot: number }> = [];
    for (let i = 0; i < 32; i++) {
      const a = rng() * Math.PI * 2;
      const d = 18 + rng() * 38;
      const x = -68 + Math.cos(a) * d;
      const z = 122 + Math.sin(a) * d;
      if (pointSegmentDistance(x, z, 0, 108, -92, 146) < 8.0) continue;
      if (Math.hypot(x + 92, z - 146) < 16.5) continue;
      if (Math.hypot(x + 68, z - 122) < 16) continue;
      const sc = 0.95 + rng() * 0.65;
      acacias.push({ x, y: getTerrainHeight(x, z), z, sc, rot: rng() * Math.PI * 2 });
      this.addCol(x, z, 0.48 * sc);
    }
    this.buildInstancedForest(acacias, {
      trunkColor: 0x6b4b32,
      foliageBaseHue: 0.16,
      foliageSat: 0.5,
      foliageLight: 0.34,
      isPine: false,
      flatTop: true,
      parent: dg,
    });

    // 2. Beastfolk War-Tents (5 conical timber + warm striped hide canvas)
    const hideMat = new THREE.MeshStandardMaterial({
      color: 0xd9a86c,
      map: this.textures.plasterWall.map,
      roughness: 0.88,
    });
    const crimsonClothMat = new THREE.MeshStandardMaterial({
      color: 0xa63029,
      roughness: 0.82,
    });
    const boneMat = new THREE.MeshStandardMaterial({
      color: 0xede6d5,
      roughness: 0.72,
    });

    const tents: Array<[number, number, number, number]> = [
      [-54, 112, 0.5, 1.15],
      [-82, 113, -0.4, 1.2],
      [-84, 132, -1.2, 1.05],
      [-52, 134, 2.2, 1.1],
      [-68, 140, 3.1, 1.25],
    ];
    for (const [tx, tz, ry, sc] of tents) {
      const tg = new THREE.Group();
      tg.position.set(tx, getTerrainHeight(tx, tz), tz);
      tg.rotation.y = ry;
      tg.scale.setScalar(sc);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(3.2, 4.4, 8), hideMat);
      cone.position.y = 2.2;
      cone.castShadow = true;
      cone.receiveShadow = true;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.55, 1.15, 8), crimsonClothMat);
      band.position.y = 1.45;
      const door = new THREE.Mesh(
        new THREE.BoxGeometry(1.25, 1.85, 0.65),
        new THREE.MeshStandardMaterial({ color: 0x1e1612, roughness: 0.95 }),
      );
      door.position.set(0, 0.92, 2.55);
      // Crossed ridge poles protruding at peak
      for (const s of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.8, 6), timberMat);
        pole.position.set(s * 0.22, 4.75, 0);
        pole.rotation.z = s * 0.32;
        tg.add(pole);
      }
      tg.add(cone, band, door);
      dg.add(tg);
      this.addCol(tx, tz, 2.8 * sc);
    }

    // 3. Wooden Watchtowers (2 composite guard towers)
    const towers: Array<[number, number, number]> = [
      [-45, 116, -0.5],
      [-76, 102, 0.3],
    ];
    for (const [wx, wz, ry] of towers) {
      const wg = new THREE.Group();
      wg.position.set(wx, getTerrainHeight(wx, wz), wz);
      wg.rotation.y = ry;
      for (const sx of [-1.25, 1.25]) {
        for (const sz of [-1.25, 1.25]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 6.8, 6), timberMat);
          leg.position.set(sx, 3.4, sz);
          leg.castShadow = true;
          wg.add(leg);
        }
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.32, 3.5), timberMat);
      deck.position.y = 5.4;
      deck.castShadow = true;
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 0.2), timberMat);
      parapet.position.set(0, 6.0, 1.65);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.8, 2.0, 4), hideMat);
      roof.position.y = 7.9;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      const banner = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.4, 0.08), crimsonClothMat);
      banner.position.set(0, 4.2, 1.78);
      wg.add(deck, parapet, roof, banner);
      dg.add(wg);
      this.addCol(wx, wz, 2.1);
    }

    // 4. Bone & Banner Totems (7 lining camp & arena approaches)
    const totems: Array<[number, number]> = [
      [-32, 114],
      [-42, 124],
      [-60, 106],
      [-76, 138],
      [-80, 144],
      [-102, 138],
      [-62, 134],
    ];
    for (const [bx, bz] of totems) {
      const bg = new THREE.Group();
      bg.position.set(bx, getTerrainHeight(bx, bz), bz);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4.6, 6), timberMat);
      pole.position.y = 2.3;
      pole.castShadow = true;
      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 0.18), timberMat);
      crossbar.position.y = 3.7;
      const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.15, 6), boneMat);
      hornL.position.set(-0.92, 4.05, 0);
      hornL.rotation.z = 0.55;
      const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.15, 6), boneMat);
      hornR.position.set(0.92, 4.05, 0);
      hornR.rotation.z = -0.55;
      const flag = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.8, 0.06), crimsonClothMat);
      flag.position.set(0, 2.75, 0.14);
      bg.add(pole, crossbar, hornL, hornR, flag);
      dg.add(bg);
      this.addCol(bx, bz, 0.45);
    }

    // 5. Circular Timber Sparring Ring at (-68, 122) + Camp Hearth
    const ringY = getTerrainHeight(-68, 122);
    const sandDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(9.2, 9.6, 0.16, 24),
      new THREE.MeshStandardMaterial({ color: 0xd9a85c, roughness: 0.94 }),
    );
    sandDisk.position.set(-68, ringY + 0.06, 122);
    sandDisk.receiveShadow = true;
    dg.add(sandDisk);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      if (Math.abs(a - Math.PI * 0.25) < 0.35 || Math.abs(a - Math.PI * 1.25) < 0.35) continue;
      const px = -68 + Math.cos(a) * 9.3;
      const pz = 122 + Math.sin(a) * 9.3;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.45, 6), timberMat);
      post.position.set(px, getTerrainHeight(px, pz) + 0.72, pz);
      post.castShadow = true;
      dg.add(post);
    }
    this.makeFire(-59, 121, 1.35, dg);

    // 6. Warlord Kaelen the Fang's Boss Arena at (-92, 146)
    this.buildBossArenaRing(dg, -92, 146, 13.0, 8, boneMat, 0xf5c04e, 4.5);
  }

  private buildDragonRealm(stoneMat: THREE.MeshStandardMaterial): void {
    const dr = this.zoneGroups.dragon;

    // 1. 6 Realm Seal Pedestals arranged in a grand semicircular terrace at (0, -68)
    const terraceY = getTerrainHeight(0, -68);
    const terraceFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(11.5, 12.6, 0.35, 24),
      new THREE.MeshStandardMaterial({
        color: 0x5c6270,
        map: this.textures.cobblestone.map,
        roughness: 0.85,
      }),
    );
    terraceFloor.position.set(0, terraceY + 0.05, -68);
    terraceFloor.receiveShadow = true;
    dr.add(terraceFloor);

    // 3 pedestals on the west arc, 3 on the east arc framing the northern Dragon Ascent road
    const pedestalAngles = [-2.45, -2.05, -1.7, -1.44, -1.09, -0.69];
    WING_BOSS_IDS.forEach((bossId, idx) => {
      const bDef = BOSS_DEFS[bossId];
      const sealId = bDef.sealId!;
      const sealCol = bDef.sealColor ?? 0xffd166;
      const ang = pedestalAngles[idx];
      const px = Math.cos(ang) * 8.6;
      const pz = -68 + Math.sin(ang) * 6.8;
      const py = getTerrainHeight(px, pz);

      const pg = new THREE.Group();
      pg.position.set(px, py, pz);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 1.05, 0.35, 8), stoneMat);
      base.position.y = 0.18;
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.62, 1.55, 8), stoneMat);
      plinth.position.y = 1.1;
      plinth.castShadow = true;
      const crystalMat = new THREE.MeshStandardMaterial({
        color: 0x5d6472,
        emissive: sealCol,
        emissiveIntensity: 0.12,
        metalness: 0.35,
        roughness: 0.25,
      });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), crystalMat);
      crystal.position.y = 2.45;
      const ringMat = new THREE.MeshBasicMaterial({
        color: sealCol,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.18, 20), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.07;

      pg.add(base, plinth, crystal, ring);
      dr.add(pg);
      this.addCol(px, pz, 0.85);
      this.sealPedestals[sealId] = {
        crystal,
        crystalMat,
        ringMat,
        sealColor: sealCol,
        baseY: 2.45,
        lit: false,
      };
    });

    // 2. Skyrend Summit Arena at (0, -118)
    const st = new THREE.MeshStandardMaterial({
      color: 0x626776,
      map: this.textures.cobblestone.map,
      bumpMap: this.textures.cobblestone.bumpMap,
      bumpScale: 0.15,
      roughness: 0.85,
    });
    const crR = new THREE.MeshStandardMaterial({
      color: 0xff5a5a,
      emissive: 0xff2c2c,
      emissiveIntensity: 1.6,
      roughness: 0.25,
    });
    const sy = getTerrainHeight(0, -118);
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(17.2, 18.4, 0.38, 28), st);
    fl.position.set(0, sy + 0.08, -118);
    fl.receiveShadow = true;
    dr.add(fl);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      if (Math.sin(a) > 0.72) continue;
      const px = Math.cos(a) * 15.6;
      const pz = -118 + Math.sin(a) * 15.6;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.82, 5.8, 8), stoneMat);
      col.position.set(px, sy + 2.9, pz);
      col.castShadow = true;
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), crR);
      cap.position.set(px, sy + 6.45, pz);
      dr.add(col, cap);
      this.addCol(px, pz, 0.9);
    }
  }

  /**
   * Builds the 4 landmark border transitions & wing directional signposts connecting all 8 zones.
   */
  private buildBorderLandmarks(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x868c98,
      map: this.textures.stoneMasonry.map,
      bumpMap: this.textures.stoneMasonry.bumpMap,
      bumpScale: 0.16,
      roughness: 0.86,
    });
    const timberMat = new THREE.MeshStandardMaterial({
      color: 0x765238,
      map: this.textures.timberWood.map,
      roughness: 0.85,
    });

    // Helper for directional road signposts
    const addSignpost = (x: number, z: number, arms: number[]) => {
      const sg = new THREE.Group();
      sg.position.set(x, getTerrainHeight(x, z), z);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.9, 7), timberMat);
      post.position.y = 1.45;
      post.castShadow = true;
      sg.add(post);
      arms.forEach((yaw, idx) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 1.35), timberMat);
        arm.position.set(Math.sin(yaw) * 0.48, 2.38 - idx * 0.34, Math.cos(yaw) * 0.48);
        arm.rotation.y = yaw;
        sg.add(arm);
      });
      this.group.add(sg);
      this.addCol(x, z, 0.32);
    };
    addSignpost(-38, -5, [-Math.PI / 2, Math.PI / 2]); // Village -> Elf
    addSignpost(-124, -12, [-Math.PI / 2, Math.PI / 2]); // Elf -> Fairy
    addSignpost(38, -5, [Math.PI / 2, -Math.PI / 2]); // Village -> Dwarf
    addSignpost(112, 10, [0.95, -2.1]); // Dwarf -> Giant Bridge
    addSignpost(28, 42, [0.65, -2.5]); // Village -> Demon
    addSignpost(30, 102, [-1.85, 1.25]); // Demon -> Demi-Human

    // ---------------------------------------------------------------------
    // 1. GLOWING OVERGROWN VINE ARCHWAY (-140, -10) — Elf Forest -> Fairy Glade
    // ---------------------------------------------------------------------
    const vineArch = new THREE.Group();
    const vaY = getTerrainHeight(-140, -10);
    vineArch.position.set(-140, vaY, -10);
    vineArch.rotation.y = Math.PI / 2 + 0.12;

    const mossyStone = new THREE.MeshStandardMaterial({
      color: 0x5c7c6a,
      map: this.textures.stoneMasonry.map,
      roughness: 0.88,
    });
    const vineMat = new THREE.MeshStandardMaterial({
      color: 0x2ea86a,
      emissive: 0x165e3c,
      emissiveIntensity: 0.4,
      roughness: 0.72,
    });
    const blossomGlow = new THREE.MeshStandardMaterial({
      color: 0x9effec,
      emissive: 0x45f5d8,
      emissiveIntensity: 1.55,
      roughness: 0.2,
    });
    for (const sx of [-4.2, 4.2]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.92, 6.2, 8), mossyStone);
      col.position.set(sx, 3.1, 0);
      col.castShadow = true;
      const vineWrap = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.16, 6, 16), vineMat);
      vineWrap.position.set(sx, 3.0, 0);
      vineWrap.rotation.x = Math.PI / 2.6;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), blossomGlow);
      orb.position.set(sx * 0.72, 5.2, 0);
      vineArch.add(col, vineWrap, orb);
    }
    const archSpan = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.56, 8, 22, Math.PI),
      mossyStone,
    );
    archSpan.position.y = 5.6;
    archSpan.castShadow = true;
    const vineCrown = new THREE.Mesh(
      new THREE.TorusGeometry(4.25, 0.28, 7, 20, Math.PI),
      vineMat,
    );
    vineCrown.position.set(0, 5.75, 0.35);
    const centerBlossom = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), blossomGlow);
    centerBlossom.position.set(0, 9.7, 0);
    vineArch.add(archSpan, vineCrown, centerBlossom);
    this.registerCulledLight(
      vineArch,
      0x58f2dc,
      2.6,
      22,
      0,
      5.5,
      0,
      new THREE.Vector3(-140, vaY + 5.5, -10),
      64,
    );
    this.group.add(vineArch);
    this.addCol(-140, -14.2, 1.0);
    this.addCol(-140, -5.8, 1.0);

    // ---------------------------------------------------------------------
    // 2. MASSIVE CARVED-STONE MOUNTAIN BRIDGE (120, 10 -> 158, 37) — Dwarf -> Giant
    // ---------------------------------------------------------------------
    const bx1 = 120;
    const bz1 = 10;
    const bx2 = 158;
    const bz2 = 37;
    const by1 = getTerrainHeight(bx1, bz1);
    const by2 = getTerrainHeight(bx2, bz2);
    const bdx = bx2 - bx1;
    const bdz = bz2 - bz1;
    const bdy = by2 - by1;
    const bLen = Math.hypot(bdx, bdz);
    const bYaw = Math.atan2(bdx, bdz);
    const bPitch = -Math.atan2(bdy, bLen);

    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set((bx1 + bx2) * 0.5, (by1 + by2) * 0.5, (bz1 + bz2) * 0.5);
    bridgeGroup.rotation.y = bYaw;

    const deckTilt = new THREE.Group();
    deckTilt.rotation.x = bPitch;
    const deckSlab = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.65, bLen + 2), stoneMat);
    deckSlab.position.y = -0.24;
    deckSlab.receiveShadow = true;
    deckSlab.castShadow = true;
    deckTilt.add(deckSlab);

    // Carved stone parapets & rune braziers along both sides of the bridge
    const brazierMat = new THREE.MeshStandardMaterial({
      color: 0xffaa44,
      emissive: 0xff6b1a,
      emissiveIntensity: 1.7,
      roughness: 0.25,
    });
    for (const side of [-3.35, 3.35]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.15, bLen + 1.5), stoneMat);
      rail.position.set(side, 0.55, 0);
      rail.castShadow = true;
      deckTilt.add(rail);
      for (let p = -2; p <= 2; p++) {
        const zp = p * (bLen * 0.21);
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.2, 0.95), stoneMat);
        pylon.position.set(side, 1.05, zp);
        pylon.castShadow = true;
        deckTilt.add(pylon);
        if (Math.abs(p) === 2 || p === 0) {
          const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), brazierMat);
          flame.position.set(side, 2.45, zp);
          deckTilt.add(flame);
        }
      }
    }
    bridgeGroup.add(deckTilt);

    // Massive stone support piers plunging into the snowy chasm beneath the bridge
    for (const frac of [-0.28, 0, 0.28]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(6.6, 12.0, 2.6), stoneMat);
      pier.position.set(0, -6.2 + frac * bdy, frac * bLen);
      pier.castShadow = true;
      bridgeGroup.add(pier);
    }
    this.group.add(bridgeGroup);

    // ---------------------------------------------------------------------
    // 3. SCARRED OBSIDIAN CANYON BORDER GATE (0, 108) — Demon -> Demi-Human
    // ---------------------------------------------------------------------
    const obGate = new THREE.Group();
    const ogY = getTerrainHeight(0, 108);
    obGate.position.set(0, ogY, 108);
    obGate.rotation.y = Math.PI / 2 - 0.26;
    const obMat = new THREE.MeshStandardMaterial({
      color: 0x261f2e,
      bumpMap: this.textures.stoneMasonry.bumpMap,
      bumpScale: 0.16,
      roughness: 0.45,
      metalness: 0.45,
    });
    const crimsonBanner = new THREE.MeshStandardMaterial({
      color: 0xb83428,
      roughness: 0.8,
    });
    for (const sx of [-4.6, 4.6]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.45, 7.6, 6), obMat);
      tower.position.set(sx, 3.8, 0);
      tower.castShadow = true;
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.4, 5), obMat);
      horn.position.set(sx * 1.06, 8.2, 0);
      horn.rotation.z = sx > 0 ? -0.25 : 0.25;
      const sconce = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), brazierMat);
      sconce.position.set(sx * 0.72, 4.2, 0.9);
      const banner = new THREE.Mesh(new THREE.BoxGeometry(0.95, 3.2, 0.08), crimsonBanner);
      banner.position.set(sx, 3.4, 1.15);
      obGate.add(tower, horn, sconce, banner);
    }
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.05, 1.35), obMat);
    crossbar.position.set(0, 6.8, 0);
    crossbar.castShadow = true;
    obGate.add(crossbar);
    this.registerCulledLight(
      obGate,
      0xff6a2b,
      2.6,
      22,
      0,
      5.2,
      0,
      new THREE.Vector3(0, ogY + 5.2, 108),
      64,
    );
    this.group.add(obGate);
    this.addCol(-1.1, 103.5, 1.25);
    this.addCol(1.1, 112.5, 1.25);

    // ---------------------------------------------------------------------
    // 4. DRAGON ASCENT GATE (0, -44) — Village -> Dragon Realm
    // ---------------------------------------------------------------------
    const dGate = new THREE.Group();
    const dgY = getTerrainHeight(0, -44);
    dGate.position.set(0, dgY, -44);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe8bc5b,
      emissive: 0xb8761c,
      emissiveIntensity: 0.75,
      metalness: 0.72,
      roughness: 0.28,
    });
    for (const sx of [-4.4, 4.4]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.4, 6.8, 1.4), stoneMat);
      col.position.set(sx, 3.4, 0);
      col.castShadow = true;
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), goldMat);
      cap.position.set(sx, 7.35, 0);
      dGate.add(col, cap);
    }
    const dLintel = new THREE.Mesh(new THREE.BoxGeometry(10.4, 1.05, 1.5), stoneMat);
    dLintel.position.set(0, 6.65, 0);
    dLintel.castShadow = true;
    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), goldMat);
    emblem.position.set(0, 7.85, 0);
    dGate.add(dLintel, emblem);
    this.group.add(dGate);
    this.addCol(-4.4, -44, 1.0);
    this.addCol(4.4, -44, 1.0);
  }

  /**
   * Lights up the Dragon Realm entrance Seal Pedestals matching the player's claimed Realm Seals.
   */
  setLitRealmSeals(seals: string[]): void {
    const litSet = new Set(seals);
    for (const [sealId, ped] of Object.entries(this.sealPedestals)) {
      const isLit = litSet.has(sealId);
      ped.lit = isLit;
      ped.crystalMat.color.setHex(isLit ? ped.sealColor : 0x5d6472);
      ped.crystalMat.emissiveIntensity = isLit ? 1.85 : 0.12;
      ped.ringMat.opacity = isLit ? 0.72 : 0.14;
    }
  }

  /**
   * Environmental storytelling props: rustic fences, scattered boulders, grass tufts & wildflowers.
   */
  private buildEnvironmentDressing(): void {
    const rng = createRNG(808);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    // 1. Scattered Mossy Boulders across realms (InstancedMesh)
    const rockGeo = new THREE.DodecahedronGeometry(0.65, 1);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x9aa0a8,
      map: this.textures.stoneMasonry.map,
      bumpMap: this.textures.stoneMasonry.bumpMap,
      bumpScale: 0.14,
      roughness: 0.9,
    });
    const rocks: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }> = [];
    for (let i = 0; i < 84; i++) {
      const a = rng() * Math.PI * 2;
      const d = 14 + rng() * 195;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (Math.abs(x) < 5.0 && z < 0) continue;
      if (Math.abs(z + 2) < 5.0) continue;
      if (Math.hypot(x, z) < 12) continue;
      if (pointSegmentDistance(x, z, 92, -4, 184, 54) < 8) continue;
      if (pointSegmentDistance(x, z, 66, 86, -68, 122) < 7) continue;
      rocks.push({
        x,
        y: getTerrainHeight(x, z),
        z,
        sx: 0.65 + rng() * 1.1,
        sy: 0.45 + rng() * 0.7,
        sz: 0.65 + rng() * 1.1,
        ry: rng() * Math.PI * 2,
      });
    }
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
    rockInst.castShadow = true;
    rockInst.receiveShadow = true;
    rocks.forEach((rk, i) => {
      dummy.position.set(rk.x, rk.y + rk.sy * 0.25, rk.z);
      dummy.rotation.set(rng() * 0.4, rk.ry, rng() * 0.4);
      dummy.scale.set(rk.sx, rk.sy, rk.sz);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
      rockInst.setColorAt(i, tint.setHSL(0.6, 0.04, 0.56 + rng() * 0.18));
    });
    rockInst.instanceMatrix.needsUpdate = true;
    if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
    rockInst.computeBoundingSphere();
    this.group.add(rockInst);

    // 2. Wildflower & Grass Tufts around Elderbrook Village (InstancedMesh)
    const tuftGeo = new THREE.ConeGeometry(0.18, 0.55, 5);
    tuftGeo.translate(0, 0.27, 0);
    const tuftMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
    });
    applyWindSway(tuftMat, this.windUniform, 0.08);

    const tufts: Array<{ x: number; y: number; z: number; sc: number; isFlower: boolean }> = [];
    for (let i = 0; i < 160; i++) {
      const a = rng() * Math.PI * 2;
      const d = 9.5 + rng() * 34;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (Math.hypot(x + 22, z - 14) < 8.8) continue;
      if (Math.abs(x) < 3.4 && z < 0) continue;
      if (Math.abs(z + 2) < 3.2) continue;
      tufts.push({
        x,
        y: getTerrainHeight(x, z),
        z,
        sc: 0.65 + rng() * 0.75,
        isFlower: rng() < 0.26,
      });
    }
    const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, tufts.length);
    tufts.forEach((tf, i) => {
      dummy.position.set(tf.x, tf.y, tf.z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(tf.sc, tf.sc * (tf.isFlower ? 0.85 : 1.1), tf.sc);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(i, dummy.matrix);
      if (tf.isFlower) {
        const flowerColors = [0xf5d65c, 0xf28b82, 0xb8d4ff, 0xf8f3e6];
        tint.setHex(flowerColors[i % flowerColors.length]);
      } else {
        tint.setHSL(0.31 + (rng() - 0.5) * 0.06, 0.54, 0.34 + rng() * 0.1);
      }
      tuftInst.setColorAt(i, tint);
    });
    tuftInst.instanceMatrix.needsUpdate = true;
    if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
    tuftInst.computeBoundingSphere();
    this.zoneGroups.village.add(tuftInst);

    // 3. Rustic Timber Fences lining Elderbrook Village road edges
    const fenceMat = new THREE.MeshStandardMaterial({
      color: 0x7c5a40,
      map: this.textures.timberWood.map,
      bumpMap: this.textures.timberWood.bumpMap,
      bumpScale: 0.08,
      roughness: 0.86,
    });
    const addFenceRun = (x1: number, z1: number, x2: number, z2: number, segs: number) => {
      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const px = lerp(x1, x2, f);
        const pz = lerp(z1, z2, f);
        const py = getTerrainHeight(px, pz);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 0.16), fenceMat);
        post.position.set(px, py + 0.5, pz);
        post.castShadow = true;
        this.zoneGroups.village.add(post);
      }
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const midX = (x1 + x2) * 0.5;
      const midZ = (z1 + z2) * 0.5;
      const midY = getTerrainHeight(midX, midZ);
      const ang = Math.atan2(dx, dz);
      for (const ry of [0.38, 0.78]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, len), fenceMat);
        rail.position.set(midX, midY + ry, midZ);
        rail.rotation.y = ang;
        this.zoneGroups.village.add(rail);
      }
    };
    addFenceRun(-11.5, 4.5, -18.5, 4.5, 4);
    addFenceRun(10.5, -5.5, 19.5, -5.5, 5);
    addFenceRun(-12.5, -6.5, -20.5, -6.5, 4);
  }

  /**
   * Atmospheric floating dust motes / realm embers drifting softly around the camera.
   */
  private buildAmbientMotes(): void {
    const count = 90;
    const positions = new Float32Array(count * 3);
    this.ambientMoteBase = new Float32Array(count * 3);
    const rng = createRNG(404);
    for (let i = 0; i < count; i++) {
      const ox = (rng() - 0.5) * 44;
      const oy = 0.8 + rng() * 8.5;
      const oz = (rng() - 0.5) * 44;
      this.ambientMoteBase[i * 3] = ox;
      this.ambientMoteBase[i * 3 + 1] = oy;
      this.ambientMoteBase[i * 3 + 2] = oz;
      positions[i * 3] = ox;
      positions[i * 3 + 1] = oy;
      positions[i * 3 + 2] = oz;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.ambientMoteMat = new THREE.PointsMaterial({
      color: 0xffe8a6,
      map: this.textures.softGlowSprite,
      size: 0.36,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.ambientMotes = new THREE.Points(geo, this.ambientMoteMat);
    this.ambientMotes.frustumCulled = false;
    this.group.add(this.ambientMotes);
  }

  private buildPickups(): void {
    const specs: Array<{
      id: string;
      questId: string;
      objId: string;
      kind: 'collect' | 'activate';
      label: string;
      color: number;
      x: number;
      z: number;
      visual?: 'skid' | 'toaster' | 'scroll' | 'orb';
    }> = [
      { id: 'mp1', questId: 'side_moonpetals', objId: 'collect_moonpetals', kind: 'collect', label: 'Gather Moonpetal', color: 0x7effdf, x: -98, z: -15 },
      { id: 'mp2', questId: 'side_moonpetals', objId: 'collect_moonpetals', kind: 'collect', label: 'Gather Moonpetal', color: 0x7effdf, x: -106, z: 7 },
      { id: 'mp3', questId: 'side_moonpetals', objId: 'collect_moonpetals', kind: 'collect', label: 'Gather Moonpetal', color: 0x7effdf, x: -82, z: 12 },
      { id: 'so1', questId: 'side_starore', objId: 'collect_starore', kind: 'collect', label: 'Mine Star-Iron', color: 0x8cc8ff, x: 96, z: -17 },
      { id: 'so2', questId: 'side_starore', objId: 'collect_starore', kind: 'collect', label: 'Mine Star-Iron', color: 0x8cc8ff, x: 105, z: 10 },
      { id: 'so3', questId: 'side_starore', objId: 'collect_starore', kind: 'collect', label: 'Mine Star-Iron', color: 0x8cc8ff, x: 83, z: 12 },
      // Giant Peaks connected Wing 2 Runestones
      { id: 'rs1', questId: 'side_runestones', objId: 'activate_stones', kind: 'activate', label: 'Rekindle Runestone', color: 0xffd166, x: 172, z: 66 },
      { id: 'rs2', questId: 'side_runestones', objId: 'activate_stones', kind: 'activate', label: 'Rekindle Runestone', color: 0xffd166, x: 198, z: 62 },
      { id: 'rs3', questId: 'side_runestones', objId: 'activate_stones', kind: 'activate', label: 'Rekindle Runestone', color: 0xffd166, x: 176, z: 38 },
      { id: 're1', questId: 'side_riftembers', objId: 'collect_embers', kind: 'collect', label: 'Harvest Rift Ember', color: 0xff4d6d, x: 78, z: 86 },
      { id: 're2', questId: 'side_riftembers', objId: 'collect_embers', kind: 'collect', label: 'Harvest Rift Ember', color: 0xff4d6d, x: 64, z: 102 },
      { id: 're3', questId: 'side_riftembers', objId: 'collect_embers', kind: 'collect', label: 'Harvest Rift Ember', color: 0xff4d6d, x: 54, z: 78 },

      // ===================================================================
      // PHASE 2B: 12 HILARIOUS SIDE-QUEST PICKUPS
      // ===================================================================
      // 1. Beware of Truck-Kun (Main Village skid marks)
      { id: 'tk1', questId: 'sq_truck_kun', objId: 'inspect_skids', kind: 'collect', label: 'Inspect Mysterious Skid Marks', color: 0xffc857, x: 11, z: 11, visual: 'skid' },
      { id: 'tk2', questId: 'sq_truck_kun', objId: 'inspect_skids', kind: 'collect', label: 'Inspect Mysterious Skid Marks', color: 0xffc857, x: -9, z: 12, visual: 'skid' },
      { id: 'tk3', questId: 'sq_truck_kun', objId: 'inspect_skids', kind: 'collect', label: 'Inspect Mysterious Skid Marks', color: 0xffc857, x: 15, z: -3, visual: 'skid' },
      // 2. Authentic Earth Relic (Main Village broken chrome toaster)
      { id: 'er1', questId: 'sq_earth_relic', objId: 'inspect_toaster', kind: 'collect', label: "Inspect 'Ancient Earth Relic'", color: 0xe2eaf5, x: -12, z: -2.2, visual: 'toaster' },
      // 3. Isekai Protagonist Hair (Main Village Static Slime Gels)
      { id: 'sg1', questId: 'sq_protag_hair', objId: 'collect_slime_gel', kind: 'collect', label: 'Gather Static Slime Gel', color: 0x5ef2ff, x: 18, z: -14, visual: 'orb' },
      { id: 'sg2', questId: 'sq_protag_hair', objId: 'collect_slime_gel', kind: 'collect', label: 'Gather Static Slime Gel', color: 0x5ef2ff, x: 22, z: 6, visual: 'orb' },
      { id: 'sg3', questId: 'sq_protag_hair', objId: 'collect_slime_gel', kind: 'collect', label: 'Gather Static Slime Gel', color: 0x5ef2ff, x: -18, z: -16, visual: 'orb' },
      // 4. 300-Year Bad Hair Day (Elf Forest enchanted comb)
      { id: 'ws1', questId: 'sq_bad_hair_day', objId: 'recover_comb', kind: 'collect', label: "Grab Aelindor's Enchanted Comb", color: 0xffe478, x: -116, z: 12 },
      // 5. Emergency Sugar Rush (Fairy Glade Calming Moon-Berries)
      { id: 'mb1', questId: 'sq_sugar_rush', objId: 'collect_moonberries', kind: 'collect', label: 'Pick Calming Moon-Berry', color: 0xc084fc, x: -182, z: -26, visual: 'orb' },
      { id: 'mb2', questId: 'sq_sugar_rush', objId: 'collect_moonberries', kind: 'collect', label: 'Pick Calming Moon-Berry', color: 0xc084fc, x: -192, z: -4, visual: 'orb' },
      { id: 'mb3', questId: 'sq_sugar_rush', objId: 'collect_moonberries', kind: 'collect', label: 'Pick Calming Moon-Berry', color: 0xc084fc, x: -170, z: 6, visual: 'orb' },
      // 7. The Unbreakable Walnut (Dwarf Mountains Forge-Crystal)
      { id: 'fc1', questId: 'sq_unbreakable_walnut', objId: 'collect_forge_crystal', kind: 'collect', label: 'Mine Ultra-Dense Forge-Crystal', color: 0xff9f38, x: 112, z: -12 },
      // 9. Infernal HR Department (Demon Wastes Signed Complaint Scrolls)
      { id: 'hr1', questId: 'sq_infernal_hr', objId: 'collect_complaints', kind: 'collect', label: 'Collect Signed Complaint Scroll', color: 0xff758f, x: 76, z: 74, visual: 'scroll' },
      { id: 'hr2', questId: 'sq_infernal_hr', objId: 'collect_complaints', kind: 'collect', label: 'Collect Signed Complaint Scroll', color: 0xff758f, x: 82, z: 92, visual: 'scroll' },
      { id: 'hr3', questId: 'sq_infernal_hr', objId: 'collect_complaints', kind: 'collect', label: 'Collect Signed Complaint Scroll', color: 0xff758f, x: 50, z: 74, visual: 'scroll' },
      // 10. Totally Not Fetching (Demi-Human Steppes Arcane Orbs)
      { id: 'fo1', questId: 'sq_not_fetching', objId: 'catch_fetch_orbs', kind: 'collect', label: 'Catch Glowing Arcane Orb', color: 0xffe066, x: -56, z: 112, visual: 'orb' },
      { id: 'fo2', questId: 'sq_not_fetching', objId: 'catch_fetch_orbs', kind: 'collect', label: 'Catch Glowing Arcane Orb', color: 0xffe066, x: -76, z: 132, visual: 'orb' },
      { id: 'fo3', questId: 'sq_not_fetching', objId: 'catch_fetch_orbs', kind: 'collect', label: 'Catch Glowing Arcane Orb', color: 0xffe066, x: -48, z: 122, visual: 'orb' },
    ];

    const runestoneMat = new THREE.MeshStandardMaterial({
      color: 0x8a857e,
      map: this.textures.stoneMasonry.map,
      bumpMap: this.textures.stoneMasonry.bumpMap,
      bumpScale: 0.14,
      roughness: 0.9,
    });

    for (const s of specs) {
      const y = getTerrainHeight(s.x, s.z);
      const g = new THREE.Group();
      g.position.set(s.x, y, s.z);
      const cm = new THREE.MeshStandardMaterial({
        color: s.kind === 'activate' ? 0x5c5c66 : s.color,
        emissive: s.color,
        emissiveIntensity: s.kind === 'activate' ? 0.16 : 1.15,
        roughness: 0.22,
        metalness: 0.3,
      });
      if (s.kind === 'activate') {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.15, 3.1, 0.92), runestoneMat);
        p.position.y = 1.55;
        p.castShadow = true;
        const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), cm);
        o.position.y = 3.45;
        g.add(p, o);
        this.addCol(s.x, s.z, 0.78);
      } else if (s.visual === 'toaster') {
        // Gleaming 2-slot modern chrome toaster on a velvet pedestal!
        const spinner = new THREE.Group();
        spinner.position.y = 0.86;
        const chrome = new THREE.MeshStandardMaterial({
          color: 0xe6eef8,
          metalness: 0.92,
          roughness: 0.16,
          emissive: 0x3b6fa8,
          emissiveIntensity: 0.25,
        });
        const slotMat = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.8 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 0.36), chrome);
        const slot1 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 0.06), slotMat);
        slot1.position.set(0, 0.19, -0.07);
        const slot2 = slot1.clone();
        slot2.position.z = 0.07;
        const lever = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.12), cm);
        lever.position.set(0.31, 0.04, 0);
        spinner.add(body, slot1, slot2, lever);
        const plinth = new THREE.Mesh(
          new THREE.CylinderGeometry(0.42, 0.48, 0.52, 12),
          new THREE.MeshStandardMaterial({ color: 0x6b2238, roughness: 0.82 }),
        );
        plinth.position.y = 0.26;
        g.add(spinner, plinth);
      } else if (s.visual === 'skid') {
        // Floating golden marker above twin dark tire-skid decals!
        const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), cm);
        marker.position.y = 0.95;
        const treadMat = new THREE.MeshStandardMaterial({ color: 0x262120, roughness: 0.95 });
        const track1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 1.9), treadMat);
        track1.position.set(-0.32, 0.03, 0);
        const track2 = track1.clone();
        track2.position.x = 0.32;
        g.add(marker, track1, track2);
      } else if (s.visual === 'scroll') {
        const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.62, 10), cm);
        scroll.position.y = 0.92;
        scroll.rotation.z = 0.45;
        g.add(scroll);
      } else if (s.visual === 'orb') {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), cm);
        orb.position.y = 0.92;
        g.add(orb);
      } else {
        const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), cm);
        c.position.y = 0.88;
        g.add(c);
      }
      this.group.add(g);
      this.questPickups.push({
        ...s,
        mesh: g,
        crystalMat: cm,
        pos: new THREE.Vector3(s.x, y, s.z),
        radius: 2.8,
        used: false,
      });
    }
  }

  setCoalitionVisible(visible: boolean): void {
    this.npcManager.setCoalitionVisible(visible);
  }

  applyUsedPickups(usedIds: string[] = []): void {
    const setIds = new Set(usedIds);
    for (const qp of this.questPickups) {
      qp.used = setIds.has(qp.id);
      if (qp.kind === 'collect') {
        qp.mesh.visible = !qp.used;
      } else {
        qp.crystalMat.color.setHex(qp.used ? qp.color : 0x5c5c66);
        qp.crystalMat.emissiveIntensity = qp.used ? 1.8 : 0.16;
      }
    }
  }

  applyGraphicsQuality(preset: GraphicsPresetSpec): void {
    this.mobileLiteMode = preset.id === 'mobile_lite';
    this.propCullScale = preset.id === 'mobile_lite' ? 0.56 : preset.id === 'medium' ? 0.78 : 1.0;
    this.maxPointLights = preset.maxPointLights;
    if (this.ambientMotes) {
      this.ambientMotes.visible = !this.mobileLiteMode;
    }
    if (this.fairyFireflies) {
      this.fairyFireflies.visible = !this.mobileLiteMode;
    }
  }

  update(
    dt: number,
    pPos: THREE.Vector3,
    qm: QuestManager,
    dayNight?: DayNightCycle,
    zone?: ZoneDef,
  ): void {
    this.animTime += dt;
    this.windUniform.value = this.animTime;

    // Distance-based visibility culling for all 8 zone prop groups (tightened in Medium / Mobile Lite)
    for (const zId of Object.keys(this.zoneGroups) as ZoneId[]) {
      const zCenter = ZONES[zId].center;
      const dist = Math.hypot(pPos.x - zCenter.x, pPos.z - zCenter.z);
      const baseMaxVis = zId === 'dragon' ? 195 : zId === 'village' ? 175 : 165;
      const maxVis = Math.max(92, baseMaxVis * this.propCullScale);
      this.zoneGroups[zId].visible = zone?.id === zId || dist < maxVis;
    }

    // Distance-based PointLight culling with per-preset active light budget
    let activeLights = 0;
    const lightDistScale = this.mobileLiteMode ? 0.65 : this.propCullScale;
    for (const cl of this.culledLights) {
      const d = pPos.distanceTo(cl.worldPos);
      if (d < cl.maxDist * lightDistScale && activeLights < this.maxPointLights) {
        cl.light.visible = true;
        activeLights++;
      } else {
        cl.light.visible = false;
      }
    }

    this.plazaRuneMat.emissiveIntensity = 0.95 + Math.sin(this.animTime * 2.4) * 0.3;
    if (this.shrineCrystal) {
      this.shrineCrystal.position.y = 2.38 + Math.sin(this.animTime * 2.5) * 0.14;
      this.shrineCrystal.rotation.y += dt * 1.35;
      if (this.shrineCrystal.children[1]) {
        this.shrineCrystal.children[1].rotation.z += dt * 1.8;
      }
    }
    const fl = 0.85 + Math.sin(this.animTime * 15) * 0.12;
    if (this.campfireLight) this.campfireLight.intensity = 3.0 * fl;
    this.flameParts.forEach((f, i) => f.scale.set(1, i % 2 === 0 ? fl * 1.08 : (2 - fl) * 0.95, 1));

    // Animate lit Dragon Realm Seal Pedestals
    if (this.zoneGroups.dragon.visible) {
      for (const ped of Object.values(this.sealPedestals)) {
        if (ped.lit) {
          ped.crystal.rotation.y += dt * 1.6;
          ped.crystal.position.y = ped.baseY + Math.sin(this.animTime * 2.8 + ped.sealColor) * 0.16;
        }
      }
    }

    // Animate visible Rune Waystones
    for (const def of WAYSTONE_LIST) {
      const ws = this.waystones[def.zoneId];
      if (ws && this.zoneGroups[def.zoneId].visible) {
        ws.update(dt, this.animTime);
      }
    }

    // Animate Fairy Glade fireflies when nearby
    if (this.fairyFireflies && this.zoneGroups.fairy.visible) {
      const fp = this.fairyFireflies.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fp.count; i++) {
        const bx = this.fairyFireflyBase[i * 3];
        const by = this.fairyFireflyBase[i * 3 + 1];
        const bz = this.fairyFireflyBase[i * 3 + 2];
        fp.setXYZ(
          i,
          bx + Math.sin(this.animTime * 0.9 + i * 1.1) * 1.4,
          by + Math.sin(this.animTime * 1.4 + i * 0.7) * 0.65,
          bz + Math.cos(this.animTime * 0.85 + i * 0.9) * 1.4,
        );
      }
      fp.needsUpdate = true;
    }

    // Animate Giant Peaks drifting high-altitude clouds
    if (this.zoneGroups.giant.visible) {
      for (const c of this.giantClouds) {
        c.mesh.position.x = c.baseX + Math.sin(this.animTime * c.speed + c.phase) * 7.5;
        c.mesh.position.z = c.baseZ + Math.cos(this.animTime * c.speed * 0.8 + c.phase) * 5.2;
      }
    }

    const updateWater = (u: ReturnType<typeof createWaterMaterial>['uniforms'] | null) => {
      if (!u) return;
      u.uTime.value = this.animTime;
      if (dayNight) {
        u.uSunDir.value.copy(dayNight.currentSunDir);
        u.uSkyColor.value.copy(dayNight.currentSkyColor);
        u.uFogColor.value.copy(dayNight.currentFogColor);
      }
    };
    updateWater(this.waterUniforms);
    if (this.zoneGroups.fairy.visible) updateWater(this.fairyWaterUniforms);
    if (this.lavaUniforms && this.zoneGroups.demon.visible) {
      this.lavaUniforms.uTime.value = this.animTime;
    }

    // Drift realm-tinted dust motes / embers around player
    const posAttr = this.ambientMotes.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const bx = this.ambientMoteBase[i * 3];
      const by = this.ambientMoteBase[i * 3 + 1];
      const bz = this.ambientMoteBase[i * 3 + 2];
      const driftX = bx + Math.sin(this.animTime * 0.45 + i) * 1.6;
      const driftY = ((by + this.animTime * 0.55) % 8.5) + 0.6;
      const driftZ = bz + Math.cos(this.animTime * 0.38 + i * 1.3) * 1.6;
      posAttr.setXYZ(i, pPos.x + driftX, Math.max(0, pPos.y) + driftY, pPos.z + driftZ);
    }
    posAttr.needsUpdate = true;
    if (zone) {
      const moteCol =
        zone.id === 'demon'
          ? 0xff5a2c
          : zone.id === 'dragon'
            ? 0xff7a5c
            : zone.id === 'elf'
              ? 0x7effdf
              : zone.id === 'fairy'
                ? 0x8efcff
                : zone.id === 'dwarf' || zone.id === 'giant'
                  ? 0xdcf0ff
                  : zone.id === 'demihuman'
                    ? 0xffd275
                    : 0xffe8a6;
      this.ambientMoteMat.color.setHex(moteCol);
    }

    for (const qp of this.questPickups) {
      if (!qp.used && qp.kind === 'collect') {
        qp.mesh.children[0].rotation.y += dt * 1.8;
      }
    }
    this.npcManager.update(dt, pPos, qm);
  }
}
