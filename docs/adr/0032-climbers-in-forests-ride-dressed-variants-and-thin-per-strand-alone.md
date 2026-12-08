# Climbers in Forests ride Dressed Variants; standalone Climbers thin out per Strand

Decided in [Forest and Detail Levels for Climbers and Shrubs](https://github.com/Casmo/tree.js/issues/198), on top of Forest Detail Levels (ADR 0010) and a Climber riding its host Tree (ADR 0025).

- **Light level of a Dressed Variant: same routing, thinned.** The Climber is not routed again on the Light tree. Strand parts that cling to wood the Light level drops (its deepest branch level) are left out, free-hanging parts stay. Strands get fewer sides, half the leaves made larger to keep the leaf area, and about half the Flowers (a stable pick per Flower, as for Fruit).
- **Impostor: baked in, each plant keeps its own Season.** The Climber is drawn into its Variant's Impostor, Strands with the wood and its leaves and Flowers with the leaves. Every texel stores the Season data of the plant that drew it, so evergreen ivy stays green on a bare winter Impostor and Virginia creeper turns red on its own schedule.
- **No Re-route in a Forest.** A Dressed Variant's only Host is its Variant's tree, routed once in Variant-local space. Placing, moving, adding or removing Forest Plants never re-routes it; there is no Host Watch or Worker in a Forest. Changing the Forest's Definition, Seed or Climber Species rebuilds the Variants and rebakes their Impostors, as today.
- **Growth: each Plant's Growth times a Forest-wide Climber Growth.** The Climber has no Growth per instance: it grows with each Forest Plant's Growth (a sapling carries a little ivy), multiplied by one Climber Growth (0..1) on the Forest, so ivy can creep over a grown Forest.
- **Impostors follow Climber Growth.** Impostors are baked at the current Climber Growth and rebaked lazily (once per Variant, like the first bake) when it has settled. While it animates, dressed far Plants stay at Light rather than becoming Impostors.
- **Shrubs make Forests too.** A Forest takes one Plant Definition of Habit Tree or Shrub, with the same Variants and Detail Levels (the Light rule and Impostors work unchanged on Stems). A Shrub Forest can be dressed with a Climber that rides its Stems. One Forest never mixes Definitions; a hedge under trees is a second Forest.
- **Climbers on other Hosts stand alone and thin per Strand.** A Climber on walls or props, and host-less ground cover, is never shared or instanced. It gets opt-in Detail Levels of its own (`lod` on createPlant, WebGPU only as in ADR 0010): Full and Light (the reductions above on its own routing), chosen per Strand by distance from the camera, so the far end of a long wall thins while the near end stays full. It has no Impostor: it lies flat on its Host and has no single far view.

## Considered Options

- **Route the Climber again on the Light wood**: covers the Light tree fully, but doubles routing per Variant and the ivy jumps between levels. **No Climber at Light**: ivy pops away at mid distance.
- **Impostor with the host's Season**: simpler, but evergreen ivy vanishes from far trees in winter. **No Climber in the Impostor**: far trees look bare.
- **Per-instance Hosts and Re-route in a Forest** (ivy also clinging to nearby walls): breaks instancing and the few-routes, few-draws economy.
- **No Impostor until Climber Growth is 1**: no rebake, but a creeping-ivy Forest draws every far tree at Light. **Impostor always at Climber Growth 1**: far trees show ivy near ones don't have yet.
- **Mixed-Definition Forests**: one Forest of trees and shrubs with shared levels; more machinery for what two Forests already do.
- **Whole-Climber Detail Levels, or none for standalone Climbers**: a long wall would be all Full or all Light, or the app would tune Density by hand.

## Consequences

The Impostor's per-texel Season data must say which Season Profile it belongs to, not assume the Variant's. A change of Climber Growth costs a rebake per Dressed Variant once it settles. Per-Strand Detail Levels need Strands drawn in chunks the level pick can address, which standalone Climbers pay for only with `lod`.
