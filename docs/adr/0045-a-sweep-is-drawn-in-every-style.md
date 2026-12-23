# A Sweep is a separate setting that every Style draws

A bonsai's trunk makes one long curve out to a side and comes about halfway back, and its limbs wind. The existing settings can't give that in every Style. Bend is random jitter. A leaning Stem with Trunk gravity comes back to vertical at most. A Snake Twist comes close, but Low-poly, Stylized and Painterly draw a Species without its own Twist, because the gentle Twist of nearly every Species would cost more Sections than their triangle budgets allow.

`sweep` (0..1) and `sweeps` (1..4) on the trunk and on a branch level describe those curves. The direction swings out and back as a sine, up to 70° off the course, `sweeps` times to about alternating sides, and then half a curve more, which brings it about halfway back. It is applied to the course before Twist, so Bend, Gravity and Twist work on top of it as before. Every Style draws it, because it is a Species' shape and not a detail: a Fantasy Style, which writes its own Twist, keeps the Sweep under it.

A swept Stem has at least 8 Sections and a swept branch 5, with 4 more per further Sweep, also at the Light Detail Level. The Seed picks the sides from the part's own `fork('sweep')`, so no other draw moves (ADR 0003) and a Tree without the field is what it was, bit for bit.

The Root Flare puts extra rings near the ground, and on a strongly curved Stem a ring close to a joint tilts differently and cuts through its neighbour. On a swept Stem, extra rings within 5% of its length of a joint are left out.

## Considered Options

- **Drawing a Species' Twist in every Style**: changes nearly every Species in three Styles and costs triangles on all of them.
- **A third Twist Style**: a Fantasy Style writes its own Twist Style, so the shape would be lost there, and a part could not have both.
- **Leaving flare rings near a joint out on every Stem**: also helps strongly bent trunks, but changes the geometry of existing trees.

## Consequences

Only Species that set it pay for the extra Sections. The branch levels of a Shrub can Sweep; its Stems can't (they have Fan and Arch), and neither can a Climber. A curve seen from its own plane still looks straight; the sides vary by up to 30° so that it is never completely flat. A very thick, short Stem with a strong Twist on top of a full Sweep can still fold at a joint, as a strong Twist alone does.
