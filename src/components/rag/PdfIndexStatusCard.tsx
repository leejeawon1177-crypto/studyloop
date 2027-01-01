'use client';

import React, { useRef, useState } from 'react';
import {
  extractPdfInBrowser,
  MAX_PDF_UPLOAD_BYTES,
  type ExtractedPdfDocument,
  type PdfExtractionProgress,
} from '@/lib/pdfExtractor';
import ChunkyButton from '@/components/ui/ChunkyButton';
import StudyCard from '@/components/ui/StudyCard';
import StudyProgressBar from '@/components/ui/StudyProgressBar';
import {
  formatCharCount,
  formatShortHash,
  type IndexedDocumentSummary,
} from './ragUiTypes';

export interface PdfIndexStatusCardProps {
  /** 이미 인덱싱되어 저장된 문서 요약 (새로고침 후에도 표시) */
  indexedDocument: IndexedDocumentSummary | null;
  /** 브라우저 PDF 추출이 완료되면 호출 (청킹·저장·단원 분석 연결용) */
  onExtracted: (doc: ExtractedPdfDocument) => void | Promise<void>;
  /** 스캔/도표 페이지 선별 OCR 요청 핸들러 (선택) */
  onRequestSelectiveOcr?: (pages: readonly number[]) => void;
  /** 인덱싱된 문서 초기화 핸들러 (선택) */
  onClearDocument?: () => void;
  disabled?: boolean;
  /** 동일 해시 캐시 재사용 여부 배지 표시 */
  cacheHit?: boolean;
}

export default function PdfIndexStatusCard({
  indexedDocument,
  onExtracted,
  onRequestSelectiveOcr,
  onClearDocument,
  disabled = false,
  cacheHit = false,
}: PdfIndexStatusCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [progress, setProgress] = useState<PdfExtractionProgress | null>(null);
  const [localError, setLocalError] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLocalError('');
    setExtracting(true);
    setProgress({ currentPage: 0, totalPages: 0, phase: 'hashing' });

    try {
      const extracted = await extractPdfInBrowser(file, (next) => setProgress(next));
      await onExtracted(extracted);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'PDF 텍스트 추출 중 오류가 발생했습니다.'
      );
    } finally {
      setExtracting(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  const maxMb = Math.round(MAX_PDF_UPLOAD_BYTES / (1024 * 1024));
  const hasOcrCandidates =
    indexedDocument !== null && indexedDocument.ocrCandidatePages.length > 0;

  return (
    <StudyCard className="space-y-3.5 max-md:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-sm font-extrabold text-slate-900">
              PDF 원문 페이지 인덱싱 (최대 {maxMb}MB)
            </h3>
            {indexedDocument && (
              <span className="rounded-xl border border-[#A5E870] bg-[#D7FFB8] px-2 py-0.5 text-[10px] font-extrabold text-[#3B8702]">
                {cacheHit ? '해시 캐시 재사용' : '인덱싱 완료'}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            브라우저에서 페이지별 원문을 1회 추출·저장해 질문과 퀴즈에 필요한 페이지만 검색합니다.
            (매 요청마다 PDF 전체를 전송하지 않아 토큰을 크게 절감합니다.)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf"
            onChange={(e) => void handleFileChange(e)}
            disabled={disabled || extracting}
            className="sr-only"
            id="rag-pdf-file-input"
          />
          <ChunkyButton
            type="button"
            variant="secondary"
            size="sm"
            disabled={disabled || extracting}
            onClick={() => inputRef.current?.click()}
            className="max-md:min-h-11"
          >
            {extracting ? '페이지 추출 중...' : indexedDocument ? '새 PDF 교체' : 'PDF 선택 및 인덱싱'}
          </ChunkyButton>
          {indexedDocument && onClearDocument && (
            <ChunkyButton
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || extracting}
              onClick={onClearDocument}
              className="max-md:min-h-11"
            >
              초기화
            </ChunkyButton>
          )}
        </div>
      </div>

      {extracting && progress && (
        <div className="space-y-1.5 rounded-2xl border-2 border-[#BEE8FF] bg-[#F0FAFF] p-3">
          <p className="text-xs font-extrabold text-[#1899D6]">
            {progress.phase === 'hashing'
              ? '파일 해시(SHA-256) 계산 중...'
              : `PDF 원문 추출 중... (${progress.currentPage} / ${progress.totalPages}쪽)`}
          </p>
          {progress.totalPages > 0 && (
            <StudyProgressBar
              current={progress.currentPage}
              total={progress.totalPages}
              label="페이지"
            />
          )}
        </div>
      )}

      {localError && (
        <div className="rounded-2xl border-2 border-[#FFB2B2] bg-[#FFDFE0] px-3.5 py-2.5 text-xs font-bold text-[#EA2B2B]">
          ⚠️ {localError}
        </div>
      )}

      {indexedDocument ? (
        <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-slate-50 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="truncate text-xs font-extrabold text-slate-900">
              📄 {indexedDocument.fileName}
            </p>
            <span className="rounded-lg bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-500">
              SHA-256 {formatShortHash(indexedDocument.fileHash)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-slate-200 bg-white px-2 py-2">
              <p className="text-[10px] font-semibold text-slate-500">페이지</p>
              <p className="text-xs font-extrabold text-slate-900 tabular-nums">
                {indexedDocument.pageCount}쪽
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-2 py-2">
              <p className="text-[10px] font-semibold text-slate-500">검색 청크</p>
              <p className="text-xs font-extrabold text-[#1899D6] tabular-nums">
                {indexedDocument.chunkCount}개
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-2 py-2">
              <p className="text-[10px] font-semibold text-slate-500">추출 원문</p>
              <p className="text-xs font-extrabold text-[#46A302] tabular-nums">
                {formatCharCount(indexedDocument.charCount)}
              </p>
            </div>
          </div>

          {hasOcrCandidates && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#FFD8A8] bg-[#FFF9F0] px-3 py-2 text-xs">
              <div className="min-w-0 flex-1">
                <p className="font-extrabold text-[#D97706]">
                  스캔·이미지 추정 페이지 {indexedDocument.ocrCandidatePages.length}쪽 감지
                </p>
                <p className="mt-0.5 text-[11px] text-amber-800/80">
                  대상: p.{indexedDocument.ocrCandidatePages.slice(0, 8).join(', p.')}
                  {indexedDocument.ocrCandidatePages.length > 8
                    ? ` 외 ${indexedDocument.ocrCandidatePages.length - 8}쪽`
                    : ''}
                </p>
              </div>
              {onRequestSelectiveOcr && (
                <ChunkyButton
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled || extracting}
                  onClick={() => onRequestSelectiveOcr(indexedDocument.ocrCandidatePages)}
                  className="max-md:w-full max-md:min-h-11"
                >
                  해당 페이지만 선별 OCR
                </ChunkyButton>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="rounded-2xl border-2 border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-400">
          아직 인덱싱된 PDF 원문이 없습니다. 전공 강의자료 PDF를 선택하면 페이지별로 자동 분할됩니다.
        </p>
      )}
    </StudyCard>
  );
}
