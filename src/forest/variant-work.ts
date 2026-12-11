// What a Forest Variant's tree is made of, generated before the Forest is (createForestAsync, ADR 0039). Pure
// data and Generator code only (no three.js), so the Variant Worker runs exactly this, as the main thread does.
import type { DefinitionPatch } from '../definition';
import { generateLightPlant, generatePlant, type PlantData, type ShrubSkeleton, type TreeSkeleton } from '../generator';
import { definitionForSeed } from '../season/palette';
import type { ForestDefinition } from './Forest';

/** One Variant's tree to generate. */
export interface VariantJob {
  /** The Forest's (parsed) Definition: the Seed's Leaf Palette is picked here, as the Forest does. */
  definition: ForestDefinition;
  seed: number;
  /** The Light level to make too: the `lod.lightDefinition` patch (null = none), or false without Detail Levels. */
  light: DefinitionPatch | null | false;
}

/** A Variant's tree as the Forest draws it: its Full data and, for a Forest with Detail Levels, its Light data. */
export interface VariantTree {
  data: PlantData<TreeSkeleton | ShrubSkeleton>;
  light?: PlantData<TreeSkeleton | ShrubSkeleton>;
}

/** Generates a Variant's tree: exactly what a Forest's constructor (and its first lod render) generates for it. */
export function generateVariantTree(job: VariantJob): VariantTree {
  const data = generateVariantFull(job);
  return job.light === false ? { data } : { data, light: generateVariantLight(job) };
}

/** A Variant's Full tree (as the Forest's constructor generates it). */
export function generateVariantFull(job: VariantJob): PlantData<TreeSkeleton | ShrubSkeleton> {
  return generatePlant(definitionForSeed(job.definition, job.seed), job.seed) as PlantData<TreeSkeleton | ShrubSkeleton>;
}

/** A Variant's Light tree, for its `light` patch (as the Forest's first lod render generates it). */
export function generateVariantLight(job: VariantJob): PlantData<TreeSkeleton | ShrubSkeleton> {
  return generateLightPlant(definitionForSeed(job.definition, job.seed), job.seed, job.light || undefined);
}

/** A job for the Variant Worker. */
export interface VariantMessage {
  id: number;
  job: VariantJob;
}

/** The Variant Worker's answer: the tree, or the error generating it threw. */
export type VariantReply = { id: number; tree: VariantTree } | { id: number; error: string };

/** Runs one message: the reply and the buffers to transfer with it. */
export function handleVariantMessage({ id, job }: VariantMessage): { reply: VariantReply; transfer: ArrayBuffer[] } {
  try {
    const tree = generateVariantTree(job);
    return { reply: { id, tree }, transfer: transferables(tree) };
  } catch (error) {
    return { reply: { id, error: error instanceof Error ? error.message : String(error) }, transfer: [] };
  }
}

/** Every ArrayBuffer under `value` (typed arrays' buffers), each once, so a reply moves rather than copies them. */
export function transferables(value: unknown): ArrayBuffer[] {
  const found = new Set<ArrayBuffer>();
  const seen = new Set<object>();
  const visit = (v: unknown): void => {
    if (typeof v !== 'object' || v === null || seen.has(v)) return;
    seen.add(v);
    if (ArrayBuffer.isView(v)) {
      if (v.buffer instanceof ArrayBuffer) found.add(v.buffer);
      return;
    }
    for (const child of Object.values(v)) visit(child);
  };
  visit(value);
  return [...found];
}
