import type { DefinitionPatch, TreeDefinition } from '../definition';
import type { StyledDefinition, StyleSource } from './apply';

/**
 * A Style: a visual look shipped with the library. It turns any Species into a Tree Definition
 * (`apply`, ADR 0005), and has one ready-made generic Tree Definition per Form.
 * Each built-in Style is its own subpath (`@casmo/tree.js/styles/<name>`), loaded with a dynamic
 * `import()`, whose default export is the Style and whose named exports are its Definitions.
 */
export interface PlantStyle {
  name: string;
  broadleaf: TreeDefinition;
  conifer: TreeDefinition;
  /**
   * Draws a Species in this Style: returns a complete, validated Plant Definition of the Species' Habit with this Style's
   * shading, polygon detail, leaf shape / count / size / texture (from the Leaf Type and density)
   * and bark (from the Bark Type and colour). Given a Tree Definition instead, it re-applies only
   * the look and keeps every shape field (its Habit Block: trunk, branches, Crown Shape, Sculpts; and Season, Wind).
   * Painterly also scales the tree uniformly to 2-4 m and records it in `styleScale` (ADR 0013), unless
   * the source is already Painterly-sized (has a `styleScale`, or is a Painterly Definition): it never
   * shrinks a tree twice. The other Styles keep real sizes.
   * A Fantasy Style (Whimsical or Enchanted) also writes its own Twist recipe onto the trunk and every branch level
   * (milder for conifers), its bark colour, Season leaf colours and Leaf Palettes, keeping the source's
   * Season timing (ADR 0017). The other Styles keep what a Fantasy Style wrote.
   * Stylized Painterly writes Enchanted's Twist recipe only, keeping the source's colours (ADR 0018).
   * A Climber Species gets this Style's shading, bark, leaf shape and Strand sides (`climber.sides`); its leaves
   * keep their real size and are counted per metre of Strand (`climber.leafSpacing`). Fantasy colours apply,
   * Twist and Painterly's size do not (yet).
   * `overrides` are merged on top like `extendDefinition`. Pure.
   *
   * ```ts
   * createTree(lowPoly.apply(oak, { tree: { trunk: { length: 8 } } }), { seed: 42 });
   * ```
   */
  apply<S extends StyleSource>(source: S, overrides?: DefinitionPatch): StyledDefinition<S>;
}
