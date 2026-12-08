import * as THREE from 'three';
import { createRNG } from './worldData';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface ProceduralTextureBank {
  terrainDetail: PBRTextureSet;
  stoneMasonry: PBRTextureSet;
  plasterWall: PBRTextureSet;
  timberWood: PBRTextureSet;
  roofShingles: PBRTextureSet;
  treeBark: PBRTextureSet;
  brushedSteel: PBRTextureSet;
  cobblestone: PBRTextureSet;
  softGlowSprite: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates tileable subtle terrain detail (blades, pebbles, organic soil micro-relief)
 * designed to multiply cleanly with multi-biome vertex colors without muddying them.
 */
function buildTerrainDetail(aniso: number): PBRTextureSet {
  const size = 256;
  const [cCol, ctxC] = makeCanvas(size);
  const [cBmp, ctxB] = makeCanvas(size);
  const [cRgh, ctxR] = makeCanvas(size);
  const rng = createRNG(1017);

  ctxC.fillStyle = '#e7e7e7';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#d6d6d6';
  ctxR.fillRect(0, 0, size, size);

  // Broad soft organic blotches for ground roughness & shade variation
  for (let i = 0; i < 95; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 10 + rng() * 28;
    const shade = Math.floor(210 + rng() * 42);
    const bVal = Math.floor(105 + rng() * 52);
    const rVal = Math.floor(195 + rng() * 52);

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        ctxC.fillStyle = `rgba(${shade},${shade},${shade},0.22)`;
        ctxC.beginPath();
        ctxC.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctxC.fill();

        ctxB.fillStyle = `rgba(${bVal},${bVal},${bVal},0.25)`;
        ctxB.beginPath();
        ctxB.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctxB.fill();

        ctxR.fillStyle = `rgba(${rVal},${rVal},${rVal},0.28)`;
        ctxR.beginPath();
        ctxR.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctxR.fill();
      }
    }
  }

  // Fine mineral specks & grass blade strokes
  for (let i = 0; i < 900; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 1 + rng() * 2.5;
    const h = 2 + rng() * 5;
    const bright = rng() > 0.45;
    ctxC.fillStyle = bright ? 'rgba(255,255,255,0.16)' : 'rgba(130,130,130,0.16)';
    ctxC.fillRect(x, y, w, h);
    ctxB.fillStyle = bright ? 'rgba(220,220,220,0.3)' : 'rgba(48,48,48,0.28)';
    ctxB.fillRect(x, y, w, h);
  }

  return {
    map: finalizeTexture(cCol, true, 46, 46, aniso),
    bumpMap: finalizeTexture(cBmp, false, 46, 46, aniso),
    roughnessMap: finalizeTexture(cRgh, false, 46, 46, aniso),
  };
}

/**
 * Tileable ashlar stone masonry for cottage foundations, chimneys, waystone arch & fortress walls.
 */
function buildStoneMasonry(aniso: number): PBRTextureSet {
  const size = 256;
  const [cCol, ctxC] = makeCanvas(size);
  const [cBmp, ctxB] = makeCanvas(size);
  const [cRgh, ctxR] = makeCanvas(size);
  const rng = createRNG(2049);

  // Dark recessed mortar bed
  ctxC.fillStyle = '#4e5057';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#262626';
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#f2f2f2';
  ctxR.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  const mortar = 3;

  for (let row = 0; row < rows; row++) {
    const cols = 4;
    const colW = size / cols;
    const offset = row % 2 === 0 ? 0 : colW * 0.5;
    for (let col = -1; col <= cols; col++) {
      const bx = col * colW + offset;
      const by = row * rowH;
      const bw = colW - mortar;
      const bh = rowH - mortar;

      const base = 132 + Math.floor((rng() - 0.5) * 34);
      const warm = Math.floor((rng() - 0.5) * 14);
      ctxC.fillStyle = `rgb(${base + warm},${base + Math.floor(warm * 0.5)},${base - warm + 6})`;
      ctxC.fillRect(bx + mortar * 0.5, by + mortar * 0.5, bw, bh);

      // Subtle beveled top highlight & bottom shade on each stone block
      ctxC.fillStyle = 'rgba(255,255,255,0.14)';
      ctxC.fillRect(bx + mortar * 0.5, by + mortar * 0.5, bw, 3);
      ctxC.fillStyle = 'rgba(0,0,0,0.18)';
      ctxC.fillRect(bx + mortar * 0.5, by + bh - 2, bw, 3);

      const bTone = 175 + Math.floor((rng() - 0.5) * 38);
      ctxB.fillStyle = `rgb(${bTone},${bTone},${bTone})`;
      ctxB.fillRect(bx + mortar * 0.5, by + mortar * 0.5, bw, bh);

      const rTone = 178 + Math.floor((rng() - 0.5) * 44);
      ctxR.fillStyle = `rgb(${rTone},${rTone},${rTone})`;
      ctxR.fillRect(bx + mortar * 0.5, by + mortar * 0.5, bw, bh);
    }
  }

  // Stone grain pitting
  for (let i = 0; i < 650; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = 1 + rng() * 2.4;
    const dark = rng() > 0.5;
    ctxC.fillStyle = dark ? 'rgba(20,22,28,0.16)' : 'rgba(240,242,248,0.12)';
    ctxC.fillRect(x, y, s, s);
    ctxB.fillStyle = dark ? 'rgba(30,30,30,0.22)' : 'rgba(245,245,245,0.2)';
    ctxB.fillRect(x, y, s, s);
  }

  return {
    map: finalizeTexture(cCol, true, 2, 2, aniso),
    bumpMap: finalizeTexture(cBmp, false, 2, 2, aniso),
    roughnessMap: finalizeTexture(cRgh, false, 2, 2, aniso),
  };
}

/**
 * Warm wattle-and-daub plaster stucco for medieval cottage walls.
 */
function buildPlasterWall(aniso: number): PBRTextureSet {
  const size = 256;
  const [cCol, ctxC] = makeCanvas(size);
  const [cBmp, ctxB] = makeCanvas(size);
  const [cRgh, ctxR] = makeCanvas(size);
  const rng = createRNG(3311);

  ctxC.fillStyle = '#ebe1cc';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#888888';
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#dcdcdc';
  ctxR.fillRect(0, 0, size, size);

  for (let i = 0; i < 160; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 8 + rng() * 24;
    const tone = rng() > 0.5 ? 'rgba(255,248,232,0.18)' : 'rgba(176,158,132,0.16)';
    ctxC.fillStyle = tone;
    ctxC.beginPath();
    ctxC.arc(x, y, r, 0, Math.PI * 2);
    ctxC.fill();

    const bv = Math.floor(110 + rng() * 50);
    ctxB.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
    ctxB.beginPath();
    ctxB.arc(x, y, r * 0.8, 0, Math.PI * 2);
    ctxB.fill();

    const rv = Math.floor(200 + rng() * 44);
    ctxR.fillStyle = `rgba(${rv},${rv},${rv},0.24)`;
    ctxR.beginPath();
    ctxR.arc(x, y, r, 0, Math.PI * 2);
    ctxR.fill();
  }

  return {
    map: finalizeTexture(cCol, true, 2, 2, aniso),
    bumpMap: finalizeTexture(cBmp, false, 2, 2, aniso),
    roughnessMap: finalizeTexture(cRgh, false, 2, 2, aniso),
  };
}

/**
 * Tileable seasoned timber & wood planks for beams, doors, fences, and bedroom floorboards.
 */
function buildTimberWood(aniso: number): PBRTextureSet {
  const size = 256;
  const [cCol, ctxC] = makeCanvas(size);
  const [cBmp, ctxB] = makeCanvas(size);
  const [cRgh, ctxR] = makeCanvas(size);
  const rng = createRNG(4123);

  ctxC.fillStyle = '#8a6244';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#909090';
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#c8c8c8';
  ctxR.fillRect(0, 0, size, size);

  const planks = 6;
  const pH = size / planks;
  for (let p = 0; p < planks; p++) {
    const py = p * pH;
    const shift = Math.floor((rng() - 0.5) * 26);
    ctxC.fillStyle = `rgb(${132 + shift},${94 + Math.floor(shift * 0.7)},${64 + Math.floor(shift * 0.5)})`;
    ctxC.fillRect(0, py + 1.5, size, pH - 2.5);

    // Grain streaks
    for (let s = 0; s < 22; s++) {
      const sy = py + 2 + rng() * (pH - 4);
      const dark = rng() > 0.35;
      ctxC.fillStyle = dark ? 'rgba(42,24,12,0.18)' : 'rgba(218,178,136,0.12)';
      ctxC.fillRect(0, sy, size, 1 + rng() * 1.6);

      ctxB.fillStyle = dark ? 'rgba(70,70,70,0.28)' : 'rgba(180,180,180,0.22)';
      ctxB.fillRect(0, sy, size, 1.2);
    }

    // Plank seam groove
    ctxC.fillStyle = 'rgba(28,16,8,0.65)';
    ctxC.fillRect(0, py, size, 2);
    ctxB.fillStyle = '#1d1d1d';
    ctxB.fillRect(0, py, size, 2.5);
    ctxR.fillStyle = '#efefef';
    ctxR.fillRect(0, py, size, 2.5);
  }

  return {
    map: finalizeTexture(cCol, true, 2, 2, aniso),
    bumpMap: finalizeTexture(cBmp, false, 2, 2, aniso),
    roughnessMap: finalizeTexture(cRgh, false, 2, 2, aniso),
  };
}

/**
 * Neutral-toned overlapping medieval roof shingles (tinted per cottage via material.color).
 */
function buildRoofShingles(aniso: number): PBRTextureSet {
  const size = 256;
  const [cCol, ctxC] = makeCanvas(size);
  const [cBmp, ctxB] = makeCanvas(size);
  const [cRgh, ctxR] = makeCanvas(size);
  const rng = createRNG(5501);

  ctxC.fillStyle = '#9c9c9c';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#404040';
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#d4d4d4';
  ctxR.fillRect(0, 0, size, size);

  const rows = 10;
  const cols = 8;
  const rH = size / rows;
  const cW = size / cols;

  for (let r = 0; r < rows; r++) {
    const ox = r % 2 === 0 ? 0 : cW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * cW + ox;
      const y = r * rH;
      const tone = 198 + Math.floor((rng() - 0.5) * 44);
      ctxC.fillStyle = `rgb(${tone},${tone},${tone})`;
      ctxC.fillRect(x + 1, y + 1, cW - 2, rH - 2);
      // Shingle bottom overlap shadow
      ctxC.fillStyle = 'rgba(0,0,0,0.28)';
      ctxC.fillRect(x + 1, y + rH - 4, cW - 2, 4);

      const bv = 165 + Math.floor((rng() - 0.5) * 35);
      ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxB.fillRect(x + 1, y + 1, cW - 2, rH - 3);
      ctxB.fillStyle = '#1e1e1e';
      ctxB.fillRect(x + 1, y + rH - 3, cW - 2, 3);

      const rv = 175 + Math.floor((rng() - 0.5) * 45);
      ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
      ctxR.fillRect(x + 1, y + 1, cW - 2, rH - 2);
    }
  }

  return {
    map: finalizeTexture(cCol, true, 3, 2, aniso),
    bumpMap: finalizeTexture(cBmp, false, 3, 2, aniso),
    roughnessMap: finalizeTexture(cRgh, false, 3, 2, aniso),
  };
}

/**
 * Deeply furrowed vertical tree bark (neutral enough to tint for birch, oak, or dark pine).
 */
function buildTreeBark(aniso: number): PBRTextureSet {
  const size = 256;
  const [cCol, ctxC] = makeCanvas(size);
  const [cBmp, ctxB] = makeCanvas(size);
  const [cRgh, ctxR] = makeCanvas(size);
  const rng = createRNG(6703);

  ctxC.fillStyle = '#c8c4bc';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#888888';
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#e0e0e0';
  ctxR.fillRect(0, 0, size, size);

  for (let i = 0; i < 240; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 1.5 + rng() * 5;
    const h = 18 + rng() * 52;
    const dark = rng() > 0.35;
    ctxC.fillStyle = dark ? 'rgba(62,56,48,0.34)' : 'rgba(246,242,236,0.22)';
    ctxC.fillRect(x, y, w, h);
    ctxB.fillStyle = dark ? 'rgba(32,32,32,0.45)' : 'rgba(218,218,218,0.35)';
    ctxB.fillRect(x, y, w, h);
  }

  return {
    map: finalizeTexture(cCol, true, 2, 3, aniso),
    bumpMap: finalizeTexture(cBmp, false, 2, 3, aniso),
    roughnessMap: finalizeTexture(cRgh, false, 2, 3, aniso),
  };
}

/**
 * Anisotropic brushed steel texture for sword blades & plate armor.
 */
function buildBrushedSteel(aniso: number): PBRTextureSet {
  const size = 128;
  const [cCol, ctxC] = makeCanvas(size);
  const [cBmp, ctxB] = makeCanvas(size);
  const [cRgh, ctxR] = makeCanvas(size);
  const rng = createRNG(7891);

  ctxC.fillStyle = '#e6ecf5';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#484848';
  ctxR.fillRect(0, 0, size, size);

  for (let i = 0; i < 320; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const h = 12 + rng() * 44;
    const bright = rng() > 0.5;
    ctxC.fillStyle = bright ? 'rgba(255,255,255,0.16)' : 'rgba(120,136,160,0.16)';
    ctxC.fillRect(x, y, 1.2, h);
    ctxB.fillStyle = bright ? 'rgba(172,172,172,0.28)' : 'rgba(84,84,84,0.28)';
    ctxB.fillRect(x, y, 1.2, h);
    ctxR.fillStyle = bright ? 'rgba(42,42,42,0.3)' : 'rgba(98,98,98,0.3)';
    ctxR.fillRect(x, y, 1.2, h);
  }

  return {
    map: finalizeTexture(cCol, true, 1, 2, aniso),
    bumpMap: finalizeTexture(cBmp, false, 1, 2, aniso),
    roughnessMap: finalizeTexture(cRgh, false, 1, 2, aniso),
  };
}

/**
 * Radial / courtyard cobblestone pattern for Elderbrook central plaza & Summit Arena floor.
 */
function buildCobblestone(aniso: number): PBRTextureSet {
  const size = 256;
  const [cCol, ctxC] = makeCanvas(size);
  const [cBmp, ctxB] = makeCanvas(size);
  const [cRgh, ctxR] = makeCanvas(size);
  const rng = createRNG(8821);

  // Recessed stone mortar bed
  ctxC.fillStyle = '#383b42';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#1f1f1f';
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#f0f0f0';
  ctxR.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 6;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = 3;

  const drawRoundedPaver = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
  };

  for (let row = 0; row < rows; row++) {
    const offset = row % 2 === 0 ? 0 : colW * 0.5;
    for (let col = -1; col <= cols; col++) {
      const jitterX = (rng() - 0.5) * 3;
      const bx = col * colW + offset + gap * 0.5 + jitterX;
      const by = row * rowH + gap * 0.5;
      const bw = colW - gap;
      const bh = rowH - gap;
      const rad = 4.5;

      const tone = 112 + Math.floor((rng() - 0.5) * 30);
      const warm = Math.floor((rng() - 0.5) * 14);
      ctxC.fillStyle = `rgb(${tone + warm},${tone + Math.floor(warm * 0.45)},${tone - warm + 8})`;
      drawRoundedPaver(ctxC, bx, by, bw, bh, rad);

      // Subtle stone top bevel highlight & lower shadow lip
      ctxC.fillStyle = 'rgba(255,255,255,0.12)';
      ctxC.fillRect(bx + 3, by + 1.5, bw - 6, 2.5);
      ctxC.fillStyle = 'rgba(0,0,0,0.20)';
      ctxC.fillRect(bx + 3, by + bh - 3.5, bw - 6, 2.5);

      const bv = 178 + Math.floor((rng() - 0.5) * 34);
      ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
      drawRoundedPaver(ctxB, bx, by, bw, bh, rad);

      const rv = 158 + Math.floor((rng() - 0.5) * 44);
      ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
      drawRoundedPaver(ctxR, bx, by, bw, bh, rad);
    }
  }

  // Fine stone mineral speckle
  for (let i = 0; i < 650; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = 1 + rng() * 2;
    ctxC.fillStyle = rng() > 0.5 ? 'rgba(240,245,255,0.1)' : 'rgba(20,24,30,0.14)';
    ctxC.fillRect(x, y, s, s);
  }

  return {
    map: finalizeTexture(cCol, true, 3.5, 3.5, aniso),
    bumpMap: finalizeTexture(cBmp, false, 3.5, 3.5, aniso),
    roughnessMap: finalizeTexture(cRgh, false, 3.5, 3.5, aniso),
  };
}

function buildSoftGlowSprite(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.28, 'rgba(255,250,230,0.75)');
  grad.addColorStop(0.65, 'rgba(255,235,190,0.18)');
  grad.addColorStop(1.0, 'rgba(255,220,160,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureBank(maxAnisotropy: number): ProceduralTextureBank {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy || 4));
  const terrainDetail = buildTerrainDetail(aniso);
  const stoneMasonry = buildStoneMasonry(aniso);
  const plasterWall = buildPlasterWall(aniso);
  const timberWood = buildTimberWood(aniso);
  const roofShingles = buildRoofShingles(aniso);
  const treeBark = buildTreeBark(aniso);
  const brushedSteel = buildBrushedSteel(aniso);
  const cobblestone = buildCobblestone(aniso);
  const softGlowSprite = buildSoftGlowSprite();

  const allSets = [
    terrainDetail,
    stoneMasonry,
    plasterWall,
    timberWood,
    roofShingles,
    treeBark,
    brushedSteel,
    cobblestone,
  ];

  return {
    terrainDetail,
    stoneMasonry,
    plasterWall,
    timberWood,
    roofShingles,
    treeBark,
    brushedSteel,
    cobblestone,
    softGlowSprite,
    dispose: () => {
      for (const s of allSets) {
        s.map.dispose();
        s.bumpMap.dispose();
        s.roughnessMap.dispose();
      }
      softGlowSprite.dispose();
    },
  };
}
