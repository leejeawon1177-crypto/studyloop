'use client';

import { useEffect, useState } from 'react';

interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}

export default function InstallPrompt() {
  const [offer, setOffer] = useState<InstallEvent | 'ios' | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)');
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (dismissed || standalone.matches || (navigator as Navigator & { standalone?: boolean }).standalone) return;

    function onInstallable(event: Event) {
      if (standalone.matches || !window.matchMedia('(width < 48rem)').matches) return;
      event.preventDefault();
      setOffer(event as InstallEvent);
    }

    const timer = ios ? window.setTimeout(() => setOffer('ios'), 0) : undefined;
    function hide() {
      window.clearTimeout(timer);
      setOffer(null);
    }

    window.addEventListener('beforeinstallprompt', onInstallable);
    window.addEventListener('appinstalled', hide);
    standalone.addEventListener('change', hide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', onInstallable);
      window.removeEventListener('appinstalled', hide);
      standalone.removeEventListener('change', hide);
    };
  }, [dismissed]);

  if (!offer || dismissed) return null;

  return (
    <aside
      aria-label="StudyLoop 설치"
      className="flex items-center gap-2 bg-indigo-950 py-2 pr-2 pl-4 text-sm text-white md:hidden"
    >
      <div className="flex-1">
        <strong>홈 화면에 StudyLoop 추가</strong>
        {offer === 'ios' && <p className="mt-0.5 text-xs text-indigo-100">Safari에서 공유 → 홈 화면에 추가를 선택하세요.</p>}
      </div>
      {offer !== 'ios' && (
        <button
          type="button"
          className="min-h-11 rounded-xl bg-indigo-600 px-4 font-semibold"
          onClick={async () => {
            setOffer(null);
            try {
              await offer.prompt();
            } catch {
              console.warn('StudyLoop 설치 안내를 열 수 없습니다.');
            }
          }}
        >
          설치
        </button>
      )}
      <button type="button" aria-label="설치 안내 닫기" onClick={() => setDismissed(true)} className="size-11 text-xl">×</button>
    </aside>
  );
}
