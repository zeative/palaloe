import { log } from "$pkg/logger";

type Step = { name: string; stop: () => unknown };

const steps: Step[] = [];

/** Runs `stop` when the process ends, after everything registered later. */
export function onShutdown(name: string, stop: Step["stop"]) {
  steps.push({ name, stop });
}

/** Last registered first, so what depends on something stops before it. */
export async function shutdown() {
  for (const { name, stop } of steps.splice(0).reverse()) {
    try {
      await stop();
    } catch (error) {
      log.error("Could not stop cleanly", { step: name, error });
    }
  }
}
