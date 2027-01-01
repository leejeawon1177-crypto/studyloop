'use client';

import React, { useState } from 'react';
import MathText from '@/components/MathText';
import ChunkyButton from '@/components/ui/ChunkyButton';
import type { SourceEvidenceChunk } from './ragUiTypes';

export interface SourceEvidenceDrawerProps {
  /** AI 응답·퀴즈 해설에 참조된 원문 근거 청크 목록 */
  chunks: readonly SourceEvidenceChunk[];
  /** 기본 펼침 여부 */
  defaultOpen?: boolean;
  label?: string;
}

export default function SourceEvidenceDrawer({
  chunks,
  defaultOpen = false,
  label = '참조 원문 근거',
}: SourceEvidenceDrawerProps) {
  const [open, setOpen] = useState(defaultOpen);

  if (chunks.length === 0) return null;

  const uniquePages = Array.from(new Set(chunks.map((c) => c.pageNumber))).sort((a, b) => a - b);
  const pageSummary =
    uniquePages.length <= 4
      ? uniquePages.map((p) => `p.${p}`).join(', ')
      : `${uniquePages.slice(0, 4).map((p) => `p.${p}`).join(', ')} 외 ${uniquePages.length - 4}쪽`;

  return (
    <div className="mt-2 rounded-xl border-2 border-[#A5E870]/70 bg-[#F3FFE8]/70 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold text-[#3B8702]">
          <span>📚 {label}</span>
          <span className="rounded-lg bg-white px-2 py-0.5 text-[10px] text-slate-700">
            {chunks.length}건 · {pageSummary}
          </span>
        </div>

        <ChunkyButton
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className="px-2 py-1 text-[11px] text-[#3B8702] hover:bg-[#D7FFB8]/60 max-md:min-h-11"
        >
          {open ? '근거 접기 ▲' : '원문 보기 ▼'}
        </ChunkyButton>
      </div>

      {open && (
        <div className="mt-2 space-y-2 border-t border-[#A5E870]/50 pt-2">
          {chunks.map((chunk) => (
            <div
              key={chunk.id}
              className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs"
            >
              <div className="mb-1 flex flex-wrap items-center justify-between gap-1 text-[10px] font-extrabold">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="rounded bg-[#F0FAFF] px-1.5 py-0.5 text-[#1899D6]">
                    p.{chunk.pageNumber}
                  </span>
                  {chunk.fileName && (
                    <span className="max-w-[180px] truncate text-slate-500">
                      {chunk.fileName}
                    </span>
                  )}
                </div>
                {typeof chunk.score === 'number' && (
                  <span className="text-slate-400 tabular-nums">
                    일치도 {Math.round(chunk.score * 100) / 100}
                  </span>
                )}
              </div>
              <MathText
                content={chunk.content}
                className="text-xs leading-relaxed text-slate-700 [&_p]:mb-1"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
