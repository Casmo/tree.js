/**
 * A time limit in milliseconds, three times as long on CI: the runners draw every WebGPU and WebGL2 frame on
 * a few CPU cores (SwiftShader), several times slower than a development machine. Only for limits, never for
 * a fixed wait: a passing test is not slowed down by it.
 */
export const slow = (ms: number): number => (process.env.CI ? ms * 3 : ms);
