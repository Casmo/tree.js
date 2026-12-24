# Twigs of one Section droop as a slant

`gravity` turns a branch over its whole length, a little more with every Section. Low-poly, Stylized and Painterly draw the deeper branch levels in one Section, which took all of it at once: the birch's hanging twigs (gravity -1), curtains in Realistic, folded down like umbrella spokes, with bare ends and a bare leader above the crown.

These Styles now give a drooping level (`gravity` below 0) that they draw in one Section half its gravity. A curved branch turns evenly, so from end to end it heads halfway between its start and its tip: the straight twig ends about where the curved one does. It belongs with the other thing these Styles leave out because it needs Sections, the Species' own Twist.

The factor is part of the Style's look, like the leaf count: `apply` writes the halved gravity into the Definition, and undoes it when that Definition is drawn in another Style, so switching Styles keeps the Species' droop.

## Considered Options

- **Two or three Sections for drooping twigs**: a real curve, but more triangles on the most numerous branches, where birch is already near its budget.
- **A smaller `gravity` in the Species**: Realistic loses its hanging twigs.
- **In the generator, for every branch of one Section**: also changes saved Definitions, whose looks must stay (ADR 0042).
- **A gravity per Style in the Species**: one more thing to tune and keep in step for every Species.

## Consequences

Upward gravity is left alone: twigs that reach up don't fold, and no Species needs it. A Definition saved from one of these Styles before this change keeps its look, but drawn in another Style its one-Section twigs droop up to twice as far as before (never past -1).
