'use client';

import React, { useMemo, useState } from 'react';
import MathText from '@/components/MathText';
import type { WorkspaceViewId } from '@/components/WorkspaceSidebar';

export interface PdfDocumentViewerProps {
  courseTitle: string;
  materialFileName: string;
  materialText: string;
  pdfObjectUrl: string;
  onUploadPdf: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onNavigate: (view: WorkspaceViewId) => void;
}

type ViewerTab = 'pdf' | 'text';

export default function PdfDocumentViewer({
  courseTitle,
  materialFileName,
  materialText,
  pdfObjectUrl,
  onUploadPdf,
  onNavigate,
}: PdfDocumentViewerProps) {
  const [tab, setTab] = useState<ViewerTab>(() => (pdfObjectUrl ? 'pdf' : 'text'));
  const [searchQuery, setSearchQuery] = useState('');
  const [renderMath, setRenderMath] = useState(true);

  const paragraphs = useMemo(() => {
    if (!materialText.trim()) return [];
    return materialText
      .split(/\n{2,}/)
      .map((block, index) => ({ id: index + 1, text: block.trim() }))
      .filter((block) => block.text.length > 0);
  }, [materialText]);

  const filteredParagraphs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return paragraphs;
    return paragraphs.filter((p) => p.text.toLowerCase().includes(q));
  }, [paragraphs, searchQuery]);

  const effectiveTab: ViewerTab = tab === 'pdf' && !pdfObjectUrl ? 'text' : tab;

  return (
    <div className="space-y-4">
      {/* 상단 툴바 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 max-md:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">{courseTitle}</p>
            <h2 className="mt-0.5 truncate text-base font-bold text-slate-900">
              {materialFileName || '업로드된 PDF 파일 없음'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 max-md:min-h-11">
              PDF 파일 열기
              <input
                type="file"
                accept="application/pdf"
                onChange={(e) => {
                  onUploadPdf(e);
                  setTab('pdf');
                }}
                className="sr-only"
              />
            </label>
            {pdfObjectUrl && (
              <a
                href={pdfObjectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 max-md:min-h-11"
              >
                새 탭에서 보기
              </a>
            )}
            <button
              type="button"
              onClick={() => onNavigate('materials')}
              className="rounded-lg bg-[#111827] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              자료 업로드 · 편집
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              disabled={!pdfObjectUrl}
              onClick={() => setTab('pdf')}
              className={`rounded-md px-3 py-1.5 font-semibold transition disabled:opacity-40 ${
                effectiveTab === 'pdf'
                  ? 'bg-white text-[#1D4ED8] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              PDF 원본 뷰어
            </button>
            <button
              type="button"
              onClick={() => setTab('text')}
              className={`rounded-md px-3 py-1.5 font-semibold transition ${
                effectiveTab === 'text'
                  ? 'bg-white text-[#1D4ED8] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              저장된 원문·요약 검색 ({paragraphs.length}단락)
            </button>
          </div>

          {effectiveTab === 'text' && (
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={renderMath}
                onChange={(e) => setRenderMath(e.target.checked)}
                className="size-4 accent-[#1D4ED8]"
              />
              수식(LaTeX) 렌더링
            </label>
          )}
        </div>
      </section>

      {/* PDF 원본 iframe */}
      {effectiveTab === 'pdf' && pdfObjectUrl && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <iframe
            title={`${materialFileName || courseTitle} PDF 미리보기`}
            src={pdfObjectUrl}
            className="h-[72vh] w-full bg-slate-100"
          />
        </section>
      )}

      {/* 저장된 원문 텍스트 검색 뷰어 */}
      {effectiveTab === 'text' && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 max-md:p-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="강의자료 원문에서 키워드 검색 (예: 엔트로피, p.12, 깁스 자유에너지)"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                초기화
              </button>
            )}
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {filteredParagraphs.length} / {paragraphs.length} 단락
            </span>
          </div>

          {paragraphs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center">
              <p className="text-sm font-semibold text-slate-700">
                열람할 원문 텍스트가 아직 없습니다.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                상단의 &apos;PDF 파일 열기&apos;로 바로 열람하거나, 강의자료 업로드 화면에서 텍스트를
                입력해 주세요.
              </p>
            </div>
          ) : filteredParagraphs.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
              &quot;{searchQuery}&quot;와 일치하는 단락을 찾지 못했습니다.
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredParagraphs.map((block) => (
                <article
                  key={block.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4"
                >
                  <p className="mb-1.5 text-[10px] font-bold tracking-wide text-slate-400 tabular-nums">
                    SECTION {String(block.id).padStart(2, '0')}
                  </p>
                  {renderMath ? (
                    <MathText
                      content={block.text}
                      className="text-sm leading-relaxed text-slate-800"
                    />
                  ) : (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                      {block.text}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
