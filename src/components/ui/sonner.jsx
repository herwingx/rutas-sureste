import { Toaster as Sonner } from 'sonner';

/**
 * Componente oficial shadcn/ui wrapper para Sonner.
 * Sincronizado con los tokens de color del tema (`bg-popover`, `border-border`, `text-popover-foreground`).
 */
export function Toaster({ theme = 'system', ...props }) {
  return (
    <Sonner
      theme={theme}
      richColors
      closeButton
      position="top-right"
      offset={{ top: 68, right: 16 }}
      mobileOffset={{ top: 64, left: 12, right: 12 }}
      toastOptions={{
        classNames: {
          toast:
            'group toast rounded-xl border border-border bg-popover text-popover-foreground shadow-lg text-xs font-medium',
          description: 'text-muted-foreground text-[11px]',
          actionButton: 'bg-primary text-primary-foreground font-semibold rounded-md',
          cancelButton: 'bg-muted text-muted-foreground rounded-md',
        },
      }}
      {...props}
    />
  );
}
