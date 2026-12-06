// Mesh simplification by quadric error (Garland & Heckbert): edges collapsed, the cheapest first, until the mesh has
// no more than `target` triangles. pos: flat [x, y, z, ...], idx: flat triangles; returns { pos, idx }.
// The mesh's open edges (and the creases, which the caller leaves as seams) are held by planes across them, so the
// outline keeps its shape; a collapse that would turn a face over, or join two sheets, is refused.
function simplify(pos, idx, target, { border = 1000 } = {}) {
  const nv = pos.length / 3;
  const P = Float64Array.from(pos);
  const Qd = new Float64Array(nv * 10);
  const F = Int32Array.from(idx), nf = F.length / 3, alive = new Uint8Array(nf).fill(1);
  const vf = Array.from({ length: nv }, () => []);
  for (let f = 0; f < nf; f++) for (let k = 0; k < 3; k++) vf[F[f * 3 + k]].push(f);
  const addQ = (v, a, b, c, d, w) => {
    const q = Qd.subarray(v * 10, v * 10 + 10);
    q[0] += w * a * a; q[1] += w * a * b; q[2] += w * a * c; q[3] += w * a * d;
    q[4] += w * b * b; q[5] += w * b * c; q[6] += w * b * d; q[7] += w * c * c; q[8] += w * c * d; q[9] += w * d * d;
  };
  const normal = (a, b, c) => {
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  };
  // the faces' planes, weighted by area
  const edgeFaces = new Map();
  const ekey = (a, b) => a < b ? a * nv + b : b * nv + a;
  for (let f = 0; f < nf; f++) {
    const [a, b, c] = [F[f * 3], F[f * 3 + 1], F[f * 3 + 2]];
    const n = normal(a, b, c), l = Math.hypot(...n);
    if (l === 0) continue;
    const [x, y, z] = n.map(v => v / l), d = -(x * P[a * 3] + y * P[a * 3 + 1] + z * P[a * 3 + 2]);
    for (const v of [a, b, c]) addQ(v, x, y, z, d, l / 2);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = ekey(p, q); edgeFaces.set(k, (edgeFaces.get(k) ?? 0) + 1); }
  }
  // the open edges: a plane through the edge, across the face
  for (let f = 0; f < nf; f++) {
    const [a, b, c] = [F[f * 3], F[f * 3 + 1], F[f * 3 + 2]];
    const n = normal(a, b, c);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      if (edgeFaces.get(ekey(p, q)) !== 1) continue;
      const e = [P[q * 3] - P[p * 3], P[q * 3 + 1] - P[p * 3 + 1], P[q * 3 + 2] - P[p * 3 + 2]];
      const m = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]], l = Math.hypot(...m);
      if (l === 0) continue;
      const [x, y, z] = m.map(v => v / l), d = -(x * P[p * 3] + y * P[p * 3 + 1] + z * P[p * 3 + 2]);
      const w = border * Math.hypot(...e);
      addQ(p, x, y, z, d, w); addQ(q, x, y, z, d, w);
    }
  }
  const errAt = (q, x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  // an edge's cost and where its two ends would meet: the quadric's best point if it is well defined, else the best
  // of the two ends and the middle
  const q = new Float64Array(10);
  function plan(a, b) {
    for (let i = 0; i < 10; i++) q[i] = Qd[a * 10 + i] + Qd[b * 10 + i];
    const cands = [[P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]],
      [(P[a * 3] + P[b * 3]) / 2, (P[a * 3 + 1] + P[b * 3 + 1]) / 2, (P[a * 3 + 2] + P[b * 3 + 2]) / 2]];
    const det = q[0] * (q[4] * q[7] - q[5] * q[5]) - q[1] * (q[1] * q[7] - q[5] * q[2]) + q[2] * (q[1] * q[5] - q[4] * q[2]);
    const scale = Math.abs(q[0] * q[4] * q[7]) + 1e-30;
    if (Math.abs(det) > 1e-9 * scale) {
      const i = 1 / det;
      const b0 = -q[3], b1 = -q[6], b2 = -q[8];
      const x = i * (b0 * (q[4] * q[7] - q[5] * q[5]) - q[1] * (b1 * q[7] - q[5] * b2) + q[2] * (b1 * q[5] - q[4] * b2));
      const y = i * (q[0] * (b1 * q[7] - b2 * q[5]) - b0 * (q[1] * q[7] - q[5] * q[2]) + q[2] * (q[1] * b2 - b1 * q[2]));
      const z = i * (q[0] * (q[4] * b2 - q[5] * b1) - q[1] * (q[1] * b2 - b1 * q[2]) + b0 * (q[1] * q[5] - q[4] * q[2]));
      // not too far from the edge (a thin sliver's quadric can put it anywhere)
      const len = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
      const m = cands[2];
      if (Math.hypot(x - m[0], y - m[1], z - m[2]) < len) cands.push([x, y, z]);
    }
    let best = null, cost = Infinity;
    for (const c of cands) { const e = errAt(q, ...c); if (e < cost) { cost = e; best = c; } }
    return [Math.max(0, cost), best];
  }
  // a binary heap of edges by cost; stale entries are skipped (each vertex has a stamp)
  const stamp = new Uint32Array(nv);
  const heap = [];
  const push = e => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; const mv = j => j === i ? last : heap[j];
        if (l < heap.length && heap[l][0] < mv(m)[0]) m = l; if (r < heap.length && heap[r][0] < mv(m)[0]) m = r;
        if (m === i) break; heap[i] = heap[m]; i = m; }
      heap[i] = last;
    }
    return top;
  };
  const queue = (a, b) => { const [c, p] = plan(a, b); push([c, a, b, stamp[a], stamp[b], p]); };
  for (const k of edgeFaces.keys()) queue(Math.floor(k / nv), k % nv);
  const neighbours = v => { const s = new Set(); for (const f of vf[v]) if (alive[f]) for (let k = 0; k < 3; k++) s.add(F[f * 3 + k]); s.delete(v); return s; };
  let faces = nf;
  while (faces > target && heap.length) {
    const [, a, b, sa, sb, p] = pop();
    if (stamp[a] !== sa || stamp[b] !== sb) continue;
    // the link condition: the edge's two ends share only the corners of the faces on it
    const na = neighbours(a), nb = neighbours(b);
    if (!na.has(b)) continue;
    let shared = 0; for (const v of na) if (nb.has(v)) shared++;
    let onEdge = 0; for (const f of vf[a]) if (alive[f] && (F[f * 3] === b || F[f * 3 + 1] === b || F[f * 3 + 2] === b)) onEdge++;
    if (shared !== onEdge) continue;
    // no face turned over
    let ok = true;
    for (const v of [a, b]) for (const f of vf[v]) {
      if (!alive[f]) continue;
      const c = [F[f * 3], F[f * 3 + 1], F[f * 3 + 2]];
      if (c.includes(a) && c.includes(b)) continue;
      const before = normal(...c);
      const save = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
      P[v * 3] = p[0]; P[v * 3 + 1] = p[1]; P[v * 3 + 2] = p[2];
      const after = normal(...c);
      P[v * 3] = save[0]; P[v * 3 + 1] = save[1]; P[v * 3 + 2] = save[2];
      const lb = Math.hypot(...before), la = Math.hypot(...after);
      if (la === 0 || (before[0] * after[0] + before[1] * after[1] + before[2] * after[2]) < 0.3 * lb * la) { ok = false; break; }
    }
    if (!ok) continue;
    // b into a
    P[a * 3] = p[0]; P[a * 3 + 1] = p[1]; P[a * 3 + 2] = p[2];
    for (let i = 0; i < 10; i++) Qd[a * 10 + i] += Qd[b * 10 + i];
    for (const f of vf[b]) {
      if (!alive[f]) continue;
      const c = [F[f * 3], F[f * 3 + 1], F[f * 3 + 2]];
      if (c.includes(a)) { alive[f] = 0; faces--; continue; }
      for (let k = 0; k < 3; k++) if (F[f * 3 + k] === b) F[f * 3 + k] = a;
      vf[a].push(f);
    }
    vf[b] = [];
    vf[a] = vf[a].filter(f => alive[f]);
    stamp[a]++; stamp[b]++;
    for (const v of neighbours(a)) queue(a, v);
  }
  // compacted
  const remap = new Int32Array(nv).fill(-1), out = [], oi = [];
  for (let f = 0; f < nf; f++) if (alive[f]) for (let k = 0; k < 3; k++) {
    const v = F[f * 3 + k];
    if (remap[v] < 0) { remap[v] = out.length / 3; out.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
    oi.push(remap[v]);
  }
  return { pos: out, idx: oi };
}
module.exports = { simplify };
