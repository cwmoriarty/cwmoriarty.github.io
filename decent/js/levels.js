// Wipeout XL Canyon Spline Track + Descent Portal-Culled 6-DOF Mines (mirrors Swift LevelData.swift)
import { TEX } from './textures.js';

function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }
function lerp(a, b, t) { return a + (b - a) * t; }
function v3(x, y, z) { return [x, y, z]; }
function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function mul(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function cross(a, b) { return [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]]; }
function norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0]/l, a[1]/l, a[2]/l]; }

// Push vertex into flat Float32 layout: [px,py,pz, nx,ny,nz, u,v, r,g,b,a, texIndex, emissive] = 14 floats
export function pushVertex(arr, p, n, uv, col, texIndex, emissive) {
  arr.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], col[0], col[1], col[2], col[3], texIndex, emissive);
}

export function pushQuad(arr, p0, p1, p2, p3, uv0, uv1, uv2, uv3, col, texIndex, emissive = 0) {
  const n = norm(cross(sub(p1, p0), sub(p2, p0)));
  pushVertex(arr, p0, n, uv0, col, texIndex, emissive);
  pushVertex(arr, p1, n, uv1, col, texIndex, emissive);
  pushVertex(arr, p2, n, uv2, col, texIndex, emissive);
  pushVertex(arr, p0, n, uv0, col, texIndex, emissive);
  pushVertex(arr, p2, n, uv2, col, texIndex, emissive);
  pushVertex(arr, p3, n, uv3, col, texIndex, emissive);
}

export class WipeoutTrack {
  constructor() {
    const count = 200;
    const raw = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const z = -t * 1550;
      const x = Math.sin(t * Math.PI * 2.6) * 140 + Math.sin(t * Math.PI * 6.2) * 36;
      let y = Math.sin(t * Math.PI * 3.5) * 28 + Math.cos(t * Math.PI * 1.4) * 16;
      if (t > 0.72) {
        const dive = (t - 0.72) / 0.28;
        y -= dive * dive * 42;
      }
      raw.push([x, y, z]);
    }

    const boostSet = new Set([8, 22, 48, 76, 108, 138, 166, 184]);
    this.samples = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const prev = raw[Math.max(0, i - 1)];
      const next = raw[Math.min(count - 1, i + 1)];
      const fwd = norm(sub(next, prev));
      const flatRight = norm(cross(fwd, [0, 1, 0]));
      const prev2 = raw[Math.max(0, i - 3)];
      const next2 = raw[Math.min(count - 1, i + 3)];
      const d1 = norm(sub(raw[i], prev2));
      const d2 = norm(sub(next2, raw[i]));
      const turnCross = cross(d1, d2)[1];
      const bank = clamp(turnCross * 4.5, -0.45, 0.45);
      const cb = Math.cos(bank), sb = Math.sin(bank);
      const flatUp = cross(flatRight, fwd);
      const right = norm(add(mul(flatRight, cb), mul(flatUp, sb)));
      const up = norm(cross(right, fwd));
      const isTunnel = t >= 0.70;
      const halfWidth = isTunnel ? 13.5 : 15.0;
      let boostLane = null;
      if (boostSet.has(i) || boostSet.has(i - 1)) {
        const slot = Math.floor(i / 25) % 3;
        boostLane = slot === 0 ? -0.45 : (slot === 1 ? 0.0 : 0.45);
      }
      this.samples.push({ t, position: raw[i], forward: fwd, right, up, bank, halfWidth, isTunnel, boostLane });
    }

    this.meshData = this.buildMesh();
  }

  sample(t) {
    const c = clamp(t, 0, 1);
    const fIdx = c * (this.samples.length - 1);
    const i0 = Math.min(Math.floor(fIdx), this.samples.length - 2);
    const frac = fIdx - i0;
    const a = this.samples[i0];
    const b = this.samples[i0 + 1];
    const pos = [lerp(a.position[0], b.position[0], frac), lerp(a.position[1], b.position[1], frac), lerp(a.position[2], b.position[2], frac)];
    const fwd = norm([lerp(a.forward[0], b.forward[0], frac), lerp(a.forward[1], b.forward[1], frac), lerp(a.forward[2], b.forward[2], frac)]);
    const right = norm([lerp(a.right[0], b.right[0], frac), lerp(a.right[1], b.right[1], frac), lerp(a.right[2], b.right[2], frac)]);
    const up = norm(cross(right, fwd));
    return {
      t: c,
      position: pos,
      forward: fwd,
      right,
      up,
      halfWidth: lerp(a.halfWidth, b.halfWidth, frac),
      isTunnel: frac < 0.5 ? a.isTunnel : b.isTunnel,
      boostLane: a.boostLane ?? b.boostLane,
    };
  }

  buildMesh() {
    const v = [];
    const white = [1, 1, 1, 1];
    const canyonTint = [0.92, 0.78, 0.75, 1];
    const railTint = [0.85, 0.90, 1.0, 1];

    for (let i = 0; i < this.samples.length - 1; i++) {
      const a = this.samples[i];
      const b = this.samples[i + 1];
      const v0 = i * 0.5, v1 = (i + 1) * 0.5;

      const al = sub(a.position, mul(a.right, a.halfWidth));
      const ar = add(a.position, mul(a.right, a.halfWidth));
      const bl = sub(b.position, mul(b.right, b.halfWidth));
      const br = add(b.position, mul(b.right, b.halfWidth));
      pushQuad(v, al, ar, br, bl, [0, v0], [1, v0], [1, v1], [0, v1], white, TEX.wipeoutTrack, 0.05);

      if (a.boostLane !== null) {
        const padW = 3.2;
        const ac = add(add(a.position, mul(a.right, a.boostLane * a.halfWidth * 0.65)), mul(a.up, 0.08));
        const bc = add(add(b.position, mul(b.right, a.boostLane * b.halfWidth * 0.65)), mul(b.up, 0.08));
        pushQuad(v, sub(ac, mul(a.right, padW)), add(ac, mul(a.right, padW)), add(bc, mul(b.right, padW)), sub(bc, mul(b.right, padW)),
          [0, 0], [1, 0], [1, 1], [0, 1], white, TEX.wipeoutBoostPad, 0.95);
      }

      const kH = 2.6, kW = 2.4;
      const alOut = add(sub(al, mul(a.right, kW)), mul(a.up, kH));
      const blOut = add(sub(bl, mul(b.right, kW)), mul(b.up, kH));
      pushQuad(v, alOut, al, bl, blOut, [0, v0], [1, v0], [1, v1], [0, v1], railTint, TEX.wipeoutKerb, 0.08);

      const arOut = add(add(ar, mul(a.right, kW)), mul(a.up, kH));
      const brOut = add(add(br, mul(b.right, kW)), mul(b.up, kH));
      pushQuad(v, ar, arOut, brOut, br, [0, v0], [1, v0], [1, v1], [0, v1], railTint, TEX.wipeoutKerb, 0.08);

      if (a.isTunnel) {
        const roofH = 16.0;
        const alTop = add(sub(al, mul(a.right, 1.5)), mul(a.up, roofH));
        const arTop = add(add(ar, mul(a.right, 1.5)), mul(a.up, roofH));
        const blTop = add(sub(bl, mul(b.right, 1.5)), mul(b.up, roofH));
        const brTop = add(add(br, mul(b.right, 1.5)), mul(b.up, roofH));
        pushQuad(v, alOut, blOut, blTop, alTop, [0, v0], [1, v0], [1, v1], [0, v1], white, TEX.mineWallRust, 0.0);
        pushQuad(v, arTop, brTop, brOut, arOut, [0, v0], [1, v0], [1, v1], [0, v1], white, TEX.mineWallRust, 0.0);
        pushQuad(v, alTop, blTop, brTop, arTop, [0, v0], [1, v0], [1, v1], [0, v1], [0.8, 0.85, 0.95, 1], TEX.mineGrateFloor, 0.12);
      } else {
        const wallH = 44.0, wallSpan = 22.0;
        const clTop = add(sub(al, mul(a.right, wallSpan)), mul(a.up, wallH));
        const dlTop = add(sub(bl, mul(b.right, wallSpan)), mul(b.up, wallH));
        pushQuad(v, alOut, blOut, dlTop, clTop, [0, v0 * 0.4], [1, v0 * 0.4], [1, v1 * 0.4], [0, v1 * 0.4], canyonTint, TEX.wipeoutCanyon, 0.0);

        const crTop = add(add(ar, mul(a.right, wallSpan)), mul(a.up, wallH));
        const drTop = add(add(br, mul(b.right, wallSpan)), mul(b.up, wallH));
        pushQuad(v, crTop, drTop, brOut, arOut, [0, v0 * 0.4], [1, v0 * 0.4], [1, v1 * 0.4], [0, v1 * 0.4], canyonTint, TEX.wipeoutCanyon, 0.0);

        if (i % 18 === 8) {
          const gL = add(alOut, mul(a.up, 12.4));
          const gR = add(arOut, mul(a.up, 12.4));
          pushQuad(v, gL, gR, add(gR, mul(a.forward, 1.6)), add(gL, mul(a.forward, 1.6)), [0, 0], [4, 0], [4, 1], [0, 1], white, TEX.mineHazardTrim, 0.35);
        }
      }
    }

    const end = this.samples[this.samples.length - 1];
    const pc = add(end.position, mul(end.up, 6.5));
    const hw = end.halfWidth * 0.9, hh = 8.0;
    pushQuad(v,
      sub(sub(pc, mul(end.right, hw)), mul(end.up, hh)),
      sub(add(pc, mul(end.right, hw)), mul(end.up, hh)),
      add(add(pc, mul(end.right, hw)), mul(end.up, hh)),
      add(sub(pc, mul(end.right, hw)), mul(end.up, hh)),
      [0, 0], [2, 0], [2, 2], [0, 2], [0.5, 1, 1, 1], TEX.mineEnergyBay, 1.0
    );

    return new Float32Array(v);
  }
}

export class DescentMine {
  constructor(sector) {
    this.sector = sector;
    this.title = sector === 1 ? 'SECTOR 01 // LUNAR ORE SHAFT' : 'SECTOR 02 // GEOTHERMAL CORE';
    this.volumes = sector === 1 ? [
      { id: 0, role: 'entry', min: [-8, -5, -14], max: [8, 5, 10], wall: TEX.mineWallRust, floor: TEX.mineGrateFloor, ceil: TEX.mineGrateFloor },
      { id: 1, role: 'corridor', min: [-5, -4, -44], max: [5, 4, -14], wall: TEX.mineWallRust, floor: TEX.mineHazardTrim, ceil: TEX.mineGrateFloor },
      { id: 2, role: 'junction', min: [-14, -7, -68], max: [14, 7, -44], wall: TEX.mineRockBasalt, floor: TEX.mineGrateFloor, ceil: TEX.mineWallRust },
      { id: 3, role: 'corridor', min: [14, -4, -60], max: [30, 4, -52], wall: TEX.mineHazardTrim, floor: TEX.mineGrateFloor, ceil: TEX.mineGrateFloor },
      { id: 4, role: 'energyBay', min: [30, -6, -68], max: [48, 6, -44], wall: TEX.mineEnergyBay, floor: TEX.mineGrateFloor, ceil: TEX.mineEnergyBay },
      { id: 5, role: 'corridor', min: [-30, -4, -60], max: [-14, 4, -52], wall: TEX.mineWallRust, floor: TEX.mineGrateFloor, ceil: TEX.mineGrateFloor },
      { id: 6, role: 'cargo', min: [-50, -7, -68], max: [-30, 7, -44], wall: TEX.mineWallRust, floor: TEX.mineGrateFloor, ceil: TEX.mineHazardTrim },
      { id: 7, role: 'shaft', min: [-7, -30, -63], max: [7, -7, -49], wall: TEX.mineHazardTrim, floor: TEX.mineGrateFloor, ceil: TEX.mineGrateFloor },
      { id: 8, role: 'lavaCavern', min: [-16, -34, -84], max: [16, -20, -46], wall: TEX.mineRockBasalt, floor: TEX.mineLava, ceil: TEX.mineRockBasalt },
      { id: 9, role: 'corridor', min: [-6, -31, -104], max: [6, -22, -84], wall: TEX.mineWallRust, floor: TEX.mineHazardTrim, ceil: TEX.mineGrateFloor },
      { id: 10, role: 'reactorChamber', min: [-18, -36, -138], max: [18, -16, -104], wall: TEX.mineRockBasalt, floor: TEX.mineGrateFloor, ceil: TEX.mineWallRust },
      { id: 11, role: 'corridor', min: [-36, -30, -125], max: [-18, -22, -117], wall: TEX.mineHazardTrim, floor: TEX.mineGrateFloor, ceil: TEX.mineGrateFloor },
      { id: 12, role: 'exitAirlock', min: [-48, -31, -131], max: [-36, -18, -111], wall: TEX.mineDoorBlast, floor: TEX.mineGrateFloor, ceil: TEX.mineHazardTrim },
    ] : [
      { id: 0, role: 'entry', min: [-8, -5, -14], max: [8, 5, 10], wall: TEX.mineRockBasalt, floor: TEX.mineGrateFloor, ceil: TEX.mineHazardTrim },
      { id: 1, role: 'corridor', min: [-5, -4, -42], max: [5, 4, -14], wall: TEX.mineWallRust, floor: TEX.mineGrateFloor, ceil: TEX.mineGrateFloor },
      { id: 2, role: 'lavaCavern', min: [-18, -12, -72], max: [18, 10, -42], wall: TEX.mineRockBasalt, floor: TEX.mineLava, ceil: TEX.mineRockBasalt },
      { id: 3, role: 'energyBay', min: [18, -5, -62], max: [36, 5, -50], wall: TEX.mineEnergyBay, floor: TEX.mineGrateFloor, ceil: TEX.mineEnergyBay },
      { id: 4, role: 'shaft', min: [-34, -32, -64], max: [-18, 4, -48], wall: TEX.mineHazardTrim, floor: TEX.mineGrateFloor, ceil: TEX.mineWallRust },
      { id: 5, role: 'corridor', min: [-18, -32, -64], max: [14, -22, -48], wall: TEX.mineWallRust, floor: TEX.mineHazardTrim, ceil: TEX.mineGrateFloor },
      { id: 6, role: 'reactorChamber', min: [-18, -36, -112], max: [18, -16, -64], wall: TEX.mineRockBasalt, floor: TEX.mineLava, ceil: TEX.mineWallRust },
      { id: 7, role: 'exitAirlock', min: [18, -30, -96], max: [38, -20, -80], wall: TEX.mineDoorBlast, floor: TEX.mineGrateFloor, ceil: TEX.mineHazardTrim },
    ];

    const center = (vol) => [(vol.min[0]+vol.max[0])*0.5, (vol.min[1]+vol.max[1])*0.5, (vol.min[2]+vol.max[2])*0.5];
    const rc = this.volumes.find(v => v.role === 'reactorChamber');
    const ex = this.volumes.find(v => v.role === 'exitAirlock');
    this.spawnPos = [0, 0, 2];
    this.reactorPos = center(rc);
    this.exitPos = center(ex);
    this.energyBays = this.volumes.filter(v => v.role === 'energyBay').map(center);
    this.meshData = this.buildPortalCulledMesh();
  }

  buildPortalCulledMesh() {
    const verts = [];
    const cellSize = 1.0;
    const volumes = this.volumes;

    const covered = (p, selfId, normal) => {
      const probe = sub(p, mul(normal, 0.25));
      for (const o of volumes) {
        if (o.id === selfId) continue;
        if (probe[0] > o.min[0] + 0.02 && probe[0] < o.max[0] - 0.02 &&
            probe[1] > o.min[1] + 0.02 && probe[1] < o.max[1] - 0.02 &&
            probe[2] > o.min[2] + 0.02 && probe[2] < o.max[2] - 0.02) {
          return true;
        }
      }
      return false;
    };

    const emitFace = (origin, uAx, vAx, uLen, vLen, normal, tex, vol, emissive) => {
      const nu = Math.max(1, Math.ceil(uLen / cellSize));
      const nv = Math.max(1, Math.ceil(vLen / cellSize));
      const du = uLen / nu, dv = vLen / nv;
      for (let iu = 0; iu < nu; iu++) {
        for (let iv = 0; iv < nv; iv++) {
          const u0 = iu * du, u1 = (iu + 1) * du;
          const v0 = iv * dv, v1 = (iv + 1) * dv;
          const p0 = add(add(origin, mul(uAx, u0)), mul(vAx, v0));
          const p1 = add(add(origin, mul(uAx, u1)), mul(vAx, v0));
          const p2 = add(add(origin, mul(uAx, u1)), mul(vAx, v1));
          const p3 = add(add(origin, mul(uAx, u0)), mul(vAx, v1));
          const mid = mul(add(p0, p2), 0.5);
          const inset = (p) => [lerp(p[0], mid[0], 0.15), lerp(p[1], mid[1], 0.15), lerp(p[2], mid[2], 0.15)];
          if (covered(mid, vol.id, normal) &&
              covered(inset(p0), vol.id, normal) &&
              covered(inset(p1), vol.id, normal) &&
              covered(inset(p2), vol.id, normal) &&
              covered(inset(p3), vol.id, normal)) continue;
          const shade = (iu === 0 || iu === nu - 1 || iv === 0 || iv === nv - 1) ? 0.76 : 1.0;
          const col = [shade, shade, shade, 1];
          const s = 0.25;
          pushVertex(verts, p0, normal, [u0*s, v0*s], col, tex, emissive);
          pushVertex(verts, p1, normal, [u1*s, v0*s], col, tex, emissive);
          pushVertex(verts, p2, normal, [u1*s, v1*s], col, tex, emissive);
          pushVertex(verts, p0, normal, [u0*s, v0*s], col, tex, emissive);
          pushVertex(verts, p2, normal, [u1*s, v1*s], col, tex, emissive);
          pushVertex(verts, p3, normal, [u0*s, v1*s], col, tex, emissive);
        }
      }
    };

    for (const vol of volumes) {
      const [mnx, mny, mnz] = vol.min;
      const [mxx, mxy, mxz] = vol.max;
      const sx = mxx - mnx, sy = mxy - mny, sz = mxz - mnz;
      const fEm = vol.floor === TEX.mineLava ? 0.95 : (vol.floor === TEX.mineEnergyBay ? 0.75 : 0.05);
      const wEm = vol.wall === TEX.mineEnergyBay ? 0.72 : (vol.wall === TEX.mineDoorBlast ? 0.45 : 0.0);
      const cEm = vol.ceil === TEX.mineEnergyBay ? 0.72 : 0.08;

      emitFace([mnx, mny, mnz], [1,0,0], [0,0,1], sx, sz, [0,1,0], vol.floor, vol, fEm);
      emitFace([mnx, mxy, mxz], [1,0,0], [0,0,-1], sx, sz, [0,-1,0], vol.ceil, vol, cEm);
      emitFace([mnx, mny, mxz], [0,0,-1], [0,1,0], sz, sy, [1,0,0], vol.wall, vol, wEm);
      emitFace([mxx, mny, mnz], [0,0,1], [0,1,0], sz, sy, [-1,0,0], vol.wall, vol, wEm);
      emitFace([mnx, mny, mnz], [1,0,0], [0,1,0], sx, sy, [0,0,1], vol.wall, vol, wEm);
      emitFace([mxx, mny, mxz], [-1,0,0], [0,1,0], sx, sy, [0,0,-1], vol.wall, vol, wEm);
    }
    return new Float32Array(verts);
  }

  isBoxInsideUnion(pos, radius) {
    const eps = 1e-4;
    for (const vol of this.volumes) {
      if (pos[0] >= vol.min[0] + radius - eps && pos[0] <= vol.max[0] - radius + eps &&
          pos[1] >= vol.min[1] + radius - eps && pos[1] <= vol.max[1] - radius + eps &&
          pos[2] >= vol.min[2] + radius - eps && pos[2] <= vol.max[2] - radius + eps) {
        return true;
      }
    }
    const qMin = [pos[0] - radius, pos[1] - radius, pos[2] - radius];
    const qMax = [pos[0] + radius, pos[1] + radius, pos[2] + radius];
    let pieces = [{ min: qMin, max: qMax }];
    for (const vol of this.volumes) {
      if (qMin[0] >= vol.max[0] || qMax[0] <= vol.min[0] ||
          qMin[1] >= vol.max[1] || qMax[1] <= vol.min[1] ||
          qMin[2] >= vol.max[2] || qMax[2] <= vol.min[2]) continue;
      const next = [];
      for (const b of pieces) {
        const ix0 = Math.max(b.min[0], vol.min[0]), ix1 = Math.min(b.max[0], vol.max[0]);
        const iy0 = Math.max(b.min[1], vol.min[1]), iy1 = Math.min(b.max[1], vol.max[1]);
        const iz0 = Math.max(b.min[2], vol.min[2]), iz1 = Math.min(b.max[2], vol.max[2]);
        if (ix0 >= ix1 - eps || iy0 >= iy1 - eps || iz0 >= iz1 - eps) {
          next.push(b); continue;
        }
        if (b.min[0] < ix0 - eps) next.push({ min: [b.min[0], b.min[1], b.min[2]], max: [ix0, b.max[1], b.max[2]] });
        if (b.max[0] > ix1 + eps) next.push({ min: [ix1, b.min[1], b.min[2]], max: [b.max[0], b.max[1], b.max[2]] });
        if (b.min[1] < iy0 - eps) next.push({ min: [ix0, b.min[1], b.min[2]], max: [ix1, iy0, b.max[2]] });
        if (b.max[1] > iy1 + eps) next.push({ min: [ix0, iy1, b.min[2]], max: [ix1, b.max[1], b.max[2]] });
        if (b.min[2] < iz0 - eps) next.push({ min: [ix0, iy0, b.min[2]], max: [ix1, iy1, iz0] });
        if (b.max[2] > iz1 + eps) next.push({ min: [ix0, iy0, iz1], max: [ix1, iy1, b.max[2]] });
      }
      pieces = next;
      if (pieces.length === 0) return true;
    }
    return pieces.length === 0;
  }

  moveWithin(start, target, vel, radius, bounce = 0.25) {
    const dx = target[0] - start[0], dy = target[1] - start[1], dz = target[2] - start[2];
    const dist = Math.hypot(dx, dy, dz);
    const steps = Math.max(1, Math.ceil(dist / Math.max(radius * 0.75, 0.5)));
    let cur = this.isBoxInsideUnion(start, radius) ? [...start] : this.constrain(start, [...vel], radius);
    let hitWall = false;
    const step = [dx / steps, dy / steps, dz / steps];
    for (let s = 0; s < steps; s++) {
      const sub = [cur[0] + step[0], cur[1] + step[1], cur[2] + step[2]];
      if (this.isBoxInsideUnion(sub, radius)) { cur = sub; continue; }
      for (let axis = 0; axis < 3; axis++) {
        const d = step[axis];
        if (Math.abs(d) < 1e-6) continue;
        const cand = [...cur];
        cand[axis] += d;
        if (this.isBoxInsideUnion(cand, radius)) {
          cur = cand;
        } else {
          let lo = 0, hi = 1;
          for (let k = 0; k < 6; k++) {
            const mid = (lo + hi) * 0.5;
            const probe = [...cur];
            probe[axis] = cur[axis] + d * mid;
            if (this.isBoxInsideUnion(probe, radius)) lo = mid; else hi = mid;
          }
          cur[axis] += d * lo;
          if ((d > 0 && vel[axis] > 0) || (d < 0 && vel[axis] < 0)) {
            vel[axis] = -vel[axis] * bounce;
          }
          hitWall = true;
        }
      }
    }
    return { pos: cur, hitWall };
  }

  constrain(pos, vel, radius) {
    if (this.isBoxInsideUnion(pos, radius)) {
      return pos;
    }
    let best = pos, bestD2 = Infinity;
    for (const vol of this.volumes) {
      const c = [
        clamp(pos[0], vol.min[0] + radius, vol.max[0] - radius),
        clamp(pos[1], vol.min[1] + radius, vol.max[1] - radius),
        clamp(pos[2], vol.min[2] + radius, vol.max[2] - radius),
      ];
      const dx = c[0] - pos[0], dy = c[1] - pos[1], dz = c[2] - pos[2];
      const d2 = dx*dx + dy*dy + dz*dz;
      if (d2 < bestD2) { bestD2 = d2; best = c; }
    }
    const px = best[0] - pos[0], py = best[1] - pos[1], pz = best[2] - pos[2];
    const len = Math.hypot(px, py, pz);
    if (len > 0.0001) {
      const nx = px / len, ny = py / len, nz = pz / len;
      const vn = vel[0]*nx + vel[1]*ny + vel[2]*nz;
      if (vn < 0) {
        vel[0] -= nx * vn * 1.25;
        vel[1] -= ny * vn * 1.25;
        vel[2] -= nz * vn * 1.25;
      }
    }
    return best;
  }
}
