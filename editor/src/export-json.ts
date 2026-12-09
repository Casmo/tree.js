// JSON export: the Plant Definition (any Habit, Schema Version 4) exactly as the library's
// parseDefinition/fetchDefinition reads it, saved as `<name>.plant.json` (ADR 0034). The editor still opens
// `.tree.json` (older schema versions migrate) and any `.json`.
import type { PlantDefinition } from '@casmo/tree.js';

/** Pretty-printed JSON of a (complete, versioned) Plant Definition. */
export function definitionToJson(definition: PlantDefinition): string {
  return `${JSON.stringify(definition, null, 2)}\n`;
}

/** The Definition's name as a file name stem, e.g. "Low-poly broadleaf" -> "low-poly-broadleaf" ("plant" without a name). */
function fileStem(definition: PlantDefinition): string {
  const slug = definition.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'plant';
}

/** A file name from the Definition's name, e.g. "Low-poly broadleaf" -> "low-poly-broadleaf.plant.json". */
export const definitionFileName = (definition: PlantDefinition): string => `${fileStem(definition)}.plant.json`;

/** The file name of a Baked export of the Definition, e.g. "low-poly-broadleaf.glb". */
export const bakedFileName = (definition: PlantDefinition): string => `${fileStem(definition)}.glb`;
