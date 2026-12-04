import React, { useRef, useMemo, useEffect, useState, memo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BookOpen, Pencil, Users, GraduationCap, Backpack, School, Award } from 'lucide-react';

/* ------------------------------------------------------------------ */
/*  Optimized 3D Educational Scene for PIRNAV Login Page               */
/*  - Coordinated 4-stage progressive initialization                   */
/*  - Single monotonic time accumulator (no rotation jumps on resume)  */
/*  - Shared geometries & fast MeshPhongMaterials + adaptive particles */
/*  - Zero backdrop-blur compositors on moving orbital DOM badges      */
/* ------------------------------------------------------------------ */

const IS_LOW_TIER =
  typeof navigator !== 'undefined' &&
  ((navigator.hardwareConcurrency || 4) <= 4 ||
    ((navigator as { deviceMemory?: number }).deviceMemory || 8) <= 4);

const PARTICLE_COUNT = IS_LOW_TIER ? 45 : 70;
const SPRINKLE_COUNT = IS_LOW_TIER ? 55 : 80;

const ORBIT_ICONS = [
  { id: 'books', Icon: BookOpen, color: '#087bae', angle: (0 / 7) * Math.PI * 2 },
  { id: 'pencil', Icon: Pencil, color: '#f59e0b', angle: (1 / 7) * Math.PI * 2 },
  { id: 'students', Icon: Users, color: '#0284c7', angle: (2 / 7) * Math.PI * 2 },
  { id: 'graduation', Icon: GraduationCap, color: '#0d3b66', angle: (3 / 7) * Math.PI * 2 },
  { id: 'backpack', Icon: Backpack, color: '#0ea5e9', angle: (4 / 7) * Math.PI * 2 },
  { id: 'school', Icon: School, color: '#0369a1', angle: (5 / 7) * Math.PI * 2 },
  { id: 'award', Icon: Award, color: '#10b981', angle: (6 / 7) * Math.PI * 2 },
];

const ORBIT_RADIUS_X = 2.38;
const ORBIT_RADIUS_Z = 1.56;
const FINAL_ROOT_Y = -0.28;
const START_ROOT_Y = 0.08;
const ENTER_DURATION_SEC = 0.8;

function createRoundedBoxGeo(width: number, height: number, depth: number, radius = 0.03) {
  const w = width - radius * 2;
  const d = depth - radius * 2;
  const h = height - radius * 2;
  const shape = new THREE.Shape();
  shape.absarc(-w / 2, -d / 2, radius, Math.PI, Math.PI * 1.5, false);
  shape.absarc(w / 2, -d / 2, radius, Math.PI * 1.5, Math.PI * 2, false);
  shape.absarc(w / 2, d / 2, radius, 0, Math.PI * 0.5, false);
  shape.absarc(-w / 2, d / 2, radius, Math.PI * 0.5, Math.PI, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, h),
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: radius,
    bevelThickness: radius,
    curveSegments: 4,
  });
  geo.center();
  geo.rotateX(Math.PI / 2);
  return geo;
}

// Prebuilt static geometries & materials reused across renders (zero recreation, fast shader compile)
const CAP_BOARD_GEO = createRoundedBoxGeo(1.45, 0.085, 1.45, 0.03);
const CAP_CROWN_GEO = new THREE.CylinderGeometry(0.45, 0.53, 0.46, 20);
const CAP_BUTTON_GEO = new THREE.CylinderGeometry(0.075, 0.075, 0.04, 14);
const TASSEL_CORD_GEO = new THREE.CylinderGeometry(0.018, 0.018, 0.48, 8);
const TASSEL_TIP_GEO = new THREE.ConeGeometry(0.078, 0.22, 10);
const BOTTOM_COVER_GEO = createRoundedBoxGeo(1.54, 0.2, 1.08, 0.03);
const BOTTOM_PAGES_GEO = new THREE.BoxGeometry(1.44, 0.14, 1.0);
const TOP_COVER_GEO = createRoundedBoxGeo(1.34, 0.18, 0.94, 0.03);
const TOP_PAGES_GEO = new THREE.BoxGeometry(1.24, 0.12, 0.86);
const RIBBON_GEO = new THREE.BoxGeometry(0.06, 0.15, 0.02);
const CUP_BODY_GEO = new THREE.CylinderGeometry(0.23, 0.19, 0.54, 18);
const CUP_RIM_GEO = new THREE.CylinderGeometry(0.235, 0.235, 0.03, 18);
const PENCIL_BODY_GEO = new THREE.CylinderGeometry(0.032, 0.032, 0.45, 8);
const PENCIL_TIP_GEO = new THREE.ConeGeometry(0.032, 0.1, 8);
const ORB1_GEO = new THREE.SphereGeometry(0.14, 14, 14);
const ORB2_GEO = new THREE.SphereGeometry(0.11, 14, 14);
const SHADOW_PLANE_GEO = new THREE.PlaneGeometry(4.4, 2.3);

const ORBIT_CURVE = (() => {
  const pts: THREE.Vector3[] = [];
  const segs = 64;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * ORBIT_RADIUS_X, 0, Math.sin(a) * ORBIT_RADIUS_Z));
  }
  return new THREE.CatmullRomCurve3(pts, true);
})();
const ORBIT_TUBE_GEO = new THREE.TubeGeometry(ORBIT_CURVE, 76, 0.011, 5, true);
const ORBIT_GLOW_GEO = new THREE.TubeGeometry(ORBIT_CURVE, 76, 0.028, 5, true);

// Fast shared MeshPhongMaterials (single lightweight GLSL shader family, no heavy PBR stalls)
const CAP_BOARD_MAT = new THREE.MeshPhongMaterial({ color: '#0d3b66', emissive: '#0a2e5c', emissiveIntensity: 0.25, specular: '#60a5fa', shininess: 48 });
const CAP_CROWN_MAT = new THREE.MeshPhongMaterial({ color: '#104982', emissive: '#0d3b66', emissiveIntensity: 0.2, specular: '#38bdf8', shininess: 40 });
const CAP_BUTTON_MAT = new THREE.MeshPhongMaterial({ color: '#38bdf8', emissive: '#18bcef', emissiveIntensity: 0.55, shininess: 70 });
const TASSEL_CORD_MAT = new THREE.MeshPhongMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 0.35, shininess: 45 });
const TASSEL_TIP_MAT = new THREE.MeshPhongMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 0.4, shininess: 60 });
const ORBIT_GLOW_MAT = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.32, depthWrite: false });
const BOTTOM_COVER_MAT = new THREE.MeshPhongMaterial({ color: '#0284c7', emissive: '#087bae', emissiveIntensity: 0.18, shininess: 38 });
const TOP_COVER_MAT = new THREE.MeshPhongMaterial({ color: '#0ea5e9', emissive: '#18bcef', emissiveIntensity: 0.2, shininess: 42 });
const PAGES_MAT = new THREE.MeshPhongMaterial({ color: '#ffffff', emissive: '#f8fafc', emissiveIntensity: 0.28, shininess: 18 });
const RIBBON_MAT = new THREE.MeshPhongMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 0.3, shininess: 45 });
const CUP_BODY_MAT = new THREE.MeshPhongMaterial({ color: '#bae6fd', emissive: '#7dd3fc', emissiveIntensity: 0.2, shininess: 45 });
const CUP_RIM_MAT = new THREE.MeshPhongMaterial({ color: '#e0f2fe', shininess: 55 });
const PENCIL_TIP_MAT = new THREE.MeshPhongMaterial({ color: '#fde68a', shininess: 20 });
const ORB1_MAT = new THREE.MeshPhongMaterial({ color: '#0284c7', emissive: '#18bcef', emissiveIntensity: 0.35, specular: '#bae6fd', shininess: 75 });
const ORB2_MAT = new THREE.MeshPhongMaterial({ color: '#38bdf8', emissive: '#18bcef', emissiveIntensity: 0.4, specular: '#e0f2fe', shininess: 75 });

const PENCIL_SPECS = [
  { pos: [-0.07, 0.35, 0.04] as [number, number, number], rot: [0.1, 0, 0.16] as [number, number, number], mat: new THREE.MeshPhongMaterial({ color: '#0284c7', shininess: 30 }) },
  { pos: [0.06, 0.38, -0.03] as [number, number, number], rot: [-0.08, 0, -0.14] as [number, number, number], mat: new THREE.MeshPhongMaterial({ color: '#f59e0b', shininess: 30 }) },
  { pos: [0.0, 0.34, 0.07] as [number, number, number], rot: [0.14, 0, -0.04] as [number, number, number], mat: new THREE.MeshPhongMaterial({ color: '#38bdf8', shininess: 30 }) },
];

const smoothstep01 = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

interface SceneContentProps {
  iconDomRefs: React.MutableRefObject<(HTMLDivElement | null)[]>;
  isFinePointer: boolean;
  prefersReducedMotion: boolean;
}

const SceneContent: React.FC<SceneContentProps> = memo(({
  iconDomRefs,
  isFinePointer,
  prefersReducedMotion,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const capGroupRef = useRef<THREE.Group>(null);
  const tasselRef = useRef<THREE.Group>(null);
  const orbitRef = useRef<THREE.Group>(null);
  const booksRef = useRef<THREE.Group>(null);
  const orb1Ref = useRef<THREE.Mesh>(null);
  const orb2Ref = useRef<THREE.Mesh>(null);
  const particlesRef = useRef<THREE.Points>(null);
  const particlesMatRef = useRef<THREE.PointsMaterial>(null);
  const sprinklesMatRef = useRef<THREE.ShaderMaterial>(null);
  const iconRefs = useRef<(THREE.Group | null)[]>([]);
  const prevBadgeStateRef = useRef<{ z: number; op: string }[]>([]);

  // Monotonic scene clock accumulated only while visible/active (prevents jumps on resume)
  const sceneTimeRef = useRef(0);
  const tempSprinkleVec = useMemo(() => new THREE.Vector3(), []);
  const tempIconWorldVec = useMemo(() => new THREE.Vector3(), []);

  const particlePositions = useMemo(() => {
    const arr = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 8.0;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 6.0;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 3.5 - 1.2;
    }
    return arr;
  }, []);

  const flashUniforms = useMemo(() => ({ uTime: { value: 0 }, uOpacity: { value: 0 } }), []);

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
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            float wave1 = pow(0.5 + 0.5 * sin(vUv.x * 12.56637 - uTime * 3.4), 7.0);
            float wave2 = pow(0.5 + 0.5 * sin(vUv.x * 6.28318 - uTime * 2.1 + 1.8), 5.0);
            float pulse = clamp(wave1 + wave2 * 0.75, 0.0, 1.0);
            float alpha = (0.65 + 0.35 * pulse) * uOpacity;
            gl_FragColor = vec4(1.0, 1.0, 1.0, alpha);
          }
        `,
      }),
    [flashUniforms]
  );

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

  const sprinkleUniforms = useMemo(() => ({ uMasterOpacity: { value: 0 } }), []);

  const sprinkleShaderMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: sprinkleUniforms,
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
          uniform float uMasterOpacity;
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            float core = smoothstep(0.5, 0.05, d);
            float alpha = pow(core, 1.5) * vAlpha * uMasterOpacity;
            gl_FragColor = vec4(1.0, 1.0, 1.0, alpha);
          }
        `,
      }),
    [sprinkleUniforms]
  );

  const shadowTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
      grad.addColorStop(0, 'rgba(8, 100, 150, 0.22)');
      grad.addColorStop(0.45, 'rgba(14, 130, 185, 0.11)');
      grad.addColorStop(1, 'rgba(14, 130, 185, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }
    return new THREE.CanvasTexture(canvas);
  }, []);

  const particleGeoRef = useRef<THREE.BufferGeometry>(null);
  const sprinkleGeoRef = useRef<THREE.BufferGeometry>(null);

  useEffect(() => () => {
    flashShaderMat.dispose();
    sprinkleShaderMat.dispose();
    particleGeoRef.current?.dispose();
    sprinkleGeoRef.current?.dispose();
    shadowTexture.dispose();
  }, [flashShaderMat, sprinkleShaderMat, shadowTexture]);

  useFrame(({ pointer, camera, size }, delta) => {
    const dt = Math.min(delta, 0.05);
    sceneTimeRef.current += dt;
    const t = sceneTimeRef.current;

    const aspect = size.width / Math.max(1, size.height);
    const targetCamZ =
      aspect < 1.72
        ? Math.min(8.6, 5.5 * (1.72 / Math.max(aspect, 0.9)))
        : 5.5;
    if (Math.abs(camera.position.z - targetCamZ) > 0.01) {
      camera.position.z = targetCamZ;
      camera.updateProjectionMatrix();
    }
    const viewportBadgeFactor = Math.min(1, Math.max(0.72, size.width / 460));

    // Progressive Stage 3 -> Stage 4 ramps within a single coordinated loop:
    // 0.00s - 0.80s: cap & books glide down into place
    // 0.10s - 0.55s: orbital ring & icon badges fade in synchronously
    // 0.35s - 0.85s: ambient particles, falling sprinkles & cursor parallax fade in
    const settleProgress = Math.min(1, t / ENTER_DURATION_SEC);
    const settleEase = 1 - Math.pow(1 - settleProgress, 3);
    const orbitVisibility = prefersReducedMotion ? 1 : smoothstep01((t - 0.1) / 0.42);
    const stage4Visibility = prefersReducedMotion ? 1 : smoothstep01((t - 0.35) / 0.48);

    const damp = 1 - Math.exp(-5 * dt);

    if (rootRef.current) {
      rootRef.current.position.y = prefersReducedMotion
        ? FINAL_ROOT_Y
        : START_ROOT_Y + (FINAL_ROOT_Y - START_ROOT_Y) * settleEase;

      if (isFinePointer && !prefersReducedMotion) {
        const targetRotY = pointer.x * 0.16 * stage4Visibility;
        const targetRotX = -pointer.y * 0.09 * stage4Visibility;
        rootRef.current.rotation.y += (targetRotY - rootRef.current.rotation.y) * damp;
        rootRef.current.rotation.x += (targetRotX - rootRef.current.rotation.x) * damp;
      }
    }

    // 1. Graduation Cap: monotonic smooth 360° rotation (~13.5s) + gentle float
    if (capGroupRef.current) {
      if (!prefersReducedMotion) {
        capGroupRef.current.rotation.y = (t * (Math.PI * 2)) / 13.5;
        capGroupRef.current.rotation.x = Math.sin(t * 0.9) * 0.07 + 0.16;
        capGroupRef.current.rotation.z = Math.cos(t * 0.7) * 0.04;
        capGroupRef.current.position.y = 0.42 + Math.sin(t * 1.2) * 0.065;
      } else {
        capGroupRef.current.rotation.set(0.16, 0.35, 0);
        capGroupRef.current.position.y = 0.42;
      }
    }

    // 2. Tassel: independent pendulum swing synchronized with cap
    if (tasselRef.current && !prefersReducedMotion) {
      tasselRef.current.rotation.z = Math.sin(t * 2.1) * 0.18 - 0.16;
      tasselRef.current.rotation.x = Math.cos(t * 1.6) * 0.08;
    }

    // 3. Connected Orbit Halo + Projected DOM Icon Badges
    flashUniforms.uTime.value = t;
    flashUniforms.uOpacity.value = orbitVisibility;

    const orbitSpinY = prefersReducedMotion ? 0 : t * 0.28;
    const orbitRotX = prefersReducedMotion ? 1.02 : 1.02 + Math.sin(t * 0.35) * 0.06;
    const orbitRotZ = prefersReducedMotion ? -0.14 : -0.14 + Math.cos(t * 0.28) * 0.05;
    const orbitPosY = prefersReducedMotion ? 0.24 : 0.24 + Math.sin(t * 1.2) * 0.03;

    if (orbitRef.current) {
      orbitRef.current.rotation.set(orbitRotX, 0, orbitRotZ);
      orbitRef.current.position.y = orbitPosY;

      const opacityStr = orbitVisibility >= 0.999 ? '1' : orbitVisibility.toFixed(2);
      const icons = iconRefs.current;
      const doms = iconDomRefs.current;
      const cache = prevBadgeStateRef.current;

      for (let idx = 0; idx < icons.length; idx++) {
        const iconEl = icons[idx];
        const domEl = doms[idx];
        if (!iconEl || !domEl) continue;

        const a = ORBIT_ICONS[idx].angle + orbitSpinY;
        iconEl.position.set(Math.cos(a) * ORBIT_RADIUS_X, 0, Math.sin(a) * ORBIT_RADIUS_Z);
      }

      orbitRef.current.updateWorldMatrix(true, true);

      for (let idx = 0; idx < icons.length; idx++) {
        const iconEl = icons[idx];
        const domEl = doms[idx];
        if (!iconEl || !domEl) continue;

        iconEl.getWorldPosition(tempIconWorldVec);
        const dist = camera.position.distanceTo(tempIconWorldVec);
        tempIconWorldVec.project(camera);

        const px = (tempIconWorldVec.x * 0.5 + 0.5) * size.width;
        const py = (-tempIconWorldVec.y * 0.5 + 0.5) * size.height;
        const scale = Math.max(0.84, Math.min(1.08, 5.5 / Math.max(dist, 2.5))) * viewportBadgeFactor;
        const rotDeg = prefersReducedMotion ? 0 : Math.sin(t * 1.4 + idx * 1.3) * 2.3;
        const zOrder = Math.round((12 - dist) * 10);

        domEl.style.transform = `translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0) translate(-50%,-50%) scale(${scale.toFixed(3)}) rotate(${rotDeg.toFixed(2)}deg)`;

        const prev = cache[idx];
        if (!prev) {
          cache[idx] = { z: zOrder, op: opacityStr };
          domEl.style.zIndex = String(zOrder);
          domEl.style.opacity = opacityStr;
        } else {
          if (prev.z !== zOrder) {
            prev.z = zOrder;
            domEl.style.zIndex = String(zOrder);
          }
          if (prev.op !== opacityStr) {
            prev.op = opacityStr;
            domEl.style.opacity = opacityStr;
          }
        }
      }
    }

    // 4. Stage 4 Decorative Particles, Sprinkles & Subtle Floats
    if (particlesRef.current && !prefersReducedMotion) {
      particlesRef.current.rotation.y = t * 0.025;
    }
    if (particlesMatRef.current) {
      particlesMatRef.current.opacity = 0.5 * stage4Visibility;
    }

    sprinkleUniforms.uMasterOpacity.value = prefersReducedMotion ? 0 : stage4Visibility;

    if (sprinkleGeoRef.current && orbitRef.current && !prefersReducedMotion && stage4Visibility > 0.02) {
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

        tempSprinkleVec
          .set(Math.cos(m.angle) * ORBIT_RADIUS_X, 0, Math.sin(m.angle) * ORBIT_RADIUS_Z)
          .applyEuler(orbitRef.current.rotation)
          .add(orbitRef.current.position);
        const age = m.life;

        posAttr.setXYZ(
          i,
          tempSprinkleVec.x + m.driftX * age,
          tempSprinkleVec.y - age * age * m.fallSpeed * 1.55 - age * 0.2,
          tempSprinkleVec.z + m.driftZ * age,
        );

        const fade = Math.sin(age * Math.PI);
        alphaAttr.setX(i, fade * 0.95);
        sizeAttr.setX(i, m.baseSize * (0.65 + 0.35 * fade));
      }

      posAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
    }

    if (booksRef.current && !prefersReducedMotion) {
      booksRef.current.position.y = -0.44 + Math.sin(t * 0.9 + 1.0) * 0.02;
    }
    if (orb1Ref.current && !prefersReducedMotion) {
      orb1Ref.current.position.y = -0.95 + Math.sin(t * 1.1) * 0.09;
    }
    if (orb2Ref.current && !prefersReducedMotion) {
      orb2Ref.current.position.y = 1.25 + Math.cos(t * 0.95) * 0.08;
    }
  });

  const initialRootPos = useMemo<[number, number, number]>(
    () => [-0.08, prefersReducedMotion ? FINAL_ROOT_Y : START_ROOT_Y, 0],
    [prefersReducedMotion],
  );

  return (
    <>
      <hemisphereLight args={['#ffffff', '#bae6fd', 1.55]} />
      <directionalLight position={[5, 8, 6]} intensity={1.35} color="#ffffff" />

      <points ref={particlesRef}>
        <bufferGeometry ref={particleGeoRef}>
          <bufferAttribute attach="attributes-position" args={[particlePositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          ref={particlesMatRef}
          color="#38bdf8"
          size={0.055}
          transparent
          opacity={0}
          sizeAttenuation
        />
      </points>

      <group ref={rootRef} position={initialRootPos}>
        {/* 1. 3D GRADUATION CAP + TASSEL */}
        <group ref={capGroupRef} position={[0, 0.42, 0]} scale={1.12}>
          <mesh
            geometry={CAP_BOARD_GEO}
            material={CAP_BOARD_MAT}
            position={[0, 0.24, 0]}
            rotation={[0, Math.PI / 4, 0]}
          />
          <mesh geometry={CAP_CROWN_GEO} material={CAP_CROWN_MAT} position={[0, -0.02, 0]} />
          <mesh geometry={CAP_BUTTON_GEO} material={CAP_BUTTON_MAT} position={[0, 0.295, 0]} />

          <group position={[0.56, 0.22, 0.22]} ref={tasselRef}>
            <mesh geometry={TASSEL_CORD_GEO} material={TASSEL_CORD_MAT} position={[0, -0.24, 0]} />
            <mesh geometry={TASSEL_TIP_GEO} material={TASSEL_TIP_MAT} position={[0, -0.52, 0]} />
          </group>
        </group>

        {/* 2. WHITE FLASH ORBITAL RING */}
        <group ref={orbitRef} position={[0, 0.24, -0.05]} rotation={[1.02, 0, -0.14]}>
          <mesh geometry={ORBIT_TUBE_GEO} material={flashShaderMat} />
          <mesh geometry={ORBIT_GLOW_GEO} material={ORBIT_GLOW_MAT} />

          {ORBIT_ICONS.map(({ id, angle }, idx) => (
            <group
              key={id}
              position={[Math.cos(angle) * ORBIT_RADIUS_X, 0, Math.sin(angle) * ORBIT_RADIUS_Z]}
              ref={(el) => {
                iconRefs.current[idx] = el;
              }}
            />
          ))}
        </group>

        {/* Falling White Flash Sprinkles */}
        <points material={sprinkleShaderMat}>
          <bufferGeometry ref={sprinkleGeoRef}>
            <bufferAttribute attach="attributes-position" args={[sprinkleData.positions, 3]} />
            <bufferAttribute attach="attributes-aAlpha" args={[sprinkleData.alphas, 1]} />
            <bufferAttribute attach="attributes-aSize" args={[sprinkleData.sizes, 1]} />
          </bufferGeometry>
        </points>

        {/* 3. SOFT AMBIENT DROP SHADOW, STACKED BOOKS & PENCIL CUP */}
        <mesh geometry={SHADOW_PLANE_GEO} position={[-0.22, -0.74, 0.08]} rotation={[-Math.PI / 2, 0, 0]}>
          <meshBasicMaterial map={shadowTexture} transparent depthWrite={false} />
        </mesh>

        <group ref={booksRef} position={[0.16, -0.44, 0.08]} rotation={[0.04, -0.42, 0]}>
          <group position={[0, -0.17, 0]}>
            <mesh geometry={BOTTOM_COVER_GEO} material={BOTTOM_COVER_MAT} />
            <mesh geometry={BOTTOM_PAGES_GEO} material={PAGES_MAT} position={[0.06, 0, 0.05]} />
            <mesh geometry={RIBBON_GEO} material={RIBBON_MAT} position={[0.25, -0.02, 0.56]} />
          </group>

          <group position={[-0.04, 0.05, -0.02]} rotation={[0, 0.14, 0]}>
            <mesh geometry={TOP_COVER_GEO} material={TOP_COVER_MAT} />
            <mesh geometry={TOP_PAGES_GEO} material={PAGES_MAT} position={[0.06, 0, 0.05]} />
          </group>
        </group>

        <group position={[-1.22, -0.42, 0.22]}>
          <mesh geometry={CUP_BODY_GEO} material={CUP_BODY_MAT} />
          <mesh geometry={CUP_RIM_GEO} material={CUP_RIM_MAT} position={[0, 0.265, 0]} />
          {PENCIL_SPECS.map((p, i) => (
            <group key={i} position={p.pos} rotation={p.rot}>
              <mesh geometry={PENCIL_BODY_GEO} material={p.mat} />
              <mesh geometry={PENCIL_TIP_GEO} material={PENCIL_TIP_MAT} position={[0, 0.27, 0]} />
            </group>
          ))}
        </group>

        <mesh ref={orb1Ref} geometry={ORB1_GEO} material={ORB1_MAT} position={[-2.55, -0.95, 0.4]} />
        <mesh ref={orb2Ref} geometry={ORB2_GEO} material={ORB2_MAT} position={[2.45, 1.25, -0.4]} />
      </group>
    </>
  );
});

export const LoginEduScene: React.FC = memo(() => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const iconDomRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(
    () => (typeof document === 'undefined' ? true : !document.hidden),
  );
  const [canvasReady, setCanvasReady] = useState(false);

  const [isFinePointer] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches,
  );
  const [prefersReducedMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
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
  const maxDpr = IS_LOW_TIER ? 1.25 : 1.5;

  return (
    <div ref={wrapperRef} className="relative h-[210px] sm:h-[260px] md:h-[280px] lg:h-[300px] xl:h-[320px] w-full" style={{ contain: 'layout style paint' }}>
      <div
        className={`pointer-events-none absolute bottom-1 left-1/2 h-10 w-64 -translate-x-1/2 rounded-full transition-opacity duration-500 ${
          canvasReady ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ background: 'radial-gradient(ellipse at center, rgba(24,188,239,0.22) 0%, rgba(24,188,239,0.08) 45%, transparent 72%)' }}
      />
      <div
        className={`h-full w-full transition-opacity duration-300 ease-out ${
          canvasReady ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <Canvas
          frameloop={active ? 'always' : 'demand'}
          camera={{ position: [0, 0.06, 5.5], fov: 44 }}
          dpr={[1, maxDpr]}
          gl={{ antialias: true, alpha: true, stencil: false, powerPreference: 'high-performance' }}
          onCreated={() => {
            requestAnimationFrame(() => setCanvasReady(true));
          }}
          style={{ background: 'transparent' }}
        >
          <SceneContent
            iconDomRefs={iconDomRefs}
            isFinePointer={isFinePointer}
            prefersReducedMotion={prefersReducedMotion}
          />
        </Canvas>
      </div>
      {/* Projected 2D overlay badges synced 1:1 with the 3D orbit (no backdrop-blur GPU churn) */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ contain: 'layout style paint' }}
        aria-hidden="true"
      >
        {ORBIT_ICONS.map(({ id, Icon, color }, idx) => (
          <div
            key={id}
            ref={(el) => {
              iconDomRefs.current[idx] = el;
            }}
            className="absolute left-0 top-0 flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-2xl border border-white/95 bg-white/88 shadow-[0_6px_18px_rgba(8,123,174,0.13),0_0_0_1px_rgba(255,255,255,0.7)_inset]"
            style={{ color, opacity: 0, willChange: 'transform, opacity' }}
          >
            <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
        ))}
      </div>
    </div>
  );
});
