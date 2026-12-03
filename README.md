# Cool Boarders 2 native browser development

Editable JavaScript/WebGL reconstruction of the US PS1 release. No emulator is used. The hosted build loads bundled original AS1 terrain, textures, rider model/animation and music automatically; no disc picker or BIOS is required.

Current playtest: original terrain/rider rendering, native steering, jumping, spin/grab inputs, provisional landing scores, countdown, timer, finish condition, pause/reset and music toggle. The handling, camera, animation selection, scoring and race rules remain prototype implementations, not recovered original behavior. Complete-game fidelity, other courses, opponents, full animation/trick mapping and effects remain unfinished.

Pad: stick/D-pad steer, A jump, X grab, LB/RB spin, Start pause, Back reset. Keyboard: arrows/A/D, Space, X, Q/E, Enter, R. Software checks cover keyboard and simulated pad inputs; physical hardware is unverified.

Original sound effects are enabled at 65% by default, with separate music/effects mute and volume controls. The first Ride/Start interaction unlocks browser audio. An explicit saved mute is respected. The six effect samples are decoded from the original AS1 bank; their action assignments are provisional. No synthesized substitute effects are included.

Rebuild bundled assets with `python tools/extract-runtime-assets.py path/to/disc.bin` (ffmpeg is required for music). Source disc images and executable binaries remain outside this repository.

Run `python -m http.server 8000` in this folder, then open http://localhost:8000. No build step is required. See RESEARCH.md for the binary evidence and remaining work.

Donate with crypto — Solana (SOL): `G7UcLGoFL8fMuJk1D2eHBCtX8sLYedLZygg4kmK9Kwuw`
