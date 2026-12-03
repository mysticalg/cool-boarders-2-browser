export function makeAtlas(fbd, objects) {
  const words = new Uint16Array(1024 * 512);
  for (const image of Array.isArray(fbd) ? fbd : [fbd]) {
    const v = new DataView(image.buffer, image.byteOffset, image.byteLength);
    let p = 20;
    for (const header of [4, 12]) {
      const x = v.getUint16(header, true),
        y = v.getUint16(header + 2, true),
        w = v.getUint16(header + 4, true),
        h = v.getUint16(header + 6, true);
      if (x + w > 1024 || y + h > 512 || p + w * h * 2 > image.length)
        throw Error("FBD rectangle outside VRAM/payload");
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++)
          words[(y + j) * 1024 + x + i] = v.getUint16(
            p + (j * w + i) * 2,
            true,
          );
      p += w * h * 2;
    }
    if (p !== image.length) throw Error("Unexpected FBD payload size");
  }
  const get = (x, y) => words[y * 1024 + x] || 0;
  const keys = [
      ...new Set(
        objects.flatMap((o) => o.materials.map((m) => `${m.clut}:${m.page}`)),
      ),
    ],
    side = Math.ceil(Math.sqrt(keys.length)),
    size = side * 256,
    pixels = new Uint8Array(size * size * 4),
    slots = new Map();
  if (size > 4096) throw Error("Texture atlas exceeds supported size");
  keys.forEach((key, index) => {
    const [clut, page] = key.split(":").map(Number),
      ox = (index % side) * 256,
      oy = Math.floor(index / side) * 256,
      px = (page & 15) * 64,
      py = ((page >> 4) & 1) * 256,
      depth = (page >> 7) & 3,
      cx = (clut & 63) * 16,
      cy = clut >> 6;
    slots.set(key, [ox, oy]);
    for (let ty = 0; ty < 256; ty++)
      for (let tx = 0; tx < 256; tx++) {
        let c;
        if (depth === 0) {
          const packed = get(px + (tx >> 2), py + ty),
            i = (packed >> ((tx & 3) * 4)) & 15;
          c = get(cx + i, cy);
        } else if (depth === 1) {
          const packed = get(px + (tx >> 1), py + ty),
            i = (packed >> ((tx & 1) * 8)) & 255;
          c = get(cx + i, cy);
        } else c = get(px + tx, py + ty);
        const p = ((oy + ty) * size + ox + tx) * 4;
        pixels[p] = ((c & 31) * 255) / 31;
        pixels[p + 1] = (((c >> 5) & 31) * 255) / 31;
        pixels[p + 2] = (((c >> 10) & 31) * 255) / 31;
        pixels[p + 3] = 255;
      }
  });
  return { size, pixels, slots, count: keys.length };
}
