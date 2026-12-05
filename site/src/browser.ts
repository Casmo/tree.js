// What this browser can do and what the visitor prefers, for the Tree Site's 3D views (the Species
// Page Viewer and the home Showcase). No three.js import: the home page checks before it loads any.

/** The GPU backend WebGPURenderer ended up on. */
export type GpuBackend = 'webgpu' | 'webgl2';

/** Whether this browser can draw 3D at all: WebGPU, or WebGL2 for WebGPURenderer's fallback. */
export function supports3D(): boolean {
  if ('gpu' in navigator && navigator.gpu) return true;
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}

/** The backend an initialised WebGPURenderer draws with: 'webgpu', or 'webgl2' for its fallback. */
export function gpuBackend(renderer: { backend: unknown }): GpuBackend {
  return (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
}

/** Whether the visitor asked for less motion (prefers-reduced-motion: reduce). */
export function prefersReducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}
