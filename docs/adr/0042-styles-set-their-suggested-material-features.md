# Styles set their suggested Material Features

tree.js is mostly used in games, where a plant is seen from some distance and the shape of its crown matters more than its single leaves. That is what the Material Features draw, but with ADR 0008 every new user first saw the flattest look. From 2.0 on every built-in Style sets the values of `SUGGESTED_MATERIAL_FEATURES` on the Species it draws and on its own `broadleaf` and `conifer`. `withMaterialFeatures(definition, {})` turns them all off.

In a Plant Definition a feature that is absent is still off, so saved Definitions keep their look and Species data stays free of materials. A Definition that is re-styled gets the new Style's suggestion only while its features are exactly the suggestion of the Style it was drawn in; anything else was set, or switched off, on purpose and is kept.

Measured on an RTX 2080 at 1920 x 1080: 0.4 to 1.9 ms per frame more for 5,000 trees with Detail Levels, or 100 in full detail, with the same draw calls and triangles.

## Considered Options

- **Leaving them off** (ADR 0008): keeps 1.x looks on upgrade, but that is what a major version is for.
- **Presets per game camera**: more to learn for small differences.
- **An option on `apply`** (`{ features: false }`): a second way to say what `withMaterialFeatures` already says.

## Consequences

Trees look different after upgrading to 2.0. Painterly's Impostors bake one more render target per Variant by default, and Baked Plants carry the features' glTF channels unless they are turned off.

Crown Normals bend the normal a leaf is lit with. Now that they are on by default, whatever follows the shape of a leaf or puff itself reads the normal without them: Snow Cover, Wetness, the whimsical rim light, and your own Shader Hooks through `surfaceNormal`.
