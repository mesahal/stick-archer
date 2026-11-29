/**
 * Make a loaded save fit the shape of its defaults (QA B4): a save can be valid JSON yet hold the
 * wrong types (an older format, a bug, a hand edit), and screens assume the shape. Values whose
 * type matches the default are kept, anything else falls back to the default; keys the defaults
 * don't know are kept as they are.
 *
 * - default `null` (e.g. `activeMatchId`): any value except an array is kept.
 * - default array of `null`s (chest slots): each entry must be `null` or a plain object.
 * - default empty array (lists of ids, queued matches): entries that are `null`/`undefined` are dropped.
 * - default array of values (deal flags): each entry is conformed to the first default entry.
 */
export function conform<T>(value: unknown, fallback: T): T {
  return fit(value, fallback) as T;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function clone<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}

function fit(v: unknown, d: unknown): unknown {
  if (d === null) return v === undefined || Array.isArray(v) ? null : v;
  if (Array.isArray(d)) {
    if (!Array.isArray(v)) return clone(d);
    if (d.length === 0) return v.filter((x) => x !== null && x !== undefined);
    if (d[0] === null) return d.map((_, i) => (isPlainObject(v[i]) ? v[i] : null));
    return d.map((x, i) => fit(v[i], x));
  }
  if (isPlainObject(d)) {
    if (!isPlainObject(v)) return clone(d);
    const out: Record<string, unknown> = { ...v };
    for (const k of Object.keys(d)) out[k] = fit(v[k], d[k]);
    return out;
  }
  if (typeof d === 'number') return typeof v === 'number' && Number.isFinite(v) ? v : d;
  return typeof v === typeof d ? v : d;
}
