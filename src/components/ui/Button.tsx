import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'sun' | 'coral' | 'lilac' | 'soft' | 'ghost' | 'danger' | 'outline';
type Size = 'sm' | 'md' | 'lg';

const base =
  'relative inline-flex select-none items-center justify-center gap-2 rounded-2xl font-display font-semibold tracking-wide transition-[transform,box-shadow,background-color,opacity] duration-150 disabled:cursor-not-allowed disabled:opacity-55 active:translate-y-[2px]';

const variants: Record<Variant, string> = {
  primary: 'bg-leaf-500 text-white shadow-[0_3px_0_var(--color-leaf-700)] hover:bg-leaf-400 active:shadow-[0_1px_0_var(--color-leaf-700)]',
  sun: 'bg-sun-400 text-ink shadow-[0_3px_0_var(--color-sun-600)] hover:bg-sun-300 active:shadow-[0_1px_0_var(--color-sun-600)]',
  coral: 'bg-coral-500 text-white shadow-[0_3px_0_var(--color-coral-600)] hover:bg-coral-400 active:shadow-[0_1px_0_var(--color-coral-600)]',
  lilac: 'bg-lilac-500 text-white shadow-[0_3px_0_var(--color-lilac-600)] hover:bg-lilac-300 active:shadow-[0_1px_0_var(--color-lilac-600)]',
  soft: 'bg-leaf-100 text-leaf-800 hover:bg-leaf-200',
  ghost: 'bg-transparent text-ink-soft hover:bg-leaf-100/70',
  outline: 'border-2 border-leaf-200 bg-white text-leaf-800 hover:border-leaf-400 hover:bg-leaf-50',
  danger: 'bg-red-500 text-white shadow-[0_3px_0_#b91c1c] hover:bg-red-400 active:shadow-[0_1px_0_#b91c1c]',
};

const sizes: Record<Size, string> = {
  sm: 'min-h-9 px-3.5 text-sm',
  md: 'min-h-11 px-5 text-base',
  lg: 'min-h-13 px-7 text-lg',
};

export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', block = false, extra?: string) =>
  cn(base, variants[variant], sizes[size], block && 'w-full', extra);

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  block?: boolean;
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', block, loading, icon, className, children, disabled, type = 'button', ...rest }, ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonClass(variant, size, block, className)} {...rest}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
});

interface LinkButtonProps extends LinkProps {
  variant?: Variant;
  size?: Size;
  block?: boolean;
  icon?: ReactNode;
}

export function LinkButton({ variant = 'primary', size = 'md', block, icon, className, children, ...rest }: LinkButtonProps) {
  return (
    <Link className={buttonClass(variant, size, block, className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
