import { BodyViewer } from "@/components/BodyViewer";
import { getProfile } from "@/lib/data/site";

export default function Home() {
  const { profile } = getProfile();
  return <BodyViewer height={profile.measurements.height} className="h-[78dvh]" />;
}
