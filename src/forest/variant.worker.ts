// The Variant Worker (ADR 0039): a Forest's Variant trees generated off the main thread for createForestAsync.
// Loaded by `variantGenerator` with `new Worker(new URL('./variant.worker.ts', import.meta.url), { type: 'module' })`;
// all it does is in ./variant-work, which runs the same Generator code as the main thread.
import { handleVariantMessage, type VariantMessage } from './variant-work';

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<VariantMessage>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};
scope.onmessage = (event) => {
  const { reply, transfer } = handleVariantMessage(event.data);
  scope.postMessage(reply, transfer);
};
