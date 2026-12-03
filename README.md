# Cool Boarders 2 browser research

Native JavaScript/WebGL reconstruction in progress for the US PS1 release (SCUS-94358). No emulator runtime is used.

The current native development slice loads original AS1 course mesh data from a locally selected disc, assembles route segments using recovered placement records and provides steering, gravity, terrain contact, jumping, pause and reset. **Movement parameters and camera are new prototype code, not recovered original behavior.** Placement indexing is provisional. Original snow textures are decoded; texture fidelity, riders, tricks, race logic, audio and faithful physics remain unfinished. This is not a completed or faithful playable port.

Use D-pad or left stick to steer, A to jump, Start to pause and Back to reset. Keyboard: arrows/A/D, Space, Enter and R. Controller software support is implemented; physical hardware has not been verified.

No disc images, BIOS, extracted executable, music or original assets are distributed here. The browser reads a user-selected local image. First-person course view is a temporary development camera.

See [research notes](RESEARCH.md) for verified findings, limitations and the implementation milestones.
