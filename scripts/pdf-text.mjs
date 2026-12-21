// Dependency-free PDF text extraction for policy classification.
//
// Unlike a stream-by-stream scan, this reader resolves the object graph (including
// compressed /ObjStm object streams), walks pages in page-tree order, tracks the
// active font on every `Tf`, and decodes each string with *that* font's ToUnicode
// CMap or /Differences encoding. Word spaces come from the text-positioning operators
// and real glyph widths (/Widths, /W), so per-glyph `Tj` output such as
// "F ederal" is reassembled as "Federal".
//
// Scope: enough of ISO 32000 to read text-based policy PDFs. No OCR, no encryption.
import { inflateRawSync, inflateSync } from 'node:zlib';

/* ---------- Lexer / object parser ---------- */

const WS = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIM = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);

class Ref {
  constructor(num) {
    this.num = num;
  }
}
class Name {
  constructor(v) {
    this.v = v;
  }
}

/** Parse one PDF value from a latin1 string starting at `pos`. Returns [value, nextPos]. */
function parseValue(s, pos) {
  pos = skipWs(s, pos);
  const c = s.charCodeAt(pos);
  if (c === 0x3c && s.charCodeAt(pos + 1) === 0x3c) {
    const dict = {};
    pos += 2;
    for (;;) {
      pos = skipWs(s, pos);
      if (pos >= s.length) return [dict, pos];
      if (s[pos] === '>' && s[pos + 1] === '>') return [dict, pos + 2];
      const [k, p1] = parseValue(s, pos);
      if (!(k instanceof Name)) return [dict, p1 + 1];
      const [v, p2] = parseValue(s, p1);
      dict[k.v] = v;
      pos = p2;
    }
  }
  if (c === 0x5b) {
    const arr = [];
    pos++;
    for (;;) {
      pos = skipWs(s, pos);
      if (pos >= s.length) return [arr, pos];
      if (s[pos] === ']') return [arr, pos + 1];
      const [v, p] = parseValue(s, pos);
      if (p <= pos) return [arr, pos + 1];
      arr.push(v);
      pos = p;
    }
  }
  if (c === 0x2f) {
    let e = pos + 1;
    while (e < s.length && !WS.has(s.charCodeAt(e)) && !DELIM.has(s.charCodeAt(e))) e++;
    return [new Name(s.slice(pos + 1, e).replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))), e];
  }
  if (c === 0x28) return parseLiteral(s, pos);
  if (c === 0x3c) {
    const e = s.indexOf('>', pos);
    return [{ hex: s.slice(pos + 1, e < 0 ? s.length : e).replace(/[^0-9a-fA-F]/g, '') }, e < 0 ? s.length : e + 1];
  }
  // number, ref, keyword
  let e = pos;
  while (e < s.length && !WS.has(s.charCodeAt(e)) && !DELIM.has(s.charCodeAt(e))) e++;
  if (e === pos) return [null, pos + 1];
  const tok = s.slice(pos, e);
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok)) {
    const m = /^\s+(\d+)\s+R(?![A-Za-z])/.exec(s.slice(e, e + 24));
    if (m && /^\d+$/.test(tok)) return [new Ref(Number(tok)), e + m[0].length];
    return [Number(tok), e];
  }
  if (tok === 'true') return [true, e];
  if (tok === 'false') return [false, e];
  if (tok === 'null') return [null, e];
  return [{ op: tok }, e];
}

function skipWs(s, pos) {
  while (pos < s.length) {
    const c = s.charCodeAt(pos);
    if (WS.has(c)) pos++;
    else if (c === 0x25) {
      while (pos < s.length && s[pos] !== '\n' && s[pos] !== '\r') pos++;
    } else break;
  }
  return pos;
}

function parseLiteral(s, pos) {
  let depth = 1;
  let i = pos + 1;
  const bytes = [];
  while (i < s.length && depth > 0) {
    const ch = s[i++];
    if (ch === '\\') {
      const n = s[i++];
      if (n === 'n') bytes.push(10);
      else if (n === 'r') bytes.push(13);
      else if (n === 't') bytes.push(9);
      else if (n === 'b') bytes.push(8);
      else if (n === 'f') bytes.push(12);
      else if (n === '\r') {
        if (s[i] === '\n') i++;
      } else if (n === '\n') {
        /* line continuation */
      } else if (n >= '0' && n <= '7') {
        let oct = n;
        if (s[i] >= '0' && s[i] <= '7') oct += s[i++];
        if (s[i] >= '0' && s[i] <= '7') oct += s[i++];
        bytes.push(parseInt(oct, 8) & 0xff);
      } else if (n !== undefined) bytes.push(n.charCodeAt(0));
    } else if (ch === '(') {
      depth++;
      bytes.push(40);
    } else if (ch === ')') {
      depth--;
      if (depth > 0) bytes.push(41);
    } else bytes.push(ch.charCodeAt(0));
  }
  return [{ bytes }, i];
}

const hexBytes = (hex) => {
  const h = hex.length % 2 ? `${hex}0` : hex;
  const out = [];
  for (let i = 0; i < h.length; i += 2) out.push(parseInt(h.slice(i, i + 2), 16));
  return out;
};
const strBytes = (v) => (v && v.bytes ? v.bytes : v && typeof v.hex === 'string' ? hexBytes(v.hex) : []);

/* ---------- Document: objects, streams, object streams ---------- */

function decodeStream(dict, raw) {
  const filters = [].concat(dict?.Filter ?? []).map((f) => (f instanceof Name ? f.v : ''));
  let data = raw;
  for (const f of filters) {
    if (f === 'FlateDecode' || f === 'Fl') {
      try {
        data = inflateSync(data);
      } catch {
        try {
          data = inflateRawSync(data);
        } catch {
          return null;
        }
      }
    } else return null; // images, LZW etc. are not needed for text
  }
  return data;
}

class PdfDoc {
  constructor(buf) {
    this.buf = buf;
    this.raw = buf.toString('latin1');
    this.objs = new Map(); // num -> { value, streamStart, streamEnd } | { value } (from ObjStm)
    this.cache = new Map();
    this.#scan();
  }

  #scan() {
    const re = /(\d+)\s+(\d+)\s+obj\b/g;
    let m;
    const raw = this.raw;
    while ((m = re.exec(raw))) {
      const num = Number(m[1]);
      const bodyStart = m.index + m[0].length;
      let value;
      let next;
      try {
        [value, next] = parseValue(raw, bodyStart);
      } catch {
        continue;
      }
      const entry = { value };
      const after = skipWs(raw, next);
      if (raw.startsWith('stream', after)) {
        let st = after + 6;
        if (raw[st] === '\r' && raw[st + 1] === '\n') st += 2;
        else if (raw[st] === '\n' || raw[st] === '\r') st += 1;
        const len = typeof value?.Length === 'number' ? value.Length : -1;
        let end = len >= 0 && raw.startsWith('endstream', skipWs(raw, st + len)) ? st + len : raw.indexOf('endstream', st);
        if (end < 0) end = raw.length;
        entry.streamStart = st;
        entry.streamEnd = end;
        re.lastIndex = end;
      } else re.lastIndex = Math.max(re.lastIndex, next);
      this.objs.set(num, entry); // later (incremental) definitions win
    }
    // Expand object streams (objects defined there are only used if not defined top-level later)
    for (const [num, e] of [...this.objs]) {
      const d = e.value;
      if (!(d && d.Type instanceof Name && d.Type.v === 'ObjStm') || e.streamStart === undefined) continue;
      const data = this.streamData(num);
      if (!data) continue;
      const s = data.toString('latin1');
      const n = Number(d.N) || 0;
      const first = Number(d.First) || 0;
      const header = s.slice(0, first).trim().split(/\s+/).map(Number);
      for (let i = 0; i < n; i++) {
        const onum = header[2 * i];
        const off = header[2 * i + 1];
        if (!Number.isFinite(onum) || this.objs.has(onum)) continue;
        try {
          const [value] = parseValue(s, first + off);
          this.objs.set(onum, { value });
        } catch {
          /* skip */
        }
      }
    }
  }

  get(v, depth = 0) {
    if (v instanceof Ref && depth < 16) return this.get(this.objs.get(v.num)?.value, depth + 1);
    return v;
  }

  streamData(numOrRef) {
    const num = numOrRef instanceof Ref ? numOrRef.num : numOrRef;
    if (this.cache.has(num)) return this.cache.get(num);
    const e = this.objs.get(num);
    let out = null;
    if (e && e.streamStart !== undefined) out = decodeStream(e.value, this.buf.subarray(e.streamStart, e.streamEnd));
    this.cache.set(num, out);
    return out;
  }

  /** Pages in reading order, each { resources, contents: [Ref|...] }. */
  pages(limit = Infinity) {
    const out = [];
    const trailerRoot = /\/Root\s+(\d+)\s+\d+\s+R/.exec(this.raw.slice(-4096)) || /\/Root\s+(\d+)\s+\d+\s+R/.exec(this.raw);
    let root = trailerRoot ? this.get(new Ref(Number(trailerRoot[1]))) : null;
    if (!root || !root.Pages) {
      for (const [, e] of this.objs) {
        if (e.value?.Type instanceof Name && e.value.Type.v === 'Catalog') {
          root = e.value;
          break;
        }
      }
    }
    const seen = new Set();
    const walk = (nodeRef, inherited) => {
      if (out.length >= limit) return;
      const key = nodeRef instanceof Ref ? nodeRef.num : null;
      if (key !== null) {
        if (seen.has(key)) return;
        seen.add(key);
      }
      const node = this.get(nodeRef);
      if (!node || typeof node !== 'object') return;
      const resources = node.Resources !== undefined ? this.get(node.Resources) : inherited;
      if (Array.isArray(node.Kids) || (node.Type instanceof Name && node.Type.v === 'Pages')) {
        for (const kid of this.get(node.Kids) || []) walk(kid, resources);
      } else {
        const c = node.Contents;
        const contents = Array.isArray(this.get(c)) ? this.get(c) : c ? [c] : [];
        out.push({ resources: resources || {}, contents });
      }
    };
    if (root?.Pages) walk(root.Pages, null);
    if (!out.length) {
      // Fallback: every /Type /Page object in object-number order
      for (const num of [...this.objs.keys()].sort((a, b) => a - b)) {
        const v = this.objs.get(num).value;
        if (v?.Type instanceof Name && v.Type.v === 'Page') {
          const c = v.Contents;
          out.push({ resources: this.get(v.Resources) || {}, contents: Array.isArray(this.get(c)) ? this.get(c) : c ? [c] : [] });
          if (out.length >= limit) break;
        }
      }
    }
    return out;
  }
}

/* ---------- Fonts: ToUnicode, encodings, widths ---------- */

const LIGATURES = { 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st' };

function utf16Hex(hex) {
  const units = [];
  for (let i = 0; i + 4 <= hex.length; i += 4) units.push(parseInt(hex.slice(i, i + 4), 16));
  if (hex.length === 2) units.push(parseInt(hex, 16));
  return String.fromCharCode(...units);
}

/** Parse a ToUnicode CMap into { map: Map<code, string>, ranges: [{lo, hi, bytes}] }. */
export function parseCMap(text) {
  const map = new Map();
  const ranges = [];
  for (const blk of text.matchAll(/begincodespacerange([\s\S]*?)endcodespacerange/g)) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      ranges.push({ lo: parseInt(m[1], 16), hi: parseInt(m[2], 16), bytes: Math.ceil(m[1].length / 2) });
    }
  }
  for (const blk of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) map.set(parseInt(m[1], 16), utf16Hex(m[2]));
  }
  for (const blk of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const body = blk[1];
    const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]*)>|\[([^\]]*)\])/g;
    let m;
    while ((m = re.exec(body))) {
      const lo = parseInt(m[1], 16);
      const hi = Math.min(parseInt(m[2], 16), lo + 0xffff);
      if (m[3] !== undefined) {
        const base = utf16Hex(m[3]);
        const head = base.slice(0, -1);
        const last = base.charCodeAt(base.length - 1);
        for (let c = lo; c <= hi; c++) map.set(c, head + String.fromCharCode(last + (c - lo)));
      } else {
        const items = [...m[4].matchAll(/<([0-9a-fA-F]*)>/g)];
        items.forEach((it, i) => map.set(lo + i, utf16Hex(it[1])));
      }
    }
  }
  if (!ranges.length) ranges.push({ lo: 0, hi: 0xffff, bytes: map.size && [...map.keys()].some((k) => k > 0xff) ? 2 : 1 });
  return { map, ranges };
}

// Glyph names commonly found in /Differences arrays (Adobe Glyph List subset)
const GLYPHS = {
  space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'",
  parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-', period: '.', slash: '/',
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[',
  backslash: '\\', bracketright: ']', underscore: '_', braceleft: '{', bar: '|', braceright: '}', section: '§',
  quoteleft: "'", quoteright: "'", quotedblleft: '"', quotedblright: '"', endash: '-', emdash: '-', bullet: '•',
  fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl', nbspace: ' ', registered: '®', copyright: '©', trademark: '™',
};
function glyphToText(name) {
  if (/^[A-Za-z]$/.test(name)) return name;
  if (GLYPHS[name] !== undefined) return GLYPHS[name];
  let m = /^uni([0-9A-Fa-f]{4})+$/.exec(name);
  if (m) return utf16Hex(name.slice(3));
  m = /^u([0-9A-Fa-f]{4,6})$/.exec(name);
  if (m) return String.fromCodePoint(parseInt(m[1], 16));
  m = /^([A-Za-z])(?:\.|_)\w+$/.exec(name); // a.sc, A_small etc.
  if (m) return m[1];
  if (name.includes('_')) return name.split('_').map(glyphToText).join('');
  return '';
}

// WinAnsi bytes 0x80-0x9f that differ from Latin-1
const WIN_ANSI = { 0x91: "'", 0x92: "'", 0x93: '"', 0x94: '"', 0x95: '•', 0x96: '-', 0x97: '-', 0xa0: ' ', 0xad: '-' };

class Font {
  constructor(doc, dict) {
    this.cmap = null;
    this.diff = null;
    this.twoByte = false;
    this.widths = null;
    this.firstChar = 0;
    this.defaultWidth = 500;
    if (!dict || typeof dict !== 'object') return;
    const subtype = dict.Subtype instanceof Name ? dict.Subtype.v : '';
    const enc = doc.get(dict.Encoding);
    if (subtype === 'Type0') {
      this.twoByte = !(enc instanceof Name) || /Identity|UCS2|UTF16|-H$|-V$/.test(enc.v);
      const desc = doc.get((doc.get(dict.DescendantFonts) || [])[0]);
      if (desc) {
        this.defaultWidth = typeof desc.DW === 'number' ? desc.DW : 1000;
        const w = doc.get(desc.W);
        if (Array.isArray(w)) {
          this.cidWidths = new Map();
          for (let i = 0; i < w.length; ) {
            const a = doc.get(w[i]);
            const b = doc.get(w[i + 1]);
            if (Array.isArray(b)) {
              b.forEach((x, k) => this.cidWidths.set(a + k, doc.get(x)));
              i += 2;
            } else {
              for (let c = a; c <= b && c - a < 0xffff; c++) this.cidWidths.set(c, doc.get(w[i + 2]));
              i += 3;
            }
          }
        }
      }
    } else {
      const w = doc.get(dict.Widths);
      if (Array.isArray(w)) {
        this.widths = w.map((x) => doc.get(x));
        this.firstChar = Number(doc.get(dict.FirstChar)) || 0;
      }
      const d = enc && typeof enc === 'object' && !(enc instanceof Name) ? doc.get(enc.Differences) : null;
      if (Array.isArray(d)) {
        this.diff = new Map();
        let code = 0;
        for (const it of d) {
          const v = doc.get(it);
          if (typeof v === 'number') code = v;
          else if (v instanceof Name) this.diff.set(code++, glyphToText(v.v));
        }
      }
    }
    const base = dict.BaseFont instanceof Name ? dict.BaseFont.v : '';
    this.subtypeSimple = subtype !== 'Type0';
    this.subsetName = /^[A-Z]{6}\+/.test(base);
    if (dict.ToUnicode instanceof Ref) {
      const data = doc.streamData(dict.ToUnicode);
      if (data) {
        const cm = parseCMap(data.toString('latin1'));
        if (cm.map.size) this.cmap = cm;
      }
    }
  }

  /** Split a string's bytes into [{ code, text, width }] glyphs. */
  glyphs(bytes) {
    const out = [];
    let i = 0;
    while (i < bytes.length) {
      let n = this.twoByte ? 2 : 1;
      if (this.cmap && this.twoByte) {
        // Composite (Type0) fonts: the CMap codespace gives the code length.
        // Simple fonts always use 1-byte codes, whatever their ToUnicode codespace claims.
        for (const r of this.cmap.ranges) {
          if (r.bytes > bytes.length - i) continue;
          let c = 0;
          for (let k = 0; k < r.bytes; k++) c = (c << 8) | bytes[i + k];
          if (c >= r.lo && c <= r.hi) {
            n = r.bytes;
            break;
          }
        }
      }
      let code = 0;
      for (let k = 0; k < n && i + k < bytes.length; k++) code = (code << 8) | bytes[i + k];
      i += n;
      let text;
      if (this.cmap && this.cmap.map.has(code)) text = this.cmap.map.get(code);
      else if (this.guessMap && this.guessMap.has(code)) text = this.guessMap.get(code);
      else if (this.diff && this.diff.has(code)) text = this.diff.get(code);
      else if (this.twoByte) text = '';
      // (a simple font's ToUnicode keyed by 2-byte codes still maps the 1-byte code via map.get(code))
      else text = WIN_ANSI[code] ?? (code >= 0x20 ? String.fromCharCode(code) : '');
      let width;
      if (this.cidWidths) width = this.cidWidths.get(code) ?? this.defaultWidth;
      else if (this.widths && code >= this.firstChar && code - this.firstChar < this.widths.length) width = Number(this.widths[code - this.firstChar]) || 0;
      else width = this.twoByte ? 1000 : 500;
      out.push({ code, text, width });
    }
    return out;
  }
}

/* ---------- Fallback for subset fonts without ToUnicode ---------- */

const COMMON_WORDS = new Set('the of and to a in for is on that by be or with as are this will patient patients hospital care financial assistance policy services income may not from any all at an who their medical'.split(' '));

function englishScore(text) {
  let n = 0;
  for (const w of text.toLowerCase().split(/[^a-z]+/)) if (COMMON_WORDS.has(w)) n++;
  return n;
}

/** All 1-byte ToUnicode maps defined anywhere in the document (parsed once). */
function documentCMaps(doc) {
  if (doc._cmaps) return doc._cmaps;
  const maps = [];
  const seen = new Set();
  for (const [, e] of doc.objs) {
    const v = e.value;
    if (!(v && v.Type instanceof Name && v.Type.v === 'Font' && v.ToUnicode instanceof Ref)) continue;
    if (seen.has(v.ToUnicode.num)) continue;
    seen.add(v.ToUnicode.num);
    const data = doc.streamData(v.ToUnicode);
    if (!data) continue;
    const cm = parseCMap(data.toString('latin1'));
    if (cm.map.size) maps.push(cm.map);
  }
  return (doc._cmaps = maps);
}

/**
 * Subset simple fonts with neither ToUnicode nor /Differences use arbitrary codes, so their
 * raw bytes are not text. Producers that subset several fonts at once usually assign the
 * same codes across them, so try every ToUnicode map in the document and keep the one whose
 * decoding contains clearly more common English words than the raw bytes.
 */
function resolveGuessedFonts(doc, toks, fontFor) {
  const samples = new Map();
  let font = null;
  const take = (v) => {
    if (!font || !font.subsetName || !font.subtypeSimple || font.cmap || font.diff || font.guessMap !== undefined) return;
    if (!samples.has(font)) samples.set(font, []);
    const arr = samples.get(font);
    if (arr.length < 4000) arr.push(...strBytes(v));
  };
  let prev = [];
  for (const t of toks) {
    if (!(t && typeof t === 'object' && 'op' in t)) {
      prev.push(t);
      continue;
    }
    if (t.op === 'Tf' && prev[prev.length - 2] instanceof Name) font = fontFor(prev[prev.length - 2].v);
    else if (t.op === 'Tj' || t.op === "'" || t.op === '"') take(prev[prev.length - 1]);
    else if (t.op === 'TJ' && Array.isArray(prev[prev.length - 1])) for (const el of prev[prev.length - 1]) if (typeof el !== 'number') take(el);
    prev = [];
  }
  for (const [f, bytes] of samples) {
    const raw = String.fromCharCode(...bytes.filter((b) => b >= 0x20));
    let best = null;
    let bestScore = englishScore(raw);
    for (const map of documentCMaps(doc)) {
      const txt = bytes.map((b) => map.get(b) ?? '').join('');
      const sc = englishScore(txt);
      if (sc > bestScore * 1.5 + 2) {
        bestScore = sc;
        best = map;
      }
    }
    f.guessMap = best;
  }
}

/* ---------- Content-stream interpreter ---------- */

function tokenizeContent(s) {
  const toks = [];
  let pos = 0;
  while (pos < s.length) {
    pos = skipWs(s, pos);
    if (pos >= s.length) break;
    // Skip inline images: BI ... ID <binary> EI
    if (s.startsWith('BI', pos) && /[\s]/.test(s[pos + 2] || ' ')) {
      const ei = s.indexOf('EI', s.indexOf('ID', pos) + 2);
      pos = ei < 0 ? s.length : ei + 2;
      continue;
    }
    const [v, next] = parseValue(s, pos);
    toks.push(v);
    pos = next > pos ? next : pos + 1;
  }
  return toks;
}

const mul = (a, b) => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];

function pageText(doc, page, fontCache, depth = 0) {
  const resources = page.resources || {};
  const fontsDict = doc.get(resources.Font) || {};
  const fontFor = (name) => {
    const ref = fontsDict[name];
    const key = ref instanceof Ref ? ref.num : `${depth}:${name}`;
    if (!fontCache.has(key)) fontCache.set(key, new Font(doc, doc.get(ref)));
    return fontCache.get(key);
  };
  const xobjects = doc.get(resources.XObject) || {};
  let out = '';
  let lastX = null;
  let lastY = null;
  let lastSize = 10;
  const emit = (text, x, y, size, width) => {
    if (!text) return;
    if (lastY !== null) {
      const dy = Math.abs(y - lastY);
      const gap = x - lastX;
      if (dy > Math.max(1.5, size * 0.5)) out += /\s$/.test(out) ? '' : '\n';
      else if (gap > Math.max(size, lastSize) * 0.18 || gap < -Math.max(size, lastSize)) out += /\s$/.test(out) ? '' : ' ';
    }
    out += text;
    lastX = x + width;
    lastY = y;
    lastSize = size;
  };

  // A page's content streams form one logical stream; operators may straddle the boundary.
  const parts = [];
  for (const c of page.contents) {
    const data = doc.streamData(c instanceof Ref ? c : null);
    if (data) parts.push(data.toString('latin1'));
  }
  if (parts.length) {
    const toks = tokenizeContent(parts.join('\n'));
    resolveGuessedFonts(doc, toks, fontFor);
    let stack = [];
    let ctm = [1, 0, 0, 1, 0, 0];
    const ctmStack = [];
    let tm = [1, 0, 0, 1, 0, 0];
    let tlm = [1, 0, 0, 1, 0, 0];
    let font = null;
    let size = 10;
    let tc = 0;
    let tw = 0;
    let th = 1;
    let leading = 0;
    const show = (bytes) => {
      if (!font) font = new Font(doc, null);
      const trm = mul(tm, ctm);
      const scale = Math.hypot(trm[2], trm[3]) || 1;
      let text = '';
      let adv = 0;
      for (const g of font.glyphs(bytes)) {
        text += g.text;
        adv += ((g.width / 1000) * size + tc + (g.code === 32 && !font.twoByte ? tw : 0)) * th;
      }
      const x0 = trm[4];
      const y0 = trm[5];
      tm = mul([1, 0, 0, 1, adv, 0], tm);
      const effSize = size * scale;
      emit(text, x0, y0, effSize, adv * Math.hypot(trm[0], trm[1]) / Math.max(Math.hypot(tm[0], tm[1]), 1e-9) * Math.hypot(tm[0], tm[1]));
    };
    for (const t of toks) {
      if (!(t && typeof t === 'object' && 'op' in t)) {
        stack.push(t);
        continue;
      }
      const a = stack;
      switch (t.op) {
        case 'q': ctmStack.push(ctm); break;
        case 'Q': ctm = ctmStack.pop() || [1, 0, 0, 1, 0, 0]; break;
        case 'cm': if (a.length >= 6) ctm = mul(a.slice(-6).map(Number), ctm); break;
        case 'BT': tm = [1, 0, 0, 1, 0, 0]; tlm = tm; break;
        case 'Tf': {
          const n = a[a.length - 2];
          if (n instanceof Name) font = fontFor(n.v);
          size = Number(a[a.length - 1]) || size;
          break;
        }
        case 'Tc': tc = Number(a[a.length - 1]) || 0; break;
        case 'Tw': tw = Number(a[a.length - 1]) || 0; break;
        case 'Tz': th = (Number(a[a.length - 1]) || 100) / 100; break;
        case 'TL': leading = Number(a[a.length - 1]) || 0; break;
        case 'Td': tlm = mul([1, 0, 0, 1, Number(a[a.length - 2]) || 0, Number(a[a.length - 1]) || 0], tlm); tm = tlm; break;
        case 'TD': leading = -(Number(a[a.length - 1]) || 0); tlm = mul([1, 0, 0, 1, Number(a[a.length - 2]) || 0, Number(a[a.length - 1]) || 0], tlm); tm = tlm; break;
        case 'Tm': if (a.length >= 6) { tlm = a.slice(-6).map(Number); tm = tlm; } break;
        case 'T*': tlm = mul([1, 0, 0, 1, 0, -leading], tlm); tm = tlm; break;
        case 'Tj': show(strBytes(a[a.length - 1])); break;
        case "'": tlm = mul([1, 0, 0, 1, 0, -leading], tlm); tm = tlm; show(strBytes(a[a.length - 1])); break;
        case '"': tw = Number(a[a.length - 3]) || 0; tc = Number(a[a.length - 2]) || 0; tlm = mul([1, 0, 0, 1, 0, -leading], tlm); tm = tlm; show(strBytes(a[a.length - 1])); break;
        case 'TJ': {
          const arr = a[a.length - 1];
          if (Array.isArray(arr)) {
            for (const el of arr) {
              if (typeof el === 'number') tm = mul([1, 0, 0, 1, (-el / 1000) * size * th, 0], tm);
              else show(strBytes(el));
            }
          }
          break;
        }
        case 'Do': {
          const n = a[a.length - 1];
          const xref = n instanceof Name ? xobjects[n.v] : null;
          const xo = xref instanceof Ref ? doc.objs.get(xref.num)?.value : null;
          if (depth < 3 && xo?.Subtype instanceof Name && xo.Subtype.v === 'Form') {
            const sub = pageText(doc, { resources: doc.get(xo.Resources) || resources, contents: [xref] }, fontCache, depth + 1);
            if (sub) out += (/\s$/.test(out) || !out ? '' : '\n') + sub + '\n';
            lastY = null;
          }
          break;
        }
        default: break;
      }
      stack = [];
    }
  }
  return out;
}

/** Map typographic Unicode to plain ASCII-friendly text (ligatures, quotes, dashes, accents). */
export function normalizeExtracted(text) {
  return text
    .replace(/[ﬀ-ﬆ]/g, (c) => LIGATURES[c] || '')
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―−­]/g, '-')
    .replace(/[  -​ 　]/g, ' ')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\u0000-\u0008\u000b\u000e-\u001f�]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extract text from the first `maxPages` pages in reading order.
 * Returns { pages: string[], pageCount } where pageCount is the document's total page count.
 */
export function extractPdfPages(buf, { maxPages = 3 } = {}) {
  let doc;
  try {
    doc = new PdfDoc(buf);
  } catch {
    return { pages: [], pageCount: 0 };
  }
  const all = doc.pages();
  const fontCache = new Map();
  const pages = [];
  for (const p of all.slice(0, maxPages)) {
    try {
      pages.push(normalizeExtracted(pageText(doc, p, fontCache)));
    } catch {
      pages.push('');
    }
  }
  return { pages, pageCount: all.length };
}

