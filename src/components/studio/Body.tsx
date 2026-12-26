"use client";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { dequantize } from "@/lib/pack";
import { usePack } from "./usePack";

/** Matte shop-mannequin finish with a plain base layer drawn in the shader, so its edge stays crisp. */
function mannequinMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: "#b9b3ab", roughness: 0.62, sheen: 0.25, sheenRoughness: 0.6, sheenColor: new THREE.Color("#ffffff") });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float layer;\nvarying float vLayer;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLayer = layer;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vLayer;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        float w = max(fwidth(vLayer), 0.001);
        float covered = smoothstep(-w, w, vLayer);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.145, 0.16, 0.185), covered);`);
  };
  return m;
}

export function Body() {
  const { data } = usePack("/generated/body.bin");
  const material = useMemo(mannequinMaterial, []);
  const geometry = useMemo(() => {
    if (!data) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(dequantize(data.arrays.position), 3));
    g.setAttribute("layer", new THREE.BufferAttribute(Float32Array.from(data.arrays.layer), 1));
    g.setIndex(new THREE.BufferAttribute(data.arrays.index as Uint16Array, 1));
    g.computeVertexNormals();
    return g;
  }, [data]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return geometry ? <mesh geometry={geometry} material={material} castShadow receiveShadow /> : null;
}
