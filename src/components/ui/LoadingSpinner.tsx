import { HTMLAttributes, forwardRef } from 'react';

export interface LoadingSpinnerProps extends HTMLAttributes<HTMLDivElement> {
  size?: 'sm' | 'md' | 'lg';
  color?: 'primary' | 'white' | 'gray';
  fullScreen?: boolean;
  message?: string;
}

export const LoadingSpinner = forwardRef<HTMLDivElement, LoadingSpinnerProps>(
  ({ size = 'md', color = 'primary', fullScreen = false, message, className = '', ...props }, ref) => {
    const sizeStyles = {
      sm: 'h-4 w-4 border-2',
      md: 'h-8 w-8 border-3',
      lg: 'h-12 w-12 border-4',
    };

    const colorStyles = {
      primary: 'border-primary-600 border-t-transparent',
      white: 'border-white border-t-transparent',
      gray: 'border-gray-600 border-t-transparent',
    };

    const spinner = (
      <div
        ref={ref}
        className={`${sizeStyles[size]} ${colorStyles[color]} rounded-full animate-spin ${className}`}
        role="status"
        aria-live="polite"
        {...props}
      >
        <span className="sr-only">Loading...</span>
      </div>
    );

    if (fullScreen) {
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/90 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-4 p-6">
            {spinner}
            {message && <p className="text-gray-600 text-sm">{message}</p>}
          </div>
        </div>
      );
    }

    if (message) {
      return (
        <div className="flex flex-col items-center gap-3 p-6">
          {spinner}
          <p className="text-gray-600 text-sm">{message}</p>
        </div>
      );
    }

    return spinner;
  }
);

LoadingSpinner.displayName = 'LoadingSpinner';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'text' | 'circular' | 'rectangular';
  width?: string | number;
  height?: string | number;
  animation?: 'pulse' | 'wave';
}

export function Skeleton({
  variant = 'text',
  width = '100%',
  height,
  animation = 'pulse',
  className = '',
  ...props
}: SkeletonProps) {
  const variantStyles = {
    text: 'h-4 rounded',
    circular: 'rounded-full',
    rectangular: 'rounded-lg',
  };

  const animationStyles = {
    pulse: 'animate-pulse',
    wave: 'animate-[shimmer_1.5s_infinite]',
  };

  return (
    <div
      className={`${variantStyles[variant]} ${animationStyles[animation]} bg-gray-200 ${className}`}
      style={{ width, height: height || (variant === 'text' ? '1rem' : undefined) }}
      {...props}
    />
  );
}