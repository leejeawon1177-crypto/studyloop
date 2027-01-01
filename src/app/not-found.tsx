import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="mb-2 text-sm font-bold text-indigo-600">404 NOT FOUND</p>
        <h2 className="mb-2 text-xl font-bold text-slate-900">
          페이지를 찾을 수 없습니다
        </h2>
        <p className="mb-6 text-sm text-slate-600">
          요청하신 주소가 잘못되었거나 삭제된 페이지입니다.
        </p>
        <Link className="inline-block w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700" href="/">
          StudyLoop 홈으로 이동
        </Link>
      </div>
    </div>
  );
}