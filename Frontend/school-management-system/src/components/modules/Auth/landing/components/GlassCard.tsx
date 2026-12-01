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
  const rafRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleMouseMove = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      if (!tilt || !cardRef.current) return;
      const clientX = e.clientX;
      const clientY = e.clientY;

      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        const el = cardRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const x = (clientX - rect.left) / rect.width - 0.5;
        const y = (clientY - rect.top) / rect.height - 0.5;
        el.style.transform = `perspective(800px) rotateY(${x * 5}deg) rotateX(${-y * 5}deg) scale3d(1.01, 1.01, 1.01)`;
      });
    },
    [tilt],
  );

  const handleMouseLeave = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (!cardRef.current) return;
    cardRef.current.style.transform = 'perspective(800px) rotateY(0deg) rotateX(0deg) scale3d(1,1,1)';
  }, []);

  return (
    <Tag
      ref={cardRef as any}
      className={`relative overflow-hidden rounded-[18px] border border-[#dceaf2] bg-white transition-transform duration-300 ease-out ${
        onClick ? 'cursor-pointer' : ''
      } ${className}`}
      style={{
        boxShadow: glow
          ? `0 8px 24px -6px ${glow}22, 0 4px 12px rgba(15, 23, 42, 0.06)`
          : '0 4px 12px rgba(15, 23, 42, 0.06)',
        willChange: tilt ? 'transform' : undefined,
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={onClick}
    >
      {children}
    </Tag>
  );
};
