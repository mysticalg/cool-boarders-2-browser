// PMD stores two GPU packets followed by independent signed 16-bit vertices.
export function decodePmd(data) {
  const d = new DataView(data.buffer, data.byteOffset, data.byteLength),
    u = (p) => d.getUint32(p, true),
    h = (p) => d.getUint16(p, true),
    s = (p) => d.getInt16(p, true);
  if (u(0) !== 0x42 || u(8) !== 0) throw Error("Unsupported rider PMD");
  let table = 16;
  const objects = [];
  for (let object = 0; object < u(12); object++) {
    const groups = u(table),
      offsets = Array.from({ length: groups }, (_, i) => u(table + 4 + i * 4));
    table += 4 + groups * 4;
    const vertices = [],
      triangles = [],
      materials = [];
    for (const offset of offsets) {
      const count = h(offset),
        flags = h(offset + 2),
        type = flags & 15;
      if (type !== 2 && type !== 3)
        throw Error("Unsupported rider polygon type");
      const n = type === 3 ? 4 : 3,
        gpu = n === 4 ? 52 : 40,
        stride = gpu * 2 + n * 8;
      if (offset + 4 + count * stride > data.length)
        throw Error("Rider primitive outside file");
      for (let j = 0; j < count; j++) {
        const p = offset + 4 + j * stride,
          base = vertices.length,
          uv = [];
        for (let k = 0; k < n; k++) {
          const v = p + gpu * 2 + k * 8;
          vertices.push([s(v), s(v + 2), s(v + 4)]);
          uv.push([data[p + 12 + k * 12], data[p + 13 + k * 12]]);
        }
        const clut = h(p + 14),
          page = h(p + 26);
        triangles.push([base, base + 1, base + 2]);
        materials.push({ uv: uv.slice(0, 3), clut, page });
        if (n === 4) {
          triangles.push([base + 1, base + 3, base + 2]);
          materials.push({ uv: [uv[1], uv[3], uv[2]], clut, page });
        }
      }
    }
    objects.push({ vertices, triangles, materials });
  }
  return objects;
}
const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const c = Array(16).fill(0);
  for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++)
      for (let j = 0; j < 4; j++) c[r * 4 + k] += a[r * 4 + j] * b[j * 4 + k];
  return c;
}
function matrix(r, s, t) {
  const [x, y, z] = r.map((v) => ((v / 4096) * Math.PI) / 180),
    cx = Math.cos(x),
    sx = Math.sin(x),
    cy = Math.cos(y),
    sy = Math.sin(y),
    cz = Math.cos(z),
    sz = Math.sin(z);
  return mul(
    [cz, -sz, 0, t[0], sz, cz, 0, t[1], 0, 0, 1, t[2], 0, 0, 0, 1],
    mul(
      [cy, 0, sy, 0, 0, 1, 0, 0, -sy, 0, cy, 0, 0, 0, 0, 1],
      [
        s[0],
        0,
        0,
        0,
        0,
        cx * s[1],
        -sx * s[2],
        0,
        0,
        sx * s[1],
        cx * s[2],
        0,
        0,
        0,
        0,
        1,
      ],
    ),
  );
}
export function decodeAnimation(data, sequence = 0) {
  const d = new DataView(data.buffer, data.byteOffset, data.byteLength),
    u = (p) => d.getUint32(p, true),
    h = (p) => d.getUint16(p, true),
    i = (p) => d.getInt32(p, true),
    off = u(8 + sequence * 4) * 4;
  if (data[off] !== 0x50 || data[off + 1] !== 2)
    throw Error("Unsupported rider animation container");
  const count = u(off + 4),
    frames = [],
    nodes = new Map();
  for (let f = 0; f < count; f++) {
    const begin = off + u(off + 8 + f * 4),
      length = h(begin) * 4,
      packets = h(begin + 2);
    let p = begin + 8;
    for (let n = 0; n < packets; n++) {
      const id = h(p),
        type = data[p + 2] & 15,
        flag = data[p + 2] >> 4,
        size = data[p + 3] * 4;
      if (size < 4 || p + size > begin + length)
        throw Error("Animation packet outside frame");
      let node = nodes.get(id) || {
        parent: -1,
        r: [0, 0, 0],
        s: [1, 1, 1],
        t: [0, 0, 0],
      };
      node = { ...node, r: [...node.r], s: [...node.s], t: [...node.t] };
      if (type === 3) node.parent = h(p + 4);
      if (type === 1) {
        let q = p + 4;
        const diff = flag & 1;
        if (flag & 2) {
          for (let k = 0; k < 3; k++)
            node.r[k] = (diff ? node.r[k] : 0) + i(q + k * 4);
          q += 12;
        }
        if (flag & 4) {
          for (let k = 0; k < 3; k++)
            node.s[k] = d.getInt16(q + k * 2, true) / 4096;
          q += 8;
        }
        if (flag & 8) {
          for (let k = 0; k < 3; k++)
            node.t[k] = (diff ? node.t[k] : 0) + i(q + k * 4);
        }
      }
      nodes.set(id, node);
      p += size;
    }
    if (p !== begin + length) throw Error("Animation frame size mismatch");
    const world = new Map();
    function resolve(id, path = new Set()) {
      if (world.has(id)) return world.get(id);
      const n = nodes.get(id);
      if (!n) return identity();
      if (path.has(id)) throw Error("Cyclic rider hierarchy");
      const next = new Set(path);
      next.add(id);
      const m = mul(resolve(n.parent, next), matrix(n.r, n.s, n.t));
      world.set(id, m);
      return m;
    }
    for (const id of nodes.keys()) resolve(id);
    frames.push(world);
  }
  return frames;
}
export function posedVertex(vertex, object, frames, time) {
  const frame = frames[Math.floor(time * 15) % frames.length],
    m = frame.get(object + 5) || identity();
  return [0, 1, 2].map(
    (r) =>
      vertex[0] * m[r * 4] +
      vertex[1] * m[r * 4 + 1] +
      vertex[2] * m[r * 4 + 2] +
      m[r * 4 + 3],
  );
}
