import type { DefinitionPatch, TreeDefinition } from '../definition';
import type { StyleApplyOptions, StyledDefinition, StyleSource } from './apply';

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
   * Every Style draws at real size (ADR 0028). `options.targetHeight` opts in to another size, in any Style:
   * a height range such as `[2, 4]` (the catalogue's real heights map into it linearly, keeping their order,
   * for top-down and tycoon games) or `{ scale }`. The Plant is scaled uniformly and the scaled lengths are
   * written into the Definition (applying a Target Height again scales again).
   * A Fantasy Style (Whimsical or Enchanted) also writes its own Twist recipe onto the trunk and every branch level
   * (milder for conifers), its bark colour, Season leaf colours and Leaf Palettes, keeping the source's
   * Season timing (ADR 0017). The other Styles keep what a Fantasy Style wrote.
   * Stylized Painterly writes Enchanted's Twist recipe only, keeping the source's colours (ADR 0018).
   * Every Style draws every Habit (ADR 0028). A Shrub's Stems take the first branch level's detail. A Climber gets
   * the Style's Strand detail (`climber.sides`, `climber.sections` per metre) and its leaf look, counted per metre of
   * Strand (its own size and `climber.leafSpacing` per Style); a Fantasy Style's or Stylized Painterly's Twist goes
   * on its Strands, where cling wins (only free parts twist fully). Fantasy colours and Inner Glow apply to every Habit.
   * Each Style draws each Flower Type (`flowers.coarse`) and Fruit Type (`fruit.sides`) its own way.
   * `overrides` are merged on top like `extendDefinition`, after the Target Height. Pure.
   *
   * ```ts
   * createTree(lowPoly.apply(oak, { tree: { trunk: { length: 8 } } }), { seed: 42 });
   * createTree(painterly.apply(oak, undefined, { targetHeight: [2, 4] }), { seed: 42 }); // a 2-4 m oak
   * ```
   */
  apply<S extends StyleSource>(source: S, overrides?: DefinitionPatch, options?: StyleApplyOptions): StyledDefinition<S>;
}
