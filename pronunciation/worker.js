// SPDX-License-Identifier: AGPL-3.0-or-later
import * as ort from "./runtime/ort.wasm.min.mjs";
import { createAssessor, quality } from "./engine/index.js";

const base = new URL("./models/", import.meta.url);
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("./runtime/", import.meta.url).href;
let assessor;

async function load() {
  const bytes = new Uint8Array(122963394);
  let offset = 0;
  for (const part of ["a", "b", "c", "d"]) {
    const response = await fetch(new URL("student-int8-" + part, base));
    if (!response.ok) throw new Error("Model download failed");
    const chunk = new Uint8Array(await response.arrayBuffer());
    bytes.set(chunk, offset);
    offset += chunk.length;
    self.postMessage({ progress: Math.round(offset / bytes.length * 100) });
  }
  if (offset !== bytes.length) throw new Error("Incomplete model");
  return createAssessor({ort, modelBytes: bytes, dataUrl: base.href});
}

self.onmessage = async ({data: {samples, sentence}}) => {
  try {
    const issues = quality(samples).issues;
    if (issues.length) {
      self.postMessage({message: "请重录：" + issues.map(issue => ({
        silent: "没有听到声音", too_quiet: "声音太轻", noisy: "背景声较大",
        clipped: "声音过响", too_short: "录音太短"
      })[issue] || "声音不清晰").join("、")});
      return;
    }
    if (!assessor) assessor = await load();
    self.postMessage({progress: 100});
    const result = await assessor.assess(samples, sentence);
    const words = result.differences.words || [];
    self.postMessage({
      score: result.reliable && Number.isFinite(result.score) ? result.score : null,
      words: words.map(w => ({text: w.word, flagged: Boolean(w.mispronounced || w.missing)})),
      message: result.reliable ? "" : "这次录音与参考文本未能可靠对齐，可回听后再试。"
    });
  } catch (error) {
    console.error("OpenPronounce", error);
    self.postMessage({retry: true, message: "评分暂不可用，请检查网络或更新浏览器后重试。"});
  }
};
