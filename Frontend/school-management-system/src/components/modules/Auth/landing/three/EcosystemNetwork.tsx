import React, { useRef, useMemo, useEffect, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { MODULES, type ModuleInfo } from '../data/modules';

/* ------------------------------------------------------------------ */
/*  Optimized 3D Ecosystem Network                                     */
/*  - Zero per-frame Vector3 allocations                               */
/*  - Shared geometry + proper disposal                                */
/*  - Pauses rendering when off-screen or tab hidden                   */
/* ------------------------------------------------------------------ */

const TMP_SCALE = new THREE.Vector3();

function computeNodePositions(count: number, radius: number): THREE.Vector3[] {
  const positions: THREE.Vector3[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const radiusAtY = Math.sqrt(1 - y * y);
    const theta = goldenAngle * i;

    positions.push(
      new THREE.Vector3(
        Math.cos(theta) * radiusAtY * radius,
        y * radius * 0.7,
        Math.sin(theta) * radiusAtY * radius,
      ),
    );
  }
  return positions;
}

const ConnectionLines: React.FC<{
  modules: ModuleInfo[];
  positions: THREE.Vector3[];
}> = ({ modules, positions }) => {
  const packetsRef = useRef<THREE.Points>(null);

  const { linesGeo, curves, packetPositions } = useMemo(() => {
    const pts: number[] = [];
    const seen = new Set<string>();
    const curveList: THREE.QuadraticBezierCurve3[] = [];

    modules.forEach((mod, i) => {
      mod.connections.forEach((cid) => {
        const j = modules.findIndex((m) => m.id === cid);
        if (j < 0) return;
        const key = [Math.min(i, j), Math.max(i, j)].join('-');
        if (seen.has(key)) return;
        seen.add(key);

        const a = positions[i];
        const b = positions[j];
        const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
        mid.y += 0.5;

        const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
        curveList.push(curve);
        const points = curve.getPoints(16);
        points.forEach((p) => pts.push(p.x, p.y, p.z));
      });
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const pktArr = new Float32Array(curveList.length * 3);
    return { linesGeo: geo, curves: curveList, packetPositions: pktArr };
  }, [modules, positions]);

  useEffect(() => {
    return () => {
      linesGeo.dispose();
    };
  }, [linesGeo]);

  useFrame(({ clock }) => {
    if (!packetsRef.current || curves.length === 0) return;
    const tBase = clock.getElapsedTime() * 0.28;
    const attr = packetsRef.current.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;

    for (let i = 0; i < curves.length; i++) {
      const t = (tBase + i * 0.17) % 1;
      curves[i].getPoint(t, TMP_SCALE);
      arr[i * 3] = TMP_SCALE.x;
      arr[i * 3 + 1] = TMP_SCALE.y;
      arr[i * 3 + 2] = TMP_SCALE.z;
    }
    attr.needsUpdate = true;
  });

  return (
    <group>
      <lineSegments geometry={linesGeo}>
        <lineBasicMaterial color="#087bae" transparent opacity={0.28} />
      </lineSegments>
      {curves.length > 0 && (
        <points ref={packetsRef}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[packetPositions, 3]} />
          </bufferGeometry>
          <pointsMaterial color="#18bcef" size={0.09} transparent opacity={0.95} sizeAttenuation />
        </points>
      )}
    </group>
  );
};

const SHARED_NODE_GEO = new THREE.IcosahedronGeometry(0.25, 2);

const ModuleNode: React.FC<{
  mod: ModuleInfo;
  position: THREE.Vector3;
  hovered: string | null;
  onHover: (id: string | null) => void;
}> = ({ mod, position, hovered, onHover }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const isHovered = hovered === mod.id;
  const isConnected = hovered
    ? MODULES.find((m) => m.id === hovered)?.connections.includes(mod.id)
    : false;

  const color = useMemo(() => new THREE.Color(mod.color), [mod.color]);

  useFrame(({ clock }, delta) => {
    if (!meshRef.current) return;
    const t = clock.getElapsedTime();
    meshRef.current.position.y = position.y + Math.sin(t * 0.8 + position.x) * 0.08;

    const targetScale = isHovered ? 1.4 : isConnected ? 1.15 : 1;
    const damp = 1 - Math.exp(-8 * Math.min(delta, 0.05));
    TMP_SCALE.setScalar(targetScale);
    meshRef.current.scale.lerp(TMP_SCALE, damp);
  });

  return (
    <group>
      <mesh
        ref={meshRef}
        geometry={SHARED_NODE_GEO}
        position={[position.x, position.y, position.z]}
        onPointerOver={() => onHover(mod.id)}
        onPointerOut={() => onHover(null)}
      >
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={isHovered ? 0.8 : isConnected ? 0.4 : 0.2}
          transparent
          opacity={isHovered || isConnected ? 1 : 0.72}
          roughness={0.3}
          metalness={0.6}
        />
      </mesh>
      {(isHovered || isConnected) && (
        <Html
          position={[position.x, position.y + 0.45, position.z]}
          center
          distanceFactor={8}
          style={{ pointerEvents: 'none' }}
        >
          <div className="whitespace-nowrap rounded-xl bg-white/95 px-3 py-1.5 text-center border border-[#dceaf2] shadow-[0_4px_12px_rgba(15,23,42,0.08)]">
            <div className="text-xs font-semibold text-[#172334]">{mod.name}</div>
            {isHovered && (
              <div className="mt-0.5 text-[10px] text-[#64748b] max-w-[180px]">
                {mod.description.slice(0, 60)}…
              </div>
            )}
          </div>
        </Html>
      )}
    </group>
  );
};

const EcosystemScene: React.FC<{
  scrollProgressRef: React.MutableRefObject<number>;
  hoveredModule: string | null;
  onHoverModule: (id: string | null) => void;
}> = ({ scrollProgressRef, hoveredModule, onHoverModule }) => {
  const groupRef = useRef<THREE.Group>(null);
  const { viewport } = useThree();
  const radius = Math.min(viewport.width, viewport.height) * 0.32 || 2.4;

  const positions = useMemo(
    () => computeNodePositions(MODULES.length, radius),
    [radius],
  );

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const ecoProgress = Math.max(0, Math.min(1, (scrollProgressRef.current - 0.72) * 5));
    groupRef.current.rotation.y = clock.getElapsedTime() * 0.04 + ecoProgress * Math.PI * 0.5;
  });

  return (
    <group ref={groupRef}>
      <ConnectionLines modules={MODULES} positions={positions} />
      {MODULES.map((mod, i) => (
        <ModuleNode
          key={mod.id}
          mod={mod}
          position={positions[i]}
          hovered={hoveredModule}
          onHover={onHoverModule}
        />
      ))}
      <mesh>
        <sphereGeometry args={[0.16, 16, 16]} />
        <meshStandardMaterial
          color="#087bae"
          emissive="#18bcef"
          emissiveIntensity={0.8}
          transparent
          opacity={0.95}
        />
      </mesh>
      <pointLight color="#18bcef" intensity={1.5} distance={8} />
    </group>
  );
};

interface EcosystemNetworkProps {
  scrollProgressRef: React.MutableRefObject<number>;
  className?: string;
  hoveredModule: string | null;
  onHoverModule: (id: string | null) => void;
}

export const EcosystemNetwork: React.FC<EcosystemNetworkProps> = ({
  scrollProgressRef,
  className = '',
  hoveredModule,
  onHoverModule,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.02 },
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
    <div ref={wrapperRef} className={`absolute inset-0 ${className}`}>
      <Canvas
        frameloop={active ? 'always' : 'demand'}
        camera={{ position: [0, 0, 8], fov: 50 }}
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        style={{ background: 'transparent' }}
      >
        <ambientLight intensity={0.5} />
        <directionalLight position={[5, 5, 5]} intensity={0.5} />
        <EcosystemScene
          scrollProgressRef={scrollProgressRef}
          hoveredModule={hoveredModule}
          onHoverModule={onHoverModule}
        />
      </Canvas>
    </div>
  );
};
