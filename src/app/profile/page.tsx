import type { Metadata } from "next";
import { BodyViewer } from "@/components/BodyViewer";
import type { MeasureKey } from "@/lib/body/measure";
import { getBody, getProfile } from "@/lib/data/site";

export const metadata: Metadata = { title: "Profile" };

const LABEL: Partial<Record<MeasureKey, string>> = {
  height: "Height", weight: "Weight", neck: "Neck", shoulderWidth: "Shoulder width", chest: "Chest", waist: "Waist",
  hips: "Hips", armLength: "Arm length", upperArm: "Upper arm", inseam: "Inseam", thigh: "Thigh", calf: "Calf",
};
const PREF = { tops: "Tops", outerwear: "Jackets and coats", trousers: "Trousers and shorts", dresses: "Dresses and skirts" } as const;

export default function ProfilePage() {
  const { profile } = getProfile();
  const { report } = getBody();
  const worst = report.filter((r) => r.key !== "weight").reduce((a, b) => (Math.abs(b.diff) > Math.abs(a.diff) ? b : a));
  const mm = Math.abs(worst.diff * 10);
  return (
    <div className="sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-10 sm:px-8">
      <div className="sm:sticky sm:top-4 sm:self-start">
        <BodyViewer height={profile.measurements.height} className="h-[68dvh] sm:h-[calc(100dvh-9rem)]" />
      </div>
      <div className="px-4 py-8 sm:px-0">
        <h1 className="display text-[clamp(2.1rem,10.4vw,3rem)] sm:text-[clamp(2.4rem,5vw,4.5rem)]">Measurements</h1>
        <p className="mt-4 max-w-prose">
          Last measured {new Date(profile.updated).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}.
          {" "}The 3D body is measured back with a virtual tape: {mm < 1 ? "every length is within 1 mm of the profile" : `the largest gap is ${mm.toFixed(0)} mm, at the ${LABEL[worst.key]?.toLowerCase()}`}.
        </p>
        <table className="figure mt-8 w-full max-w-xl text-left">
          <thead className="text-sm text-thread">
            <tr><th className="pb-2 font-normal">Measure</th><th className="pb-2 text-right font-normal">You</th><th className="pb-2 text-right font-normal">3D body</th><th className="pb-2 text-right font-normal">Off by</th></tr>
          </thead>
          <tbody>
            {report.map((r) => {
              const unit = r.key === "weight" ? "kg" : "cm";
              return (
                <tr key={r.key}>
                  <th className="py-1.5 font-normal">{LABEL[r.key] ?? r.key}</th>
                  <td className="py-1.5 text-right text-xl font-semibold">{r.target} <span className="text-sm font-normal">{unit}</span></td>
                  <td className="py-1.5 text-right">{r.actual.toFixed(1)}</td>
                  <td className="py-1.5 text-right">{Math.abs(r.diff).toFixed(1)}</td>
                </tr>
              );
            })}
            {profile.measurements.shoeSizeEU && (
              <tr><th className="py-1.5 font-normal">Shoe size</th><td className="py-1.5 text-right text-xl font-semibold">{profile.measurements.shoeSizeEU} <span className="text-sm font-normal">EU</span></td><td /><td /></tr>
            )}
          </tbody>
        </table>

        <h2 className="mt-12 text-2xl font-semibold tracking-tight">How you like things to fit</h2>
        <dl className="mt-4 grid max-w-xl grid-cols-[1fr_auto] gap-y-2">
          {(Object.keys(PREF) as (keyof typeof PREF)[]).map((k) => (
            <div key={k} className="contents"><dt>{PREF[k]}</dt><dd className="text-right font-semibold capitalize">{profile.fitPreference[k]}</dd></div>
          ))}
        </dl>

        <h2 className="mt-12 text-2xl font-semibold tracking-tight">History</h2>
        {profile.history.length === 0 ? (
          <p className="mt-3 max-w-prose">No earlier measurements yet. When you update the profile, move the old values into <code className="font-sans font-semibold">history</code>.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {profile.history.map((h) => (
              <li key={h.date}>
                <span className="figure font-semibold">{h.date}</span>
                <span className="block">{Object.entries(h.measurements).map(([k, v]) => `${LABEL[k as MeasureKey] ?? k} ${v}`).join(", ")}</span>
                {h.note && <span className="block text-thread">{h.note}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
