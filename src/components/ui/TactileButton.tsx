import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type TactileVariant =
  | 'primary'
  | 'success'
  | 'warning'
  | 'advanced'
  | 'danger'
  | 'surface';

export type TactileSize = 'sm' | 'md' | 'lg';

interface TactileButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: TactileVariant;
  size?: TactileSize;
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<TactileVariant, string> = {
  primary:
    'bg-brand text-white border-brand-dark hover:brightness-105 focus-visible:ring-brand/40',
  success:
    'bg-mastered text-white border-mastered-dark hover:brightness-105 focus-visible:ring-mastered/40',
  warning:
    'bg-pending text-amber-950 border-pending-dark hover:brightness-105 focus-visible:ring-pending/40',
  advanced:
    'bg-advanced text-white border-advanced-dark hover:brightness-105 focus-visible:ring-advanced/40',
  danger:
    'bg-danger text-white border-danger-dark hover:brightness-105 focus-visible:ring-danger/40',
  surface:
    'bg-white text-slate-700 border-card-border hover:bg-pending-light/60 focus-visible:ring-brand/30',
};

const SIZE_CLASSES: Record<TactileSize, string> = {
  sm: 'min-h-[36px] px-3 py-1.5 text-xs gap-1.5',
  md: 'min-h-[44px] px-4 py-2.5 text-sm gap-2',
  lg: 'min-h-[50px] px-6 py-3 text-base gap-2.5',
};

/**
 * PRD 立体按压按钮（3D Tactile Button）
 * rounded-2xl + border-b-4 实体阴影，点击时 active:translate-y-[2px] active:border-b-2
 */
export function TactileButton({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  type = 'button',
  children,
  ...rest
}: TactileButtonProps) {
  return (
    <button
      type={type}
      className={[
        'inline-flex items-center justify-center rounded-2xl border-2 border-b-4 font-extrabold',
        'transition-[transform,filter,background-color] duration-100 select-none cursor-pointer',
        'active:translate-y-[2px] active:border-b-2',
        'focus-visible:outline-none focus-visible:ring-4',
        'disabled:opacity-50 disabled:cursor-not-allowed disabled:active:translate-y-0 disabled:active:border-b-4',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? 'w-full' : '',
        className,
      ].join(' ')}
      {...rest}
    >
      {children}
    </button>
  );
}
