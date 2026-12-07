import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import id from "../../messages/id.json";
import pt from "../../messages/pt.json";
import tet from "../../messages/tet.json";

/** Flatten nested messages to { "Nav.home": "Home", … } */
function flatten(obj: unknown, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out[key] = v;
    else Object.assign(out, flatten(v, key));
  }
  return out;
}

/** ICU argument names used in a message: "{count, plural, …}" → "count" */
const args = (s: string) => [...new Set([...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]))].sort();

const source = flatten(en);

describe.each([
  ["tet", tet],
  ["pt", pt],
  ["id", id],
])("messages/%s.json", (_name, file) => {
  const target = flatten(file);

  it("has exactly the same keys as English", () => {
    expect(Object.keys(target).sort()).toEqual(Object.keys(source).sort());
  });

  it("has no empty values", () => {
    for (const [key, value] of Object.entries(target)) expect(value.trim(), key).not.toBe("");
  });

  it("uses the same ICU arguments as English", () => {
    for (const key of Object.keys(source)) expect(args(target[key] ?? ""), key).toEqual(args(source[key] ?? ""));
  });
});
