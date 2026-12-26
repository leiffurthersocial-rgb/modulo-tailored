"use client";
import { Body } from "./studio/Body";
import { Disclaimer, Studio } from "./studio/Studio";
import { usePack } from "./studio/usePack";

export function BodyViewer({ height, className }: { height: number; className?: string }) {
  const { data, failed } = usePack("/generated/body.bin");
  return (
    <figure>
      <Studio label="3D mannequin built from the profile measurements" framing={{ bottom: -4, top: height + 4, headTop: height }} ready={!!data} className={className}>
        <Body />
      </Studio>
      {failed && <p className="p-4">The body model did not load. Reload the page to try again.</p>}
      <figcaption className="px-4 pt-2 sm:px-0"><Disclaimer /></figcaption>
    </figure>
  );
}
