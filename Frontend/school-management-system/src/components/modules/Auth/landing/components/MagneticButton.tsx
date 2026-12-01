import React from 'react';
import { useMagneticEffect } from '../hooks/useMagneticEffect';

interface MagneticButtonProps {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'glass';
  className?: string;
  size?: 'md' | 'lg';
}

export const MagneticButton: React.FC<MagneticButtonProps> = ({
  children,
  onClick,
  variant = 'primary',
  className = '',
  size = 'lg',
}) => {
  const { onMouseMove, onMouseLeave } = useMagneticEffect({ strength: 0.2 });

  const base =
    size === 'lg'
      ? 'px-6 py-2.5 sm:px-7 sm:py-3 text-sm font-semibold'
      : 'px-5 py-2 text-xs sm:text-sm font-semibold';

  const variantClass =
    variant === 'primary'
      ? 'text-white shadow-[0_6px_18px_rgba(8,123,174,0.25)] hover:shadow-[0_8px_22px_rgba(8,123,174,0.35)] hover:brightness-105'
      : 'bg-[#e5f5fc] border border-[#d9e7f0] text-[#087bae] hover:bg-[#d7effa]';

  return (
    <button
      type="button"
      className={`group relative inline-flex cursor-pointer items-center justify-center gap-2 rounded-full transition-all duration-300 ease-out ${base} ${variantClass} ${className}`}
      style={
        variant === 'primary'
          ? { background: 'linear-gradient(135deg, #087bae 0%, #18bcef 100%)' }
          : undefined
      }
      onClick={onClick}
      onMouseMove={onMouseMove}
      onMouseLeave={onMouseLeave}
    >
      <span className="relative z-10 flex items-center gap-2">{children}</span>
    </button>
  );
};
