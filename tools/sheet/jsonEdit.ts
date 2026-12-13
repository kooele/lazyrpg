// Small in-place edits to a hand-formatted JSON file: find a value by its path, then set, add or remove one member of
// an object, leaving the rest of the text (line breaks, spacing, key order, _comments) as it was.

export interface Span { start: number; end: number }
interface Member { key: string; keyStart: number; value: Span }

const isWs = (c: string) => c === ' ' || c === '\n' || c === '\r' || c === '\t';
const skipWs = (t: string, i: number) => {
  while (i < t.length && isWs(t[i])) i++;
  return i;
};

/** The end (exclusive) of the JSON value starting at `i`. */
function valueEnd(t: string, i: number): number {
  const c = t[i];
  if (c === '"') {
    for (let j = i + 1; j < t.length; j++) {
      if (t[j] === '\\') j++;
      else if (t[j] === '"') return j + 1;
    }
    throw new Error(`Unterminated string at ${i}`);
  }
  if (c === '{' || c === '[') {
    let depth = 0;
    for (let j = i; j < t.length; j++) {
      const d = t[j];
      if (d === '"') j = valueEnd(t, j) - 1;
      else if (d === '{' || d === '[') depth++;
      else if (d === '}' || d === ']') {
        depth--;
        if (depth === 0) return j + 1;
      }
    }
    throw new Error(`Unclosed ${c} at ${i}`);
  }
  let j = i;
  while (j < t.length && !',}]'.includes(t[j]) && !isWs(t[j])) j++;
  return j;
}

/** The members of the object at `span`, in order. */
export function members(t: string, span: Span): Member[] {
  const out: Member[] = [];
  let i = skipWs(t, span.start + 1);
  while (t[i] !== '}') {
    const keyStart = i;
    const keyEnd = valueEnd(t, i);
    const key = JSON.parse(t.slice(keyStart, keyEnd)) as string;
    i = skipWs(t, keyEnd);
    if (t[i] !== ':') throw new Error(`Expected : after "${key}"`);
    const vs = skipWs(t, i + 1);
    const ve = valueEnd(t, vs);
    out.push({ key, keyStart, value: { start: vs, end: ve } });
    i = skipWs(t, ve);
    if (t[i] === ',') i = skipWs(t, i + 1);
  }
  return out;
}

function elements(t: string, span: Span): Span[] {
  const out: Span[] = [];
  let i = skipWs(t, span.start + 1);
  while (t[i] !== ']') {
    const e = valueEnd(t, i);
    out.push({ start: i, end: e });
    i = skipWs(t, e);
    if (t[i] === ',') i = skipWs(t, i + 1);
  }
  return out;
}

/** The span of the value at `path` (object keys and list indexes). */
export function find(t: string, path: (string | number)[]): Span {
  let span: Span = { start: skipWs(t, 0), end: valueEnd(t, skipWs(t, 0)) };
  for (const seg of path) {
    if (typeof seg === 'number') {
      const e = elements(t, span)[seg];
      if (!e) throw new Error(`No element ${seg} in ${path.join('.')}`);
      span = e;
    } else {
      const m = members(t, span).find((x) => x.key === seg);
      if (!m) throw new Error(`No "${seg}" in ${path.join('.')}`);
      span = m.value;
    }
  }
  return span;
}

/** JSON on one line, spaced like the data files: { "a": 1, "b": [1, 2] }. */
export function inline(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(inline).join(', ')}]`;
  if (v !== null && typeof v === 'object') {
    const e = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
    return e.length ? `{ ${e.map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')} }` : '{}';
  }
  return JSON.stringify(v);
}

/** Sets `key` in the object at `path` to `value` (replacing it, or adding it after the last member); undefined removes it. */
export function setMember(t: string, path: (string | number)[], key: string, value: unknown): string {
  const obj = find(t, path);
  const ms = members(t, obj);
  const idx = ms.findIndex((m) => m.key === key);
  if (value === undefined) {
    if (idx < 0) return t;
    if (ms.length === 1) return t.slice(0, obj.start) + '{}' + t.slice(obj.end);
    // Remove from the end of the member before (or, for the first, up to the next key).
    const from = idx > 0 ? ms[idx - 1].value.end : ms[idx].keyStart;
    const to = idx > 0 ? ms[idx].value.end : ms[idx + 1].keyStart;
    return t.slice(0, from) + t.slice(to);
  }
  const text = inline(value);
  if (idx >= 0) return t.slice(0, ms[idx].value.start) + text + t.slice(ms[idx].value.end);
  if (!ms.length) return t.slice(0, obj.start) + `{ ${JSON.stringify(key)}: ${text} }` + t.slice(obj.end);
  const at = ms[ms.length - 1].value.end;
  return t.slice(0, at) + `, ${JSON.stringify(key)}: ${text}` + t.slice(at);
}

/** Replaces the value at `path`. */
export function setValue(t: string, path: (string | number)[], value: unknown): string {
  const s = find(t, path);
  return t.slice(0, s.start) + inline(value) + t.slice(s.end);
}

/** Removes element `index` of the list at `path`, with the comma and line break before it. */
export function removeElement(t: string, path: (string | number)[], index: number): string {
  const list = find(t, path);
  const es = elements(t, list);
  if (index > 0) return t.slice(0, es[index - 1].end) + t.slice(es[index].end);
  return es.length === 1 ? t.slice(0, list.start) + '[]' + t.slice(list.end) : t.slice(0, es[0].start) + t.slice(es[1].start);
}

/** Adds `text` (already formatted) as the last element of the list at `path`, on its own line like the one before. */
export function appendElementText(t: string, path: (string | number)[], text: string): string {
  const list = find(t, path);
  const es = elements(t, list);
  if (!es.length) return t.slice(0, list.start) + `[${text}]` + t.slice(list.end);
  const last = es[es.length - 1];
  const lineStart = t.lastIndexOf('\n', last.start) + 1;
  const indent = t.slice(lineStart, last.start);
  const sep = /^\s*$/.test(indent) ? `,\n${indent}` : ', ';
  return t.slice(0, last.end) + sep + text + t.slice(last.end);
}
