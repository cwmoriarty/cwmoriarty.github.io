// DECENT WebGL2 Game Simulation (matches Swift GameSimulation.swift)
import { TEX } from './textures.js';
import { WipeoutTrack, DescentMine, pushVertex } from './levels.js';

function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }
function lerp(a, b, t) { return a + (b - a) * t; }

function quatMul(a, b) {
  return [
    a[3]*b[0] + a[0]*b[3] + a[1]*b[2] - a[2]*b[1],
    a[3]*b[1] - a[0]*b[2] + a[1]*b[3] + a[2]*b[0],
    a[3]*b[2] + a[0]*b[1] - a[1]*b[0] + a[2]*b[3],
    a[3]*b[3] - a[0]*b[0] - a[1]*b[1] - a[2]*b[2],
  ];
}
function quatNorm(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0]/l, q[1]/l, q[2]/l, q[3]/l];
}
function quatAxisAngle(axis, angle) {
  const h = angle * 0.5, s = Math.sin(h);
  return [axis[0]*s, axis[1]*s, axis[2]*s, Math.cos(h)];
}
function quatRotateVec(q, v) {
  const qv = [q[0], q[1], q[2]];
  const uv = [
    qv[1]*v[2] - qv[2]*v[1],
    qv[2]*v[0] - qv[0]*v[2],
    qv[0]*v[1] - qv[1]*v[0],
  ];
  const uuv = [
    qv[1]*uv[2] - qv[2]*uv[1],
    qv[2]*uv[0] - qv[0]*uv[2],
    qv[0]*uv[1] - qv[1]*uv[0],
  ];
  return [
    v[0] + 2*(q[3]*uv[0] + uuv[0]),
    v[1] + 2*(q[3]*uv[1] + uuv[1]),
    v[2] + 2*(q[3]*uv[2] + uuv[2]),
  ];
}
function quatFromBasis(right, up, back) {
  const m00 = right[0], m01 = up[0], m02 = back[0];
  const m10 = right[1], m11 = up[1], m12 = back[1];
  const m20 = right[2], m21 = up[2], m22 = back[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(m21 - m12)/s, (m02 - m20)/s, (m10 - m01)/s, 0.25*s];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [0.25*s, (m01 + m10)/s, (m02 + m20)/s, (m21 - m12)/s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10)/s, 0.25*s, (m12 + m21)/s, (m02 - m20)/s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20)/s, (m12 + m21)/s, 0.25*s, (m10 - m01)/s];
  }
  return quatNorm(q);
}

export class DecentGame {
  constructor(audio) {
    this.audio = audio;
    this.wipeoutTrack = new WipeoutTrack();
    this.mineLevel = new DescentMine(1);
    this.staticKey = -1;

    this.position = [0, 4, 0];
    this.velocity = [0, 0, 0];
    this.orientation = [0, 0, 0, 1];
    this.shipRadius = 1.6;

    this.stage = 'title'; // title | wipeout | portal | mine1 | mine2 | victory | gameOver
    this.renderMode = 0;  // 0 = EGA 16-Color, 1 = HD Remaster
    this.crtScanlines = true;
    this.autoLevelHorizon = false;
    this.sensitivity = 1.0;
    this.invertPitch = false;

    this.trackT = 0.04;
    this.trackLateral = 0;
    this.trackSpeed = 54;
    this.trackBoostTimer = 0;
    this.agBank = 0;

    this.shields = 100;
    this.energy = 100;
    this.missiles = 6;
    this.laserLevel = 1;
    this.score = 0;
    this.hostagesRescued = 0;
    this.totalHostages = 3;
    this.botsDestroyed = 0;
    this.reactorDestroyed = false;
    this.meltdownTimer = 45;
    this.klaxonAccum = 0;
    this.portalTimer = 0;

    this.banner = '';
    this.bannerTimer = 0;
    this.damageFlash = 0;
    this.pickupFlash = 0;
    this.elapsed = 0;
    this.primaryCD = 0;
    this.missileCD = 0;
    this.flareCD = 0;

    this.rivals = [];
    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.particles = [];
    this.setupAttract();
  }

  get forwardVec() { return quatRotateVec(this.orientation, [0, 0, -1]); }
  get rightVec() { return quatRotateVec(this.orientation, [1, 0, 0]); }
  get upVec() { return quatRotateVec(this.orientation, [0, 1, 0]); }

  getCurrentStaticMesh() {
    if (this.stage === 'title' || this.stage === 'wipeout' || this.stage === 'portal') {
      return { key: 0, data: this.wipeoutTrack.meshData };
    }
    return { key: this.mineLevel.sector, data: this.mineLevel.meshData };
  }

  showBanner(msg, dur = 2.4) {
    this.banner = msg;
    this.bannerTimer = dur;
  }

  setupAttract() {
    this.stage = 'title';
    this.trackT = 0.04;
    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.particles = [];
    this.spawnRivals();
    this.syncWipeoutCamera(0, 0, 0, 0);
  }

  startCampaign() {
    this.score = 0;
    this.shields = 100;
    this.energy = 100;
    this.missiles = 6;
    this.laserLevel = 1;
    this.botsDestroyed = 0;
    this.startWipeout();
  }

  startWipeout() {
    this.stage = 'wipeout';
    this.trackT = 0.012;
    this.trackLateral = 0;
    this.trackSpeed = 54;
    this.trackBoostTimer = 0;
    this.agBank = 0;
    this.shields = Math.max(this.shields, 100);
    this.energy = Math.max(this.energy, 100);
    this.reactorDestroyed = false;
    this.projectiles = [];
    this.particles = [];
    this.pickups = [];
    this.enemies = [];
    this.spawnRivals();
    const tunnelTs = [0.76, 0.84, 0.91];
    tunnelTs.forEach((t, i) => {
      const s = this.wipeoutTrack.sample(t);
      const lat = i % 2 === 0 ? -4.5 : 4.5;
      this.enemies.push({
        kind: 'barricade',
        pos: [s.position[0]+s.right[0]*lat+s.up[0]*4.5, s.position[1]+s.right[1]*lat+s.up[1]*4.5, s.position[2]+s.right[2]*lat+s.up[2]*4.5],
        vel: [0,0,0], facing: [-s.forward[0], -s.forward[1], -s.forward[2]],
        hp: 35, radius: 2.2, cd: 0.7 + i * 0.3, phase: i, hitFlash: 0, active: true,
      });
    });
    this.syncWipeoutCamera(0, 0, 0, 0);
    this.showBanner('SECTOR 00 // AG CANYON RUN', 3.4);
  }

  startMine(sector) {
    this.mineLevel = new DescentMine(sector);
    this.stage = sector === 1 ? 'mine1' : 'mine2';
    this.position = [...this.mineLevel.spawnPos];
    this.velocity = [0, 0, 0];
    this.orientation = [0, 0, 0, 1];
    this.shields = Math.max(this.shields, 85);
    this.energy = 100;
    this.reactorDestroyed = false;
    this.meltdownTimer = 45;
    this.klaxonAccum = 0;
    this.hostagesRescued = 0;
    this.projectiles = [];
    this.particles = [];
    this.enemies = [];
    this.pickups = [];

    const spawns = sector === 1 ? [
      [[0,0,-28],'scout'], [[-6,2,-56],'scout'], [[8,-2,-60],'scout'],
      [[38,0,-56],'scout'], [[-39,1,-56],'heavy'], [[0,-25,-62],'heavy'],
      [[-8,-26,-74],'scout'], [[10,-23,-116],'heavy'], [[-10,-28,-124],'scout']
    ] : [
      [[0,0,-28],'scout'], [[-8,2,-54],'heavy'], [[10,-1,-60],'scout'],
      [[-26,-14,-56],'scout'], [[0,-26,-56],'heavy'], [[-9,-24,-84],'heavy'], [[9,-25,-94],'scout']
    ];
    spawns.forEach(([pos, kind], i) => {
      const heavy = kind === 'heavy';
      this.enemies.push({
        kind, pos: [...pos], vel: [0,0,0], facing: [0,0,1],
        hp: heavy ? (sector===1?95:115) : (sector===1?42:50),
        radius: heavy ? 2.2 : 1.5, cd: 0.9 + i * 0.2, phase: i * 0.9, hitFlash: 0, active: true,
      });
    });

    this.enemies.push({
      kind: 'reactor', pos: [...this.mineLevel.reactorPos], vel: [0,0,0], facing: [0,0,1],
      hp: sector === 1 ? 180 : 240, radius: 3.4, cd: 1.4, phase: 0, hitFlash: 0, active: true,
    });

    this.pickups = sector === 1 ? [
      { kind: 'quad', pos: [-42,0,-56], phase: 0, collected: false },
      { kind: 'missile', pos: [-36,-2,-50], phase: 1.1, collected: false },
      { kind: 'shield', pos: [0,1,-56], phase: 2.0, collected: false },
      { kind: 'energy', pos: [39,-1,-52], phase: 0.7, collected: false },
      { kind: 'hostage', pos: [42,2,-60], phase: 0.3, collected: false },
      { kind: 'hostage', pos: [10,-26,-72], phase: 1.4, collected: false },
      { kind: 'hostage', pos: [-12,-26,-128], phase: 2.2, collected: false },
    ] : [
      { kind: 'quad', pos: [28,0,-56], phase: 0, collected: false },
      { kind: 'shield', pos: [0,-26,-56], phase: 1.2, collected: false },
      { kind: 'missile', pos: [-26,-26,-56], phase: 2.1, collected: false },
      { kind: 'hostage', pos: [30,1,-54], phase: 0.4, collected: false },
      { kind: 'hostage', pos: [-12,-24,-76], phase: 1.6, collected: false },
      { kind: 'hostage', pos: [12,-24,-100], phase: 2.5, collected: false },
    ];
    this.showBanner(this.mineLevel.title, 3.8);
  }

  spawnRivals() {
    this.rivals = [
      { trackT: 0.045, lat: -5.5, speed: 68, color: [0.20, 0.72, 1.0], bob: 0.0 },
      { trackT: 0.068, lat: 5.0, speed: 71.5, color: [1.0, 0.35, 0.15], bob: 1.7 },
      { trackT: 0.090, lat: -1.5, speed: 74, color: [0.75, 0.25, 1.0], bob: 3.1 },
    ];
  }

  syncWipeoutCamera(latOverride, extraRoll, extraPitch, bobOffset) {
    const s = this.wipeoutTrack.sample(Math.min(this.trackT, 1.0));
    const lat = latOverride !== null ? latOverride : Math.sin(this.elapsed * 0.8) * 3.0;
    const h = 3.2 + Math.sin(this.elapsed * 6.5) * 0.16 + bobOffset * 0.15;
    this.position = [
      s.position[0] + s.right[0]*lat + s.up[0]*h,
      s.position[1] + s.right[1]*lat + s.up[1]*h,
      s.position[2] + s.right[2]*lat + s.up[2]*h,
    ];
    let q = quatFromBasis(s.right, s.up, [-s.forward[0], -s.forward[1], -s.forward[2]]);
    q = quatNorm(quatMul(q, quatAxisAngle([0, 0, -1], extraRoll)));
    q = quatNorm(quatMul(q, quatAxisAngle([1, 0, 0], extraPitch)));
    this.orientation = q;
  }

  step(rawDt, input) {
    const dt = clamp(rawDt, 0.001, 0.05);
    this.elapsed += dt;
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.8);
    this.pickupFlash = Math.max(0, this.pickupFlash - dt * 3.0);
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0 && !this.reactorDestroyed) this.banner = '';
    }
    this.primaryCD = Math.max(0, this.primaryCD - dt);
    this.missileCD = Math.max(0, this.missileCD - dt);
    this.flareCD = Math.max(0, this.flareCD - dt);

    if (this.stage === 'title') {
      this.trackT += dt * 0.032;
      if (this.trackT > 0.85) this.trackT = 0.02;
      this.syncWipeoutCamera(null, 0, 0, Math.sin(this.elapsed * 1.4) * 2.0);
      this.updateRivals(dt);
      this.audio?.updateTelemetry(0, false);
    } else if (this.stage === 'wipeout') {
      this.stepWipeout(dt, input);
      this.audio?.updateTelemetry(this.trackSpeed / 110, true);
    } else if (this.stage === 'portal') {
      this.portalTimer -= dt;
      this.trackT = Math.min(1, this.trackT + dt * 0.04);
      this.syncWipeoutCamera(this.trackLateral, 0, 0, 0);
      if (this.portalTimer <= 0) this.startMine(1);
      this.audio?.updateTelemetry(1.4, true);
    } else if (this.stage === 'mine1' || this.stage === 'mine2') {
      this.stepDescent(dt, input);
      const spd = Math.hypot(this.velocity[0], this.velocity[1], this.velocity[2]);
      this.audio?.updateTelemetry(spd / 28, true);
    } else {
      const yawQ = quatAxisAngle([0, 1, 0], dt * 0.35);
      this.orientation = quatNorm(quatMul(yawQ, this.orientation));
      this.audio?.updateTelemetry(0, false);
    }
  }

  updateRivals(dt) {
    for (const r of this.rivals) {
      r.bob += dt * 4.2;
      r.trackT += (r.speed * dt) / 1550;
      r.lat = clamp(r.lat + Math.sin(r.bob * 0.6) * 4.5 * dt, -10.5, 10.5);
      if (this.stage === 'title' && r.trackT > 0.95) r.trackT = 0.02;
    }
  }

  stepWipeout(dt, input) {
    const pIn = (this.invertPitch ? -1 : 1) * input.tiltPitch * this.sensitivity;
    const steer = clamp((input.tiltRoll + input.tiltYaw * 0.7 + input.strafeX) * this.sensitivity, -1.4, 1.4);
    const thrust = input.thrustForward + (input.boosting ? 0.85 : 0.35) - pIn * 0.25;
    const targetSpd = clamp((input.boosting ? 94 : 72) + thrust * 24 + (this.trackBoostTimer > 0 ? 46 : 0), 32, 132);
    this.trackSpeed = lerp(this.trackSpeed, targetSpd, dt * 3.0);
    this.trackBoostTimer = Math.max(0, this.trackBoostTimer - dt);

    this.trackT += (this.trackSpeed * dt) / 1550;
    this.trackLateral += steer * 22 * dt;
    this.agBank = lerp(this.agBank, steer * 0.42, dt * 8);

    const s = this.wipeoutTrack.sample(Math.min(this.trackT, 1.0));
    const maxLat = s.halfWidth - 2.2;
    if (Math.abs(this.trackLateral) > maxLat) {
      this.trackLateral = clamp(this.trackLateral, -maxLat, maxLat);
      this.trackSpeed *= 0.96;
      this.damageFlash = Math.max(this.damageFlash, 0.14);
    }

    if (s.boostLane !== null) {
      const padX = s.boostLane * s.halfWidth * 0.65;
      if (Math.abs(this.trackLateral - padX) < 4.0 && this.trackBoostTimer < 0.8) {
        this.trackBoostTimer = 1.45;
        this.score += 150;
        this.pickupFlash = 0.38;
        this.showBanner('TURBO BOOST PAD // +150', 1.1);
        this.audio?.play('boost');
      }
    }

    this.syncWipeoutCamera(this.trackLateral, -this.agBank, -pIn * 0.18, 0);
    this.updateRivals(dt);

    if (input.firingPrimary && this.primaryCD <= 0) {
      this.primaryCD = 0.16;
      const f = this.forwardVec, r = this.rightVec, u = this.upVec;
      for (const side of [-1, 1]) {
        this.projectiles.push({
          kind: 'laser',
          pos: [this.position[0]+r[0]*side*1.1-u[0]*0.5+f[0]*2, this.position[1]+r[1]*side*1.1-u[1]*0.5+f[1]*2, this.position[2]+r[2]*side*1.1-u[2]*0.5+f[2]*2],
          vel: [f[0]*210, f[1]*210, f[2]*210],
          life: 1.4, radius: 0.65, stuck: false,
        });
      }
      this.audio?.play('laser', 1);
    }

    this.updateProjectiles(dt, false);
    this.updateParticles(dt);

    for (const e of this.enemies) {
      if (!e.active) continue;
      e.hitFlash = Math.max(0, e.hitFlash - dt * 4);
      const dx = this.position[0]-e.pos[0], dy = this.position[1]-e.pos[1], dz = this.position[2]-e.pos[2];
      const d = Math.hypot(dx, dy, dz);
      if (d < 140) {
        e.cd -= dt;
        if (e.cd <= 0 && d > 0.1) {
          e.cd = 1.6;
          this.projectiles.push({
            kind: 'enemy',
            pos: [e.pos[0]+dx/d*2.5, e.pos[1]+dy/d*2.5, e.pos[2]+dz/d*2.5],
            vel: [dx/d*65, dy/d*65, dz/d*65],
            life: 2.5, radius: 0.8, stuck: false,
          });
        }
      }
      if (d < 3.5) {
        e.active = false;
        this.shields = Math.max(10, this.shields - 12);
        this.damageFlash = 0.5;
        this.spawnExplosion(e.pos, [1, 0.5, 0.15], 16);
        this.audio?.play('explosion', 0);
      }
    }

    if (this.trackT >= 0.992) {
      this.stage = 'portal';
      this.portalTimer = 1.25;
      this.pickupFlash = 0.65;
      this.showBanner('ENTERING LUNAR ORE SHAFT // 6-DOF ACTIVE', 2.0);
      this.audio?.play('portal');
    }
  }

  stepDescent(dt, input) {
    const pRate = (this.invertPitch ? -1 : 1) * input.tiltPitch * this.sensitivity * 1.95;
    const yRate = -(input.tiltYaw + input.tiltRoll * 0.55) * this.sensitivity * 2.05;
    const rRate = (input.rollManual - input.tiltRoll * 0.65) * this.sensitivity * 2.15;

    let q = this.orientation;
    q = quatMul(q, quatAxisAngle([0, 1, 0], yRate * dt));
    q = quatMul(q, quatAxisAngle([1, 0, 0], pRate * dt));
    q = quatMul(q, quatAxisAngle([0, 0, -1], rRate * dt));
    this.orientation = quatNorm(q);

    const f = this.forwardVec, r = this.rightVec, u = this.upVec;
    if (this.autoLevelHorizon && Math.abs(f[1]) < 0.94) {
      const dr = [f[2], 0, -f[0]];
      const rl = Math.hypot(dr[0], dr[2]) || 1;
      dr[0] /= rl; dr[2] /= rl;
      const du = [dr[1]*f[2]-dr[2]*f[1], dr[2]*f[0]-dr[0]*f[2], dr[0]*f[1]-dr[1]*f[0]];
      const targetQ = quatFromBasis(dr, du, [-f[0], -f[1], -f[2]]);
      const blend = Math.min(1, dt * 1.8);
      this.orientation = quatNorm([
        lerp(this.orientation[0], targetQ[0], blend),
        lerp(this.orientation[1], targetQ[1], blend),
        lerp(this.orientation[2], targetQ[2], blend),
        lerp(this.orientation[3], targetQ[3], blend),
      ]);
    }

    const thrust = input.boosting ? 56 : 38;
    const ax = f[0]*input.thrustForward*thrust + r[0]*input.strafeX*30 + u[0]*input.strafeY*30;
    const ay = f[1]*input.thrustForward*thrust + r[1]*input.strafeX*30 + u[1]*input.strafeY*30;
    const az = f[2]*input.thrustForward*thrust + r[2]*input.strafeX*30 + u[2]*input.strafeY*30;

    const damp = Math.exp(-dt * 2.4);
    this.velocity[0] = (this.velocity[0] + ax * dt) * damp;
    this.velocity[1] = (this.velocity[1] + ay * dt) * damp;
    this.velocity[2] = (this.velocity[2] + az * dt) * damp;

    const maxSpd = input.boosting ? 36 : 25;
    const spd = Math.hypot(this.velocity[0], this.velocity[1], this.velocity[2]);
    if (spd > maxSpd) {
      const s = maxSpd / spd;
      this.velocity[0] *= s; this.velocity[1] *= s; this.velocity[2] *= s;
    }

    const nextPos = [
      this.position[0] + this.velocity[0]*dt,
      this.position[1] + this.velocity[1]*dt,
      this.position[2] + this.velocity[2]*dt,
    ];
    this.position = this.mineLevel.moveWithin(this.position, nextPos, this.velocity, this.shipRadius).pos;

    for (const bay of this.mineLevel.energyBays) {
      if (Math.hypot(this.position[0]-bay[0], this.position[1]-bay[1], this.position[2]-bay[2]) < 11) {
        this.energy = Math.min(100, this.energy + dt * 28);
        this.shields = Math.min(100, this.shields + dt * 10);
      }
    }

    for (const vol of this.mineLevel.volumes) {
      if (vol.role === 'lavaCavern' &&
          this.position[0] >= vol.min[0] && this.position[0] <= vol.max[0] &&
          this.position[2] >= vol.min[2] && this.position[2] <= vol.max[2] &&
          this.position[1] < vol.min[1] + 3.2) {
        this.shields -= dt * 14;
        this.damageFlash = Math.max(this.damageFlash, 0.25);
        this.showBanner('WARNING: LAVA HEAT CRITICAL', 0.6);
      }
    }

    if (input.firingPrimary && this.primaryCD <= 0 && this.energy >= 1.5) {
      this.primaryCD = this.laserLevel >= 2 ? 0.14 : 0.19;
      this.energy = Math.max(0, this.energy - (this.laserLevel >= 2 ? 2.2 : 1.4));
      const offs = this.laserLevel >= 2 ? [-1.15, -0.45, 0.45, 1.15] : [-0.9, 0.9];
      for (const ox of offs) {
        this.projectiles.push({
          kind: 'laser',
          pos: [this.position[0]+r[0]*ox-u[0]*0.4+f[0]*1.4, this.position[1]+r[1]*ox-u[1]*0.4+f[1]*1.4, this.position[2]+r[2]*ox-u[2]*0.4+f[2]*1.4],
          vel: [f[0]*95 + this.velocity[0]*0.25, f[1]*95 + this.velocity[1]*0.25, f[2]*95 + this.velocity[2]*0.25],
          life: 2.0, radius: 0.55, stuck: false,
        });
      }
      this.audio?.play('laser', this.laserLevel);
    }

    if (input.firingMissile && this.missileCD <= 0 && this.missiles > 0) {
      this.missileCD = 0.55;
      this.missiles--;
      this.projectiles.push({
        kind: 'missile',
        pos: [this.position[0]-u[0]*0.55+f[0]*1.8, this.position[1]-u[1]*0.55+f[1]*1.8, this.position[2]-u[2]*0.55+f[2]*1.8],
        vel: [f[0]*58 + this.velocity[0]*0.3, f[1]*58 + this.velocity[1]*0.3, f[2]*58 + this.velocity[2]*0.3],
        life: 3.4, radius: 0.9, stuck: false,
      });
      this.audio?.play('missile');
    }

    if (input.droppingFlare && this.flareCD <= 0) {
      this.flareCD = 0.45;
      this.projectiles.push({
        kind: 'flare',
        pos: [this.position[0]-u[0]*0.25+f[0]*1.2, this.position[1]-u[1]*0.25+f[1]*1.2, this.position[2]-u[2]*0.25+f[2]*1.2],
        vel: [f[0]*30 + this.velocity[0]*0.4, f[1]*30 + this.velocity[1]*0.4, f[2]*30 + this.velocity[2]*0.4],
        life: 16.0, radius: 0.45, stuck: false,
      });
      this.audio?.play('laser', 0);
    }

    this.updateEnemies(dt);
    this.updateProjectiles(dt, true);
    this.updatePickups(dt);
    this.updateParticles(dt);

    if (this.reactorDestroyed) {
      this.meltdownTimer -= dt;
      this.klaxonAccum += dt;
      if (this.klaxonAccum >= 1.15) {
        this.klaxonAccum = 0;
        this.audio?.play('klaxon');
      }
      this.banner = `REACTOR DESTROYED // ESCAPE: ${Math.max(0, this.meltdownTimer).toFixed(1)}s`;
      const ex = this.mineLevel.exitPos;
      if (Math.hypot(this.position[0]-ex[0], this.position[1]-ex[1], this.position[2]-ex[2]) < 9.5) {
        this.score += 2500 + Math.floor(this.meltdownTimer * 50);
        if (this.stage === 'mine1') {
          this.startMine(2);
        } else {
          this.stage = 'victory';
          this.showBanner('ALL SECTORS CLEARED // MISSION COMPLETE', 10);
          this.audio?.play('pickup');
        }
        return;
      }
      if (this.meltdownTimer <= 0) {
        this.shields = 0;
        this.stage = 'gameOver';
        this.showBanner('MINE DETONATED // SHIP LOST', 10);
        this.audio?.play('explosion', 1);
        return;
      }
    }

    if (this.shields <= 0) {
      this.shields = 0;
      this.stage = 'gameOver';
      this.showBanner('SHIELDS DEPLETED // HULL BREACH', 10);
      this.audio?.play('explosion', 1);
    }
  }

  updateEnemies(dt) {
    for (const e of this.enemies) {
      if (!e.active) continue;
      e.phase += dt * 2.2;
      e.hitFlash = Math.max(0, e.hitFlash - dt * 4.5);
      const dx = this.position[0]-e.pos[0], dy = this.position[1]-e.pos[1], dz = this.position[2]-e.pos[2];
      const dist = Math.hypot(dx, dy, dz);
      if (e.kind === 'reactor') {
        e.facing = [Math.sin(e.phase), 0, Math.cos(e.phase)];
        if (dist < 38) {
          e.cd -= dt;
          if (e.cd <= 0 && dist > 0.1) {
            e.cd = 1.65;
            this.projectiles.push({
              kind: 'enemy',
              pos: [e.pos[0]+dx/dist*3.8, e.pos[1]+dy/dist*3.8, e.pos[2]+dz/dist*3.8],
              vel: [dx/dist*30, dy/dist*30, dz/dist*30],
              life: 3.0, radius: 0.75, stuck: false,
            });
          }
        }
        continue;
      }
      if (dist < 44 && dist > 0.1) {
        const dir = [dx/dist, dy/dist, dz/dist];
        e.facing = dir;
        const want = e.kind === 'heavy' ? 14 : 10.5;
        const rad = dist > want ? 1 : -0.6;
        const sx = -dir[2], sz = dir[0];
        const sLen = Math.hypot(sx, sz) || 1;
        const st = Math.sin(e.phase * 1.3) * (e.kind === 'scout' ? 8.5 : 4.5);
        const spd = e.kind === 'scout' ? 7.5 : 5.0;
        const vel = [
          dir[0]*rad*spd + (sx/sLen)*st,
          dir[1]*rad*spd + Math.cos(e.phase * 2)*2.2,
          dir[2]*rad*spd + (sz/sLen)*st,
        ];
        e.pos = this.mineLevel.moveWithin(e.pos, [e.pos[0]+vel[0]*dt, e.pos[1]+vel[1]*dt, e.pos[2]+vel[2]*dt], vel, e.radius).pos;
        e.cd -= dt;
        if (e.cd <= 0 && dist < 34) {
          e.cd = e.kind === 'heavy' ? 1.35 : 1.75;
          this.projectiles.push({
            kind: 'enemy',
            pos: [e.pos[0]+dir[0]*(e.radius+0.6), e.pos[1]+dir[1]*(e.radius+0.6), e.pos[2]+dir[2]*(e.radius+0.6)],
            vel: [dir[0]*28, dir[1]*28, dir[2]*28],
            life: 3.2, radius: 0.6, stuck: false,
          });
        }
      }
    }
  }

  updateProjectiles(dt, isMine) {
    const keep = [];
    for (const p of this.projectiles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      if (!p.stuck) {
        const next = [p.pos[0]+p.vel[0]*dt, p.pos[1]+p.vel[1]*dt, p.pos[2]+p.vel[2]*dt];
        if (isMine) {
          const testVel = [...p.vel];
          const moved = this.mineLevel.moveWithin(p.pos, next, testVel, p.radius * 0.5, 0);
          if (moved.hitWall) {
            if (p.kind === 'flare') {
              p.pos = moved.pos; p.vel = [0,0,0]; p.stuck = true;
            } else {
              if (p.kind === 'missile') { this.spawnExplosion(moved.pos, [1,0.55,0.15], 16); this.audio?.play('explosion', 0); }
              else { this.spawnExplosion(moved.pos, [0.4,1,0.4], 4); }
              continue;
            }
          } else { p.pos = moved.pos; }
        } else { p.pos = next; }
      }

      let hit = false;
      if (p.kind === 'laser' || p.kind === 'missile') {
        const dmg = p.kind === 'missile' ? 55 : (this.laserLevel >= 2 ? 16 : 20);
        for (const e of this.enemies) {
          if (!e.active) continue;
          if (Math.hypot(p.pos[0]-e.pos[0], p.pos[1]-e.pos[1], p.pos[2]-e.pos[2]) <= e.radius + p.radius) {
            e.hp -= dmg;
            e.hitFlash = 1.0;
            hit = true;
            if (e.hp <= 0) {
              e.active = false;
              const isCore = e.kind === 'reactor';
              this.botsDestroyed++;
              this.score += isCore ? 1500 : (e.kind === 'heavy' ? 350 : 150);
              this.spawnExplosion(e.pos, isCore ? [1,0.35,0.1] : [1,0.72,0.2], isCore ? 42 : 18);
              this.audio?.play('explosion', isCore ? 1 : 0);
              if (isCore) {
                this.reactorDestroyed = true;
                this.meltdownTimer = 45;
                this.showBanner('REACTOR DESTROYED! REACH EXIT AIRLOCK!', 4.0);
              }
            } else {
              this.spawnExplosion(p.pos, [1,0.85,0.3], 5);
            }
            break;
          }
        }
      } else if (p.kind === 'enemy') {
        if (Math.hypot(p.pos[0]-this.position[0], p.pos[1]-this.position[1], p.pos[2]-this.position[2]) <= this.shipRadius + p.radius) {
          this.shields = Math.max(0, this.shields - 9);
          this.damageFlash = 0.52;
          hit = true;
          this.audio?.play('hit');
        }
      }
      if (!hit) keep.push(p);
    }
    this.projectiles = keep;
  }

  updatePickups(dt) {
    for (const pk of this.pickups) {
      if (pk.collected) continue;
      pk.phase += dt * 2.6;
      if (Math.hypot(pk.pos[0]-this.position[0], pk.pos[1]-this.position[1], pk.pos[2]-this.position[2]) < this.shipRadius + 1.8) {
        pk.collected = true;
        this.pickupFlash = 0.42;
        this.audio?.play('pickup');
        if (pk.kind === 'shield') { this.shields = Math.min(100, this.shields + 30); this.score += 100; this.showBanner('SHIELD BOOST +30%', 1.8); }
        else if (pk.kind === 'energy') { this.energy = Math.min(100, this.energy + 40); this.score += 100; this.showBanner('ENERGY CELL +40%', 1.8); }
        else if (pk.kind === 'quad') { this.laserLevel = Math.min(4, this.laserLevel + 1); this.score += 250; this.showBanner(`QUAD LASER LVL ${this.laserLevel}`, 2.2); }
        else if (pk.kind === 'missile') { this.missiles += 4; this.score += 150; this.showBanner('CONCUSSION MISSILES +4', 1.8); }
        else if (pk.kind === 'hostage') { this.hostagesRescued++; this.score += 500; this.showBanner(`HOSTAGE RESCUED (${this.hostagesRescued}/3) +500`, 2.2); }
      }
    }
  }

  spawnExplosion(center, color, count) {
    for (let i = 0; i < count; i++) {
      const a1 = i * 2.39996 + this.elapsed;
      const a2 = Math.sin(i * 1.7 + this.elapsed * 3.0);
      const l = Math.hypot(Math.cos(a1), a2, Math.sin(a1)) || 1;
      const spd = 8 + (i % 7) * 3.5;
      this.particles.push({
        pos: [...center],
        vel: [Math.cos(a1)/l*spd, a2/l*spd, Math.sin(a1)/l*spd],
        color, life: 0.45 + (i % 5) * 0.1, maxLife: 0.85, size: 0.35 + (i % 3) * 0.18,
      });
    }
  }

  updateParticles(dt) {
    const next = [];
    for (const pt of this.particles) {
      pt.life -= dt;
      if (pt.life <= 0) continue;
      pt.pos[0] += pt.vel[0]*dt; pt.pos[1] += pt.vel[1]*dt; pt.pos[2] += pt.vel[2]*dt;
      const d = Math.exp(-dt * 2);
      pt.vel[0] *= d; pt.vel[1] *= d; pt.vel[2] *= d;
      next.push(pt);
    }
    this.particles = next;
  }

  gatherDynamicLights() {
    const lights = [];
    for (const p of this.projectiles) {
      if (lights.length >= 12) break;
      if (p.kind === 'flare') {
        const fl = 1 + 0.15 * Math.sin(this.elapsed * 19 + p.pos[0]);
        lights.push({ pos: p.pos, radius: 26, color: [1, 0.58, 0.18], intensity: 1.45 * fl });
      } else if (p.kind === 'laser') {
        lights.push({ pos: p.pos, radius: 13, color: [0.3, 1, 0.38], intensity: 1.1 });
      } else if (p.kind === 'missile') {
        lights.push({ pos: p.pos, radius: 16, color: [1, 0.65, 0.2], intensity: 1.35 });
      } else {
        lights.push({ pos: p.pos, radius: 12, color: [1, 0.2, 0.22], intensity: 1.1 });
      }
    }
    if (this.stage === 'mine1' || this.stage === 'mine2') {
      if (!this.reactorDestroyed && lights.length < 12) {
        lights.push({ pos: this.mineLevel.reactorPos, radius: 34, color: [1, 0.38, 0.12], intensity: 1.35 * (1 + 0.25*Math.sin(this.elapsed*5)) });
      }
      for (const b of this.mineLevel.energyBays) {
        if (lights.length < 12) lights.push({ pos: b, radius: 22, color: [0.2, 0.85, 1], intensity: 1.15 });
      }
      if (this.reactorDestroyed && lights.length < 12) {
        lights.push({ pos: this.mineLevel.exitPos, radius: 28, color: [1, 0.22, 0.12], intensity: Math.sin(this.elapsed*11) > 0 ? 1.6 : 0.3 });
      }
    }
    return lights;
  }

  buildDynamicVertices() {
    const v = [];
    const emitBox = (center, size, rotY, tex, col, em) => {
      const hx = size[0]*0.5, hy = size[1]*0.5, hz = size[2]*0.5;
      const cy = Math.cos(rotY), sy = Math.sin(rotY);
      const pt = (x, y, z) => [center[0]+x*cy+z*sy, center[1]+y, center[2]-x*sy+z*cy];
      const c = [
        pt(-hx,-hy,hz), pt(hx,-hy,hz), pt(hx,hy,hz), pt(-hx,hy,hz),
        pt(-hx,-hy,-hz), pt(hx,-hy,-hz), pt(hx,hy,-hz), pt(-hx,hy,-hz),
      ];
      const faces = [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]];
      for (const [i0,i1,i2,i3] of faces) {
        const a = c[i0], b = c[i1], c2 = c[i2], d = c[i3];
        const e1 = [b[0]-a[0], b[1]-a[1], b[2]-a[2]];
        const e2 = [c2[0]-a[0], c2[1]-a[1], c2[2]-a[2]];
        const nx = e1[1]*e2[2]-e1[2]*e2[1], ny = e1[2]*e2[0]-e1[0]*e2[2], nz = e1[0]*e2[1]-e1[1]*e2[0];
        const l = Math.hypot(nx, ny, nz) || 1;
        const n = [nx/l, ny/l, nz/l];
        pushVertex(v, a, n, [0,0], col, tex, em);
        pushVertex(v, b, n, [1,0], col, tex, em);
        pushVertex(v, c2, n, [1,1], col, tex, em);
        pushVertex(v, a, n, [0,0], col, tex, em);
        pushVertex(v, c2, n, [1,1], col, tex, em);
        pushVertex(v, d, n, [0,1], col, tex, em);
      }
    };

    if (this.stage === 'title' || this.stage === 'wipeout' || this.stage === 'portal') {
      for (const r of this.rivals) {
        const s = this.wipeoutTrack.sample(Math.min(r.trackT, 1.0));
        const hover = 1.9 + Math.sin(r.bob) * 0.22;
        const pos = [s.position[0]+s.right[0]*r.lat+s.up[0]*hover, s.position[1]+s.right[1]*r.lat+s.up[1]*hover, s.position[2]+s.right[2]*r.lat+s.up[2]*hover];
        const nose = [pos[0]+s.forward[0]*3.4, pos[1]+s.forward[1]*3.4, pos[2]+s.forward[2]*3.4];
        const tl = [pos[0]-s.forward[0]*2.2-s.right[0]*1.9, pos[1]-s.forward[1]*2.2-s.right[1]*1.9, pos[2]-s.forward[2]*2.2-s.right[2]*1.9];
        const tr = [pos[0]-s.forward[0]*2.2+s.right[0]*1.9, pos[1]-s.forward[1]*2.2+s.right[1]*1.9, pos[2]-s.forward[2]*2.2+s.right[2]*1.9];
        const sp = [pos[0]-s.forward[0]*1.6+s.up[0]*0.9, pos[1]-s.forward[1]*1.6+s.up[1]*0.9, pos[2]-s.forward[2]*1.6+s.up[2]*0.9];
        const col = [r.color[0], r.color[1], r.color[2], 1];
        const tri = (a, b, c, em=0.25, tex=TEX.robotHull, cl=col) => {
          const e1=[b[0]-a[0],b[1]-a[1],b[2]-a[2]], e2=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
          const nx=e1[1]*e2[2]-e1[2]*e2[1], ny=e1[2]*e2[0]-e1[0]*e2[2], nz=e1[0]*e2[1]-e1[1]*e2[0];
          const l=Math.hypot(nx,ny,nz)||1, n=[nx/l,ny/l,nz/l];
          pushVertex(v,a,n,[0.5,0],cl,tex,em); pushVertex(v,b,n,[0,1],cl,tex,em); pushVertex(v,c,n,[1,1],cl,tex,em);
        };
        tri(nose,tl,sp); tri(nose,sp,tr); tri(nose,tr,tl); tri(sp,tl,tr,0.9);
        const ex1=[pos[0]-s.forward[0]*2.4-s.right[0]*0.65, pos[1]-s.forward[1]*2.4-s.right[1]*0.65, pos[2]-s.forward[2]*2.4-s.right[2]*0.65];
        const ex2=[pos[0]-s.forward[0]*2.4+s.right[0]*0.65, pos[1]-s.forward[1]*2.4+s.right[1]*0.65, pos[2]-s.forward[2]*2.4+s.right[2]*0.65];
        const exT=[pos[0]-s.forward[0]*7.2, pos[1]-s.forward[1]*7.2, pos[2]-s.forward[2]*7.2];
        tri(ex1, ex2, exT, 1.2, TEX.mineEnergyBay, [0.25, 0.95, 1.0, 0.9]);
      }
    }

    for (const e of this.enemies) {
      if (!e.active) continue;
      const tint = e.hitFlash > 0.1 ? [1, 0.85, 0.5, 1] : [1, 1, 1, 1];
      if (e.kind === 'reactor') {
        emitBox(e.pos, [4.6, 5.2, 4.6], this.elapsed * 1.4, TEX.reactorCore, tint, 0.95);
        emitBox(e.pos, [6.2, 1.2, 6.2], -this.elapsed * 2.1, TEX.mineHazardTrim, tint, 0.25);
      } else if (e.kind === 'heavy') {
        const yaw = Math.atan2(e.facing[0], e.facing[2]);
        emitBox(e.pos, [3.0, 2.2, 3.2], yaw, TEX.robotHull, [1, 0.55, 0.5, 1], 0.35);
        emitBox([e.pos[0], e.pos[1]+1.3, e.pos[2]], [1.6, 0.9, 1.8], yaw, TEX.mineHazardTrim, tint, 0.2);
      } else {
        const yaw = Math.atan2(e.facing[0], e.facing[2]);
        emitBox(e.pos, [e.radius*1.4, e.radius*1.2, e.radius*1.5], yaw, TEX.robotHull, tint, 0.3);
      }
    }

    for (const pk of this.pickups) {
      if (pk.collected) continue;
      const bp = [pk.pos[0], pk.pos[1] + Math.sin(pk.phase)*0.45, pk.pos[2]];
      const col = pk.kind==='shield'?[0.35,0.78,1,1] : pk.kind==='energy'?[1,0.86,0.22,1] : pk.kind==='quad'?[0.35,1,0.42,1] : pk.kind==='missile'?[1,0.42,0.22,1] : [0.28,1,0.82,1];
      const tex = pk.kind==='energy'||pk.kind==='quad'?TEX.cratePowerup : pk.kind==='missile'?TEX.mineHazardTrim : TEX.mineEnergyBay;
      emitBox(bp, [1.5, 1.5, 1.5], pk.phase, tex, col, 0.85);
    }

    if (this.reactorDestroyed && (this.stage === 'mine1' || this.stage === 'mine2')) {
      emitBox(this.mineLevel.exitPos, [3.2, 3.2, 3.2], this.elapsed * 3, TEX.mineEnergyBay, [0.2, 1, 0.5, 1], 0.7 + 0.3*Math.sin(this.elapsed*10));
    }

    for (const p of this.projectiles) {
      const col = p.kind==='laser'?[0.3,1,0.4,1] : p.kind==='missile'?[1,0.65,0.18,1] : p.kind==='flare'?[1,0.72,0.2,1] : [1,0.22,0.22,1];
      const sz = p.kind==='laser'?[0.28,0.28,1.8] : p.kind==='missile'?[0.55,0.55,2.2] : [0.55,0.55,0.55];
      emitBox(p.pos, sz, this.elapsed * 5, TEX.mineEnergyBay, col, 1.2);
    }

    for (const pt of this.particles) {
      const a = pt.life / pt.maxLife;
      emitBox(pt.pos, [pt.size, pt.size, pt.size], pt.life * 8, TEX.mineLava, [pt.color[0], pt.color[1], pt.color[2], a], 1.2);
    }

    return new Float32Array(v);
  }
}
