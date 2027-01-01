import React from 'react';

interface StudyCardProps {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  onClick?: () => void;
}

export default function StudyCard({
  children,
  className = '',
  interactive = false,
  onClick,
}: StudyCardProps) {
  return (
    <div
      onClick={onClick}
      className={`
        rounded-2xl border-2 border-slate-200 border-b-4 bg-white p-5
        ${
          interactive
            ? 'cursor-pointer transition-all hover:border-[#1CB0F6] hover:bg-[#F0FAFF] active:translate-y-[2px] active:border-b-2'
            : ''
        }
        ${className}
      `}
    >
      {children}
    </div>
  );
}