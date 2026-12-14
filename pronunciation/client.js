// SPDX-License-Identifier: AGPL-3.0-or-later
import { decodeToMono16k } from "./engine/index.js";

let worker;
let pending;
let queue = Promise.resolve();
let status = {phase: "idle", percent: 0};
const listeners = new Set();

function update(next) {
  status = next;
  for (const listener of listeners) listener(status);
}

export function onModelStatus(listener) {
  listeners.add(listener);
  listener(status);
  return () => listeners.delete(listener);
}

function scoringWorker() {
  if (worker) return worker;
  const instance = new Worker(new URL("./worker.js?v=4", import.meta.url), {type: "module"});
  worker = instance;
  instance.onmessage = ({data}) => {
    if (instance !== worker) return;
    if (data.type === "status") return update(data.status);
    if (data.type === "result" && pending) {
      const request = pending;
      pending = null;
      request.resolve(data.result);
    }
  };
  instance.onerror = event => {
    if (instance !== worker) return;
    instance.terminate();
    worker = null;
    update({phase: "error", percent: 0});
    pending?.reject(new Error(event.message));
    pending = null;
  };
  return instance;
}

export function preload() {
  if (status.phase !== "idle" && status.phase !== "error") return;
  try {
    update({phase: "loading", percent: 0});
    scoringWorker().postMessage({type: "preload"});
  } catch {
    update({phase: "error", percent: 0});
  }
}

export async function assess(blob, sentence, current, progress, kind) {
  const samples = await decodeToMono16k(await blob.arrayBuffer());
  const run = async () => {
    if (!current()) return null;
    const stop = onModelStatus(state => progress?.(state.percent, state));
    try {
      const instance = scoringWorker();
      return await new Promise((resolve, reject) => {
        pending = {resolve, reject};
        instance.postMessage({type: "assess", samples, sentence, kind}, [samples.buffer]);
      });
    } finally {
      pending = null;
      stop();
    }
  };
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}
