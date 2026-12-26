"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

export const VIEWS = { front: 0, side: 90, back: 180 } as const;
export type View = keyof typeof VIEWS;
/** vertical framing in cm: what part of the body fills the frame */
export interface Framing { bottom: number; top: number }

const FOV = 22;

function Rig({ view, stamp, framing, reserve }: { view: View; stamp: number; framing: Framing; reserve: number }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, size, invalidate } = useThree();
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const first = useRef(true);

  useEffect(() => {
    const h = framing.top - framing.bottom;
    const aspect = size.width / size.height;
    // Fit the height, and on narrow screens also the ~115 cm arm span.
    // `reserve` pixels at the bottom belong to the camera buttons.
    const need = Math.max((h * 1.06) / (1 - reserve / size.height), 112 / aspect);
    const d = need / 2 / Math.tan((FOV * Math.PI) / 360);
    const a = (VIEWS[view] * Math.PI) / 180;
    const target = new THREE.Vector3(0, (framing.top + framing.bottom) / 2 - (need * reserve) / size.height / 2, 0);
    goal.current = { target, pos: new THREE.Vector3(Math.sin(a) * d, target.y + d * 0.03, Math.cos(a) * d) };
    const still = first.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still && controls.current) {
      camera.position.copy(goal.current.pos);
      controls.current.target.copy(target);
      controls.current.update();
      goal.current = null;
      first.current = false;
    }
    invalidate();
  }, [view, stamp, framing.top, framing.bottom, size.width, size.height, reserve, camera, invalidate]);

  useFrame((_, dt) => {
    const g = goal.current;
    const c = controls.current;
    if (!g || !c) return;
    const k = 1 - Math.exp(-7 * Math.min(dt, 0.05));
    // Move around the body on an arc rather than through it.
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(c.target));
    const to = new THREE.Spherical().setFromVector3(g.pos.clone().sub(g.target));
    let turn = to.theta - from.theta;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    from.theta += turn * k;
    from.phi += (to.phi - from.phi) * k;
    from.radius += (to.radius - from.radius) * k;
    c.target.lerp(g.target, k);
    camera.position.setFromSpherical(from).add(c.target);
    c.update();
    if (Math.abs(turn) < 0.002 && Math.abs(to.radius - from.radius) < 0.3 && c.target.distanceTo(g.target) < 0.1) goal.current = null;
    invalidate();
  });

  return (
    <OrbitControls
      ref={controls}
      enablePan={false}
      minDistance={90}
      maxDistance={900}
      minPolarAngle={0.5}
      maxPolarAngle={1.75}
      onStart={() => { goal.current = null; }}
    />
  );
}

/** Tells the screenshot script that a frame with all meshes has been drawn. */
function ReadyFlag({ ready }: { ready: boolean }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => {
      gl.render(scene, camera);
      gl.domElement.closest("[data-studio]")?.setAttribute("data-ready", "true");
    }, 60);
    return () => clearTimeout(id);
  }, [ready, gl, scene, camera]);
  return null;
}

export function Studio({ children, framing, initialView = "front", ready = true, label, className = "", controls = true }: {
  children: ReactNode;
  framing: Framing;
  initialView?: View;
  ready?: boolean;
  label: string;
  className?: string;
  controls?: boolean;
}) {
  const [view, setView] = useState<{ v: View; stamp: number }>({ v: initialView, stamp: 0 });
  return (
    <div data-studio className={`relative ${className}`}>
      <Canvas
        shadows="percentage"
        dpr={[1, 2]}
        frameloop="demand"
        camera={{ fov: FOV, near: 20, far: 2000, position: [0, 95, 500] }}
        gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.95 }}
        role="img"
        aria-label={label}
        fallback={<p className="p-6">This browser cannot show 3D. Try one with WebGL switched on.</p>}
      >
        <color attach="background" args={["#dfe4e6"]} />
        <Rig view={view.v} stamp={view.stamp} framing={framing} reserve={controls ? 60 : 0} />
        <Environment resolution={128} frames={1}>
          <color attach="background" args={["#4d5257"]} />
          <Lightformer form="rect" intensity={2.2} position={[-4, 3, 4]} scale={[4, 6, 1]} />
          <Lightformer form="rect" intensity={0.7} position={[5, 2, 2]} scale={[3, 6, 1]} />
          <Lightformer form="rect" intensity={2.0} position={[2, 3, -5]} scale={[5, 5, 1]} />
          <Lightformer form="rect" intensity={0.8} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
        </Environment>
        <directionalLight
          position={[-170, 330, 260]}
          intensity={1.5}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-normalBias={0.7}
          shadow-camera-left={-100}
          shadow-camera-right={100}
          shadow-camera-top={120}
          shadow-camera-bottom={-140}
          shadow-camera-near={50}
          shadow-camera-far={800}
        />
        {children}
        <ContactShadows position={[0, 0.05, 0]} scale={190} far={60} blur={2.2} opacity={0.42} resolution={512} frames={1} key={String(ready)} />
        <ReadyFlag ready={ready} />
      </Canvas>
      {controls && (
        <div className="absolute inset-x-0 bottom-3 flex justify-center" data-chrome>
          <div role="group" aria-label="Camera" className="flex rounded-full bg-chalk p-1 text-sm">
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <button
                key={v}
                type="button"
                data-view={v}
                aria-pressed={view.v === v}
                onClick={() => setView((s) => ({ v, stamp: s.stamp + 1 }))}
                className="min-h-10 rounded-full px-4 capitalize aria-pressed:bg-ink aria-pressed:text-chalk"
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export const Disclaimer = ({ className = "" }: { className?: string }) => (
  <p className={`text-sm text-thread ${className}`}>Approximation – real fit depends on cut, fabric and posture.</p>
);
