import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary:
    'bg-gradient-to-b from-purple-600 to-purple-700 text-white shadow-[0_1px_2px_rgba(88,28,135,0.25),inset_0_1px_0_rgba(255,255,255,0.2)] hover:from-purple-500 hover:to-purple-700 hover:shadow-[0_4px_12px_-2px_rgba(147,51,234,0.35)] focus-visible:ring-purple-500 disabled:from-purple-400 disabled:to-purple-400',
  secondary:
    'border border-slate-200 bg-white text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:ring-purple-500',
  danger:
    'bg-gradient-to-b from-red-600 to-red-700 text-white shadow-[0_1px_2px_rgba(185,28,28,0.25),inset_0_1px_0_rgba(255,255,255,0.2)] hover:from-red-500 hover:to-red-700 focus-visible:ring-red-500 disabled:from-red-400 disabled:to-red-400',
  success:
    'bg-gradient-to-b from-emerald-600 to-emerald-700 text-white shadow-[0_1px_2px_rgba(4,120,87,0.25),inset_0_1px_0_rgba(255,255,255,0.2)] hover:from-emerald-500 hover:to-emerald-700 focus-visible:ring-emerald-500 disabled:from-emerald-400 disabled:to-emerald-400',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-purple-500',
};

const SIZES = {
  xs: 'h-7 gap-1 px-2 text-xs',
  sm: 'h-8 gap-1.5 px-2.5 text-xs',
  md: 'h-9 gap-1.5 px-3.5 text-[13px]',
  icon: 'h-8 w-8 justify-center',
};

const Button = forwardRef(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    icon: Icon,
    children,
    className = '',
    disabled,
    type = 'button',
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg font-medium transition-all duration-150 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70 disabled:active:scale-100 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        Icon && <Icon className="h-4 w-4" aria-hidden="true" />
      )}
      {children}
    </button>
  );
});

export default Button;
