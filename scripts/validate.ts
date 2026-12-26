import { loadItems, loadProfile } from "../src/lib/data/load";

try {
  const { profile, source } = loadProfile();
  const items = loadItems();
  console.log(`profile ok (${source}${profile.isExample ? ", example values" : ""}), ${items.length} item(s) ok`);
} catch (e) {
  console.error("Validation failed\n" + (e instanceof Error ? e.message : e));
  process.exit(1);
}
