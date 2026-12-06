// Calibra body (build_car.js, Body4): turns the 3D model of the 1990 Opel Calibra (an OBJ exported from 3ds Max, in
// centimetres, z up, its front towards -y) into models/calibra.bin, which build_car.js fits onto the chassis.
//
//   node tools/make_calibra.js "C:\path\to\Opel_Calibra_1990.obj"
//
// Only the outside of the car is kept: the wheels, brakes, wipers' insides and interior are left out (the game's
// wheels take their place). Each face takes the class of its material (and of its object, for the lights): the paint
// becomes the car's paint, the trim black, the lights' chrome chrome, the windows glass, the headlights lamps, the
// tail lights (with their chrome) light up with the brakes. The number plates are left out.
//
// The model has some 400 000 faces, far too many for the game: each group is simplified (tools/simplify.js, edges
// collapsed by quadric error) down to TARGET triangles, its creases (CREASE) kept sharp.
//
// calibra.bin is laguna.bin's format (tools/make_laguna.js): "LGN1", the number of groups (u32), then for each group
// its name (8 bytes), its vertex and index counts (u32), the vertices (int16 x, y, z in 1/20000 of 4 m: x from the
// centreline, +x the car's right, y up from the ground, z back from the front bumper), the indices (u16), the triangles
// turning counter-clockwise seen from outside.
const fs = require('fs');
const path = require('path');
const { simplify } = require('./simplify');

const OBJ = process.argv[2];
const OUT = process.argv[3] || path.join(__dirname, '..', 'models', 'calibra.bin');
if (!OBJ) { console.error('Usage: node tools/make_calibra.js <model.obj> [calibra.bin]'); process.exit(1); }

// the objects left out: the wheels and brakes, the interior, the steering wheel, the wipers, the badge's backing
const DROP_OBJ = /^(Wheel_|Interior|Chairs|Sthreet_wheel|Dvornik|omivateli|Logo_dark|Logo_glass)/;
// a material (or an object) to its group
function groupOf(obj, mtl) {
  if (DROP_OBJ.test(obj)) return null;
  if (/^Stop_(red|crome)$/.test(obj) || obj === 'Object002' || obj === 'Stop_lights') return 'tail';
  if (obj === 'Stop_lights_orange') return 'tail';
  if (obj === 'Stop_lights_black') return 'black';
  if (/^Headlight_(glass|lens|lamps)$/.test(obj)) return 'head';
  if (obj === 'Headlight_lamps_orange') return 'head';
  switch (mtl) {
    case 'carpaint': return 'paint';
    case 'black': case 'interior': return 'black';
    case 'chrome': case 'mirror': return 'chrome';
    case 'mattemetal': return 'chrome';
    case 'windowglass': return 'glass';
    case 'clearglass': return 'head';
    case 'orangeglass': return 'head';
    case 'redglass': case 'red': return 'tail';
  }
  return null;
}
// where the badge goes: the grille's front (Reshotka) is at z -213.3, from y 54.2 to 62.3
const LOGO = { at: [0, 58.3, -214.3], scale: 0.95 };
// how many triangles each group keeps, and the angle between two faces' normals past which their edge stays sharp
const TARGET = { paint: 22000, black: 9000, tail: 5000, chrome: 4500, glass: 1200, head: 3000 };
const CREASE = Math.cos(50 * Math.PI / 180);

// ---------------------------------------------------------------- the model, in metres, in the car's space
const lines = fs.readFileSync(OBJ, 'utf8').split(/\r?\n/);
const V = [], VN = [];
const raw = {};   // group -> { tris: [[p0, p1, p2] with p = [x, y, z, nx, ny, nz]] }
const logo = [];
let obj = '', mtl = null, dropped = 0, kept = 0;
for (const l of lines) {
  const p = l.trim().split(/\s+/);
  if (p[0] === 'v') V.push([+p[1], +p[2], +p[3]]);
  else if (p[0] === 'vn') VN.push([+p[1], +p[2], +p[3]]);
  else if (p[0] === 'o' || p[0] === 'g') obj = p.slice(1).join(' ');
  else if (p[0] === 'usemtl') mtl = p[1];
  else if (p[0] === 'f') {
    const g = groupOf(obj, mtl);
    if (!g) { dropped++; continue; }
    kept++;
    const corners = p.slice(1).map(q => {
      const [vi, , ni] = q.split('/').map(n => parseInt(n, 10) - 1);
      // model (x, y, z) cm, front towards -y, z up, +x its left  ->  car (x its right, y up, z back), cm
      const [x, y, z] = V[vi], n = VN[ni] ?? [0, 0, 0];
      return [-x, z, y, -n[0], n[2], n[1]];
    });
    const G = obj === 'Logo_Opel' ? logo : raw[g] ?? (raw[g] = []);
    for (let k = 1; k + 1 < corners.length; k++) G.push([corners[0], corners[k], corners[k + 1]]);
  }
}
// The Opel badge: on this model on the bonnet's edge, on Coyotte's car (facelift) in the middle of the grille. Turned
// upright, facing forward, LOGO.scale times its size, its centre at LOGO.at (cm, the car's space)
{
  let n = [0, 0, 0], c = [0, 0, 0], k = 0;
  for (const t of logo) for (const p of t) { for (let i = 0; i < 3; i++) { n[i] += p[3 + i]; c[i] += p[i]; } k++; }
  c = c.map(v => v / k);
  // about x: its normal (y, z) onto forward (0, -1)
  const a = -Math.PI / 2 - Math.atan2(n[2], n[1]), cos = Math.cos(a), sin = Math.sin(a);
  const turn = (y, z) => [y * cos - z * sin, y * sin + z * cos];
  for (const t of logo) raw.chrome.push(t.map(p => {
    const [y, z] = turn(p[1] - c[1], p[2] - c[2]), [ny, nz] = turn(p[4], p[5]);
    return [LOGO.at[0] + (p[0] - c[0]) * LOGO.scale, LOGO.at[1] + y * LOGO.scale, LOGO.at[2] + z * LOGO.scale, p[3], ny, nz];
  }));
}
// the bumpers' ends: the car's length; the ground: the tyres' bottom (0)
let zMin = Infinity, xMin = Infinity, xMax = -Infinity;
for (const t of raw.paint) for (const c of t) { zMin = Math.min(zMin, c[2]); xMin = Math.min(xMin, c[0]); xMax = Math.max(xMax, c[0]); }
const cx = (xMin + xMax) / 2;

// ---------------------------------------------------------------- simplified, written out
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(c => c / l); };
// in units of 4 m (the int16 holds no more than 1.6 units either way)
const UNIT = 400, Q = 20000, parts = [];
const head = Buffer.alloc(8); head.write('LGN1', 0, 'ascii'); head.writeUInt32LE(Object.keys(raw).length, 4); parts.push(head);
for (const [name, tris] of Object.entries(raw)) {
  // the corners welded where the model shares them: one place, normals within CREASE of each other
  const at = new Map(), pos = [], idx = [];
  const id = c => {
    const key = c.slice(0, 3).map(v => Math.round(v * 100)).join(',');
    const n = unit(c.slice(3)), list = at.get(key) ?? (at.set(key, []), at.get(key));
    for (const [m, i] of list) if (dot(m, n) > CREASE) return i;
    const i = pos.length / 3;
    pos.push(c[0], c[1], c[2]); list.push([n, i]);
    return i;
  };
  const seen = new Set();
  for (const t of tris) {
    const ids = t.map(id);
    if (ids[0] === ids[1] || ids[1] === ids[2] || ids[0] === ids[2]) continue;
    // turned to face the way of the model's normals
    const fn = cross(sub(t[1], t[0]), sub(t[2], t[0])), vn = t.reduce((a, c) => [a[0] + c[3], a[1] + c[4], a[2] + c[5]], [0, 0, 0]);
    const f = dot(fn, vn) < 0 ? [ids[0], ids[2], ids[1]] : ids;
    const k = [...f].sort((a, b) => a - b).join(',');
    if (seen.has(k)) continue;
    seen.add(k); idx.push(...f);
  }
  const m = simplify(pos, idx, TARGET[name]);
  const out = [];
  for (let i = 0; i < m.pos.length; i += 3) out.push((m.pos[i] - cx) / UNIT, m.pos[i + 1] / UNIT, (m.pos[i + 2] - zMin) / UNIT);
  if (out.length / 3 > 65535) throw new Error(name + ': too many vertices (' + out.length / 3 + ')');
  const h = Buffer.alloc(16); h.write(name.padEnd(8), 0, 'ascii'); h.writeUInt32LE(out.length / 3, 8); h.writeUInt32LE(m.idx.length, 12);
  parts.push(h, Buffer.from(new Int16Array(out.map(v => Math.round(v * Q))).buffer), Buffer.from(new Uint16Array(m.idx).buffer));
  console.log(`${name.padEnd(7)} ${String(tris.length).padStart(7)} -> ${String(m.idx.length / 3).padStart(6)} triangles, ${String(out.length / 3).padStart(6)} vertices`);
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, Buffer.concat(parts));
console.log(`Wrote ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB): ${kept} faces kept, ${dropped} left out; front bumper at ${zMin.toFixed(1)} cm, centreline x = ${cx.toFixed(2)} cm`);
