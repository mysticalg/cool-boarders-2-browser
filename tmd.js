// Sony TMD object-table offsets are relative to the start of the object table.
export function decodeTmd(data, header = 28) {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength),
    u = (p) => v.getUint32(p, true),
    s = (p) => v.getInt16(p, true),
    h = (p) => v.getUint16(p, true);
  if (u(header) !== 0x41 || u(header + 4) !== 0)
    throw Error("Unsupported TMD header");
  const base = header + 12,
    count = u(header + 8),
    objects = [];
  if (count > 10000 || base + count * 28 > data.length)
    throw Error("Invalid object table");
  for (let i = 0; i < count; i++) {
    const t = base + i * 28,
      vp = base + u(t),
      nv = u(t + 4),
      pp = base + u(t + 16),
      np = u(t + 20),
      vertices = [],
      triangles = [],
      materials = [];
    if (vp + nv * 8 > data.length) throw Error("Vertex array outside file");
    for (let j = 0; j < nv; j++)
      vertices.push([s(vp + j * 8), s(vp + j * 8 + 2), s(vp + j * 8 + 4)]);
    let p = pp;
    for (let j = 0; j < np; j++) {
      const words = data[p + 1],
        flag = data[p + 2],
        mode = data[p + 3],
        n = mode & 8 ? 4 : 3,
        end = p + 4 + words * 4;
      if (end > data.length) throw Error("Primitive outside file");
      if ((mode & 0xe0) === 0x20 && mode & 4) {
        const unlit = !!(flag & 1),
          gouraud = !!(mode & 16);
        const indexBytes = unlit
          ? Math.ceil(n / 2) * 4
          : gouraud
            ? n * 4
            : Math.ceil((n + 1) / 2) * 4;
        const start = end - indexBytes;
        const ids = Array.from({ length: n }, (_, k) =>
          h(start + (unlit ? k * 2 : gouraud ? k * 4 + 2 : k * 2 + 2)),
        );
        if (ids.some((x) => x >= nv))
          throw Error("Primitive vertex index outside object");
        const uv = Array.from({ length: n }, (_, k) => [
            data[p + 4 + k * 4],
            data[p + 5 + k * 4],
          ]),
          clut = h(p + 6),
          page = h(p + 10);
        triangles.push([ids[0], ids[1], ids[2]]);
        materials.push({ uv: uv.slice(0, 3), clut, page });
        if (n === 4) {
          triangles.push([ids[1], ids[3], ids[2]]);
          materials.push({ uv: [uv[1], uv[3], uv[2]], clut, page });
        }
      }
      p = end;
    }
    objects.push({ vertices, triangles, materials, primitiveCount: np });
  }
  return objects;
}
