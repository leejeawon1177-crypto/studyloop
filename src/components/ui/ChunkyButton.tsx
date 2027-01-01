'use client';

import React from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'outline' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ChunkyButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-[#58CC02] text-white border-[#46A302] hover:bg-[#61DF04]',
  secondary:
    'bg-[#1CB0F6] text-white border-[#1899D6] hover:bg-[#23B8FF]',
  danger:
    'bg-[#FF4B4B] text-white border-[#EA2B2B] hover:bg-[#FF5C5C]',
  outline:
    'bg-white text-slate-700 border-slate-200 hover:bg-slate-50',
  ghost:
    'bg-transparent text-slate-500 border-transparent hover:bg-slate-100 !border-b-0 active:!translate-y-0',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'px-3.5 py-2 text-xs rounded-xl',
  md: 'px-5 py-3 text-sm rounded-2xl',
  lg: 'px-6 py-3.5 text-base rounded-2xl',
};

export default function ChunkyButton({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  disabled,
  children,
  ...props
}: ChunkyButtonProps) {
  return (
    <button
      disabled={disabled}
      className={`
        inline-flex items-center justify-center gap-2 font-extrabold tracking-tight
        border-2 border-b-4 transition-all duration-100 select-none
        active:translate-y-[3px] active:border-b-2
        disabled:opacity-50 disabled:cursor-not-allowed disabled:active:translate-y-0 disabled:active:border-b-4
        ${variantStyles[variant]}
        ${sizeStyles[size]}
        ${fullWidth ? 'w-full' : ''}
        ${className}
      `}
      {...props}
    >
      {children}
    </button>
  );
}