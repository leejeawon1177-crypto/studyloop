export interface ExtractedPdfPage {
  /** 1부터 시작하는 실제 PDF 페이지 번호 */
  pageNumber: number;
  text: string;
  charCount: number;
  /** 텍스트가 기준 미만이라 스캔/도표 OCR 후보로 분류된 페이지 여부 */
  needsOcr: boolean;
}

export interface ExtractedPdfDocument {
  fileName: string;
  fileSizeBytes: number;
  /** SHA-256 hex 문자열 (동일 파일 중복 추출·분석 방지용) */
  fileHash: string;
  pageCount: number;
  totalCharCount: number;
  ocrCandidatePages: number[];
  extractionMode: 'text' | 'ocr_hybrid';
  pages: ExtractedPdfPage[];
}

export interface PdfExtractionProgress {
  currentPage: number;
  totalPages: number;
  phase: 'hashing' | 'extracting' | 'done';
}

export const MAX_PDF_UPLOAD_BYTES = 25 * 1024 * 1024; // 25MB (브라우저 추출이므로 Vercel 4.5MB 제한 회피)
export const MAX_PDF_PAGES = 300;
export const MIN_TEXT_CHARS_PER_PAGE = 40;

/**
 * PDF 텍스트 아이템에서 추출된 원문을 정규화한다.
 * 불필요한 제어문자·과도한 공백을 정리하되 단락 줄바꿈은 보존한다.
 */
export function normalizeExtractedPageText(raw: string): string {
  return raw
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * 페이지별 텍스트를 정규화하고 스캔/도표 OCR 후보 페이지를 판별한다. (순수 함수)
 */
export function summarizeExtractedPages(
  rawPages: readonly { pageNumber: number; rawText: string }[]
): {
  pages: ExtractedPdfPage[];
  totalCharCount: number;
  ocrCandidatePages: number[];
  extractionMode: 'text' | 'ocr_hybrid';
} {
  const pages: ExtractedPdfPage[] = [];
  const ocrCandidatePages: number[] = [];
  let totalCharCount = 0;

  for (const item of rawPages) {
    const text = normalizeExtractedPageText(item.rawText);
    const meaningfulCharCount = text.replace(/\s+/g, '').length;
    const needsOcr = meaningfulCharCount < MIN_TEXT_CHARS_PER_PAGE;
    totalCharCount += text.length;
    if (needsOcr) {
      ocrCandidatePages.push(item.pageNumber);
    }
    pages.push({
      pageNumber: item.pageNumber,
      text,
      charCount: text.length,
      needsOcr,
    });
  }

  return {
    pages,
    totalCharCount,
    ocrCandidatePages,
    extractionMode: ocrCandidatePages.length > 0 ? 'ocr_hybrid' : 'text',
  };
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('이 브라우저는 SHA-256 해시 계산(Web Crypto API)을 지원하지 않습니다.');
  }
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

/**
 * 브라우저에서 pdfjs-dist를 동적 로드하여 PDF 페이지별 원문 텍스트와 파일 해시를 추출한다.
 * 서버리스 요청 바디(4.5MB) 한도를 우회해 대용량 전공 PDF도 안정적으로 인덱싱할 수 있다.
 */
export async function extractPdfInBrowser(
  file: File,
  onProgress?: (progress: PdfExtractionProgress) => void
): Promise<ExtractedPdfDocument> {
  if (typeof window === 'undefined') {
    throw new Error('extractPdfInBrowser는 브라우저 환경에서만 호출할 수 있습니다.');
  }
  if (!isPdfFile(file)) {
    throw new Error('PDF 파일만 추출할 수 있습니다.');
  }
  if (file.size <= 0) {
    throw new Error('비어 있는 PDF 파일입니다.');
  }
  if (file.size > MAX_PDF_UPLOAD_BYTES) {
    throw new Error('PDF 크기는 최대 25MB까지 지원합니다.');
  }

  onProgress?.({ currentPage: 0, totalPages: 0, phase: 'hashing' });
  const buffer = await file.arrayBuffer();
  const fileHash = await computeSha256Hex(buffer);

  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });

  try {
    const pdfDoc = await loadingTask.promise;
    const totalPages = Math.min(pdfDoc.numPages, MAX_PDF_PAGES);
    const rawPages: { pageNumber: number; rawText: string }[] = [];

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      onProgress?.({ currentPage: pageNumber, totalPages, phase: 'extracting' });
      const page = await pdfDoc.getPage(pageNumber);
      try {
        const textContent = await page.getTextContent();
        const chunks: string[] = [];
        for (const item of textContent.items) {
          if ('str' in item && typeof item.str === 'string') {
            chunks.push(item.str);
            if ('hasEOL' in item && item.hasEOL) {
              chunks.push('\n');
            } else {
              chunks.push(' ');
            }
          }
        }
        rawPages.push({ pageNumber, rawText: chunks.join('') });
      } finally {
        page.cleanup();
      }
    }

    const summary = summarizeExtractedPages(rawPages);
    onProgress?.({ currentPage: totalPages, totalPages, phase: 'done' });

    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      fileHash,
      pageCount: pdfDoc.numPages,
      totalCharCount: summary.totalCharCount,
      ocrCandidatePages: summary.ocrCandidatePages,
      extractionMode: summary.extractionMode,
      pages: summary.pages,
    };
  } finally {
    await loadingTask.destroy();
  }
}
