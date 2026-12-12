// The missions. Each sets up the start and the opposition, and says each frame how it's going:
// update returns null to carry on, or { win: bool, text } to end the sortie.
import * as THREE from 'three';
import { heightAt, WORLD } from './terrain.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const MISSIONS = {
  free: {
    name: 'FREE FLIGHT',
    brief: 'Take off from the field and fly the island as you like. Land back on the runway, or anywhere flat, gear down.',
    start: 'ground', flak: 0.6,
    setup(g) { g.objective('Free flight · take off: full throttle, flaps, ease back at 100 mph'); },
    update(g) {
      if (g.events.landed && g.state.groundSpeed < 2) { g.events.landed = false; g.hud.message('NICE LANDING', 3, 'good'); g.addScore(100); }
      return null;
    },
  },
  dogfight: {
    name: 'DOGFIGHT',
    brief: 'Enemy fighters are over the island. Wave after wave: how many can you shoot down?',
    start: 'air', alt: 2200, flak: 0.7,
    setup(g) { g.mission.wave = 0; g.mission.timer = 2; },
    update(g, dt) {
      const m = g.mission;
      const alive = g.enemies.filter((e) => e.alive).length;
      if (alive === 0) {
        m.timer -= dt;
        if (m.timer <= 0) {
          m.wave++;
          const n = Math.min(6, 1 + m.wave);
          const skill = Math.min(0.95, 0.35 + m.wave * 0.1);
          const s = g.state;
          const ang = Math.random() * Math.PI * 2;
          for (let i = 0; i < n; i++) {
            const p = V(s.pos.x + Math.cos(ang) * 3500 + i * 60, Math.max(800, s.pos.y + (Math.random() - 0.3) * 600), s.pos.z + Math.sin(ang) * 3500 + i * 80);
            g.spawnEnemy('fighter', p, V(-Math.cos(ang), 0, -Math.sin(ang)), skill);
          }
          g.hud.message(`WAVE ${m.wave}: ${n} BANDIT${n > 1 ? 'S' : ''}`, 3);
          m.timer = 4;
        }
      }
      g.objective(`Wave ${m.wave} · bandits left ${alive}`);
      return null;
    },
  },
  intercept: {
    name: 'BOMBER INTERCEPT',
    brief: 'A formation of bombers with fighter escort is heading for our airfield. Stop them before they reach it.',
    start: 'air', alt: 1600, toward: [9500, -9500], flak: 0.8,
    setup(g) {
      const m = g.mission;
      const origin = V(9500, 1900, -9500);
      const dir = V(-1, 0, 1).normalize();
      const lead = g.spawnEnemy('bomber', origin, dir, 0.6);
      lead.waypoint = V(0, 1900, 0);
      m.bombers = [lead];
      const offs = [[-40, 10, 45], [40, 10, 45], [-80, 20, 90], [80, 20, 90], [0, -15, 120]];
      for (const [x, y, z] of offs) {
        const b = g.spawnEnemy('bomber', origin.clone().add(V(x, y, z).applyAxisAngle(V(0, 1, 0), Math.atan2(-dir.x, -dir.z))), dir, 0.6);
        b.formation = { leader: lead, offset: V(x, y, z) };
        m.bombers.push(b);
      }
      for (let i = 0; i < 3; i++) g.spawnEnemy('fighter', origin.clone().add(V(-300 + i * 300, 300, 0)), dir, 0.55);
      g.waypoint = lead.pos; g.waypointName = 'BOMBERS';
    },
    update(g) {
      const m = g.mission;
      const left = m.bombers.filter((b) => b.alive);
      g.objective(`Bombers left ${left.length} of ${m.bombers.length}`);
      if (left.length) g.waypoint = left[0].pos;
      if (!left.length) return { win: true, text: 'The bomber formation is broken up. The field is safe.' };
      for (const b of left) if (Math.hypot(b.pos.x, b.pos.z) < 900) return { win: false, text: 'The bombers got through to the airfield.' };
      // the escort: more fighters join if the first are gone
      return null;
    },
  },
  strafe: {
    name: 'GROUND ATTACK',
    brief: 'An enemy convoy is moving along the coast road, covered by flak. Destroy at least six vehicles.',
    start: 'air', alt: 900, toward: [4300, 4000], flak: 1.15,
    setup(g) {
      const m = g.mission;
      m.goal = 6;
      // the convoy: along a stretch of road to the south-east
      const x0 = 4300, z0 = 4000, hdg = Math.atan2(-(1), -(1)); // heading north-west
      for (let i = 0; i < 9; i++) {
        const kind = i % 3 === 1 ? 'halftrack' : 'truck';
        const x = x0 + i * 22, z = z0 + i * 22;
        if (heightAt(x, z) < 2) continue;
        g.spawnGround(kind, x, z, hdg).convoy = true;
      }
      // the escort: heavy flak further out, light flak close in, infantry riding along
      for (const [dx, dz] of [[-350, 150], [300, -250], [500, 450], [-150, -500]]) g.spawnGround('flak', x0 + dx, z0 + dz, 0);
      for (const [dx, dz] of [[-60, 90], [120, -40], [200, 240]]) g.spawnGround('aagun', x0 + dx, z0 + dz, 0);
      g.soldiers.squad(x0 + 90, z0 + 90, 16, 70);
      g.waypoint = V(x0, heightAt(x0, z0) + 5, z0); g.waypointName = 'CONVOY';
    },
    update(g) {
      const m = g.mission;
      const vehicles = g.grounds.filter((t) => t.convoy);
      const dead = vehicles.filter((t) => !t.alive).length;
      g.objective(`Convoy vehicles destroyed ${dead} of ${m.goal}`);
      const alive = vehicles.filter((t) => t.alive);
      if (alive.length) g.waypoint = alive[0].pos;
      if (dead >= m.goal) return { win: true, text: 'The convoy is burning. Good shooting.' };
      return null;
    },
  },
  landing: {
    name: 'LANDING PRACTICE',
    brief: 'On final approach, 5 km out, gear down. Full flaps, about 130 mph over the fence: put her on the runway and roll to a stop.',
    start: 'approach',
    setup(g) { g.waypoint = V(0, WORLD.fieldHeight, 700); g.waypointName = 'RUNWAY'; g.objective('Full flaps (F), 120-140 mph, a gentle descent to the runway'); },
    update(g) {
      const s = g.state;
      if (s.onGround && s.groundSpeed < 1) {
        const onRw = Math.abs(s.pos.x) < 25 && Math.abs(s.pos.z) < 850;
        return { win: onRw, text: onRw ? 'Down and stopped on the runway. Textbook.' : 'Down safely, but not on the runway.' };
      }
      return null;
    },
  },
};

export const MISSION_ORDER = ['free', 'dogfight', 'intercept', 'strafe', 'landing'];
