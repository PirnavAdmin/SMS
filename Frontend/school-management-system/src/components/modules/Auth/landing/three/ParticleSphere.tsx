import React, { memo, useRef, useMemo, useEffect, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/*  GPU-Driven 3D Particle Sphere + Floating 3D Educational Objects    */
/*  - Zero CPU buffer writes per frame                                */
/*  - Smooth independent float/orbit speeds + cursor parallax          */
/*  - Monotonic delta time + hardware-adaptive particles               */
/*  - Pauses rendering when off-screen or tab hidden                   */
/* ------------------------------------------------------------------ */

const IS_LOW_TIER =
  typeof navigator !== 'undefined' &&
  ((navigator.hardwareConcurrency ?? 8) <= 4 ||
    (((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8) <= 4));

const IS_FINE_POINTER =
  typeof window !== 'undefined' &&
  window.matchMedia?.('(pointer: fine)').matches !== false;

const SHELL_COUNT = IS_LOW_TIER ? 520 : 850;
const DUST_COUNT = IS_LOW_TIER ? 65 : 100;

// Shared prebuilt geometries & fast MeshPhongMaterials (reused across mounts, zero PBR stalls)
const ORBIT_DOT_GEO = new THREE.SphereGeometry(0.045, 10, 10);
const CAP_MORTAR_GEO = new THREE.BoxGeometry(0.58, 0.045, 0.58);
const CAP_CROWN_GEO = new THREE.CylinderGeometry(0.2, 0.23, 0.22, 14);
const CAP_TASSEL_GEO = new THREE.CylinderGeometry(0.015, 0.03, 0.24, 8);
const BOOK_COVER_GEO = new THREE.BoxGeometry(0.44, 0.56, 0.1);
const BOOK_PAGES_GEO = new THREE.BoxGeometry(0.4, 0.52, 0.07);
const BOOK_RIBBON_GEO = new THREE.BoxGeometry(0.03, 0.56, 0.01);
const PENCIL_BODY_GEO = new THREE.CylinderGeometry(0.05, 0.05, 0.65, 6);
const PENCIL_FERRULE_GEO = new THREE.CylinderGeometry(0.052, 0.052, 0.08, 10);
const PENCIL_TIP_GEO = new THREE.ConeGeometry(0.05, 0.16, 6);
const RULER_GEO = new THREE.BoxGeometry(0.68, 0.15, 0.025);
const ATOM_CORE_GEO = new THREE.SphereGeometry(0.09, 12, 12);
const ATOM_RING_GEO = new THREE.TorusGeometry(0.26, 0.012, 6, 26);

const PAPER_PLANE_GEO = (() => {
  const geo = new THREE.BufferGeometry();
  const vertices = new Float32Array([
    0, 0, 0.35,   -0.28, 0.06, -0.25,   -0.04, 0, -0.2,
    0, 0, 0.35,   0.04, 0, -0.2,        0.28, 0.06, -0.25,
    0, 0, 0.35,   0, -0.1, -0.2,        -0.04, 0, -0.2,
    0, 0, 0.35,   0.04, 0, -0.2,        0, -0.1, -0.2,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
})();

const CAP_MORTAR_MAT = new THREE.MeshPhongMaterial({ color: '#06283d', emissive: '#087bae', emissiveIntensity: 0.22, specular: '#38bdf8', shininess: 48 });
const CAP_CROWN_MAT = new THREE.MeshPhongMaterial({ color: '#087bae', specular: '#7dd3fc', shininess: 40 });
const GOLD_ACCENT_MAT = new THREE.MeshPhongMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 0.32, shininess: 45 });
const BOOK_COVER_MAT = new THREE.MeshPhongMaterial({ color: '#0284c7', emissive: '#0284c7', emissiveIntensity: 0.22, shininess: 40 });
const BOOK_PAGES_MAT = new THREE.MeshPhongMaterial({ color: '#e2e8f0', shininess: 15 });
const PENCIL_BODY_MAT = new THREE.MeshPhongMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 0.2, shininess: 35 });
const PENCIL_FERRULE_MAT = new THREE.MeshPhongMaterial({ color: '#94a3b8', specular: '#ffffff', shininess: 85 });
const PENCIL_TIP_MAT = new THREE.MeshPhongMaterial({ color: '#fde68a', shininess: 20 });
const PAPER_PLANE_MAT = new THREE.MeshPhongMaterial({ color: '#22d3ee', emissive: '#0284c7', emissiveIntensity: 0.35, side: THREE.DoubleSide, shininess: 55 });
const RULER_MAT = new THREE.MeshPhongMaterial({ color: '#087bae', emissive: '#18bcef', emissiveIntensity: 0.22, transparent: true, opacity: 0.9, shininess: 50 });
const ATOM_CORE_MAT = new THREE.MeshPhongMaterial({ color: '#18bcef', emissive: '#087bae', emissiveIntensity: 0.5, shininess: 60 });
const ATOM_RING1_MAT = new THREE.MeshPhongMaterial({ color: '#087bae', emissive: '#087bae', emissiveIntensity: 0.4, shininess: 45 });
const ATOM_RING2_MAT = new THREE.MeshPhongMaterial({ color: '#18bcef', emissive: '#18bcef', emissiveIntensity: 0.4, shininess: 45 });

function buildShellData(count: number, radius: number) {
  const spherePos = new Float32Array(count * 3);
  const scatterPos = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count);

  const cPrimary = new THREE.Color('#087bae');
  const cAccent = new THREE.Color('#18bcef');
  const cNavy = new THREE.Color('#06283d');
  const tmp = new THREE.Color();

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const rAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i + (Math.random() - 0.5) * 0.12;
    const r = radius * (0.94 + Math.random() * 0.12);

    const x = Math.cos(theta) * rAtY * r;
    const py = y * r;
    const z = Math.sin(theta) * rAtY * r;

    spherePos[i * 3] = x;
    spherePos[i * 3 + 1] = py;
    spherePos[i * 3 + 2] = z;

    const expand = 2.4 + Math.random() * 2.0;
    scatterPos[i * 3] = x * expand + (Math.random() - 0.5) * 2.2;
    scatterPos[i * 3 + 1] = py * expand + (Math.random() - 0.5) * 2.2;
    scatterPos[i * 3 + 2] = z * expand + (Math.random() - 0.5) * 2.2;

    sizes[i] = 1.5 + Math.random() * 2.2;
    seeds[i] = Math.random();

    const t = Math.random();
    if (t < 0.45) {
      tmp.copy(cPrimary).lerp(cAccent, Math.random() * 0.6);
    } else if (t < 0.85) {
      tmp.copy(cNavy).lerp(cPrimary, Math.random() * 0.7);
    } else {
      tmp.copy(cAccent);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  return { spherePos, scatterPos, sizes, colors, seeds };
}

function buildDustData(count: number, spread: number) {
  const pos = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const cBlue = new THREE.Color('#087bae');
  const cCyan = new THREE.Color('#18bcef');
  const cNavy = new THREE.Color('#06283d');
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * spread;
    pos[i * 3 + 1] = (Math.random() - 0.5) * spread;
    pos[i * 3 + 2] = (Math.random() - 0.5) * spread * 0.6;
    sizes[i] = 1.0 + Math.random() * 1.8;
    seeds[i] = Math.random();
    const r = Math.random();
    tmp.copy(r < 0.45 ? cBlue : r < 0.88 ? cCyan : cNavy);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  return { pos, sizes, colors, seeds };
}

const particleVertexShader = `
  attribute vec3 aScatterPos;
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aSeed;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uTime;
  uniform float uScroll;
  uniform float uPixelRatio;
  uniform float uDensity;

  void main() {
    vColor = aColor;

    if (aSeed > uDensity) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }

    vec3 pos = mix(position, aScatterPos, uScroll);
    vec3 dir = length(pos) > 0.001 ? normalize(pos) : vec3(0.0, 1.0, 0.0);
    float wave = sin(pos.x * 1.6 + uTime * 0.8) * cos(pos.y * 1.6 + uTime * 0.6) * 0.035;
    pos += dir * wave;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(1.0, -mvPosition.z);
    gl_PointSize = clamp(aSize * uPixelRatio * (18.0 / dist), 1.5, 6.0);
    gl_Position = projectionMatrix * mvPosition;

    vAlpha = smoothstep(-3.5, 2.8, pos.z) * 0.55 + 0.25;
  }
`;

const particleFragmentShader = `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.01) discard;
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;

    float alpha = smoothstep(0.5, 0.12, d) * vAlpha * 0.72;
    gl_FragColor = vec4(vColor, alpha);
  }
`;

/* ---- Orbiting trail ring + glowing satellite dot ---- */
const OrbitTrail: React.FC<{
  radius: number;
  tiltX: number;
  tiltZ: number;
  speed: number;
  color: string;
  opacity: number;
}> = ({ radius, tiltX, tiltZ, speed, color, opacity }) => {
  const ringRef = useRef<THREE.Group>(null);
  const timeRef = useRef(0);

  const geometry = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const segments = 72;
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [radius]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((_, delta) => {
    timeRef.current += Math.min(delta, 0.05);
    if (ringRef.current) {
      ringRef.current.rotation.y = timeRef.current * speed;
    }
  });

  return (
    <group rotation={[tiltX, 0, tiltZ]}>
      <group ref={ringRef}>
        <lineLoop geometry={geometry}>
          <lineBasicMaterial color={color} transparent opacity={opacity} />
        </lineLoop>
        {/* Glowing orbital dot */}
        <mesh geometry={ORBIT_DOT_GEO} position={[radius, 0, 0]}>
          <meshBasicMaterial color={color} />
        </mesh>
      </group>
    </group>
  );
};

/* ---- Reusable floating wrapper with independent speed, phase & parallax ---- */
const FloatingItem: React.FC<{
  basePos: [number, number, number];
  floatSpeed: number;
  floatAmp: number;
  rotSpeed: [number, number, number];
  phase: number;
  parallax: number;
  children: React.ReactNode;
}> = ({ basePos, floatSpeed, floatAmp, rotSpeed, phase, parallax, children }) => {
  const ref = useRef<THREE.Group>(null);
  const timeRef = useRef(phase);
  const { pointer } = useThree();

  useFrame((_, delta) => {
    if (!ref.current) return;
    const dt = Math.min(delta, 0.05);
    timeRef.current += dt;
    const t = timeRef.current;
    const damp = 1 - Math.exp(-5 * dt);
    const px = IS_FINE_POINTER ? pointer.x : 0;
    const py = IS_FINE_POINTER ? pointer.y : 0;

    const targetX = basePos[0] + px * parallax + Math.cos(t * floatSpeed * 0.6) * floatAmp * 0.4;
    const targetY = basePos[1] + py * parallax * 0.8 + Math.sin(t * floatSpeed) * floatAmp;
    ref.current.position.x += (targetX - ref.current.position.x) * damp;
    ref.current.position.y += (targetY - ref.current.position.y) * damp;
    ref.current.position.z = basePos[2];

    ref.current.rotation.x += rotSpeed[0] * dt;
    ref.current.rotation.y += rotSpeed[1] * dt;
    ref.current.rotation.z += rotSpeed[2] * dt;
  });

  return (
    <group ref={ref} position={basePos}>
      {children}
    </group>
  );
};

/* ---- 3D Educational Objects (Book, Grad Cap, Pencil, Paper Plane, Ruler) ---- */
const FloatingEduObjects: React.FC<{ radius: number }> = ({ radius }) => {
  return (
    <>
      {/* 1. 3D Graduation Cap (Top-Right) */}
      <FloatingItem
        basePos={[radius * 1.15, radius * 0.85, 0.6]}
        floatSpeed={0.85}
        floatAmp={0.16}
        rotSpeed={[0.15, 0.35, 0.08]}
        phase={0}
        parallax={0.35}
      >
        <group scale={0.78} rotation={[0.35, -0.4, 0.15]}>
          <mesh geometry={CAP_MORTAR_GEO} material={CAP_MORTAR_MAT} position={[0, 0.12, 0]} rotation={[0, Math.PI / 4, 0]} />
          <mesh geometry={CAP_CROWN_GEO} material={CAP_CROWN_MAT} position={[0, -0.02, 0]} />
          <mesh geometry={CAP_TASSEL_GEO} material={GOLD_ACCENT_MAT} position={[0.24, 0.02, 0.05]} rotation={[0, 0, -0.25]} />
        </group>
      </FloatingItem>

      {/* 2. 3D Book (Top-Left of sphere) */}
      <FloatingItem
        basePos={[-radius * 1.12, radius * 0.72, 0.3]}
        floatSpeed={0.7}
        floatAmp={0.18}
        rotSpeed={[0.12, -0.28, 0.1]}
        phase={1.4}
        parallax={0.28}
      >
        <group scale={0.82} rotation={[0.4, 0.5, -0.2]}>
          <mesh geometry={BOOK_COVER_GEO} material={BOOK_COVER_MAT} />
          <mesh geometry={BOOK_PAGES_GEO} material={BOOK_PAGES_MAT} position={[0.02, 0, 0]} />
          <mesh geometry={BOOK_RIBBON_GEO} material={GOLD_ACCENT_MAT} position={[-0.18, 0, 0.055]} />
        </group>
      </FloatingItem>

      {/* 3. 3D Pencil (Bottom-Left of sphere) */}
      <FloatingItem
        basePos={[-radius * 1.08, -radius * 0.8, 0.7]}
        floatSpeed={0.95}
        floatAmp={0.14}
        rotSpeed={[0.2, 0.25, -0.18]}
        phase={2.8}
        parallax={0.4}
      >
        <group scale={0.85} rotation={[0.3, 0.2, -0.65]}>
          <mesh geometry={PENCIL_BODY_GEO} material={PENCIL_BODY_MAT} />
          <mesh geometry={PENCIL_FERRULE_GEO} material={PENCIL_FERRULE_MAT} position={[0, -0.36, 0]} />
          <mesh geometry={PENCIL_TIP_GEO} material={PENCIL_TIP_MAT} position={[0, 0.4, 0]} />
        </group>
      </FloatingItem>

      {/* 4. 3D Paper Plane (Right-Mid) */}
      <FloatingItem
        basePos={[radius * 1.28, -radius * 0.15, 0.85]}
        floatSpeed={1.05}
        floatAmp={0.18}
        rotSpeed={[0.08, 0.18, 0.12]}
        phase={4.1}
        parallax={0.45}
      >
        <mesh geometry={PAPER_PLANE_GEO} material={PAPER_PLANE_MAT} scale={0.95} rotation={[0.2, -0.7, 0.15]} />
      </FloatingItem>

      {/* 5. 3D Ruler (Bottom-Right) */}
      <FloatingItem
        basePos={[radius * 0.95, -radius * 0.92, 0.45]}
        floatSpeed={0.78}
        floatAmp={0.15}
        rotSpeed={[-0.14, 0.22, 0.16]}
        phase={5.3}
        parallax={0.32}
      >
        <group rotation={[0.35, -0.3, 0.5]}>
          <mesh geometry={RULER_GEO} material={RULER_MAT} />
        </group>
      </FloatingItem>
      {/* 6. 3D Educational Atom / Knowledge Icon (Upper-Center-Back) */}
      <FloatingItem
        basePos={[0.05, radius * 1.18, -0.3]}
        floatSpeed={0.9}
        floatAmp={0.14}
        rotSpeed={[0.25, 0.4, 0.1]}
        phase={3.4}
        parallax={0.22}
      >
        <group scale={0.75}>
          <mesh geometry={ATOM_CORE_GEO} material={ATOM_CORE_MAT} />
          <mesh geometry={ATOM_RING_GEO} material={ATOM_RING1_MAT} rotation={[0.6, 0.3, 0]} />
          <mesh geometry={ATOM_RING_GEO} material={ATOM_RING2_MAT} rotation={[-0.6, -0.3, 1.0]} />
        </group>
      </FloatingItem>
    </>
  );
};

interface SphereContentProps {
  scrollProgressRef: React.MutableRefObject<number>;
  onQualityDrop?: () => void;
}

const SphereContent: React.FC<SphereContentProps> = memo(({ scrollProgressRef, onQualityDrop }) => {
  const groupRef = useRef<THREE.Group>(null);
  const sphereGeoRef = useRef<THREE.BufferGeometry>(null);
  const dustGeoRef = useRef<THREE.BufferGeometry>(null);
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const dustMatRef = useRef<THREE.ShaderMaterial>(null);
  const { viewport, pointer } = useThree();

  const slowFrameStreak = useRef(0);
  const densityRef = useRef(1.0);
  const timeRef = useRef(0);

  const radius = Math.min(viewport.width, viewport.height) * 0.28 || 1.85;

  const { spherePos, scatterPos, sizes, colors, seeds } = useMemo(
    () => buildShellData(SHELL_COUNT, radius),
    [radius],
  );

  const dust = useMemo(() => buildDustData(DUST_COUNT, radius * 4.5), [radius]);

  const shellUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uDensity: { value: 1.0 },
    }),
    [],
  );

  const dustUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uDensity: { value: 1.0 },
    }),
    [],
  );

  useEffect(() => {
    return () => {
      sphereGeoRef.current?.dispose();
      dustGeoRef.current?.dispose();
      matRef.current?.dispose();
      dustMatRef.current?.dispose();
    };
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    timeRef.current += dt;

    if (delta > 0.032 && densityRef.current > 0.6) {
      slowFrameStreak.current++;
      if (slowFrameStreak.current > 18) {
        densityRef.current = 0.6;
        slowFrameStreak.current = 0;
        onQualityDrop?.();
      }
    } else {
      slowFrameStreak.current = Math.max(0, slowFrameStreak.current - 1);
    }

    const elapsed = timeRef.current;
    const scrollProgress = Math.min(1, scrollProgressRef.current * 5.5);
    const morphT = Math.min(1, scrollProgress * 1.35);

    if (matRef.current) {
      matRef.current.uniforms.uTime.value = elapsed;
      matRef.current.uniforms.uScroll.value = morphT;
      matRef.current.uniforms.uDensity.value = densityRef.current;
    }
    if (dustMatRef.current) {
      dustMatRef.current.uniforms.uTime.value = elapsed * 0.4;
      dustMatRef.current.uniforms.uDensity.value = densityRef.current;
    }

    if (groupRef.current) {
      const damp = 1 - Math.exp(-6 * dt);
      const px = IS_FINE_POINTER ? pointer.x : 0;
      const py = IS_FINE_POINTER ? pointer.y : 0;
      const targetRotY = elapsed * 0.12 + px * 0.35 + scrollProgress * Math.PI * 0.75;
      const targetRotX = py * 0.22 + Math.sin(elapsed * 0.25) * 0.08;
      groupRef.current.rotation.y += (targetRotY - groupRef.current.rotation.y) * damp;
      groupRef.current.rotation.x += (targetRotX - groupRef.current.rotation.x) * damp;

      const s = Math.max(0.7, 1 - scrollProgress * 0.25);
      groupRef.current.scale.setScalar(s);
    }
  });

  return (
    <>
      <hemisphereLight args={['#ffffff', '#bae6fd', 1.35]} />
      <directionalLight position={[4, 6, 5]} intensity={1.15} color="#ffffff" />

      <group ref={groupRef}>
        <points>
          <bufferGeometry ref={sphereGeoRef}>
            <bufferAttribute attach="attributes-position" args={[spherePos, 3]} />
            <bufferAttribute attach="attributes-aScatterPos" args={[scatterPos, 3]} />
            <bufferAttribute attach="attributes-aSize" args={[sizes, 1]} />
            <bufferAttribute attach="attributes-aColor" args={[colors, 3]} />
            <bufferAttribute attach="attributes-aSeed" args={[seeds, 1]} />
          </bufferGeometry>
          <shaderMaterial
            ref={matRef}
            vertexShader={particleVertexShader}
            fragmentShader={particleFragmentShader}
            uniforms={shellUniforms}
            transparent
            depthWrite={false}
            blending={THREE.NormalBlending}
          />
        </points>

        <OrbitTrail radius={radius * 1.18} tiltX={0.45} tiltZ={0.2} speed={0.22} color="#18bcef" opacity={0.38} />
        <OrbitTrail radius={radius * 1.32} tiltX={-0.65} tiltZ={0.5} speed={-0.16} color="#087bae" opacity={0.32} />
        <OrbitTrail radius={radius * 1.46} tiltX={0.2} tiltZ={-0.75} speed={0.12} color="#06283d" opacity={0.22} />
      </group>

      {/* Independent Floating 3D Educational Objects */}
      <FloatingEduObjects radius={radius} />

      {/* Atmospheric glowing dust */}
      <points>
        <bufferGeometry ref={dustGeoRef}>
          <bufferAttribute attach="attributes-position" args={[dust.pos, 3]} />
          <bufferAttribute attach="attributes-aScatterPos" args={[dust.pos, 3]} />
          <bufferAttribute attach="attributes-aSize" args={[dust.sizes, 1]} />
          <bufferAttribute attach="attributes-aColor" args={[dust.colors, 3]} />
          <bufferAttribute attach="attributes-aSeed" args={[dust.seeds, 1]} />
        </bufferGeometry>
        <shaderMaterial
          ref={dustMatRef}
          vertexShader={particleVertexShader}
          fragmentShader={particleFragmentShader}
          uniforms={dustUniforms}
          transparent
          depthWrite={false}
          blending={THREE.NormalBlending}
        />
      </points>
    </>
  );
});

interface ParticleSphereProps {
  scrollProgressRef: React.MutableRefObject<number>;
  className?: string;
}

export const ParticleSphere: React.FC<ParticleSphereProps> = memo(({
  scrollProgressRef,
  className = '',
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [canvasReady, setCanvasReady] = useState(false);
  const [maxDpr, setMaxDpr] = useState(IS_LOW_TIER ? 1.25 : 1.75);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.05 },
    );
    io.observe(el);

    const onVis = () => setTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);

    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const active = inView && tabVisible;

  return (
    <div
      ref={wrapperRef}
      className={`w-full h-full transition-opacity duration-500 ease-out ${
        canvasReady ? 'opacity-100' : 'opacity-0'
      } ${className}`}
    >
      <Canvas
        frameloop={active ? 'always' : 'demand'}
        camera={{ position: [0, 0, 7.2], fov: 46 }}
        dpr={[1, maxDpr]}
        gl={{ antialias: true, alpha: true, stencil: false, powerPreference: 'high-performance' }}
        style={{ background: 'transparent' }}
        onCreated={() => {
          requestAnimationFrame(() => setCanvasReady(true));
        }}
      >
        <SphereContent
          scrollProgressRef={scrollProgressRef}
          onQualityDrop={() => setMaxDpr(1)}
        />
      </Canvas>
    </div>
  );
});
