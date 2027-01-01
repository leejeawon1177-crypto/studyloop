'use client';

const steps = [
  { id: 1, label: '목표', path: 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12l9-9m-4 0v4h4' },
  { id: 2, label: '계획', path: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 15l3 3 5-5' },
  { id: 3, label: '실행', path: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14' },
  { id: 4, label: '점검', path: 'M3 3v18h18M8 16v-4m5 4V5m5 11V9' },
  { id: 5, label: '재계획', path: 'M4 10a8 8 0 0 1 14-3l2 3m0-6v6h-6M20 14a8 8 0 0 1-14 3l-2-3m0 6v-6h6' },
] as const;

type Step = (typeof steps)[number]['id'];

type Props = {
  activeStep: Step;
  onStepChange: (step: Step) => void;
};

export default function MobileBottomNav({ activeStep, onStepChange }: Props) {
  return (
    <nav
      aria-label="학습 단계"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] shadow-[0_-4px_16px_#0f172a08] md:hidden"
    >
      {steps.map(({ id, label, path }) => (
        <button
          key={id}
          type="button"
          aria-current={activeStep === id ? 'step' : undefined}
          aria-label={id + '단계 ' + label}
          onClick={() => onStepChange(id)}
          className="group flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-slate-500 focus-visible:outline-offset-[-3px] focus-visible:outline-indigo-500 aria-[current=step]:font-bold aria-[current=step]:text-indigo-700"
        >
          <span className="rounded-full px-3 py-1 group-aria-[current=step]:bg-indigo-100">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d={path} />
            </svg>
          </span>
          {label}
        </button>
      ))}
    </nav>
  );
}
