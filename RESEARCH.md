# Native implementation notes

Target: an editable native JavaScript/WebGL port of Cool Boarders 2 US, SCUS-94358. Emulation and asset-inspection interfaces are not the deliverable.

## Current native slice

The browser reads the user-selected original raw disc locally, loads CRS_AS1.DAT and AS1.FBD and renders original terrain with original indexed textures. It assembles 220 main route objects using recovered placement records (3,724 decoded triangles). The prototype provides steering, jumping, gravity, vertical terrain intersection, pause/reset and keyboard/Gamepad API input. These movement/camera parameters are new code and have not been matched to the original executable. This is an incomplete development playtest, not a faithful finished port.

## Verified data structures

- Raw source: 725,048,688 bytes, 2352-byte sectors. CUE: one MODE2 data track plus 20 audio tracks. ISO volume COOLBOARDERS2, 345 file entries. Audio tracks and Form 2 movie data require separate handling.
- Boot: SCUS_943.58, PS-X EXE, PC 0x800120fc, load address 0x80010000, payload 0x40800 bytes. Root mode BIN files remain candidate overlays pending tracing.
- AS1 course: 452,972 bytes, custom header followed by TMD at byte 28. TMD magic 0x41, 703 objects, object table at 40. Offsets are relative to that table. Supported lit Gouraud textured polygons decode to 7,296 triangles across all objects; only main-route objects are currently placed.
- AS1 placement block: byte 431,716, identifier bytes 43 4a 01 00, 220 records. Records start after an 8-byte block header, with 56-byte stride. First three int32 values are position candidates. Main mesh reference at record+32; subtracting one gives exact matching adjacent vertex seams for the first ten route joins. Mean closest-vertex seam distance over all 219 joins is 769 source units (versus 1,882 with direct indexing), so the full placement interpretation still needs investigation. Other model references and rotation/behavior fields are unresolved.
- AS1 FBD: 524,308 bytes. Rectangle at bytes 12–19: VRAM x=512,y=0,width=512,height=512. Payload at 20 is 16-bit VRAM words. TMD CLUT and texture-page values locate 4/8/15-bit texture pixels. Current atlas includes 25 CLUT/page combinations; the snow texture renders recognizably. Material fidelity and VRAM initialization require comparison with original frames.
- FRM1.PMD: standard 0x42 PMD header, 12 objects. Rider packet decoding and animation are not implemented.

TMD/PMD structures were cross-checked against [Sony File Formats reference](https://psx.arthus.net/sdk/Psy-Q/DOCS/Devrefs/Filefrmt.pdf). Game-specific layout findings come from local binary analysis; route and material interpretation remain provisional.

## Editable modules

- disc.js: raw sector reader and ISO directory traversal. Reads only local File/Blob data.
- tmd.js: bounded object/vertex/primitive decoding. Currently handles lit Gouraud textured polygons, not every TMD mode.
- texture.js: indexed VRAM texture extraction and atlas construction.
- native.js: course assembly, WebGL rendering, camera, prototype movement, triangle height queries and inputs. Positions are scaled by 1/1000 with Y/Z sign reversal. This is a display convention, not a recovered original gameplay unit.

Gamepad controls use a 0.2 stick dead zone and poll fresh pad state each frame. Disconnect pauses and clears keyboard state; focus loss pauses. Standard pad mapping: stick/D-pad steer, A jump, Start pause, Back reset. Keyboard fallback: arrows/A/D, Space, Enter, R. Physical hardware is not verified.

## Validation and remaining work

Headless Edge Chromium loaded the supplied original disc and rendered/moved through native original terrain without page errors. This confirms an early native loop, not gameplay parity. The in-app browser was unavailable, so Chromium automation was used. Original-game reference traces, physical controller behavior, full-route collision continuity and long-run performance remain unverified.

Next: finish course placement/side scenery, recover rider meshes/animation and executable movement state, validate collision and jump/trick timing against original-game traces, then add original race/UI/audio systems. Current route guidance, speed cap, gravity, jump impulse and respawn thresholds are prototype choices and must not be described as reverse-engineered original behavior.

## Route, rider material and original math corrections

AS1 record links at +12/+14 are unordered across branches; incoming edges are needed to join the graph. Sequential placement traversal incorrectly jumped from record 128 to record 129, an unrelated course position. The current native route uses the recovered links as an undirected graph and chooses a shortest start-to-terminal path: 160 nodes, ending at original placement 219. The path traverses 0–128 then 189–219. This is a deterministic development route, not a reconstruction of the original dynamic branch-selection code. A controlled native steering run reached the actual terminal vicinity after 48.22 simulated seconds without respawn. This is a software traversal test and not an original-game time/parity result.

Additional ground references at placement +36 and unlit textured TMD primitive support restore missing terrain: native collision mesh now has 5,104 triangles. Side-scenery placement is still unresolved and is omitted to avoid incorrect giant geometry at the start. Ground contact now follows small downhill surface changes; larger drops become airborne. Contact snapping remains a prototype rule.

One original 8-bit board design from BOARD.DAT was converted to an FBD upload and relocated to the PMD board material's palette/page slots. The asset is board.fbd; original default-board selection is unverified.

fixed-math.js reconstructs executable function 0x80025560 (integer atan2) and its 1,025-entry table at 0x8004cc6c. The table is read from the PS-X EXE's loaded data and expressed as editable JavaScript numbers. Angle units are 4096 per turn. Axis/quadrant cases pass; a 143-by-91 input grid differs from floating atan2 by less than one angle unit. Rider heading now uses this recovered routine. This does not establish original speed, gravity, steering response or jump constants. The minimum signed 32-bit integer input is explicitly unsupported.

Native tests verified a jump, held spin/grab and a scored landing (460 provisional points), keyboard pause, simulated-pad resume and disconnect pause. A fresh browser loads all bundled geometry/animation/material assets with no picker and no HTTP or page errors. The original music decoded with 236.77-second duration and no media error. Physical controller behavior and audible output remain unverified. The rendering is a development camera/clip choice, not an original-frame fidelity claim.

## Default original sound effects

The executable's bank descriptor table at 0x800478d0, entry 59, identifies the AS1 SFX offset table. Its 34 sample boundaries match SOUND/CS/SEAS1.VB's 253,952-byte size. Six samples are converted from original SPU ADPCM to mono PCM WAV. The one-shot playback helper at 0x80015b70 writes pitch 0x5ce; with the SPU rate convention (0x1000 = 44,100 Hz), this is approximately 16,000 Hz. Decoder coefficients and nibble order follow the [SPU format reference](https://psx-spx.consoledev.net/soundprocessingunitspu/). Native playback uses Web Audio; no SPU or PS1 runtime is executed.

Effects default to enabled at 0.65 gain and music defaults to 0.35 volume. AudioContext resume is invoked in the initial Ride click handler, and the original buffers are decoded before triggering the start effect. Explicit mute/volume choices persist separately for effects and music. Native start, jump, contact, trick, crash and finish events have provisional sample assignments; original game event-to-sample mapping, ADSR and reverb are not reproduced yet.

Software checks observed six decoded buffers, a running AudioContext, four original-effect BufferSource starts through the jump/landing/trick test, and the expected Float32 gain value near 0.65. This verifies software audio startup, not physical speaker output. tools/extract-runtime-assets.py rebuilds assets and their SHA-256 provenance manifest from the supplied US raw disc.

Reproduce local binary inventory with `python tools/analyze_disc.py "path/to/disc.bin" --out analysis`. That output remains local and is ignored by Git. Serve this directory with `python -m http.server 8000` to run the native build. No BIOS is needed: no emulator is included.


## Bundled native rider milestone

The public native playtest now bundles only its runtime assets: AS1 course/FBD, the FRM1 rider PMD/FBD, TOD_MAN0 animation container and an MP3 conversion of the disc's first audio track. This follows the user's explicit authorization to publish required extracted assets. Source images, BIOS and PS1 executable binaries are not published. Normal play has no file picker.

PMD independent Gouraud textured packet groups decode to 12 objects and 378 triangles. Group headers 0x12 and 0x13 use two GPU packets per polygon, followed by three/four 8-byte vertices. GPU packet lengths are 40/52 bytes. Texture palettes and image rectangles are uploaded from FBD into a software VRAM layout before atlas extraction.

TOD_MAN0 has a custom TO2 container and word offsets. Its first sequence begins at byte 1820 with a version-2 TOD header, eight frames and a frame-offset table. The first frame is 291 words with 58 packets. Parent and RST packets build the pose hierarchy; visible mesh objects are provisionally mapped to animation object IDs 5 through 16. The browser plays that recovered clip; selecting it for all riding is provisional and does not establish original animation transitions or timing. Transform order and node mapping still need frame comparison.

Countdown, timer, native spin/grab landing scoring and route finish condition are functional development code. They are not claimed to match original rules. Current scoring is a temporary 180 points per half-turn plus 100 for grab; none of those values are recovered original constants.

Executable research is internal: root mode overlays are extracted locally; boot/overlay MIPS disassembly is available under work/. Overlay load-address inference is ongoing. No original handling constants have yet been validated. Fresh browser validation must load the deployed site without any local file selection and verify bundled asset requests.
