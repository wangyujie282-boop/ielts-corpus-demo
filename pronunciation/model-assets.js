// SPDX-License-Identifier: AGPL-3.0-or-later
const base = new URL("./models/", import.meta.url);
const parts = [
  ["student-int8-a", 33554432, "4e1da1135842f146e6d9dfb9294144c3bf50650b8e29bb46e89b8d1d1b15a70b"],
  ["student-int8-b", 33554432, "92fad02c5a70751b3da0a594993b9c0f1f1d0eadd4135fd84a5fef05e261ac65"],
  ["student-int8-c", 33554432, "57e25d471d720df3df205e7c05aa4282a2fe5f71bd8b0db09dd70d0989cc3830"],
  ["student-int8-d", 22300098, "c2b20437a640bd8b69d9da8b8b29aa368cd94afc0f16724330141afca891c869"]
];
const metadata = {
  "vocab.json": "f825caf9908227d2236263a1a350ff3eeed57b40cacac33cdceba442aa94b87a",
  "scorer_en.json": "f8ec0cd2b5509aee2fc0156183132b1d7de7dca326a7c95958eefa97d80d71e9",
  "word_mdd_en.json": "fa9428b8a1ecd3bfdad26007d80dae8b6c2bc4ba7e1052c96e02db2ca9917328",
  "word_missing_generic.json": "717bece64b39b3b7df1cee311ac2a4864fdc89734a4bd6b2e764a295a1a13c73",
  "cmudict.txt.gz": "9826bdb36150fd01da1de42f1042173d7c9d9ebde4a9b9a945dd3ddb6ba035fe"
};

async function digest(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function verifiedAsset(cache, name, hash, read, signal) {
  const url = new URL(name, base).href;
  // Key entries by content across releases. Never cache a partial response or a student recording.
  const key = url + "?sha256=" + hash;
  // Some static hosts transfer the dictionary with Content-Encoding: gzip.
  const valid = checksum => checksum === hash || (name === "cmudict.txt.gz" &&
    checksum === "460d05a0060f0af454ecdf546170976263c6deff7c65f3484cb6dca3cb9151b5");
  const cached = await cache?.match(key).catch(() => null);
  if (cached) {
    try {
      const bytes = await read(cached);
      if (valid(await digest(bytes))) return bytes;
    } catch { /* Fetch a fresh copy if a cached entry is damaged. */ }
    await cache.delete(key).catch(() => {});
  }
  const response = await fetch(url + "?v=" + hash.slice(0, 12), {signal, cache: "no-cache"});
  if (!response.ok) throw new Error(name + " HTTP " + response.status);
  const bytes = await read(response);
  if (!valid(await digest(bytes))) throw new Error(name + " checksum mismatch");
  if (cache) await cache.put(key, new Response(bytes)).catch(() => {});
  return bytes;
}

async function readPart(response, target, report) {
  if (!response.body) throw new Error("Missing model response");
  const reader = response.body.getReader();
  let offset = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      if (offset + value.length > target.length) throw new Error("Oversized model part");
      target.set(value, offset);
      offset += value.length;
      report(offset);
    }
  } finally {
    reader.releaseLock();
  }
  if (offset !== target.length) throw new Error("Incomplete model part");
  return target;
}

export async function loadModelAssets(onProgress, signal) {
  let cache;
  try { cache = await caches.open("ielts-pronunciation:" + base.pathname); } catch { /* Storage can be disabled. */ }
  const bytes = new Uint8Array(parts.reduce((total, part) => total + part[1], 0));
  const received = parts.map(() => 0);
  let offset = 0;
  await Promise.all(parts.map(([name, size, hash], index) => {
    const target = bytes.subarray(offset, offset + size);
    offset += size;
    return verifiedAsset(cache, name, hash, response => readPart(response, target, count => {
      received[index] = count;
      onProgress(Math.floor(100 * received.reduce((a, b) => a + b, 0) / bytes.length));
    }), signal);
  }));
  async function fetchMetadata(url) {
    const name = new URL(url).pathname.split("/").pop();
    const hash = metadata[name];
    if (!hash) throw new Error("Unknown scoring resource " + name);
    const data = await verifiedAsset(cache, name, hash, response => response.arrayBuffer(), signal);
    return new Response(data);
  }
  return {modelBytes: bytes, dataUrl: base.href, fetchFn: fetchMetadata};
}
