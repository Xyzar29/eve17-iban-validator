import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

// Fast bulk IBAN validator: one byte pass over the input, no per-line
// allocations, incremental mod-97 with the first four characters folded
// in at the end (their expanded form is always six digits, and
// 10^6 mod 97 = 27). Lines that are already decided (fewer than two
// leading letters, a bad character, over-long) skip to the newline
// with the native memchr behind Buffer.indexOf.

const VAL = new Int8Array(256).fill(-1);
for (let b = 48; b <= 57; b++) VAL[b] = b - 48; // 0-9
for (let b = 65; b <= 90; b++) VAL[b] = b - 55; // A-Z -> 10-35
for (let b = 97; b <= 122; b++) VAL[b] = b - 87; // a-z -> 10-35
// Multiplier per byte: a digit extends the number by one decimal
// digit, a letter by two. Benchmarked faster than selecting with a
// comparison in the hot loop (about 23.6 vs 26.8 ms CPU per practice
// run in-process, interleaved A/B on this machine).
const MUL = new Uint8Array(256);
for (let b = 0; b < 256; b++) MUL[b] = VAL[b] < 10 ? 10 : 100;

function main() {
  const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const names = readdirSync(inDir);
  let name = names[0];
  for (let k = 0; k < names.length; k++) {
    if (names[k].endsWith('.in')) { name = names[k]; break; }
  }
  const buf = readFileSync(inDir + '/' + name);
  const n = buf.length;
  let cap = n > 1048576 ? n : 1048576;
  let out = Buffer.allocUnsafe(cap);
  let p = 0;
  let i = 0;

  while (i < n) {
    if (p + 11 > cap) {
      const bigger = Buffer.allocUnsafe(cap * 2);
      out.copy(bigger, 0, 0, p);
      out = bigger;
      cap *= 2;
    }

    // First non-space character.
    let b = buf[i];
    while (b === 32) { i++; if (i >= n) break; b = buf[i]; }
    if (i >= n || b === 10) {
      // Empty or spaces-only line (or trailing spaces at EOF).
      if (i < n) i++;
      else if (b !== 32 && b !== 10) break;
      out[p] = 88; out[p + 1] = 88; out[p + 2] = 32;
      out[p + 3] = 73; out[p + 4] = 78; out[p + 5] = 86;
      out[p + 6] = 65; out[p + 7] = 76; out[p + 8] = 73;
      out[p + 9] = 68; out[p + 10] = 10;
      p += 11;
      continue;
    }
    let v0 = VAL[b];
    if (v0 < 10) {
      const e = buf.indexOf(10, i);
      i = e < 0 ? n : e + 1;
      out[p] = 88; out[p + 1] = 88; out[p + 2] = 32;
      out[p + 3] = 73; out[p + 4] = 78; out[p + 5] = 86;
      out[p + 6] = 65; out[p + 7] = 76; out[p + 8] = 73;
      out[p + 9] = 68; out[p + 10] = 10;
      p += 11;
      continue;
    }
    const c0 = v0 + 55;
    i++;

    // Second non-space character.
    while (i < n && buf[i] === 32) i++;
    if (i >= n || buf[i] === 10) {
      if (i < n) i++;
      out[p] = 88; out[p + 1] = 88; out[p + 2] = 32;
      out[p + 3] = 73; out[p + 4] = 78; out[p + 5] = 86;
      out[p + 6] = 65; out[p + 7] = 76; out[p + 8] = 73;
      out[p + 9] = 68; out[p + 10] = 10;
      p += 11;
      continue;
    }
    const v1 = VAL[buf[i]];
    if (v1 < 10) {
      const e = buf.indexOf(10, i);
      i = e < 0 ? n : e + 1;
      out[p] = 88; out[p + 1] = 88; out[p + 2] = 32;
      out[p + 3] = 73; out[p + 4] = 78; out[p + 5] = 86;
      out[p + 6] = 65; out[p + 7] = 76; out[p + 8] = 73;
      out[p + 9] = 68; out[p + 10] = 10;
      p += 11;
      continue;
    }
    const c1 = v1 + 55;
    i++;

    // Two check digits.
    let d2 = -1;
    let d3 = -1;
    while (i < n) {
      b = buf[i];
      if (b === 32) { i++; continue; }
      const v = VAL[b];
      if (v >= 0 && v < 10) { d2 = v; i++; }
      break;
    }
    if (d2 >= 0) {
      while (i < n) {
        b = buf[i];
        if (b === 32) { i++; continue; }
        const v = VAL[b];
        if (v >= 0 && v < 10) { d3 = v; i++; }
        break;
      }
    }
    if (d3 < 0) {
      const e = buf.indexOf(10, i);
      i = e < 0 ? n : e + 1;
      out[p] = c0; out[p + 1] = c1; out[p + 2] = 32;
      out[p + 3] = 73; out[p + 4] = 78; out[p + 5] = 86;
      out[p + 6] = 65; out[p + 7] = 76; out[p + 8] = 73;
      out[p + 9] = 68; out[p + 10] = 10;
      p += 11;
      continue;
    }

    // Suffix (characters from position 4 on): accumulate mod 97.
    let acc = 0;
    let len = 4;
    let bad = false;
    while (i < n) {
      b = buf[i];
      if (b === 10) { i++; break; }
      if (b === 32) { i++; continue; }
      const v = VAL[b];
      if (v < 0) { bad = true; break; }
      if (++len > 34) { bad = true; break; }
      acc = acc * MUL[b] + v;
      if (acc > 1e13) acc %= 97;
      i++;
    }
    if (bad) {
      const e = buf.indexOf(10, i);
      i = e < 0 ? n : e + 1;
    }

    const prefix = ((v0 * 100 + v1) * 10 + d2) * 10 + d3;
    const valid = !bad && len >= 15 && ((acc % 97) * 27 + prefix) % 97 === 1;
    out[p] = c0; out[p + 1] = c1; out[p + 2] = 32;
    if (valid) {
      out[p + 3] = 86; out[p + 4] = 65; out[p + 5] = 76;
      out[p + 6] = 73; out[p + 7] = 68; out[p + 8] = 10;
      p += 9;
    } else {
      out[p + 3] = 73; out[p + 4] = 78; out[p + 5] = 86;
      out[p + 6] = 65; out[p + 7] = 76; out[p + 8] = 73;
      out[p + 9] = 68; out[p + 10] = 10;
      p += 11;
    }
  }

  const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
  writeFileSync(outDir + '/' + outName, out.subarray(0, p));
}

main();
