import React, { useRef, useCallback, useEffect, type MouseEvent } from 'react';

interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
  tilt?: boolean;
  glow?: string;
  onClick?: () => void;
  as?: React.ElementType;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  className = '',
  tilt = true,
  glow,
  onClick,
  as: Tag = 'div',
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const targetRef = useRef({ rx: 0, ry: 0, scale: 1 });
  const currentRef = useRef({ rx: 0, ry: 0, scale: 1 });
  const rafRef = useRef<number>(0);

  const canTilt = useCallback(() => {
    if (!tilt || typeof window === 'undefined') return false;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    if (!window.matchMedia('(pointer: fine)').matches) return false;
    return !document.hidden;
  }, [tilt]);

  const stopRaf = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const tick = useCallback(() => {
    rafRef.current = 0;
    const el = cardRef.current;
    if (!el) return;

    const cur = currentRef.current;
    const tgt = targetRef.current;
    const drx = tgt.rx - cur.rx;
    const dry = tgt.ry - cur.ry;
    const ds = tgt.scale - cur.scale;

    cur.rx += drx * 0.2;
    cur.ry += dry * 0.2;
    cur.scale += ds * 0.2;

    if (Math.abs(drx) < 0.03 && Math.abs(dry) < 0.03 && Math.abs(ds) < 0.001) {
      cur.rx = tgt.rx;
      cur.ry = tgt.ry;
      cur.scale = tgt.scale;
      el.style.transform =
        cur.rx === 0 && cur.ry === 0 && cur.scale === 1
          ? ''
          : `perspective(800px) rotateY(${cur.ry.toFixed(2)}deg) rotateX(${cur.rx.toFixed(2)}deg) scale3d(${cur.scale.toFixed(3)}, ${cur.scale.toFixed(3)}, 1)`;
      return;
    }

    el.style.transform = `perspective(800px) rotateY(${cur.ry.toFixed(2)}deg) rotateX(${cur.rx.toFixed(2)}deg) scale3d(${cur.scale.toFixed(3)}, ${cur.scale.toFixed(3)}, 1)`;
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const schedule = useCallback(() => {
    if (!rafRef.current) {
      rafRef.current = requestAnimationFrame(tick);
    }
  }, [tick]);

  useEffect(() => stopRaf, [stopRaf]);

  const handleMouseEnter = useCallback(() => {
    if (!canTilt() || !cardRef.current) return;
    rectRef.current = cardRef.current.getBoundingClientRect();
  }, [canTilt]);

  const handleMouseMove = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      if (!canTilt() || !cardRef.current) return;
      const rect = rectRef.current ?? cardRef.current.getBoundingClientRect();
      rectRef.current = rect;
      if (rect.width === 0 || rect.height === 0) return;

      const x = (e.clientX - rect.left) / rect.width - 0.5;
      const y = (e.clientY - rect.top) / rect.height - 0.5;
      targetRef.current = { rx: -y * 4.5, ry: x * 4.5, scale: 1.01 };
      schedule();
    },
    [canTilt, schedule],
  );

  const handleMouseLeave = useCallback(() => {
    rectRef.current = null;
    targetRef.current = { rx: 0, ry: 0, scale: 1 };
    if (cardRef.current && canTilt()) {
      schedule();
    } else if (cardRef.current) {
      cardRef.current.style.transform = '';
    }
  }, [canTilt, schedule]);

  return (
    <Tag
      ref={cardRef as any}
      className={`relative overflow-hidden rounded-[18px] border border-[#dceaf2] bg-white transition-[border-color,box-shadow] duration-200 ease-out ${
        onClick ? 'cursor-pointer' : ''
      } ${className}`}
      style={{
        boxShadow: glow
          ? `0 8px 24px -6px ${glow}22, 0 4px 12px rgba(15, 23, 42, 0.06)`
          : '0 4px 12px rgba(15, 23, 42, 0.06)',
        willChange: tilt ? 'transform' : undefined,
      }}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={onClick}
    >
      {children}
    </Tag>
  );
};
