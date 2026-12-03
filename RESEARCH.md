# Cool Boarders 2 US: initial findings

Status: local-disc indexing, experimental FBD display and original course-object geometry display verified in headless Edge Chromium/WebGL. Original gameplay has not been reconstructed. No claim of a playable port.

## Disc and boot

The supplied CUE describes one MODE2/2352 track and 20 CD audio tracks. The raw image is 725,048,688 bytes. ISO9660 volume label: COOLBOARDERS2. The directory inventory contains 345 files. CDDA directory entries point into audio tracks and must not be treated as normal Mode 2 files. STR movie payloads may use Mode 2 Form 2 sectors; the current reader is for 2048-byte logical data only.

SYSTEM.CNF boots SCUS_943.58. The executable has a PS-X EXE header, entry PC 0x800120fc, load address 0x80010000 and load size 0x40800. Its file size is 266,240 bytes. The configured stack is 0x801FFF00.

INIT.BIN, FREE.BIN, VS.BIN, HP.BIN, TM.BIN, SBC1.BIN and other root BIN files are candidate mode overlays; their load locations and code/data split remain unverified.

## Asset families

- DATA/CRS: named course DAT files and a VS subdirectory. CRS_AS1.DAT is 452,972 bytes and starts with ASCII AS1 followed by 0x06. Do not assume this byte is a version until verified.
- DATA/CRSFBD: course FBD files. AS1.FBD is 524,308 bytes: a 20-byte header plus 524,288 bytes, consistent with a 512 by 512 array of 16-bit words. Starts with FB 01 00. The browser's preview tests a direct BGR555 interpretation; correct palette, packing and material usage remain unresolved.
- DATA/CHR: player DAT files, PMD rider models, FBD textures and normal/hard NPC files. FRM1.PMD begins with standard PMD magic 0x42 and has 12 objects. The structure matches Sony's PMD header; packet decoding and animation remain unfinished.
- DATA/DEMO: three 15,348-byte DEM files, useful candidates for deterministic input/reference runs once decoded.
- SOUND: VB banks; decoding, sample tables and event mapping remain unfinished.
- MOVIE: STR files. CDDA: BGMA through BGMT audio track references.

## Reproduce

Run `python tools/analyze_disc.py "path/to/disc.bin" --out analysis` from this directory. It reads the original without modifying it, writes an inventory and extracts only SYSTEM.CNF and the boot executable locally. Those extracted files are excluded from Git. The inventory records unreadable audio-sector headers rather than misidentifying them as corrupt ISO files. It does not validate EDC/ECC or hash the whole disc.

Serve this folder using `python -m http.server 8000` and open http://localhost:8000. Choose your local BIN/IMG file to index it in the browser. The page uses File/Blob reads and has no upload endpoint. Select a course FBD to inspect its experimental WebGL preview.

## Next milestones

### Decoded course model milestone

CRS_AS1.DAT contains an embedded TMD at byte 28 (magic 0x41, relative offsets, 703 objects). Object table begins at byte 40; vertex, normal and primitive offsets are relative to that table. All 703 objects decode with 7,296 triangles for the currently supported lit Gouraud textured primitive family. The first object has 15 vertices and 16 triangles. The browser selects and rotates individual objects in local coordinates. No assembled-course placement is claimed. The model renderer currently uses a single diagnostic color, ignores normals and has no depth or material reconstruction.

The TMD/PMD interpretation was cross-checked against [Sony's File Formats reference, TMD and PMD sections](https://psx.arthus.net/sdk/Psy-Q/DOCS/Devrefs/Filefrmt.pdf). Local binary checks validated primitive array bounds and vertex indices for the decoded course. The browser check loaded the supplied disc, selected the original course, rotated its first object, then returned to the FBD view without page errors.

Header values at bytes 8–24 point to further blocks when multiplied by four. AS1 has another TMD at byte 449,468, matching the third such value. A block beginning at 431,716 starts with bytes 43 4a 01 00 and a count of 220; its meaning remains unverified. These are leads for placement/collision research, not a decoded collision system.

1. Validate FBD dimensions and palettes against actual game frames; decode one course's geometry and materials, and display that original course in WebGL.
2. Trace overlay loading and course collision structures from the MIPS executable. Recover coordinate scale, player state and camera transforms.
3. Capture original-game reference runs and decode DEM inputs to measure movement, jumps, tricks, collisions and timing.
4. Implement a native JavaScript playable course with original assets loaded from the user's local disc. Compare it against reference runs before claiming faithful gameplay.

Browser emulation could provide a separate reference/play path, but has not been chosen as the implementation. A faithful native port is substantial work; this initial inventory does not establish its full feasibility.
