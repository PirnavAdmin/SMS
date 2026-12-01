import React from 'react';
import { useMagneticEffect } from '../hooks/useMagneticEffect';

interface MagneticButtonProps {
  children: React.ReactNode;
  onClick?: () => void;
  onMouseEnter?: () => void;
  variant?: 'primary' | 'glass';
  className?: string;
  size?: 'md' | 'lg';
  disabled?: boolean;
  loading?: boolean;
}

export const MagneticButton: React.FC<MagneticButtonProps> = ({
  children,
  onClick,
  onMouseEnter: onEnterProp,
  variant = 'primary',
  className = '',
  size = 'lg',
  disabled = false,
  loading = false,
}) => {
  const { onMouseEnter, onMouseMove, onMouseLeave } = useMagneticEffect({ strength: 0.18 });

  const base =
    size === 'lg'
      ? 'px-6 py-2.5 sm:px-7 sm:py-3 text-sm font-semibold min-h-[44px]'
      : 'px-5 py-2 text-xs sm:text-sm font-semibold min-h-[38px]';

  const variantClass =
    variant === 'primary'
      ? 'text-white shadow-[0_6px_18px_rgba(8,123,174,0.25)] hover:shadow-[0_10px_24px_rgba(8,123,174,0.34)] hover:brightness-105'
      : 'bg-[#e5f5fc] border border-[#d9e7f0] text-[#087bae] shadow-[0_2px_8px_rgba(8,123,174,0.08)] hover:bg-[#d7effa] hover:border-[#b7dcf0] hover:shadow-[0_6px_16px_rgba(8,123,174,0.14)]';

  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={`group relative inline-flex cursor-pointer items-center justify-center gap-2 rounded-full transition-[background-color,border-color,box-shadow,color,filter,opacity] duration-200 ease-out active:scale-[0.97] disabled:pointer-events-none disabled:opacity-70 ${base} ${variantClass} ${className}`}
      style={{
        willChange: 'transform',
        ...(variant === 'primary'
          ? { background: 'linear-gradient(135deg, #087bae 0%, #18bcef 100%)' }
          : undefined),
      }}
      onClick={onClick}
      onMouseEnter={(e) => {
        onEnterProp?.();
        onMouseEnter(e);
      }}
      onMouseMove={onMouseMove}
      onMouseLeave={onMouseLeave}
    >
      <span className="relative z-10 flex items-center gap-2">{children}</span>
    </button>
  );
};
