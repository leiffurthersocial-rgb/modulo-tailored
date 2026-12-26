import { describe, expect, test } from "vitest";
import { fitItem, girthAt, summarise, waistbandHeight, type FitReport, type ZoneId } from "@/lib/fit/engine";
import { resolveSize } from "@/lib/fit/garment";
import { body, make, tee, trousers } from "./fixtures";

const zone = (r: FitReport, size: string, id: ZoneId) => r.sizes.find((s) => s.label === size)!.zones.find((z) => z.id === id)!;
const tees = [tee("S", 98), tee("M", 104), tee("L", 110), tee("XL", 118)];

describe("zones", () => {
  test("difference is garment minus body, in cm", () => {
    const z = zone(fitItem(make({ sizes: tees }), body, "regular"), "M", "chest");
    expect(z).toMatchObject({ body: 94, garment: 104, diff: 10, verdict: "good", label: "good", estimated: false });
  });
  test("labels run from too tight to too loose as sizes grow", () => {
    const r = fitItem(make({ sizes: [tee("A", 88), tee("B", 99), tee("C", 104), tee("D", 111), tee("E", 122)] }), body, "regular");
    expect(["A", "B", "C", "D", "E"].map((s) => zone(r, s, "chest").verdict)).toEqual(["too-tight", "snug", "good", "relaxed", "too-loose"]);
  });
  test("levels never decrease when the garment gets bigger", () => {
    const sizes = Array.from({ length: 40 }, (_, i) => tee(`${i}`, 88 + i));
    const levels = fitItem(make({ sizes }), body, "regular").sizes.map((s) => s.zones.find((z) => z.id === "chest")!.level);
    levels.slice(1).forEach((l, i) => expect(l).toBeGreaterThanOrEqual(levels[i]));
  });
  test("lengths read as short and long, not tight and loose", () => {
    const r = fitItem(make({ category: "jeans", fabric: { kind: "denim", composition: "cotton", stretchPct: 0 }, sizes: [trousers("short", 81, { inseam: 72 }), trousers("long", 81, { inseam: 88 })] }), body, "regular");
    expect(zone(r, "short", "inseam").label).toBe("too short");
    expect(zone(r, "long", "inseam").label).toBe("too long");
  });
  test("a dropped shoulder lengthens the sleeve", () => {
    const mk = (shoulder: number) => fitItem(make({ category: "sweater", sizes: [tee("M", 106, { shoulder, sleeve: 58 })] }), body, "regular");
    expect(zone(mk(50), "M", "sleeve").garment - zone(mk(42), "M", "sleeve").garment).toBeCloseTo(4);
  });
});

describe("recommendation", () => {
  test("picks the size closest to the intended room", () => expect(fitItem(make({ sizes: tees }), body, "regular").recommended).toBe("M"));
  test("preference shifts the choice", () => {
    const pick = (["slim", "regular", "relaxed", "oversized"] as const).map((p) => tees.findIndex((t) => t.label === fitItem(make({ sizes: tees }), body, p).recommended));
    expect([...pick].sort()).toEqual(pick); // never a smaller size for a looser preference
    expect(pick[3]).toBeGreaterThan(pick[0]);
  });
  test("an oversized cut is allowed to be big", () => {
    const sizes = [tee("S", 112, { shoulder: 48 }), tee("M", 119, { shoulder: 50 }), tee("L", 126, { shoulder: 52 })];
    const big = fitItem(make({ fit: { intended: "oversized", description: "", runs: 0 }, sizes }), body, "oversized");
    expect(zone(big, big.recommended, "chest").verdict).toBe("good");
    expect(zone(fitItem(make({ sizes }), body, "regular"), "L", "chest").verdict).toBe("too-loose");
  });
  test("prefers wearable over closer but too tight", () => {
    const r = fitItem(make({ category: "shirt", fabric: { kind: "poplin", composition: "cotton", stretchPct: 0 }, sizes: [tee("tight", 96), tee("big", 126)] }), body, "slim");
    expect(r.sizes[0].wearable).toBe(false);
    expect(r.recommended).toBe("big");
  });
  test("says so when nothing fits", () => {
    const r = fitItem(make({ sizes: [tee("XXS", 80), tee("XS", 84)] }), body, "regular");
    expect(r.recommended).toBe("XS"); // the least bad one, even when all are far too small
    expect(fitItem(make({ sizes: [tee("XXS", 50), tee("XS", 60)] }), body, "regular").recommended).toBe("XS");
    expect(r.confidence).toBe("low");
    expect(r.confidenceReasons.join(" ")).toContain("No size in the chart really fits");
  });
  test("does not depend on the order of the size chart", () => {
    const a = fitItem(make({ sizes: tees }), body, "regular");
    const b = fitItem(make({ sizes: [...tees].reverse() }), body, "regular");
    expect(a.recommended).toBe(b.recommended);
    expect(a.confidence).toBe(b.confidence);
  });
});

describe("stretch", () => {
  const jeans = (stretchPct: number) => fitItem(make({ category: "jeans", fabric: { kind: "denim", composition: "", stretchPct }, sizes: [trousers("29", 76, { hips: 95, thigh: 55 })] }), body, "slim");
  test("rigid cloth smaller than the body is too tight, stretch cloth is not", () => {
    expect(zone(jeans(0), "29", "hips").verdict).toBe("too-tight");
    expect(zone(jeans(25), "29", "hips").verdict).toBe("snug");
  });
});

describe("waistband", () => {
  test("is compared with the body where it really sits", () => {
    const low = fitItem(make({ category: "trousers", sizes: [trousers("M", 85, { rise: 22 })] }), body, "regular");
    const high = fitItem(make({ category: "trousers", sizes: [trousers("M", 85, { rise: 32 })] }), body, "regular");
    expect(zone(low, "M", "waist").body).toBeGreaterThan(zone(high, "M", "waist").body);
    expect(zone(low, "M", "waist").body).toBeCloseTo(girthAt(body, waistbandHeight(22)), 0);
  });
});

describe("estimates", () => {
  const bodyChart = make({ sizes: [{ label: "S", body: { chest: [86, 91] } }, { label: "M", body: { chest: [92, 97] } }, { label: "L", body: { chest: [98, 104] } }] });
  test("body charts recommend the size whose range you are in", () => expect(fitItem(bodyChart, body, "regular").recommended).toBe("M"));
  test("everything derived is flagged", () => {
    const r = fitItem(bodyChart, body, "regular");
    expect(r.sizes[1].zones.every((z) => z.estimated)).toBe(true);
    expect(r.confidence).not.toBe("high");
    expect(r.reasons[0]).toContain("(estimated)");
  });
  test("published garment numbers are never changed", () => {
    const item = make({ fit: { intended: "regular", description: "", runs: -1 }, sizes: [tee("M", 104.5)] });
    const r = resolveSize(item, item.sizeChart.sizes[0]);
    expect(r.measures.chest).toBe(104.5);
    expect(r.estimated.has("chest")).toBe(false);
    expect(r.estimated.has("cuff")).toBe(true);
  });
  test("'runs small' moves body-chart sizes up", () => {
    const small = make({ fit: { intended: "regular", description: "", runs: -1 }, sizes: bodyChart.sizeChart.sizes });
    expect(resolveSize(small, small.sizeChart.sizes[1]).measures.chest).toBeLessThan(resolveSize(bodyChart, bodyChart.sizeChart.sizes[1]).measures.chest!);
  });
  test("a size without the key measurement is refused, not guessed", () => {
    const item = make({ sizes: [{ label: "M", garment: { length: 70 } }] });
    expect(() => fitItem(item, body, "regular")).toThrow(/needs a chest measurement/);
  });
});

test("reasons and summary are plain sentences", () => {
  const r = fitItem(make({ sizes: tees }), body, "regular");
  expect(r.reasons).toContain("Chest is good: 10 cm of room.");
  expect(summarise(r).length).toBeGreaterThan(5);
  expect(r).toEqual(fitItem(make({ sizes: tees }), body, "regular"));
});
