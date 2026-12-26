import { z } from "zod";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { itemSchema, profileSchema, type Item, type Profile } from "./schema";

const ROOT = process.cwd();
const json = (p: string) => JSON.parse(readFileSync(p, "utf8"));

/** Says which field is wrong in plain lines instead of a JSON dump. */
function readProfile(raw: () => unknown, source: string): { profile: Profile; source: string } {
  let data: unknown;
  try { data = raw(); } catch (e) { throw new Error(`${source} is not valid JSON: ${(e as Error).message}`); }
  const r = profileSchema.safeParse(data);
  if (!r.success) throw new Error(`${source}\n${z.prettifyError(r.error)}`);
  return { profile: r.data, source };
}

/**
 * Where the measurements come from, first match wins:
 *  1. PROFILE_JSON environment variable (e.g. set in Vercel, never in the repo)
 *  2. data/profile.local.json (git-ignored)
 *  3. data/profile.json (committed)
 */
export function loadProfile(): { profile: Profile; source: string } {
  const local = join(ROOT, "data/profile.local.json");
  if (process.env.PROFILE_JSON?.trim()) return readProfile(() => JSON.parse(process.env.PROFILE_JSON!), "PROFILE_JSON");
  if (existsSync(local)) return readProfile(() => json(local), "data/profile.local.json");
  return readProfile(() => json(join(ROOT, "data/profile.json")), "data/profile.json");
}

export function loadItems(): Item[] {
  const dir = join(ROOT, "data/items");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const r = itemSchema.safeParse(json(join(dir, f)));
      if (!r.success) throw new Error(`data/items/${f}\n${r.error.issues.map((i) => `  ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n")}`);
      if (r.data.slug !== f.slice(0, -5)) throw new Error(`data/items/${f}: slug "${r.data.slug}" must match the file name`);
      return r.data;
    })
    .sort((a, b) => b.added.localeCompare(a.added) || a.slug.localeCompare(b.slug));
}
