import React from 'react';

/* Shared dark-theme primitives. Relies on the rgb-shell-* CSS injected by App.tsx. */

export const eyebrow =
  'text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500';
export const labelCls = 'block text-xs font-semibold text-zinc-300';
export const fieldCls =
  'h-11 w-full rounded-xl border border-white/10 bg-black/60 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none transition focus:border-sky-400/60 focus:bg-black focus:ring-2 focus:ring-sky-400/15';
export const cardSoft = 'rounded-2xl border border-white/10 bg-white/[0.03]';
export const insetCard = 'rounded-2xl border border-white/10 bg-black/40';
export const ghostBtn =
  'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs font-semibold text-zinc-200 transition hover:border-white/20 hover:bg-white/[0.08] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';
const stepBase =
  'flex shrink-0 items-center justify-center border border-white/10 bg-white/[0.04] font-mono text-sm font-bold text-zinc-200 transition hover:bg-white/[0.1] cursor-pointer';
export const stepBtnSm = `${stepBase} h-8 w-8 rounded-lg`;
export const stepBtnLg = `${stepBase} h-11 w-11 rounded-xl`;
export const segCls = (on: boolean) =>
  `flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition cursor-pointer ${
    on
      ? 'bg-zinc-800 text-white shadow-sm ring-1 ring-sky-400/30'
      : 'text-zinc-400 hover:text-zinc-100'
  }`;
export const alertOk =
  'flex items-center gap-2.5 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-200';
export const alertErr =
  'flex items-center gap-2.5 rounded-2xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-xs font-semibold text-red-200';

type RgbPanelProps = React.HTMLAttributes<HTMLElement> & {
  tag?: 'div' | 'button' | 'form' | 'section' | 'aside';
  type?: 'button' | 'submit';
  surfaceClassName?: string;
  glow?: boolean;
};

export const RgbPanel: React.FC<RgbPanelProps> = ({
  tag = 'div',
  className = '',
  surfaceClassName = '',
  glow = true,
  children,
  ...rest
}) => {
  const Tag = tag as React.ElementType;
  return (
    <Tag className={`rgb-shell-rim ${className}`} {...rest}>
      {glow && (
        <span aria-hidden="true" className="rgb-shell-glow">
          <span className="rgb-shell-clip" />
        </span>
      )}
      <span aria-hidden="true" className="rgb-shell-clip rgb-shell-line" />
      <div className={`rgb-shell-surface ${surfaceClassName}`}>{children}</div>
    </Tag>
  );
};
