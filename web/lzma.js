/* Down the Stack: a small LZMA decoder for the embedded content (tools/build.py writes it as LZMA + base64).
   Format: the classic ".lzma" (LZMA-alone) stream: 1 byte lc/lp/pb, 4 bytes dictionary size, 8 bytes uncompressed
   size (the build always writes the real size), then the range-coded data. It follows the reference decoder in the
   LZMA SDK (LzmaSpec.cpp). The whole output buffer acts as the dictionary, so no separate window is needed.
   LZMA packs this content about 28% smaller than gzip -9; browsers have no native LZMA, hence this file. */
(function(root){
"use strict";
function lzmaDecode(src){
  if(src.length < 13) throw new Error("lzma: too short");
  let d = src[0];
  if(d >= 225) throw new Error("lzma: bad properties");
  const lc = d % 9; d = (d / 9) | 0; const lp = d % 5, pb = (d / 5) | 0;
  let size = 0;
  for(let i = 7; i >= 0; i--) size = size * 256 + src[5 + i];
  if(size > 2 ** 31) throw new Error("lzma: the size is missing or too large");
  const out = new Uint8Array(size);
  let ip = 13;
  if(src[ip++] !== 0) throw new Error("lzma: bad stream start");
  let range = 0xFFFFFFFF, code = 0;
  for(let i = 0; i < 4; i++) code = code * 256 + src[ip++];
  if(code === range) throw new Error("lzma: bad stream start");

  const probs = n => { const a = new Uint16Array(n); a.fill(1024); return a; };
  const bit = (p, i) => {
    const v = p[i], bound = (range >>> 11) * v;
    let b;
    if(code < bound){ range = bound; p[i] = v + ((2048 - v) >>> 5); b = 0; }
    else { range -= bound; code -= bound; p[i] = v - (v >>> 5); b = 1; }
    if(range < 16777216){ range *= 256; code = code * 256 + src[ip++]; }
    return b;
  };
  const direct = n => {
    let r = 0;
    for(let i = 0; i < n; i++){
      range = Math.floor(range / 2);
      let b = 0;
      if(code >= range){ code -= range; b = 1; }
      r = r * 2 + b;
      if(range < 16777216){ range *= 256; code = code * 256 + src[ip++]; }
    }
    return r;
  };
  const tree = (p, base, n) => { let m = 1; for(let i = 0; i < n; i++) m = (m << 1) + bit(p, base + m); return m - (1 << n); };
  const rtree = (p, base, n) => { let m = 1, s = 0; for(let i = 0; i < n; i++){ const b = bit(p, base + m); m = (m << 1) + b; s |= b << i; } return s; };

  const lit = probs(0x300 << (lc + lp));
  const isMatch = probs(192), isRep = probs(12), isRepG0 = probs(12), isRepG1 = probs(12), isRepG2 = probs(12), isRep0Long = probs(192);
  const posSlot = probs(256), posDec = probs(115), align = probs(16);
  const lenDec = () => ({c: probs(2), low: probs(128), mid: probs(128), high: probs(256)});
  const LEN = lenDec(), REP = lenDec();
  const readLen = (L, ps) => {
    if(bit(L.c, 0) === 0) return tree(L.low, ps << 3, 3);
    if(bit(L.c, 1) === 0) return 8 + tree(L.mid, ps << 3, 3);
    return 16 + tree(L.high, 0, 8);
  };
  const readDist = len => {
    const ls = len < 3 ? len : 3, slot = tree(posSlot, ls << 6, 6);
    if(slot < 4) return slot;
    const nb = (slot >>> 1) - 1;
    let dist = (2 | (slot & 1)) * 2 ** nb;
    if(slot < 14) dist += rtree(posDec, dist - slot, nb);
    else dist += direct(nb - 4) * 16 + rtree(align, 0, 4);
    return dist;
  };

  const pbMask = (1 << pb) - 1, lpMask = (1 << lp) - 1;
  let state = 0, rep0 = 0, rep1 = 0, rep2 = 0, rep3 = 0, op = 0;
  while(op < size){
    const ps = op & pbMask;
    if(bit(isMatch, (state << 4) + ps) === 0){
      const prev = op > 0 ? out[op - 1] : 0, base = 0x300 * (((op & lpMask) << lc) + (prev >>> (8 - lc)));
      let s = 1;
      if(state >= 7){
        let mb = out[op - rep0 - 1];
        do{ const m = (mb >>> 7) & 1; mb <<= 1; const b = bit(lit, base + ((1 + m) << 8) + s); s = (s << 1) | b; if(m !== b) break; }while(s < 0x100);
      }
      while(s < 0x100) s = (s << 1) | bit(lit, base + s);
      out[op++] = s - 0x100;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }
    let len;
    if(bit(isRep, state) !== 0){
      if(op === 0) throw new Error("lzma: bad data");
      if(bit(isRepG0, state) === 0){
        if(bit(isRep0Long, (state << 4) + ps) === 0){ state = state < 7 ? 9 : 11; out[op] = out[op - rep0 - 1]; op++; continue; }
      } else {
        let dist;
        if(bit(isRepG1, state) === 0) dist = rep1;
        else { if(bit(isRepG2, state) === 0) dist = rep2; else { dist = rep3; rep3 = rep2; } rep2 = rep1; }
        rep1 = rep0; rep0 = dist;
      }
      len = readLen(REP, ps);
      state = state < 7 ? 8 : 11;
    } else {
      rep3 = rep2; rep2 = rep1; rep1 = rep0;
      len = readLen(LEN, ps);
      state = state < 7 ? 7 : 10;
      rep0 = readDist(len);
      if(rep0 === 0xFFFFFFFF) break;   // end marker
      if(rep0 >= op) throw new Error("lzma: bad distance");
    }
    len += 2;
    // byte by byte, so an overlapping match (distance shorter than length) repeats correctly
    let from = op - rep0 - 1;
    const end = Math.min(size, op + len);
    while(op < end) out[op++] = out[from++];
  }
  if(op !== size) throw new Error("lzma: truncated");
  return out;
}
root.DTSLzma = {lzmaDecode};
if(typeof module !== "undefined" && module.exports) module.exports = root.DTSLzma;
})(typeof window !== "undefined" ? window : globalThis);
