# Bough Shading is painted into the leaf colours

Outside Painterly, a crown read as one heap of leaves: every leaf had the same colour but for a small random tint, and lighting alone did not separate one limb from the next. Painterly reads best because it paints each Leaf Mass dark inside and light on its tips (ADR 0014). Bough Shading brings that idea to the other Styles as a fourth Material Feature (ADR 0008): `materials.leaf.boughShading`, 0..1, absent = off.

A Bough is everything on one first-level branch of a Tree, or on one Stem of a Shrub. The Generator fits a box to each Bough's leaves and multiplies the leaf vertex colours by a gradient from cool shade (underneath, inside, low in the crown) to warm light (on top, outside), with a small brightness of its own per Bough. It is done in the vertex colours, not in the shader, because every consumer already reads those: the Full and Light levels, the Impostor bake, the WebGL2 fallback and Baked Plants. It costs no attribute, no shader math and no pass.

## Considered Options

- **A shader term with its own attribute**: tunable live, but it needs a vertex attribute (WebGPU allows 16 inputs, and leaves with Material Features are close to that, #168), another Impostor channel and a glTF equivalent.
- **Shading the whole crown by the Crown Volume**: one gradient over the crown gives volume, which Crown Normals already do, but doesn't separate the limbs.
- **On by default in the built-in Styles**: left open for the owner. It would reverse ADR 0008 and change every 1.x app's look on upgrade.

## Consequences

It cannot be tuned live: a new value needs a new Plant or Forest, and the Tree Editor regenerates. It is measured on the fully grown Plant, so a sapling shows the shading its leaves will have later. Climbers ignore it (they have no Boughs), and so do painted Leaf Masses. The vertex colours go up to about 2.6. An Impostor atlas holds 8 bits per channel up to 1, so with Bough Shading the bake divides the leaf colours by their range and the card multiplies it back.
