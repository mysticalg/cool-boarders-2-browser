let disc;
export let entries = [];
export function setDisc(file) {
  disc = file;
  entries = [];
}
export async function read(lba, size) {
  const count = Math.ceil(size / 2048),
    raw = new Uint8Array(
      await disc.slice(lba * 2352, (lba + count) * 2352).arrayBuffer(),
    ),
    out = new Uint8Array(count * 2048);
  for (let i = 0; i < count; i++) {
    const base = i * 2352;
    if (raw[base] !== 0 || raw[base + 1] !== 255)
      throw Error("Not a supported raw data sector");
    const offset = raw[base + 15] === 2 ? 24 : 16;
    out.set(raw.subarray(base + offset, base + offset + 2048), i * 2048);
  }
  return out.slice(0, size);
}
export const u32 = (data, pos) =>
  new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(
    pos,
    true,
  );
export async function directory(lba, size, prefix = "") {
  const data = await read(lba, size);
  for (let p = 0; p < data.length;) {
    const len = data[p];
    if (!len) {
      p = (Math.floor(p / 2048) + 1) * 2048;
      continue;
    }
    const r = data.subarray(p, p + len);
    p += len;
    if (r[33] < 2) continue;
    const name = new TextDecoder()
        .decode(r.subarray(33, 33 + r[32]))
        .split(";")[0],
      path = prefix + name;
    if (r[25] & 2) await directory(u32(r, 2), u32(r, 10), path + "/");
    else entries.push({ path, lba: u32(r, 2), size: u32(r, 10) });
  }
}
