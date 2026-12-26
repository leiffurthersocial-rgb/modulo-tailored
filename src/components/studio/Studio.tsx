"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { Framing } from "@/lib/garment/look";

export const VIEWS = { front: 0, side: 90, back: 180 } as const;
export type View = keyof typeof VIEWS;

const FOV = 22;

function Rig({ view, stamp, framing, reserve, width, turn }: { view: View; stamp: number; framing: Framing; reserve: number; width: number; turn: boolean }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, size, invalidate } = useThree();
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const first = useRef(true);

  useEffect(() => {
    const h = framing.top - framing.bottom;
    const aspect = size.width / size.height;
    // Fit the height, and on narrow screens also the width of the figure.
    // `reserve` pixels at the bottom belong to the camera buttons.
    const need = Math.max((h * 1.06) / (1 - reserve / size.height), width / aspect);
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
  }, [view, stamp, framing.top, framing.bottom, size.width, size.height, reserve, width, camera, invalidate]);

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
      enableRotate={turn}
      enableZoom={turn}
      minDistance={90}
      maxDistance={900}
      minPolarAngle={0.5}
      maxPolarAngle={1.75}
      onStart={() => { goal.current = null; }}
    />
  );
}

/** Several figures in a row: they turn together on their own axes while the camera stays put. */
function Turntables({ view, stamp, spacing, labels, top, children }: { view: View; stamp: number; spacing: number; labels: RefObject<(HTMLElement | null)[]>; top: number; children: ReactNode[] }) {
  const { gl, invalidate, camera, size } = useThree();
  const at = useRef(new THREE.Vector3());
  const groups = useRef<(THREE.Group | null)[]>([]);
  const angle = useRef({ now: 0, goal: 0 });
  useEffect(() => {
    const goal = (-VIEWS[view] * Math.PI) / 180;
    const a = angle.current;
    a.goal = a.now + Math.atan2(Math.sin(goal - a.now), Math.cos(goal - a.now));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) a.now = a.goal;
    invalidate();
  }, [view, stamp, invalidate]);
  useEffect(() => {
    const el = gl.domElement;
    let last: number | null = null;
    const down = (e: PointerEvent) => { last = e.clientX; el.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (last === null) return;
      angle.current.goal = angle.current.now += (e.clientX - last) * 0.01;
      last = e.clientX;
      invalidate();
    };
    const up = () => { last = null; };
    el.style.touchAction = "pan-y";
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => { el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
  }, [gl, invalidate]);
  useFrame((_, dt) => {
    const a = angle.current;
    if (Math.abs(a.goal - a.now) > 0.002) { a.now += (a.goal - a.now) * (1 - Math.exp(-7 * Math.min(dt, 0.05))); invalidate(); }
    groups.current.forEach((g, i) => {
      if (!g) return;
      g.rotation.y = a.now;
      const el = labels.current[i];
      if (!el) return;
      // each label sits just above its figure, or at the top edge if the head is out of frame
      const v = at.current.set((i - (children.length - 1) / 2) * spacing, top, 0).project(camera);
      const y = Math.max(8, ((1 - v.y) / 2) * size.height - el.offsetHeight - 6);
      el.style.transform = `translate(${((v.x + 1) / 2) * size.width}px, ${y}px) translateX(-50%)`;
      el.style.visibility = "visible";
    });
  });
  return children.map((child, i) => (
    <group key={i} position={[(i - (children.length - 1) / 2) * spacing, 0, 0]}>
      <group ref={(g) => { groups.current[i] = g; }}>{child}</group>
    </group>
  ));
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

/** cm between figures shown side by side */
const SPACING = 86;

export function Studio({ children, captions, framing, initialView = "front", ready = true, label, className = "", controls = true }: {
  /** one figure to walk around, or several to compare */
  children: ReactNode | ReactNode[];
  /** needed with several figures: what to write under each */
  captions?: ReactNode[];
  framing: Framing;
  initialView?: View;
  ready?: boolean;
  label: string;
  className?: string;
  controls?: boolean;
}) {
  const row = Array.isArray(children) && captions ? children : null;
  const width = row ? (row.length - 1) * SPACING + 122 : 112;
  const labels = useRef<(HTMLElement | null)[]>([]);
  const frame = row ? { ...framing, top: framing.top + 8 } : framing;
  const [view, setView] = useState<{ v: View; stamp: number }>({ v: initialView, stamp: 0 });
  // the wanted view can arrive a moment later, from the address bar
  useEffect(() => { setView((s) => (s.v === initialView ? s : { v: initialView, stamp: s.stamp + 1 })); }, [initialView]);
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
        {row ? <Rig key="row" view="front" stamp={0} framing={frame} reserve={controls ? 60 : 0} width={width} turn={false} /> : <Rig key="one" view={view.v} stamp={view.stamp} framing={frame} reserve={controls ? 60 : 0} width={width} turn />}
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
          key={width}
          shadow-mapSize={[2048, 2048]}
          shadow-normalBias={0.7}
          shadow-camera-left={-width / 2 - 45}
          shadow-camera-right={width / 2 + 45}
          shadow-camera-top={120}
          shadow-camera-bottom={-140}
          shadow-camera-near={50}
          shadow-camera-far={800}
        />
        {row ? <Turntables view={view.v} stamp={view.stamp} spacing={SPACING} labels={labels} top={framing.headTop ?? framing.top}>{row}</Turntables> : children}
        <ContactShadows position={[0, 0.05, 0]} scale={row ? width + 120 : 190} far={60} blur={2.2} opacity={0.42} resolution={512} />
        <ReadyFlag ready={ready} />
      </Canvas>
      {row && captions?.map((c, i) => <div key={i} ref={(el) => { labels.current[i] = el; }} className="pointer-events-none invisible absolute left-0 top-0">{c}</div>)}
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
