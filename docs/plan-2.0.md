# Plan for 2.0

2.x is developed on `main`; 1.x lives on `release/v1` and gets fixes only. The rule for 2.x: **2.x may look
different, and may change the API where that makes it clearly better**; every such change goes in a migration guide. New
features are still a new option, export or subpath where that works just as well.

## Releasing

- **2.x beta**: a GitHub pre-release tagged `v2.0.0-beta.1` from `main`. The publish workflow puts it on npm's `next`
  tag, so `npm install @casmo/tree.js` stays on 1.x.
- **1.x fix**: commit on `release/v1`, release `v1.2.0` with that branch as target. It becomes `latest`.
- **Before 2.0.0 final**: give `publish.yml` on `release/v1` its own dist-tag. Otherwise a 1.x fix released after 2.0.0
  would take `latest` back.
- **Site**: the root shows 2.x and `v1/` shows 1.x. Both are deployed from `main`; after a change on `release/v1`, run
  the Pages workflow by hand.

## Done in the first round

| Goal | What |
| --- | --- |
| Readability | Bough Shading ([ADR 0040](adr/0040-bough-shading-is-painted-into-the-leaf-colours.md)) |
| Performance | GPU Culling, `lod.cull` ([ADR 0041](adr/0041-a-forest-culls-its-trees-on-the-gpu-when-asked.md)) |
| More shrubs | 8 new Species, 10 in total |
| Design from a photo | Walnut, with a Crown Outline ([ADR 0043](adr/0043-a-crown-outline-fits-branch-lengths.md)): a broad dome on a short, thick trunk |
| Better looks by default | Every Style sets its suggested Material Features ([ADR 0042](adr/0042-styles-set-their-suggested-material-features.md)); leaner Low-poly and Stylized |
| three.js | r188 |

## Next, in this order

1. **Species silhouettes from reference images.** Many broadleaf trees share one outline (compare apple, beech and
   plum on the [contact sheet](species/contact-sheet.jpg)). For each Species: one reference photo in summer and one in
   winter, tune a Crown Outline, branch angles and leaf size to it, and compare the outlines side by side. This
   changes the shape of existing Species for a given Seed, so it belongs in a major version.
2. **Realistic leaves.** Smaller leaves per spray, normal and roughness maps on the leaf cards, and alpha-to-coverage for
   soft edges with MSAA.
3. **Fewer triangles and draws.** A cheaper level for shadow maps (Light or Impostor), one material for wood, Fruit and
   Flowers so a Variant draws in two calls instead of four, and culling per view so it can be on by default.
4. **Grass** (`@casmo/tree.js/grass`) and **scattering** (`scatterPlants`), below.
5. **Moss and age** as ready-made Shader Hooks, next to Snow Cover and Wetness.

## Every term, sorted

**Have it**: in the library today. **Build**: fits, planned as an addition. **App**: belongs to the app or to three.js;
our part is to work well with it. **Skip**: does not fit trees, or WebGPU.

### Wind, foliage and distance

| Term | Verdict | Why, and how |
| --- | --- | --- |
| Foliage Wind Animation, Vertex Wind | Have it | Trunk sway, branch sway and leaf flutter on the GPU, plus Wind Bursts. |
| Pivot Painter | Have it | Same idea: each vertex carries its pivots and its place in the branch hierarchy. We generate them, so no painting tool or textures. |
| Tree Impostors | Have it | Hemi-octahedral, lit, and following Season and Wind (`lod`). |
| Dithered LOD Transition | Have it | 8 x 8 ordered dither between neighbouring levels. |
| Foliage Translucency, Leaf Backlighting, Translucency | Have it | One feature under three names: Leaf Translucency. |
| Two-Sided Foliage Shading | Have it | Leaves draw and light both sides; Leaf Translucency adds the light coming through. |
| Alpha-to-Coverage | Build | three supports it. An option on leaf cards, useful only with MSAA. Impostors and cross-fades need care, as they cut pixels too. |
| Grass Instancing | Build | A new subpath that shares Wind, Season and Snow Cover. Not a Habit: a lawn is a field, not a Plant with a Seed. |
| Grass Interaction | Build | After grass. Wind Bursts already bend plants around a point; a trail of walkers would extend that. |
| Procedural Scattering | Build | `scatterPlants(area, rules)` returning the placements `createForest` already takes: spacing, slope, clustering, Species mix. |

### Shadows and baked light

| Term | Verdict | Why, and how |
| --- | --- | --- |
| Shadow Maps, PCF Soft Shadows | App | Plants cast and receive shadows; the filter is a renderer setting. |
| Cascaded Shadow Maps, Cascade Blending | App | three ships `CSMShadowNode`, with a `fade` option for blending. Our part: an example and a test with Forests and `cull`. |
| Virtual Shadow Maps | Skip | Not in three r188, and a renderer feature, not a tree feature. |
| Baked GI, Lightmaps | Skip | A lightmap is wrong as soon as a tree grows, sways or drops its leaves. Structural Occlusion is the part that can be baked. |

### Surface detail

| Term | Verdict | Why, and how |
| --- | --- | --- |
| Normal Maps | Have it (bark) | Realistic bark has them. **Build**: for leaf cards. |
| Roughness Maps | Build | Bark and leaves have one number now. An optional `roughnessMap`, or packed in an unused channel to save a texture. |
| Detail Normal Maps, Detail Textures | Build | Bark up close only, one small shared texture, faded out by distance. |
| Height Maps, Height-Based Blending | Build | As input for moss and snow, so they settle in the cracks of the bark. |
| Parallax Occlusion Mapping | Skip for now | Costly per pixel on parts that cover few pixels. A prototype on trunk bark could change that. |
| Displacement, Micro-Displacement, Tessellation | Skip | WebGPU has no tessellation stage, and it works against fewer triangles. The Root Flare gives the silhouette that matters. |
| Subsurface Scattering | Have it, for leaves | Leaf Translucency is the cheap form that suits thin leaves. |
| Screen-Space Subsurface Scattering | Skip | Made for skin and wax, and needs an extra pass. |

### Mapping and materials

| Term | Verdict | Why, and how |
| --- | --- | --- |
| Tileable Textures | Have it | The bark textures repeat along the branch. |
| Procedural Materials | Have it | All materials are TSL, and Tree Shader Hooks let an app add its own. |
| Vertex Color Blending | Have it | Leaf tint and Bough Shading. |
| Texture Atlases | Have it (Impostors) | **Build**: one bark and leaf atlas, so mixed Forests can share materials. |
| Triplanar Mapping | Build | Where branches fork, and on Root Flares, where the bark texture stretches. three has `triplanarTexture`. Optional: three samples instead of one. |
| Texture Bombing, Stochastic Texturing | Build | One feature under two names: hides the repeat on big trunks (redwood, baobab). Not needed on thin branches. |
| Layered Materials, Material Blending | Build | Only as what Moss, Snow Cover and Wetness share; not a general layer system. |
| Trim Sheets | Skip | For hard-surface modelling. |

### Weather and age

| Term | Verdict | Why, and how |
| --- | --- | --- |
| Snow Accumulation | Have it | Snow Cover, on every Detail Level. |
| Wetness | Have it | Wetness, the same way. |
| Rain Puddles | App | On the ground, which is not ours. |
| Moss, Age Layers | Build | A ready-made hook: moss on the shaded side and low on the trunk. Ground Tint is a first step. |
| Weathering, Grime, Dirt Masks | Build, as part of Moss | On a tree this is moss, lichen and soil splash. One hook with a few colours. |
| Curvature Maps, Wear and Tear, Edge Wear | Skip | For metal and painted props. We know each branch's shape, so nothing has to be baked from curvature. |
| Decals | App | three's `DecalGeometry` does not follow Growth or Wind. A carved heart needs a hook placed in tree space instead. |
