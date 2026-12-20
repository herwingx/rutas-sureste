import { forwardRef } from 'react';
import { cn } from '@/lib/utils';

const TypographyH1 = forwardRef(({ className, ...props }, ref) => (
  <h1
    ref={ref}
    className={cn(
      'scroll-m-20 text-xl sm:text-2xl font-extrabold tracking-tight text-balance text-foreground',
      className
    )}
    {...props}
  />
));
TypographyH1.displayName = 'TypographyH1';

const TypographyH2 = forwardRef(({ className, ...props }, ref) => (
  <h2
    ref={ref}
    className={cn(
      'scroll-m-20 text-base sm:text-lg font-bold tracking-tight text-balance text-foreground',
      className
    )}
    {...props}
  />
));
TypographyH2.displayName = 'TypographyH2';

const TypographyH3 = forwardRef(({ className, ...props }, ref) => (
  <h3
    ref={ref}
    className={cn(
      'scroll-m-20 text-sm sm:text-base font-semibold tracking-tight text-balance text-foreground',
      className
    )}
    {...props}
  />
));
TypographyH3.displayName = 'TypographyH3';

const TypographyH4 = forwardRef(({ className, ...props }, ref) => (
  <h4
    ref={ref}
    className={cn(
      'scroll-m-20 text-xs sm:text-[13px] font-bold tracking-tight text-balance text-foreground',
      className
    )}
    {...props}
  />
));
TypographyH4.displayName = 'TypographyH4';

const TypographyP = forwardRef(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn('text-xs sm:text-sm leading-relaxed text-foreground/90', className)}
    {...props}
  />
));
TypographyP.displayName = 'TypographyP';

const TypographyLarge = forwardRef(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      'text-base sm:text-lg font-extrabold tracking-tight tabular-nums text-foreground',
      className
    )}
    {...props}
  />
));
TypographyLarge.displayName = 'TypographyLarge';

const TypographySmall = forwardRef(({ className, ...props }, ref) => (
  <small
    ref={ref}
    className={cn('text-xs sm:text-[13px] font-semibold leading-snug text-foreground', className)}
    {...props}
  />
));
TypographySmall.displayName = 'TypographySmall';

const TypographyMuted = forwardRef(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn('text-[11px] sm:text-xs text-muted-foreground leading-snug', className)}
    {...props}
  />
));
TypographyMuted.displayName = 'TypographyMuted';

const TypographyMono = forwardRef(({ className, ...props }, ref) => (
  <span
    ref={ref}
    className={cn('font-mono text-xs tabular-nums tracking-tight text-foreground', className)}
    {...props}
  />
));
TypographyMono.displayName = 'TypographyMono';

export {
  TypographyH1,
  TypographyH2,
  TypographyH3,
  TypographyH4,
  TypographyP,
  TypographyLarge,
  TypographySmall,
  TypographyMuted,
  TypographyMono,
};
