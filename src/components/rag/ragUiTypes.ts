export interface SourceEvidenceChunk {
  id: string;
  pageNumber: number;
  chunkIndex: number;
  content: string;
  score?: number;
  fileName?: string;
}

export interface IndexedDocumentSummary {
  id?: string;
  fileName: string;
  fileHash: string;
  pageCount: number;
  charCount: number;
  chunkCount: number;
  ocrCandidatePages: readonly number[];
  extractionMode: 'text' | 'ocr_hybrid';
  indexedAt?: string;
}

export interface DailyAiQuotaSummary {
  usedToday: number;
  dailyLimit?: number;
  proUsedToday?: number;
  proDailyLimit?: number;
}

export function formatShortHash(hash: string): string {
  return hash.length > 10 ? hash.slice(0, 10) : hash;
}

export function formatCharCount(count: number): string {
  if (count >= 10000) {
    return `${(count / 10000).toFixed(1)}만자`;
  }
  return `${count.toLocaleString('ko-KR')}자`;
}
