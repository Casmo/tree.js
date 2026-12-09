# Twiners measure the Host for Supports and flop without one

Decided with the throwaway prototype [Prototype: twining, how wisteria and clematis wrap thin supports](https://github.com/Casmo/tree.js/issues/204) (branch `prototype/twining`, built on `prototype/ivy-growth`). It put three ways of telling a thin support from a wall side by side on a trellis, a pergola with wires, a bare wall with a movable pole, the editor's Tree and wires between Attachment Points.

Chinese Wisteria and Clematis montana are **Twiners**: they climb by winding round thin **Supports**, not by clinging to a surface like ivy (ADR 0029).

- **Supports are measured, never declared.** Where a Strand touches the Host, the Twiner measures it: one ray across gives the thickness and rays along it give the axis. Anything thinner than the Species' **Max Support** (about 20 cm for wisteria, 3 cm for clematis) is a Support. That covers slats, wires, posts, poles, pipes and Tree branches alike, with nothing for the app to tag. A free Strand tip searches within Reach for the nearest Support above it, a stand-in for circumnutation. The cost is a few extra ray casts per node, within ADR 0030's budget.
- **Twining Type** per Species. A *stem* Twiner (wisteria) winds its shoot round the Support as a helix, by its **Twining Hand** (anticlockwise for *W. sinensis*) and **Pitch**. A *leaf-stalk* Twiner (clematis) runs its stem along the Support and hooks it with curled leaf stalks drawn round it.
- **No Support in Reach: it flops.** A shoot holds itself up for a short free length, then bends over, falls and sprawls on the ground, still searching. It does not cling to a wall and is not tied in: a Twiner needs a Support, so a scene has to give it one. Moving a Support into Reach triggers a normal Re-route (ADR 0030), and the plant climbs.
- **Rooting Point** as for every Climber: the Plant's position, settled on the nearest Host surface (spec #206; added in the review of #206). Leaders stand up for their first 10 cm before they take hold of a Support, so a Rooting Point under a slat does not make every Leader grip it at once.
- **Leaders, Side Strands, Hang and Curtains** apply as for other Climbers (ADR 0029). Leaders twine. On a level Support (a wire or beam) a Leader follows it for a while and then lets go to look for something higher. Past the top of a Support, shoots flop over as Curtains. Side Strands hang free as Curtains by Hang (wisteria's racemes hang from them); the rest search within Reach and twine a Support of their own.
- **Trellis Demo Host** (ADR 0034): a wall-mounted trellis of 2 cm × 1 cm slats on 30 cm centres, 5 cm off the wall, plus 3 mm wires, so both wisteria and clematis twine it. The Wall Demo Host stays as it is and shows the flop.

## Considered Options

- **Supports declared by the app** (`userData.support`, wires between Attachment Points), wrapped at any thickness: predictable and slightly cheaper, but every Host needs tagging and thin things nobody tagged (a downpipe, a Tree's branches) are ignored.
- **Probe plus an app override** to mark or exclude a Support: more control, but a second way to say the same thing; not needed now.
- **Twining only as a look**: routed like ivy with a spiral drawn round thin parts. The cheapest, but Twiners then climb bare walls, which they cannot.
- **Tied in when there's no Support** (held flat like ivy, as if a gardener tied it), by default or as a runtime option: forgiving for game scenes, but no longer a Twiner there.
- **Side Strands always hang**: simpler, but clematis then cannot fill a trellis.
- **4 cm × 2 cm slats** (the prototype's): too thick for clematis without an extra wire panel.
