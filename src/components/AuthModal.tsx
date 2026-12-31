'use client';

import React, { useState } from 'react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setErr('Supabase 환경변수가 설정되지 않아 게스트 모드만 사용할 수 있습니다.');
      return;
    }
    setBusy(true);
    setErr('');
    setMsg('');

    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;

        if (data.session) {
          onSuccess();
          onClose();
        } else {
          setMsg(
            '가입이 완료되었습니다. 입력하신 이메일함에서 인증 링크를 클릭한 뒤 로그인해 주세요.'
          );
          setMode('login');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        onSuccess();
        onClose();
      }
    } catch (error) {
      setErr(error instanceof Error ? error.message : '인증 처리 중 오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">
            {mode === 'login' ? '계정 로그인 (클라우드 동기화)' : '새 계정 만들기'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-slate-400 hover:text-slate-700"
          >
            닫기
          </button>
        </div>

        {!isSupabaseConfigured && (
          <p className="mb-3 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800">
            Supabase 환경변수가 아직 설정되지 않았습니다. 아래 게스트 모드로 먼저 체험할 수 있습니다.
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">이메일</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@hanyang.ac.kr"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              비밀번호 (6자 이상)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          {err && <p className="text-xs text-rose-600">{err}</p>}
          {msg && <p className="text-xs text-emerald-700">{msg}</p>}

          <button
            type="submit"
            disabled={busy || !isSupabaseConfigured}
            className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? '처리 중...' : mode === 'login' ? '로그인' : '회원가입'}
          </button>
        </form>

        <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3 text-center text-xs">
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login');
              setErr('');
              setMsg('');
            }}
            className="font-semibold text-indigo-600 hover:underline"
          >
            {mode === 'login' ? '계정이 없으신가요? 회원가입' : '이미 계정이 있으신가요? 로그인'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-100 py-2 font-semibold text-slate-700 hover:bg-slate-200"
          >
            로그인 없이 게스트 모드로 계속하기
          </button>
        </div>
      </div>
    </div>
  );
}