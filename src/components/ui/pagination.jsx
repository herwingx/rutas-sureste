import * as React from 'react';
import { CaretLeft, CaretRight, DotsThree } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

const Pagination = ({ className, ...props }) => (
  <nav
    role="navigation"
    aria-label="Paginación"
    className={cn('mx-auto flex w-full justify-center', className)}
    {...props}
  />
);
Pagination.displayName = 'Pagination';

const PaginationContent = React.forwardRef(({ className, ...props }, ref) => (
  <ul
    ref={ref}
    className={cn('flex flex-row items-center gap-1', className)}
    {...props}
  />
));
PaginationContent.displayName = 'PaginationContent';

const PaginationItem = React.forwardRef(({ className, ...props }, ref) => (
  <li ref={ref} className={cn('', className)} {...props} />
));
PaginationItem.displayName = 'PaginationItem';

const PaginationLink = ({ className, isActive, size = 'icon-sm', ...props }) => (
  <Button
    type="button"
    aria-current={isActive ? 'page' : undefined}
    variant={isActive ? 'default' : 'outline'}
    size={size}
    className={cn('tabular-nums', className)}
    {...props}
  />
);
PaginationLink.displayName = 'PaginationLink';

const PaginationPrevious = ({ className, ...props }) => (
  <PaginationLink
    aria-label="Ir a la página anterior"
    size="sm"
    className={cn('gap-1 px-2.5', className)}
    {...props}
  >
    <CaretLeft weight="bold" className="h-3.5 w-3.5" />
    <span className="hidden sm:inline">Anterior</span>
  </PaginationLink>
);
PaginationPrevious.displayName = 'PaginationPrevious';

const PaginationNext = ({ className, ...props }) => (
  <PaginationLink
    aria-label="Ir a la página siguiente"
    size="sm"
    className={cn('gap-1 px-2.5', className)}
    {...props}
  >
    <span className="hidden sm:inline">Siguiente</span>
    <CaretRight weight="bold" className="h-3.5 w-3.5" />
  </PaginationLink>
);
PaginationNext.displayName = 'PaginationNext';

const PaginationEllipsis = ({ className, ...props }) => (
  <span
    aria-hidden="true"
    className={cn(
      'flex h-8 w-8 items-center justify-center text-muted-foreground select-none',
      className
    )}
    {...props}
  >
    <DotsThree weight="bold" className="h-4 w-4" />
    <span className="sr-only">Más páginas</span>
  </span>
);
PaginationEllipsis.displayName = 'PaginationEllipsis';

export {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
};
