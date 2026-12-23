# A Forest culls its trees on the GPU, when asked

A Forest with Detail Levels sent every tree to the GPU's draw lists, also those behind the camera: its meshes span the whole Forest, so three's own per-mesh culling cannot help. The compute pass that picks the levels (ADR 0010) can also test each tree's bounding sphere (the fully grown Variant plus its Wind sway, turned and scaled as placed) against the view of the camera that picks the levels. `lod.cull` switches that on.

It is off by default because the lists are shared by every render of a frame. A tree outside the view can still cast a shadow into it, and a mirror or second camera may look at trees the main camera does not see. `cull: { margin }` keeps trees up to that far outside the view, for shadows.

Measured on an RTX 2080 with realistic oaks, `lod: true`, 1920 x 1080, no shadows, 60 frames a run: 1,000 trees 2.68 M to 1.41 M triangles (7.0 to 6.9 ms), 10,000 trees 4.46 M to 1.13 M (9.3 to 7.9 ms), 50,000 trees 4.90 M to 1.36 M (12.7 to 12.0 ms). The triangles drop far more than the frame time on this GPU, which is not limited by geometry in this scene. Slower GPUs may gain more; that has not been measured.

## Considered Options

- **On by default**: rejected for 2.0. Shadows of trees just outside the view would disappear in existing apps.
- **Separate lists per camera and shadow pass**: correct for every render, but needs a compute pass and a set of buffers per view. Possible later, and `cull` could then become the default.
- **Splitting a Forest into tiles with their own meshes**: lets three cull them, but multiplies the draw calls.

## Consequences

While culling, turning the camera re-runs the level selection (before, only moving it did). Without `cull` nothing changes. `forest.lod.cull` is null when off.
