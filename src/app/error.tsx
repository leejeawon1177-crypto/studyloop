'use client';

import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('StudyLoop Runtime Error:', error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-xl font-bold text-rose-600">
          !
        </div>
        <h2 className="mb-2 text-lg font-bold text-slate-900">
          일시적인 오류가 발생했습니다
        </h2>
        <p className="mb-6 text-sm text-slate-600">
          네트워크 상태나 데이터 처리 중 문제가 생겼습니다. 아래 버튼을 눌러 다시 시도해 주세요.
        </p>
        <div className="flex flex-col gap-2">
          <button
            onClick={() => reset()}
            className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            다시 시도하기
          </button>
          <button
            onClick={() => (window.location.href = '/')}
            className="w-full rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-200"
          >
            홈으로 돌아가기
          </button>
        </div>
      </div>
    </div>
  );
}