// SPDX-License-Identifier: AGPL-3.0-or-later
import * as ort from "./runtime/ort.wasm.min.mjs";
import { createAssessor, quality } from "./engine/index.js";

import { loadModelAssets } from "./model-assets.js";
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("./runtime/", import.meta.url).href;
let preparation;
// A previously opened page can still have the pre-preload client in its HTTP cache.
let legacyClient = false;
let status = {phase: "idle", percent: 0};

function report(phase, percent) {
  if (phase === status.phase && percent === status.percent) return;
  status = {phase, percent};
  self.postMessage(legacyClient ? {progress: percent} : {type: "status", status});
}

function prepare() {
  if (preparation) return preparation;
  const controller = new AbortController();
  report("loading", 0);
  preparation = loadModelAssets(percent => {
    if (!controller.signal.aborted) report("loading", Math.max(status.percent, Math.min(percent, 99)));
  }, controller.signal).then(async assets => {
    report("initializing", 100);
    const assessor = await createAssessor({ort, ...assets});
    report("ready", 100);
    return assessor;
  }).catch(error => {
    controller.abort();
    preparation = null;
    report("error", 0);
    throw error;
  });
  return preparation;
}

const finish = result => self.postMessage(legacyClient ? result : {type: "result", result});

self.onmessage = async ({data}) => {
  if (data.type === "preload") {
    await prepare().catch(error => console.error("OpenPronounce preload", error));
    return;
  }
  legacyClient = !data.type && Boolean(data.samples);
  if (!legacyClient && data.type !== "assess") return;
  const {samples, sentence} = data;
  try {
    const issues = quality(samples).issues;
    if (issues.length) {
      finish({message: "请重录：" + issues.map(issue => ({
        silent: "没有听到声音", too_quiet: "声音太轻", noisy: "背景声较大",
        clipped: "声音过响", too_short: "录音太短"
      })[issue] || "声音不清晰").join("、")});
      return;
    }
    const assessor = await prepare();
    const result = await assessor.assess(samples, sentence);
    const words = result.differences.words || [];
    finish({
      score: result.reliable && Number.isFinite(result.score) ? result.score : null,
      words: words.map(w => ({text: w.word, flagged: Boolean(w.mispronounced || w.missing)})),
      message: result.reliable ? "" : "这次录音与参考文本未能可靠对齐，可回听后再试。"
    });
  } catch (error) {
    console.error("OpenPronounce", error);
    finish({retry: true, message: "评分暂不可用，请检查网络或更新浏览器后重试。"});
  }
};
