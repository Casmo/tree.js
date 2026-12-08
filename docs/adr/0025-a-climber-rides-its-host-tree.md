# A Climber rides its host Tree on the GPU

When a Climber's Host is a tree.js Tree, the Tree sways in the Wind, grows with Growth and changes with Season, all in the shader with no CPU copy of the moving geometry. If we treated the Tree as a plain mesh, the ivy would drift off swaying branches and float in the air around a sapling. If we followed the Tree on the CPU, we would pay for every Growth change and every frame, which breaks the rule that hosts never cost a recompute per tick.

So a Tree is a **special Host** that the Climber **rides**. The Climber is routed **once**, on the **fully grown** Tree's wood: bark and branches, never leaves or Fruit (ADR 0024). Twist is already in that geometry. Every clinging vertex of the Climber copies the host Tree's per-vertex Wind and Growth attributes at the place it clings (`aWind`, `aOrigin`, `aGrowth`, the host position used as the Wind's spatial phase), and the Climber's material uses the host Tree's Wind Response and phase.

- **Wind**: the ivy sways exactly with the branch it sits on. Only parts that hang free add a looser sway of their own, scaled by how firmly they cling. There is no per-frame CPU work.
- **Growth**: the ivy shrinks and thickens with its branch, as Leaves ride their twig (ADR 0020). A strand is only revealed where its wood has already grown. The Climber keeps its own Growth (how far its strands have grown), capped by the host's. Changing the host's Growth never re-routes the Climber.
- **Season**: a Climber on a Tree follows that Tree's Season by default, and the app may override it. How the Climber looks across Season comes from its own Season Profile (evergreen ivy stays green, Virginia creeper turns red). A leafless winter Tree changes nothing about where the ivy sits.
- **Forest**: a Climber can be part of a **Variant**. The app asks a Forest to dress a share of its trees with a Climber Species, and each dressed Variant's Climber is routed once on that Variant and instanced with it, riding it as above. How Light and Impostor Detail Levels draw it is decided separately.

What happens when the Tree is regrown with another Seed or Definition, or moved, is left to live re-routing.

## Considered Options

- **The Tree as just another mesh, with the Climber's own Wind**: cheap and uniform, but at strong Wind the ivy visibly drifts off its branches, and it cannot follow Growth at all.
- **Follow the swaying Tree on the CPU every frame**: exact, but costs CPU every tick for every ivy-covered Tree.
- **Re-route on every host Growth change** (CPU copy with `growPositions` plus a BVH refit, time-sliced): exact, but makes animated Growth expensive and tangles it with live re-routing. Riding the full-grown route is free and matches how Leaves already ride twigs.
- **Ignore host Growth**: simplest, but forbids growing a Tree that carries ivy.
- **Climbers only on standalone Trees, or one Climber per Forest tree**: the first leaves Forests bare, and the second costs one route and one draw per tree. Dressing Variants keeps the Forest's few-routes, few-draws economy.
- **Independent Season for every Plant**: explicit, but the app would have to keep each Climber's Season in step with its Tree by hand.
