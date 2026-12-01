import React, { useRef, useMemo, useEffect, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { BookOpen, Pencil, Users, GraduationCap, Backpack, School, Award } from 'lucide-react';

/* ------------------------------------------------------------------ */
/*  Studio-Lit 3D Educational Scene for PIRNAV Login Page              */
/*  - Hemisphere + multi-point studio lighting (crisp whites & blues)  */
/*  - RoundedBox beveled geometry for books & mortarboard              */
/*  - Non-occluding halo orbit for School icons (Books, Pencil, etc.)  */
/*  - Continuous 360° cap rotation + swinging gold tassel              */
/* ------------------------------------------------------------------ */

const PARTICLE_COUNT = 90;

const ORBIT_ICONS = [
  { id: 'books', Icon: BookOpen, color: '#087bae', angle: (0 / 7) * Math.PI * 2 },
  { id: 'pencil', Icon: Pencil, color: '#f59e0b', angle: (1 / 7) * Math.PI * 2 },
  { id: 'students', Icon: Users, color: '#0284c7', angle: (2 / 7) * Math.PI * 2 },
  { id: 'graduation', Icon: GraduationCap, color: '#0d3b66', angle: (3 / 7) * Math.PI * 2 },
  { id: 'backpack', Icon: Backpack, color: '#0ea5e9', angle: (4 / 7) * Math.PI * 2 },
  { id: 'school', Icon: School, color: '#0369a1', angle: (5 / 7) * Math.PI * 2 },
  { id: 'award', Icon: Award, color: '#10b981', angle: (6 / 7) * Math.PI * 2 },
];

const EduParticles: React.FC = () => {
  const geoRef = useRef<THREE.BufferGeometry>(null);
  const pointsRef = useRef<THREE.Points>(null);

  const positions = useMemo(() => {
    const arr = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 8.0;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 6.0;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 3.5 - 1.2;
    }
    return arr;
  }, []);

  useEffect(() => () => geoRef.current?.dispose(), []);

  useFrame(({ clock }) => {
    if (!pointsRef.current) return;
    pointsRef.current.rotation.y = clock.getElapsedTime() * 0.025;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry ref={geoRef}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#38bdf8" size={0.055} transparent opacity={0.5} sizeAttenuation />
    </points>
  );
};

const FINAL_ROOT_Y = -0.28;
const START_ROOT_Y = 0.1;
const ENTER_DURATION_SEC = 0.85;

const SceneContent: React.FC<{
  iconDomRefs: React.MutableRefObject<(HTMLDivElement | null)[]>;
}> = ({ iconDomRefs }) => {
  const rootRef = useRef<THREE.Group>(null);
  const enterStartRef = useRef<number | null>(null);
  const [prefersReducedMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const capGroupRef = useRef<THREE.Group>(null);
  const tasselRef = useRef<THREE.Group>(null);
  const orbitRef = useRef<THREE.Group>(null);
  const booksRef = useRef<THREE.Group>(null);
  const orb1Ref = useRef<THREE.Mesh>(null);
  const orb2Ref = useRef<THREE.Mesh>(null);
  const iconRefs = useRef<(THREE.Group | null)[]>([]);
  const tempIconWorldVec = useMemo(() => new THREE.Vector3(), []);

  const orbitRadiusX = 2.04;
  const orbitRadiusZ = 2.04;
  const tempSprinkleVec = useMemo(() => new THREE.Vector3(), []);

  const orbitCurve = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const segs = 128;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * orbitRadiusX, 0, Math.sin(a) * orbitRadiusZ));
    }
    return new THREE.CatmullRomCurve3(pts, true);
  }, []);

  const orbitTubeGeo = useMemo(() => new THREE.TubeGeometry(orbitCurve, 160, 0.011, 8, true), [orbitCurve]);
  const orbitGlowGeo = useMemo(() => new THREE.TubeGeometry(orbitCurve, 160, 0.028, 8, true), [orbitCurve]);

  const flashUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);

  const flashShaderMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: flashUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            // Traveling bright white flash pulses along the white ring
            float wave1 = pow(0.5 + 0.5 * sin(vUv.x * 12.56637 - uTime * 3.4), 7.0);
            float wave2 = pow(0.5 + 0.5 * sin(vUv.x * 6.28318 - uTime * 2.1 + 1.8), 5.0);
            float pulse = clamp(wave1 + wave2 * 0.75, 0.0, 1.0);
            float alpha = 0.65 + 0.35 * pulse;
            gl_FragColor = vec4(1.0, 1.0, 1.0, alpha);
          }
        `,
      }),
    [flashUniforms]
  );

  // Falling white flash sprinkles emitted from the rotating white orbit
  const SPRINKLE_COUNT = 110;
  const sprinkleGeoRef = useRef<THREE.BufferGeometry>(null);
  const sprinkleData = useMemo(() => {
    const positions = new Float32Array(SPRINKLE_COUNT * 3);
    const alphas = new Float32Array(SPRINKLE_COUNT);
    const sizes = new Float32Array(SPRINKLE_COUNT);
    const meta = Array.from({ length: SPRINKLE_COUNT }, (_, i) => ({
      angle: (i / SPRINKLE_COUNT) * Math.PI * 2 + Math.random() * 0.2,
      life: Math.random(),
      speed: 0.35 + Math.random() * 0.45,
      fallSpeed: 0.9 + Math.random() * 0.9,
      driftX: (Math.random() - 0.5) * 0.35,
      driftZ: (Math.random() - 0.5) * 0.25,
      baseSize: 10.0 + Math.random() * 14.0,
    }));
    return { positions, alphas, sizes, meta };
  }, []);

  const sprinkleShaderMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        vertexShader: `
          attribute float aAlpha;
          attribute float aSize;
          varying float vAlpha;
          void main() {
            vAlpha = aAlpha;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = aSize * (6.0 / -mvPosition.z);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            // Crisp bright white star/sparkle core with soft glow halo
            float core = smoothstep(0.5, 0.05, d);
            float alpha = pow(core, 1.5) * vAlpha;
            gl_FragColor = vec4(1.0, 1.0, 1.0, alpha);
          }
        `,
      }),
    []
  );

  const shadowTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 120);
      grad.addColorStop(0, 'rgba(8, 100, 150, 0.22)');
      grad.addColorStop(0.45, 'rgba(14, 130, 185, 0.11)');
      grad.addColorStop(1, 'rgba(14, 130, 185, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
    }
    const tex = new THREE.CanvasTexture(canvas);
    return tex;
  }, []);

  useEffect(() => () => {
    orbitTubeGeo.dispose();
    orbitGlowGeo.dispose();
    flashShaderMat.dispose();
    sprinkleShaderMat.dispose();
    sprinkleGeoRef.current?.dispose();
    shadowTexture.dispose();
  }, [orbitTubeGeo, orbitGlowGeo, flashShaderMat, sprinkleShaderMat, shadowTexture]);

  useFrame(({ clock, pointer, camera, size }, delta) => {
    const t = clock.getElapsedTime();
    const damp = 1 - Math.exp(-5 * Math.min(delta, 0.05));

    // Gentle cursor parallax + smooth downward entrance settle on root scene
    if (rootRef.current) {
      if (enterStartRef.current === null) enterStartRef.current = t;
      const progress = Math.min(1, Math.max(0, (t - enterStartRef.current) / ENTER_DURATION_SEC));
      const eased = 1 - Math.pow(1 - progress, 3);
      rootRef.current.position.y = prefersReducedMotion
        ? FINAL_ROOT_Y
        : START_ROOT_Y + (FINAL_ROOT_Y - START_ROOT_Y) * eased;

      const targetRotY = pointer.x * 0.16;
      const targetRotX = -pointer.y * 0.09;
      rootRef.current.rotation.y += (targetRotY - rootRef.current.rotation.y) * damp;
      rootRef.current.rotation.x += (targetRotX - rootRef.current.rotation.x) * damp;
    }

    // 1. Graduation Cap: 360° rotation (~13.5s), gentle tilt & float closely above books
    if (capGroupRef.current) {
      capGroupRef.current.rotation.y = (t * (Math.PI * 2)) / 13.5;
      capGroupRef.current.rotation.x = Math.sin(t * 0.9) * 0.07 + 0.16;
      capGroupRef.current.rotation.z = Math.cos(t * 0.7) * 0.04;
      capGroupRef.current.position.y = 0.42 + Math.sin(t * 1.2) * 0.065;
    }

    // 2. Tassel: independent pendulum swing
    if (tasselRef.current) {
      tasselRef.current.rotation.z = Math.sin(t * 2.1) * 0.18 - 0.16;
      tasselRef.current.rotation.x = Math.cos(t * 1.6) * 0.08;
    }

    // 3. Connected Orbit Halo (Horizontal + Diagonal/Cross 3D Orbit) + Flash Shader + Falling Sprinkles
    flashUniforms.uTime.value = t;
    const orbitRotY = t * 0.28;
    const orbitRotX = 0.56 + Math.sin(t * 0.35) * 0.2;
    const orbitRotZ = -0.32 + Math.cos(t * 0.28) * 0.16;
    const orbitPosY = 0.52 + Math.sin(t * 1.2) * 0.03;

    if (orbitRef.current) {
      orbitRef.current.rotation.set(orbitRotX, orbitRotY, orbitRotZ);
      orbitRef.current.position.y = orbitPosY;
      rootRef.current?.updateMatrixWorld(true);

      iconRefs.current.forEach((iconEl, idx) => {
        const domEl = iconDomRefs.current[idx];
        if (!iconEl || !domEl) return;
        iconEl.getWorldPosition(tempIconWorldVec);
        const dist = camera.position.distanceTo(tempIconWorldVec);
        tempIconWorldVec.project(camera);

        const px = (tempIconWorldVec.x * 0.5 + 0.5) * size.width;
        const py = (-tempIconWorldVec.y * 0.5 + 0.5) * size.height;
        const scale = Math.max(0.82, Math.min(1.6, 6.4 / Math.max(dist, 2.2)));
        const rotDeg = Math.sin(t * 1.4 + idx * 1.3) * 2.3;
        const zOrder = Math.round((12 - dist) * 10);

        domEl.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)}) rotate(${rotDeg.toFixed(2)}deg)`;
        domEl.style.zIndex = String(zOrder);
        domEl.style.opacity = '1';
      });
    }

    // Update falling white sprinkles spawned from the rotating cross/horizontal white orbit
    if (sprinkleGeoRef.current && orbitRef.current) {
      const dt = Math.min(delta, 0.05);
      const posAttr = sprinkleGeoRef.current.getAttribute('position') as THREE.BufferAttribute;
      const alphaAttr = sprinkleGeoRef.current.getAttribute('aAlpha') as THREE.BufferAttribute;
      const sizeAttr = sprinkleGeoRef.current.getAttribute('aSize') as THREE.BufferAttribute;

      for (let i = 0; i < SPRINKLE_COUNT; i++) {
        const m = sprinkleData.meta[i];
        m.life += dt * m.speed;
        if (m.life >= 1) {
          m.life = 0;
          m.angle = Math.random() * Math.PI * 2;
        }

        // Exact point on the tilted rotating circular orbit
        tempSprinkleVec
          .set(Math.cos(m.angle) * orbitRadiusX, 0, Math.sin(m.angle) * orbitRadiusZ)
          .applyEuler(orbitRef.current.rotation)
          .add(orbitRef.current.position);
        const age = m.life;

        const px = tempSprinkleVec.x + m.driftX * age;
        const py = tempSprinkleVec.y - age * age * m.fallSpeed * 1.55 - age * 0.2;
        const pz = tempSprinkleVec.z + m.driftZ * age;

        posAttr.setXYZ(i, px, py, pz);

        // Pure white fade-out as sprinkle falls down
        const fade = Math.sin(age * Math.PI);
        alphaAttr.setX(i, fade * 0.95);
        sizeAttr.setX(i, m.baseSize * (0.65 + 0.35 * fade));
      }

      posAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
    }

    // 4. Stacked Books: subtle floating beneath the cap
    if (booksRef.current) {
      booksRef.current.position.y = -0.44 + Math.sin(t * 0.9 + 1.0) * 0.02;
    }

    // 5. Glossy floating blue spheres
    if (orb1Ref.current) {
      orb1Ref.current.position.y = -0.75 + Math.sin(t * 1.1) * 0.09;
    }
    if (orb2Ref.current) {
      orb2Ref.current.position.y = 1.25 + Math.cos(t * 0.95) * 0.08;
    }
  });

  return (
    <>
      {/* Bright Studio Hemisphere + Multi-Directional Lighting */}
      <hemisphereLight args={['#ffffff', '#bae6fd', 1.35]} />
      <directionalLight position={[5, 8, 6]} intensity={1.35} color="#ffffff" />
      <directionalLight position={[-5, 3, 4]} intensity={0.75} color="#e0f2fe" />
      <pointLight position={[0, 1.5, 3.5]} intensity={0.75} color="#38bdf8" />

      <EduParticles />

      <group
        ref={rootRef}
        position={[-0.22, prefersReducedMotion ? FINAL_ROOT_Y : START_ROOT_Y, 0]}
      >
        {/* ============================================================ */}
        {/*  1. MAIN 3D GRADUATION CAP + TASSEL (Dark Royal Blue)        */}
        {/* ============================================================ */}
        <group ref={capGroupRef} position={[0, 0.42, 0]} scale={1.12}>
          {/* Beveled Mortarboard */}
          <RoundedBox
            args={[1.45, 0.085, 1.45]}
            radius={0.03}
            smoothness={4}
            position={[0, 0.24, 0]}
            rotation={[0, Math.PI / 4, 0]}
          >
            <meshStandardMaterial
              color="#0d3b66"
              emissive="#0a2e5c"
              emissiveIntensity={0.22}
              roughness={0.22}
              metalness={0.32}
            />
          </RoundedBox>
          {/* Cap Crown */}
          <mesh position={[0, -0.02, 0]}>
            <cylinderGeometry args={[0.45, 0.53, 0.46, 32]} />
            <meshStandardMaterial
              color="#104982"
              emissive="#0d3b66"
              emissiveIntensity={0.18}
              roughness={0.26}
              metalness={0.22}
            />
          </mesh>
          {/* Center Button */}
          <mesh position={[0, 0.295, 0]}>
            <cylinderGeometry args={[0.075, 0.075, 0.04, 20]} />
            <meshStandardMaterial color="#38bdf8" emissive="#18bcef" emissiveIntensity={0.45} />
          </mesh>

          {/* Independently Swinging Gold Tassel */}
          <group position={[0.56, 0.22, 0.22]} ref={tasselRef}>
            <mesh position={[0, -0.24, 0]}>
              <cylinderGeometry args={[0.018, 0.018, 0.48, 8]} />
              <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.3} />
            </mesh>
            <mesh position={[0, -0.52, 0]}>
              <coneGeometry args={[0.078, 0.22, 16]} />
              <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.35} roughness={0.25} />
            </mesh>
          </group>
        </group>

        {/* ============================================================ */}
        {/*  2. WHITE FLASH ORBITAL RING + FALLING SPRINKLES             */}
        {/* ============================================================ */}
        <group ref={orbitRef} position={[0, 0.52, -0.22]} rotation={[0.56, 0, -0.32]}>
          <mesh geometry={orbitTubeGeo} material={flashShaderMat} />
          <mesh geometry={orbitGlowGeo}>
            <meshBasicMaterial color="#ffffff" transparent opacity={0.35} depthWrite={false} />
          </mesh>

          {ORBIT_ICONS.map(({ id, angle }, idx) => {
            const x = Math.cos(angle) * orbitRadiusX;
            const z = Math.sin(angle) * orbitRadiusZ;
            return (
              <group
                key={id}
                position={[x, 0, z]}
                ref={(el) => {
                  iconRefs.current[idx] = el;
                }}
              />
            );
          })}
        </group>

        {/* Falling White Flash Sprinkles emitted from the rotating orbit */}
        <points material={sprinkleShaderMat}>
          <bufferGeometry ref={sprinkleGeoRef}>
            <bufferAttribute attach="attributes-position" args={[sprinkleData.positions, 3]} />
            <bufferAttribute attach="attributes-aAlpha" args={[sprinkleData.alphas, 1]} />
            <bufferAttribute attach="attributes-aSize" args={[sprinkleData.sizes, 1]} />
          </bufferGeometry>
        </points>

        {/* ============================================================ */}
        {/*  3. SOFT AMBIENT DROP SHADOW, STACKED BOOKS & PASTEL CUP     */}
        {/* ============================================================ */}
        {/* Soft Ambient Drop Shadow (No Pedestal) */}
        <mesh position={[-0.22, -0.74, 0.08]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[4.4, 2.3]} />
          <meshBasicMaterial map={shadowTexture} transparent depthWrite={false} />
        </mesh>

        {/* Angled Stacked Books (showing both royal-blue covers & crisp white pages) */}
        <group ref={booksRef} position={[0.16, -0.44, 0.08]} rotation={[0.04, -0.42, 0]}>
          {/* Bottom Book */}
          <group position={[0, -0.17, 0]}>
            <RoundedBox args={[1.54, 0.2, 1.08]} radius={0.03} smoothness={3}>
              <meshStandardMaterial color="#0284c7" emissive="#087bae" emissiveIntensity={0.15} roughness={0.28} />
            </RoundedBox>
            {/* White Pages visible on front/right */}
            <mesh position={[0.06, 0, 0.05]}>
              <boxGeometry args={[1.44, 0.14, 1.0]} />
              <meshStandardMaterial color="#ffffff" emissive="#f8fafc" emissiveIntensity={0.25} roughness={0.4} />
            </mesh>
            {/* Gold Bookmark Ribbon */}
            <mesh position={[0.25, -0.02, 0.56]}>
              <boxGeometry args={[0.06, 0.15, 0.02]} />
              <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.25} />
            </mesh>
          </group>

          {/* Top Book */}
          <group position={[-0.04, 0.05, -0.02]} rotation={[0, 0.14, 0]}>
            <RoundedBox args={[1.34, 0.18, 0.94]} radius={0.03} smoothness={3}>
              <meshStandardMaterial color="#0ea5e9" emissive="#18bcef" emissiveIntensity={0.18} roughness={0.26} />
            </RoundedBox>
            <mesh position={[0.06, 0, 0.05]}>
              <boxGeometry args={[1.24, 0.12, 0.86]} />
              <meshStandardMaterial color="#ffffff" emissive="#f8fafc" emissiveIntensity={0.25} roughness={0.4} />
            </mesh>
          </group>
        </group>

        {/* Pastel Blue Pencil Cup on the LEFT */}
        <group position={[-1.22, -0.42, 0.22]}>
          <mesh>
            <cylinderGeometry args={[0.23, 0.19, 0.54, 32]} />
            <meshStandardMaterial color="#bae6fd" emissive="#7dd3fc" emissiveIntensity={0.18} roughness={0.24} />
          </mesh>
          <mesh position={[0, 0.265, 0]}>
            <cylinderGeometry args={[0.235, 0.235, 0.03, 32]} />
            <meshStandardMaterial color="#e0f2fe" roughness={0.2} />
          </mesh>
          {[
            { pos: [-0.07, 0.35, 0.04] as [number, number, number], rot: [0.1, 0, 0.16] as [number, number, number], col: '#0284c7' },
            { pos: [0.06, 0.38, -0.03] as [number, number, number], rot: [-0.08, 0, -0.14] as [number, number, number], col: '#f59e0b' },
            { pos: [0.0, 0.34, 0.07] as [number, number, number], rot: [0.14, 0, -0.04] as [number, number, number], col: '#38bdf8' },
          ].map((p, i) => (
            <group key={i} position={p.pos} rotation={p.rot}>
              <mesh>
                <cylinderGeometry args={[0.032, 0.032, 0.45, 8]} />
                <meshStandardMaterial color={p.col} roughness={0.35} />
              </mesh>
              <mesh position={[0, 0.27, 0]}>
                <coneGeometry args={[0.032, 0.1, 8]} />
                <meshStandardMaterial color="#fde68a" />
              </mesh>
            </group>
          ))}
        </group>

        {/* Glossy 3D Blue Floating Spheres (matching reference) */}
        <mesh ref={orb1Ref} position={[-2.25, -0.75, 0.4]}>
          <sphereGeometry args={[0.14, 24, 24]} />
          <meshStandardMaterial color="#0284c7" emissive="#18bcef" emissiveIntensity={0.3} roughness={0.15} metalness={0.3} />
        </mesh>
        <mesh ref={orb2Ref} position={[2.1, 1.25, -0.4]}>
          <sphereGeometry args={[0.11, 24, 24]} />
          <meshStandardMaterial color="#38bdf8" emissive="#18bcef" emissiveIntensity={0.35} roughness={0.15} metalness={0.3} />
        </mesh>
      </group>
    </>
  );
};

export const LoginEduScene: React.FC = () => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const iconDomRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(
    () => (typeof document === 'undefined' ? true : !document.hidden),
  );

  useEffect(() => {
    const el = wrapperRef.current;
    let io: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        ([entry]) => setInView(entry.isIntersecting),
        { threshold: 0.05 },
      );
      io.observe(el);
    }

    const onVis = () => setTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const active = inView && tabVisible;

  return (
    <div ref={wrapperRef} className="relative h-[250px] sm:h-[280px] lg:h-[300px] w-full">
      <div
        className="pointer-events-none absolute bottom-1 left-1/2 h-10 w-64 -translate-x-1/2 rounded-full blur-xl"
        style={{ background: 'radial-gradient(circle, rgba(24,188,239,0.22) 0%, transparent 70%)' }}
      />
      <Canvas
        frameloop={active ? 'always' : 'demand'}
        camera={{ position: [0, 0.06, 5.5], fov: 44 }}
        dpr={[1, 1.75]}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        style={{ background: 'transparent' }}
      >
        <SceneContent iconDomRefs={iconDomRefs} />
      </Canvas>
      {/* Projected 2D overlay badges synced 1:1 with the 3D orbit (zero nested ReactDOM roots) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {ORBIT_ICONS.map(({ id, Icon, color }, idx) => (
          <div
            key={id}
            ref={(el) => {
              iconDomRefs.current[idx] = el;
            }}
            className="absolute left-0 top-0 flex h-11 w-11 items-center justify-center rounded-2xl border border-white/85 bg-white/60 backdrop-blur-md shadow-[0_8px_24px_rgba(8,123,174,0.14),0_0_0_1px_rgba(255,255,255,0.6)_inset]"
            style={{ color, opacity: 0, willChange: 'transform' }}
          >
            <Icon className="h-5 w-5" />
          </div>
        ))}
      </div>
    </div>
  );
};
