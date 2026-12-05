/** يستخرج JSON من رد الموديل حتى لو لفّه في ``` */
export function parseModelJson<T = Record<string, unknown>>(raw: string): T | null {
  const clean = raw.replace(/^```(json)?/m, '').replace(/```\s*$/m, '');
  const a = clean.indexOf('{');
  const b = clean.lastIndexOf('}');
  if (a < 0 || b < a) return null;
  try {
    return JSON.parse(clean.slice(a, b + 1)) as T;
  } catch {
    return null;
  }
}
