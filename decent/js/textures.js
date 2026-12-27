// Procedural 128x128 90s Pixel-Art Texture Array Generator (matches Swift ProceduralTextures.swift)

export const TEX_SIZE = 128;
export const TEX_COUNT = 14;

export const TEX = {
  mineWallRust: 0,
  mineRockBasalt: 1,
  mineHazardTrim: 2,
  mineGrateFloor: 3,
  mineDoorBlast: 4,
  mineEnergyBay: 5,
  mineLava: 6,
  reactorCore: 7,
  wipeoutTrack: 8,
  wipeoutBoostPad: 9,
  wipeoutKerb: 10,
  wipeoutCanyon: 11,
  robotHull: 12,
  cratePowerup: 13,
};

function hash2D(x, y, seed = 0) {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n & 0x7fffffff) / 0x7fffffff;
}

function valueNoise(x, y, period, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);
  const ab = a + (b - a) * u;
  const cd = c + (d - c) * u;
  return ab + (cd - ab) * v;
}

function fbm(u, v, baseFreq, seed) {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  for (let oct = 0; oct < 4; oct++) {
    sum += amp * valueNoise(u * freq, v * freq, freq, seed + oct * 31);
    freq *= 2;
    amp *= 0.5;
  }
  return sum;
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.floor(v * 255)));
}

export function generateTextureAtlasArrays() {
  const s = TEX_SIZE;
  const layerBytes = s * s * 4;
  const albedoAll = new Uint8Array(layerBytes * TEX_COUNT);
  const surfaceAll = new Uint8Array(layerBytes * TEX_COUNT);

  for (let id = 0; id < TEX_COUNT; id++) {
    const baseOff = id * layerBytes;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const qx = x >> 1;
        const qy = y >> 1;
        const idx = baseOff + (y * s + x) * 4;

        let r = 0.5, g = 0.5, b = 0.5;
        let height = 0.5, spec = 0.25, emissive = 0.0;

        switch (id) {
          case TEX.mineWallRust: {
            const n = fbm(qx / 64, qy / 64, 6, 11);
            const px = qx % 32, py = qy % 32;
            const seam = px === 0 || py === 0 || px === 31 || py === 31;
            const bevel = px === 1 || py === 1;
            const rivet = (px === 4 || px === 27) && (py === 4 || py === 27);
            const rust = Math.max(0, fbm(u, v, 4, 99) - 0.52) * 1.9;
            r = 0.36 + n * 0.16 + rust * 0.38;
            g = 0.33 + n * 0.14 + rust * 0.14;
            b = 0.31 + n * 0.14;
            height = 0.55 + n * 0.25;
            spec = 0.38 - rust * 0.25;
            if (seam) { r *= 0.35; g *= 0.35; b *= 0.35; height = 0.12; }
            else if (bevel) { r *= 1.25; g *= 1.25; b *= 1.25; height = 0.78; }
            if (rivet) { r = 0.72; g = 0.74; b = 0.78; height = 0.95; spec = 0.85; }
            if ((qx > 6 && qx < 22 && qy === 16) || (qx > 38 && qx < 56 && qy === 48)) {
              r = 0.86; g = 0.55; b = 0.12;
            }
            break;
          }
          case TEX.mineRockBasalt: {
            const n1 = fbm(qx / 64, qy / 64, 5, 23);
            const n2 = fbm(qx / 64, qy / 64, 12, 57);
            const ridge = 1.0 - Math.abs(n1 * 2.0 - 1.0);
            const ore = n2 > 0.74 && n1 < 0.45;
            r = 0.22 + ridge * 0.22 + (ore ? 0.32 : 0);
            g = 0.20 + ridge * 0.18 + (ore ? 0.16 : 0);
            b = 0.24 + ridge * 0.20;
            height = ridge * 0.8 + n2 * 0.2;
            spec = ore ? 0.75 : 0.12;
            emissive = ore ? 0.28 : 0.0;
            break;
          }
          case TEX.mineHazardTrim: {
            const border = qy < 8 || qy > 55;
            const diag = Math.floor((qx + qy) / 8) % 2 === 0;
            const grime = fbm(u, v, 8, 37) * 0.18;
            if (border) { r = 0.28 - grime; g = 0.30 - grime; b = 0.34 - grime; height = 0.82; spec = 0.65; }
            else if (diag) { r = 0.94 - grime; g = 0.68 - grime; b = 0.08; height = 0.55; spec = 0.42; }
            else { r = 0.09; g = 0.09; b = 0.11; height = 0.45; spec = 0.25; }
            break;
          }
          case TEX.mineGrateFloor: {
            const gx = qx % 8, gy = qy % 8;
            const bar = gx === 0 || gy === 0 || gx === 7 || gy === 7;
            const inner = gx === 4 || gy === 4;
            const led = (qx === 16 && qy === 16) || (qx === 48 && qy === 48);
            const metal = 0.34 + hash2D(qx, qy, 71) * 0.08;
            if (led) { r = 0.2; g = 0.95; b = 1.0; height = 0.95; emissive = 1.0; spec = 0.9; }
            else if (bar) { r = metal * 1.15; g = metal * 1.18; b = metal * 1.24; height = 0.86; spec = 0.72; }
            else if (inner) { r = metal * 0.72; g = metal * 0.75; b = metal * 0.8; height = 0.52; spec = 0.45; }
            else { r = 0.07; g = 0.09; b = 0.11; height = 0.08; spec = 0.1; }
            break;
          }
          case TEX.mineDoorBlast: {
            const dx = Math.abs(qx - 31.5), dy = Math.abs(qy - 31.5);
            const frame = qx < 6 || qx > 57 || qy < 6 || qy > 57;
            const split = dx < 1.8;
            const ring = (dx * dx + dy * dy) < 130 && (dx * dx + dy * dy) > 65;
            const core = dx < 5 && dy < 5;
            if (core) { r = 0.15; g = 0.92; b = 1.0; height = 0.9; emissive = 1.0; spec = 0.9; }
            else if (ring) { r = 0.95; g = 0.38; b = 0.10; height = 0.82; emissive = 0.45; spec = 0.7; }
            else if (split) { r = 0.05; g = 0.06; b = 0.08; height = 0.1; }
            else if (frame) {
              const haz = Math.floor((qx + qy) / 6) % 2 === 0;
              r = haz ? 0.88 : 0.15; g = haz ? 0.60 : 0.16; b = haz ? 0.10 : 0.18; height = 0.85; spec = 0.5;
            } else {
              const rib = (qy % 12 < 2) ? 0.75 : 1.0;
              r = 0.30 * rib; g = 0.34 * rib; b = 0.40 * rib; height = 0.65 * rib; spec = 0.55;
            }
            break;
          }
          case TEX.mineEnergyBay: {
            const hex = Math.abs(Math.sin((qx / 16) * Math.PI) * Math.cos((qy / 16) * Math.PI));
            const pulse = 0.5 + 0.5 * Math.sin((u + v) * Math.PI * 6);
            const grid = qx % 16 === 0 || qy % 16 === 0;
            r = grid ? 0.12 : 0.12 + 0.25 * hex + 0.15 * pulse;
            g = grid ? 0.45 : 0.68 + 0.32 * hex;
            b = grid ? 0.65 : 0.95;
            height = grid ? 0.25 : 0.55 + 0.4 * hex;
            emissive = grid ? 0.2 : 0.65 + 0.35 * hex;
            spec = 0.8;
            break;
          }
          case TEX.mineLava: {
            const n = fbm(u, v, 5, 88);
            const vein = Math.pow(Math.max(0, 1.0 - Math.abs(n * 2.0 - 1.0) * 1.65), 1.4);
            r = 0.22 + vein * 0.78;
            g = 0.05 + vein * 0.62;
            b = 0.02 + Math.max(0, vein - 0.65) * 0.9;
            height = 0.3 + (1.0 - vein) * 0.6;
            emissive = Math.min(1.0, vein * 1.25);
            spec = 0.15;
            break;
          }
          case TEX.reactorCore: {
            const dx = (qx - 31.5) / 32.0, dy = (qy - 31.5) / 32.0;
            const dist = Math.hypot(dx, dy);
            const ring = Math.abs(Math.sin(dist * Math.PI * 5.0));
            if (Math.abs(dx) < 0.12 || Math.abs(dy) < 0.12) {
              r = 0.26; g = 0.28; b = 0.34; height = 0.88; spec = 0.82;
            } else {
              r = 0.95; g = 0.22 + ring * 0.65; b = 0.10 + ring * 0.45;
              height = 0.4 + ring * 0.5; emissive = 0.7 + ring * 0.3; spec = 0.75;
            }
            break;
          }
          case TEX.wipeoutTrack: {
            const n = hash2D(qx, qy, 13) * 0.06;
            const panel = qy % 16 === 0;
            const sideRail = qx < 4 || qx > 59;
            const centerLine = qx >= 30 && qx <= 33 && (qy % 16) < 9;
            const edgeLine = qx === 8 || qx === 55;
            if (sideRail) { r = 0.18; g = 0.22; b = 0.30; height = 0.9; spec = 0.7; }
            else if (centerLine) { r = 0.88; g = 0.92; b = 0.98; height = 0.65; emissive = 0.35; spec = 0.6; }
            else if (edgeLine) { r = 0.15; g = 0.78; b = 0.96; height = 0.65; emissive = 0.55; spec = 0.7; }
            else {
              const tone = panel ? 0.14 : 0.21 + n;
              r = tone; g = tone * 1.05; b = tone * 1.18;
              height = panel ? 0.32 : 0.55 + n; spec = 0.48;
            }
            break;
          }
          case TEX.wipeoutBoostPad: {
            const cx = Math.abs(qx - 31.5);
            const chev = Math.floor(qy + cx * 0.95) % 16;
            const isArrow = chev < 8 && cx < 26;
            const rim = qx < 5 || qx > 58;
            if (rim) { r = 0.15; g = 0.18; b = 0.25; height = 0.85; spec = 0.7; }
            else if (isArrow) {
              const band = Math.floor(qy / 16) % 2 === 0;
              r = band ? 0.12 : 1.0; g = band ? 0.96 : 0.22; b = band ? 1.0 : 0.86;
              height = 0.85; emissive = 1.0; spec = 0.95;
            } else { r = 0.08; g = 0.10; b = 0.16; height = 0.4; spec = 0.4; }
            break;
          }
          case TEX.wipeoutKerb: {
            const stripe = Math.floor(qy / 8) % 2 === 0;
            const topCap = qx < 10 || qx > 53;
            if (topCap) { r = 0.24; g = 0.26; b = 0.32; height = 0.9; spec = 0.6; }
            else if (stripe) { r = 0.92; g = 0.16; b = 0.16; height = 0.7; spec = 0.45; }
            else { r = 0.92; g = 0.92; b = 0.94; height = 0.7; spec = 0.45; }
            break;
          }
          case TEX.wipeoutCanyon: {
            const strata = Math.sin(v * Math.PI * 10 + fbm(u, v, 4, 41) * 3.0) * 0.5 + 0.5;
            const grit = fbm(qx / 64, qy / 64, 10, 63);
            r = 0.36 + strata * 0.28 + grit * 0.12;
            g = 0.18 + strata * 0.16 + grit * 0.08;
            b = 0.24 + (1.0 - strata) * 0.16;
            height = 0.35 + strata * 0.45 + grit * 0.2; spec = 0.14;
            break;
          }
          case TEX.robotHull: {
            const panel = qx % 16 === 0 || qy % 16 === 0;
            const visor = qy >= 26 && qy <= 34 && qx >= 18 && qx <= 46;
            const accent = qy >= 10 && qy <= 15;
            if (visor) { r = 1.0; g = 0.24; b = 0.12; height = 0.92; emissive = 0.95; spec = 0.9; }
            else if (accent) { r = 0.88; g = 0.48; b = 0.12; height = 0.75; spec = 0.65; }
            else {
              const steel = panel ? 0.18 : 0.44 + hash2D(qx, qy, 17) * 0.08;
              r = steel; g = steel * 1.04; b = steel * 1.12;
              height = panel ? 0.25 : 0.72; spec = 0.78;
            }
            break;
          }
          case TEX.cratePowerup: {
            const border = qx < 6 || qx > 57 || qy < 6 || qy > 57;
            const cross = (Math.abs(qx - 32) < 5 && Math.abs(qy - 32) < 16) || (Math.abs(qy - 32) < 5 && Math.abs(qx - 32) < 16);
            if (cross) { r = 0.20; g = 1.0; b = 0.42; height = 0.9; emissive = 0.9; spec = 0.8; }
            else if (border) { r = 0.78; g = 0.56; b = 0.16; height = 0.85; spec = 0.65; }
            else { r = 0.20; g = 0.26; b = 0.34; height = 0.55; spec = 0.5; }
            break;
          }
        }

        albedoAll[idx] = clampByte(r);
        albedoAll[idx + 1] = clampByte(g);
        albedoAll[idx + 2] = clampByte(b);
        albedoAll[idx + 3] = 255;

        surfaceAll[idx] = clampByte(height);
        surfaceAll[idx + 1] = clampByte(spec);
        surfaceAll[idx + 2] = clampByte(emissive);
        surfaceAll[idx + 3] = 255;
      }
    }
  }

  return { albedoAll, surfaceAll };
}
