// The Re-route Worker (ADR 0030): a Climber's Re-routes off the main thread. Loaded by `workerRunner` with
// `new Worker(new URL('./reroute.worker.ts', import.meta.url), { type: 'module' })`; all it does is in
// ./reroute-work, which runs the same Generator code as the main thread.
import { RerouteWorkspace, type RerouteMessage } from './reroute-work';

const workspace = new RerouteWorkspace();
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<RerouteMessage>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};
scope.onmessage = (event) => {
  const { reply, transfer } = workspace.handle(event.data);
  scope.postMessage(reply, transfer);
};
