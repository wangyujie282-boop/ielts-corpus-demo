// SPDX-License-Identifier: AGPL-3.0-or-later
import { decodeToMono16k } from "./engine/index.js";

let worker;
let queue = Promise.resolve();

export async function assess(blob, sentence, current, progress) {
  const samples = await decodeToMono16k(await blob.arrayBuffer());
  const run = () => new Promise((resolve, reject) => {
    if (!current()) return resolve(null);
    worker ??= new Worker(new URL("./worker.js", import.meta.url), {type: "module"});
    worker.onerror = event => {
      worker.terminate();
      worker = null;
      reject(new Error(event.message));
    };
    worker.onmessage = ({data}) => {
      if ("progress" in data) progress(data.progress);
      else resolve(data);
    };
    worker.postMessage({samples, sentence}, [samples.buffer]);
  });
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}
