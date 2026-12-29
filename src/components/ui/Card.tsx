import type { HTMLAttributes } from 'react';

export type CardVariant = 'default' | 'elevated' | 'inset';
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
  as?: 'div' | 'section';
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: 'rounded-card bg-surface border border-subtle shadow-card',
  elevated: 'rounded-card bg-surface-elevated border border-white/10 shadow-card',
  inset: 'rounded-2xl bg-surface-subtle border border-subtle',
};

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: '',
  sm: 'p-3',
  md: 'p-4 sm:p-5',
  lg: 'p-5 sm:p-6',
};

export function Card({
  variant = 'default',
  padding = 'md',
  as = 'div',
  className = '',
  children,
  ...rest
}: CardProps) {
  const Component = as;
  const classes = [VARIANT_CLASSES[variant], PADDING_CLASSES[padding], className]
    .filter(Boolean)
    .join(' ');

  return (
    <Component className={classes} {...rest}>
      {children}
    </Component>
  );
}
