"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { HEAT } from "@/lib/fit/colors";
import type { SizeFit } from "@/lib/fit/engine";
import { ZONES } from "@/lib/fit/zones";
import type { GarmentMeta } from "@/lib/garment/assemble";
import { POS_SCALE } from "@/lib/pack";
import { drawGarment, weaveNormal, type GarmentLook } from "./details";
import { usePack } from "./usePack";

/** One level per zone in ZONES order; null = nothing to show for that zone. */
export type HeatLevels = (number | null)[];
const NONE = 99;
export const heatOf = (fit: SizeFit): HeatLevels => ZONES.map((id) => fit.zones.find((z) => z.id === id)?.level ?? null);

function garmentMaterial(look: GarmentLook) {
  const f = look.look;
  const m = new THREE.MeshPhysicalMaterial({
    roughness: f.roughness, sheen: f.sheen, sheenRoughness: 0.5, sheenColor: new THREE.Color(look.hex).lerp(new THREE.Color("#ffffff"), 0.35),
    clearcoat: f.clearcoat ?? 0, clearcoatRoughness: 0.5, side: THREE.DoubleSide,
  });
  const uniforms = {
    uHeat: { value: 0 },
    uLevel: { value: new Array(10).fill(NONE) as number[] },
    uRamp: { value: Object.values(HEAT).map((h) => new THREE.Color(h)) },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec3 zone; uniform float uLevel[10]; varying vec2 vHeat;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float la = uLevel[int(zone.x + 0.5)]; float lb = uLevel[int(zone.y + 0.5)];
        float ka = la > 50.0 ? 0.0 : 1.0; float kb = lb > 50.0 ? 0.0 : 1.0;
        vHeat = vec2(mix(la * ka, lb * kb, zone.z), mix(ka, kb, zone.z));`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uHeat; uniform vec3 uRamp[5]; varying vec2 vHeat;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float hx = clamp(vHeat.y > 0.01 ? vHeat.x / vHeat.y : 0.0, -2.0, 2.0);
        // flat within "good", so the colour only leaves neutral when the label does
        float ha = abs(hx);
        float hl = sign(hx) * (ha < 1.0 ? smoothstep(0.3, 0.85, ha) : ha) + 2.0;
        vec3 heat = mix(uRamp[0], uRamp[1], clamp(hl, 0.0, 1.0));
        heat = mix(heat, uRamp[2], clamp(hl - 1.0, 0.0, 1.0));
        heat = mix(heat, uRamp[3], clamp(hl - 2.0, 0.0, 1.0));
        heat = mix(heat, uRamp[4], clamp(hl - 3.0, 0.0, 1.0));
        heat = mix(vec3(0.42), heat, smoothstep(0.0, 0.6, vHeat.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, heat, uHeat);`);
  };
  return { material: m, uniforms };
}

export function Garment({ slug, size, look, heat }: { slug: string; size: number; look: GarmentLook; heat: HeatLevels | null }) {
  const { data } = usePack<GarmentMeta>(`/generated/items/${slug}.bin`);
  const invalidate = useThree((s) => s.invalidate);
  const { material, uniforms } = useMemo(() => garmentMaterial(look), [look]);
  const buttons = useRef<THREE.InstancedMesh>(null);

  const geometry = useMemo(() => {
    if (!data) return null;
    const { particle, uvd, za, zb, zw, index } = data.arrays;
    const n = particle.length;
    const g = new THREE.BufferGeometry();
    const zone = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { zone[i * 3] = za[i]; zone[i * 3 + 1] = zb[i]; zone[i * 3 + 2] = zw[i] / 255; }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uvd as Uint16Array, 2, true));
    g.setAttribute("zone", new THREE.BufferAttribute(zone, 3));
    g.setIndex(new THREE.BufferAttribute(index as Uint16Array, 1));
    return g;
  }, [data]);

  useEffect(() => {
    if (!data) return;
    const { meta, arrays } = data;
    let map: THREE.CanvasTexture | null = null;
    let gone = false;
    const paint = (swatch: HTMLImageElement | null) => {
      if (gone) return;
      map?.dispose();
      map = new THREE.CanvasTexture(drawGarment(meta, arrays.uvd, look, swatch));
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      material.map = map;
      material.needsUpdate = true;
      invalidate();
    };
    paint(null);
    if (look.pattern.src) {
      const img = new Image();
      img.onload = () => paint(img);
      img.src = look.pattern.src;
    }
    const normal = weaveNormal(look.look.weave);
    normal.repeat.set(meta.atlas.w / look.look.repeat, meta.atlas.h / look.look.repeat);
    material.normalMap = normal;
    material.normalScale.setScalar(look.look.relief);
    return () => { gone = true; map?.dispose(); normal.dispose(); };
  }, [data, look, material, invalidate]);
  useEffect(() => () => { geometry?.dispose(); }, [geometry]);
  useEffect(() => () => { material.dispose(); }, [material]);

  /* Positions live per cloth particle; `shown` eases towards the chosen size. */
  const shown = useRef<Float32Array | null>(null);
  const t = useRef(1);
  const from = useRef<Float32Array | null>(null);

  const write = useMemo(() => {
    if (!data || !geometry) return null;
    const { particle, index } = data.arrays;
    const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
    const nor = geometry.getAttribute("normal") as THREE.BufferAttribute;
    const nP = data.arrays.p0.length / 3;
    const acc = new Float32Array(nP * 3);
    return (p: Float32Array) => {
      acc.fill(0);
      for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = [particle[index[i]] * 3, particle[index[i + 1]] * 3, particle[index[i + 2]] * 3];
        const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
        const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        acc[a] += nx; acc[a + 1] += ny; acc[a + 2] += nz;
        acc[b] += nx; acc[b + 1] += ny; acc[b + 2] += nz;
        acc[c] += nx; acc[c + 1] += ny; acc[c + 2] += nz;
      }
      for (let i = 0; i < particle.length; i++) {
        const k = particle[i] * 3;
        const l = Math.hypot(acc[k], acc[k + 1], acc[k + 2]) || 1;
        pos.setXYZ(i, p[k], p[k + 1], p[k + 2]);
        nor.setXYZ(i, acc[k] / l, acc[k + 1] / l, acc[k + 2] / l);
      }
      pos.needsUpdate = nor.needsUpdate = true;
      geometry.computeBoundingSphere();
    };
  }, [data, geometry]);

  const placeButtons = useMemo(() => () => {
    const b = data?.arrays[`b${size}`];
    const mesh = buttons.current;
    if (!mesh) return;
    mesh.count = b ? b.length / 6 : 0;
    if (!b) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < mesh.count; i++) {
      const n = new THREE.Vector3(b[i * 6 + 3], b[i * 6 + 4], b[i * 6 + 5]);
      o.position.set(b[i * 6], b[i * 6 + 1], b[i * 6 + 2]).addScaledVector(n, 0.12);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [data, size]);

  useEffect(() => {
    if (!data || !write) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!shown.current || shown.current.length !== data.arrays[`p${size}`].length || still) {
      shown.current = Float32Array.from(data.arrays[`p${size}`], (x) => x / POS_SCALE);
      write(shown.current);
      t.current = 1;
      placeButtons();
    } else {
      from.current = shown.current.slice();
      t.current = 0;
    }
    invalidate();
  }, [data, write, size, invalidate, placeButtons]);

  useEffect(() => {
    if (heat) uniforms.uLevel.value = Array.from({ length: 10 }, (_, i) => heat[i] ?? NONE);
    invalidate();
  }, [heat, uniforms, invalidate]);

  useFrame((_, dt) => {
    const goal = heat ? 1 : 0;
    const h = uniforms.uHeat;
    if (Math.abs(h.value - goal) > 0.001) {
      h.value += Math.sign(goal - h.value) * Math.min(Math.abs(goal - h.value), Math.min(dt, 0.05) * 5);
      invalidate();
    }
    if (t.current < 1 && data && write && shown.current && from.current) {
      t.current = Math.min(1, t.current + Math.min(dt, 0.05) / 0.45);
      const e = 1 - (1 - t.current) ** 3;
      const goalPos = data.arrays[`p${size}`];
      const [s, f] = [shown.current, from.current];
      for (let i = 0; i < s.length; i++) s[i] = f[i] + (goalPos[i] / POS_SCALE - f[i]) * e;
      write(s);
      if (t.current === 1) placeButtons();
      invalidate();
    }
  });

  const r = look.category === "coat" ? 1.1 : 0.55;
  return geometry ? (
    <>
      <mesh geometry={geometry} material={material} castShadow receiveShadow frustumCulled={false} />
      {look.closure === "buttons" && (
        <instancedMesh ref={(m) => { buttons.current = m; placeButtons(); }} args={[undefined, undefined, 16]} castShadow frustumCulled={false}>
          <cylinderGeometry args={[r, r * 0.92, 0.22, 20]} />
          <meshStandardMaterial color={look.category === "coat" ? "#2a2623" : "#efece4"} roughness={0.35} />
        </instancedMesh>
      )}
    </>
  ) : null;
}
