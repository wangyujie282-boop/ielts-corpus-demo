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
    // Keep the printed British spellings in feedback, even when CMUdict only lists the US form.
    const aliases = {colourful:"colorful", enrol:"enroll", enrolment:"enrollment", flavour:"flavor",
      organise:"organize", organised:"organized", organiser:"organizer"};
    const dict = assessor.g2p.lexicon;
    for (const [uk, us] of Object.entries(aliases)) {
      if (!dict.has(uk) && dict.has(us)) dict.set(uk, dict.get(us));
    }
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
    if (!result.reliable || !Number.isFinite(result.score)) {
      const kind = data.kind || (/[.!?]$/.test(sentence) ? "sentence" : /\s/.test(sentence.trim()) ? "phrase" : "word");
      const target = kind === "word" ? "这个单词" : kind === "phrase" ? "这个短语" : "这句话";
      finish({score: null, words: words.map(w => ({text: w.word, flagged: Boolean(w.mispronounced || w.missing)})),
        message: "没听清" + target + "，请对照练习内容再读一遍。"});
      return;
    }
    finish(review(result, words, sentence));
  } catch (error) {
    console.error("OpenPronounce", error);
    finish({retry: true, message: "评分暂不可用，请检查网络或更新浏览器后重试。"});
  }
};

// Keep model errors and omissions. Require corroboration for extra phone-level
// flags in connected speech, where individual sounds may be reduced.
const STOP = new Set("a an the to of in on at for and or but is was are were be been am i my me you your he she it its we our they their them this that these those with as by from not do does did have has had will would can could should there here so very just than then".split(" "));
const EQ = {"ɐ":"ə","ʌ":"A","ɚ":"ə","ᵻ":"ɪ","i":"iː","u":"uː","ɑ":"A","ɑː":"A","ɒ":"A","ɔ":"O","ɔː":"O","ɜ":"ə","ɜː":"ə","ɝ":"ə","e":"eɪ","o":"O","oʊ":"O","əʊ":"O","oː":"O","ɾ":"t","r":"ɹ","ʁ":"ɹ","aː":"A","eː":"eɪ","ɛː":"ɛ","ʔ":"t","g":"ɡ","ɫ":"l","n̩":"n","l̩":"l","ɨ":"ɪ","oɪ":"ɔɪ",
  "əl":"ə l","ɛɹ":"ɛ ɹ","ɪɹ":"ɪ ɹ","ʊɹ":"ʊ ɹ","ɑːɹ":"A ɹ","ɔːɹ":"O ɹ","oɹ":"O ɹ","aɪɚ":"aɪ ə","aʊɚ":"aʊ ə"};
const VOWEL = new Set(["ə","A","O","ɪ","ʊ","iː","uː","æ","ɛ","eɪ","aɪ","aʊ","ɔɪ"]);
const WEAK = new Set(["ə","ɪ","ʊ"]);
const HALF = [["iː","ɪ"],["iː","ə"],["uː","ʊ"],["A","O"],["A","æ"],["A","ə"],["ɛ","æ"],["ɛ","ɪ"],["æ","ə"],["O","ə"],["d","t"],["z","s"],["ð","d"],["θ","t"],["n","ŋ"],["ʒ","ʃ"],["dʒ","d"],["tʃ","t"],["p","b"],["b","v"],["eɪ","ɛ"],["ʊ","ə"],["ɔɪ","O"],["ɡ","k"]].map(p => p.sort().join("|"));
function normPhones(seq) {
  const out = [];
  for (const p of seq) out.push(...(EQ[p] || p).split(" "));
  return out.filter((p, i) => !(p === "ɹ" && i > 0 && VOWEL.has(out[i - 1]) && (i + 1 === out.length || !VOWEL.has(out[i + 1]))));
}
const subCost = (a, b) => a === b ? 0 : WEAK.has(a) && WEAK.has(b) ? 0.25 : HALF.includes([a, b].sort().join("|")) ? 0.5 : 1;
const gapCost = p => WEAK.has(p) ? 0.4 : ["t", "d", "h", "j", "ɹ"].includes(p) ? 0.7 : 1;
function phoneDiff(a, b) {
  const n = a.length, m = b.length, D = [], H = [];
  for (let i = 0; i <= n; i++) { D.push(new Array(m + 1).fill(0)); H.push(new Array(m + 1).fill(0)); }
  for (let i = 1; i <= n; i++) { D[i][0] = D[i - 1][0] + gapCost(a[i - 1]); H[i][0] = H[i - 1][0] + (gapCost(a[i - 1]) >= 1); }
  for (let j = 1; j <= m; j++) { D[0][j] = D[0][j - 1] + gapCost(b[j - 1]); H[0][j] = H[0][j - 1] + (gapCost(b[j - 1]) >= 1); }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const c = [[D[i - 1][j - 1] + subCost(a[i - 1], b[j - 1]), H[i - 1][j - 1] + (subCost(a[i - 1], b[j - 1]) >= 1)],
      [D[i - 1][j] + gapCost(a[i - 1]), H[i - 1][j] + (gapCost(a[i - 1]) >= 1)],
      [D[i][j - 1] + gapCost(b[j - 1]), H[i][j - 1] + (gapCost(b[j - 1]) >= 1)]].sort((x, y) => x[0] - y[0])[0];
    D[i][j] = c[0]; H[i][j] = c[1];
  }
  return {distance: D[n][m], hard: H[n][m]};
}
function wordIssue(w, connected) {
  if (w.missing) return "missing";
  if (w.mispronounced) return "sound";
  if (w.guessed) return null;
  if (STOP.has(String(w.word).toLowerCase().replace(/[^a-z']/g, ""))) return null;
  const e = normPhones(w.expected || []), a = normPhones(w.actual || []);
  if (!e.length) return null;
  const {distance, hard} = phoneDiff(e, a);
  const peak = Math.max(0, ...(w.phones || []).map(p => p.confidence || 0));
  const confidence = w.confidence || 0;
  if (confidence >= 0.3) return "sound";
  if (connected) {
    if (hard && distance >= 1.5 && distance / e.length >= 0.3 && (peak >= 0.6 || confidence >= 0.1)) return "sound";
  } else if ((peak >= 0.6 && hard >= 1) || (distance >= 1.5 && distance / e.length >= 0.3)) return "sound";
  return null;
}
const MID_PAUSE = 0.45, BOUNDARY_PAUSE = 1.2;
function review(result, words, sentence) {
  const raw = result.score, sub = result.scores || {};
  const tokens = String(sentence || "").split(/\s+/).filter(t => /[\p{L}\d]/u.test(t));
  const boundaryAfter = i => tokens.length === words.length ? /[,.;:!?—–…]["'”’)]*$/.test(tokens[i]) : false;
  const issues = words.map(w => wordIssue(w, words.length > 1));
  const pauses = [];
  for (let i = 0; i + 1 < words.length; i++) {
    const gap = (words[i + 1].start ?? 0) - (words[i].end ?? 0);
    const limit = boundaryAfter(i) ? BOUNDARY_PAUSE : MID_PAUSE;
    if (gap >= limit) pauses.push({after: words[i].word, before: words[i + 1].word, seconds: Math.round(gap * 10) / 10, inPhrase: !boundaryAfter(i)});
  }
  let span = 0;
  if (words.length > 1) span = (words[words.length - 1].end ?? 0) - (words[0].start ?? 0);
  const rate = words.length >= 5 && span > 0 ? words.length / span : null;
  const nBad = issues.filter(Boolean).length;
  const extraWords = issues.filter((x, i) => x && !words[i].mispronounced && !words[i].missing).length;
  let penalty = Math.min(12, 4 * extraWords) + Math.min(15, 5 * pauses.filter(p => p.inPhrase).length) + Math.min(6, 2 * pauses.filter(p => !p.inPhrase).length);
  if (rate !== null && rate < 1.8) penalty += 3;
  const score = Math.max(0, Math.round((raw - penalty) * 10) / 10);
  return {
    score, rawScore: raw,
    sub: {accuracy: sub.accuracy ?? null, fluency: sub.fluency ?? null, prosodic: sub.prosodic ?? null},
    words: words.map((w, i) => ({text: w.word, flagged: Boolean(issues[i]), issue: issues[i]})),
    pauses, rate: rate === null ? null : Math.round(rate * 10) / 10, wordCount: words.length, badCount: nBad,
    message: ""
  };
}
