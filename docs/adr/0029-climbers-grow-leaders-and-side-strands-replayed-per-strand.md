# Climbers grow Leaders and Side Strands, replayed per Strand

Decided with the throwaway prototype [Prototype: ivy growing over a host in the Tree Editor](https://github.com/Casmo/tree.js/issues/194) (branch `prototype/ivy-growth`), which put three routing models side by side on a wall, a planter, a Tree and Attachment Points only.

A Climber's skeleton is a few **Leaders** that grow from the Rooting Point and head up the Host and for Attachment Points, with **Side Strands** branching off them at regular spacing. Every Strand is grown by a clean-room Luft-style step (momentum, random with a light bias, adhesion, gravity growing with free length, attraction by Attachment Points) and has its own random stream from (Seed, Strand), so its shape depends only on its own history and the Host near it. The Species sets:

- **Density**: how full the Side Strands fill in, from a few readable stems to a dense mat.
- **Hang** 0..1: how readily Strands leave the Host at edges and overhangs and hang as **Curtains**. Ivy is moderate, Virginia creeper and roses hang more. Clinging parts ride the Host; Curtains sway in the Wind by how far they are from their last cling. Climber Mode trail pushes Strands down and over edges.
- **Leader Lag**: Growth 0..1 grows the Leaders first and the Side Strands later, by this lag. Leaves unfold just behind each tip, small and young-green near it.
- Leaf spacing and size. Leaves on clinging Strands lie flat on the Host facing out; on Curtains they are free, turned to the light and drooping a little.

When a Host changes, the Climber is **replayed per Strand**: every Strand keeps its nodes up to the first one whose query volume touches the changed region and regrows from there (its stored random state makes the replay identical to a fresh route), and Side Strands spawned past that node are regrown with it. The work runs only on host-change events, is time-sliced at about 1–2 ms per frame, and the old routing stays on show until the new one is ready. While a Host is being dragged the replay runs throttled, with a final one on release. In the prototype a replay cost about 2 ms when the change was away from the plant and up to about 50 ms (in one go) when it touched the Rooting Point.

## Considered Options

- **Dense mat only (plain Luft)**: cheap per-Strand replay, but every Climber reads as a uniform layer and there are no Curtains; kept as the high-Density end of the chosen model.
- **Space colonisation over targets scattered on the Host**: the most even coverage of a wall, but all Strands compete for the same targets, so any Host change means regrowing the whole plant (70–150 ms in the prototype) and Strands never hang.
- **Growth as one front from the Rooting Point, or every Strand over the whole 0..1**: both work, but neither shows the plant exploring before it thickens.
- **Always hug the Host / Curtains everywhere**: tidy but lifeless, or wild by default; Hang per Species covers both ends.
- **Flat leaves everywhere**: cheaper, but hanging ivy then looks pasted on.
- **Synchronous replay in one frame, or re-route only on an explicit app call**: simpler, but a visible hitch, or the app has to know when its Hosts changed.
