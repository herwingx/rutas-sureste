import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-xs font-medium transition-all duration-150 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:border-ring disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90',
        destructive: 'bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/90',
        outline:
          'border border-input bg-background dark:bg-input/30 text-foreground shadow-2xs hover:bg-accent hover:text-accent-foreground',
        secondary: 'bg-secondary text-secondary-foreground shadow-2xs hover:bg-secondary/80',
        ghost: 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
        link: 'text-foreground underline-offset-4 hover:underline',
        emerald:
          'bg-emerald-600 text-white shadow-xs hover:bg-emerald-500 dark:bg-emerald-600 dark:hover:bg-emerald-500',
      },
      size: {
        default: 'h-9 px-3.5 py-2 text-xs pointer-coarse:min-h-10 pointer-coarse:text-sm',
        sm: 'h-8 rounded-lg px-3 text-xs pointer-coarse:min-h-9 pointer-coarse:text-[13px]',
        xs: 'h-7 rounded-md px-2.5 text-[11px] pointer-coarse:min-h-8 pointer-coarse:text-xs',
        lg: 'h-10 rounded-lg px-5 text-sm font-semibold pointer-coarse:min-h-11 [&_svg]:size-4',
        icon: 'h-9 w-9 rounded-lg pointer-coarse:h-10 pointer-coarse:w-10',
        'icon-sm': 'h-8 w-8 rounded-lg pointer-coarse:h-9 pointer-coarse:w-9',
        'icon-xs': 'h-7 w-7 rounded-md pointer-coarse:h-8 pointer-coarse:w-8',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

const Button = React.forwardRef(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
});
Button.displayName = 'Button';

export { Button, buttonVariants };
