import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-coral text-white shadow-coral hover:bg-coral-hover active:scale-[0.99]',
  secondary:
    'border border-white/10 bg-surface-subtle text-lavender-bright hover:border-white/25 hover:text-white active:scale-[0.99]',
  ghost: 'bg-transparent text-lavender hover:text-white active:scale-95',
  danger: 'border border-coral/35 bg-coral-muted text-coral hover:bg-coral/25 active:scale-95',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[38px] px-3.5 py-1.5 text-xs font-semibold gap-1.5',
  md: 'min-h-[46px] px-4 py-2.5 text-sm font-semibold gap-2',
  lg: 'min-h-[52px] px-5 py-3.5 text-[15px] font-semibold gap-2',
};

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  type = 'button',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    'inline-flex items-center justify-center rounded-button font-sans transition disabled:opacity-45',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    fullWidth ? 'w-full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
}
