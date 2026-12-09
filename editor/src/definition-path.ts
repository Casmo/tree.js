// Addressing one parameter of a Tree Definition by a dotted path: "tree.trunk.length", "tree.branches.1.count",
// "season.leafColor.0.value". Parameter panels bind their controls with these paths.
import { parseDefinition, type PlantDefinition } from '@casmo/tree.js';

/** The value at `path`, or undefined when the path does not exist. */
export function getAt(definition: PlantDefinition, path: string): unknown {
  return path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], definition);
}

/** A new, validated Definition with the value at `path` replaced (throws DefinitionError when invalid). */
export function setAt<D extends PlantDefinition>(definition: D, path: string, value: unknown): D {
  const replace = (node: unknown, [key, ...rest]: string[]): unknown => {
    const child = rest.length === 0 ? value : replace((node as Record<string, unknown>)[key!], rest);
    if (Array.isArray(node)) return node.map((item, i) => (String(i) === key ? child : item));
    return { ...(node as Record<string, unknown>), [key!]: child };
  };
  // A path inside the Definition never changes its Habit.
  return parseDefinition(replace(definition, path.split('.'))) as PlantDefinition as D;
}
