import React, { useEffect } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0D0F12] disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary:
          'bg-[#0B0F19] text-white hover:bg-[#1E2536] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] active:scale-[0.99] shadow-[0_1px_2px_rgba(11,15,25,0.16)]',
        accent:
          'bg-[#2563EB] text-white hover:bg-[#1D4ED8] active:scale-[0.99] shadow-[0_1px_2px_rgba(37,99,235,0.28)]',
        secondary:
          'bg-white text-[#0B0F19] border border-[#DCE1EA] hover:bg-[#F7F8FA] hover:border-[#C8D0DC] dark:bg-[#1B202B] dark:text-[#EDEFF5] dark:border-[#343C4E] dark:hover:bg-[#222733]',
        ghost:
          'text-[#525D6D] hover:text-[#0B0F19] hover:bg-[#F1F3F7] dark:text-[#7E8696] dark:hover:text-white dark:hover:bg-[#1B202B]',
        danger: 'bg-[#DC2626] text-white hover:bg-[#B91C1C]',
      },
      size: {
        sm: 'h-9 px-3.5 text-xs',
        md: 'h-10 px-5 text-sm',
        lg: 'h-12 px-6 text-sm',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'flex h-10 w-full rounded-lg border border-[#DCE1EA] bg-white px-3.5 text-sm text-[#0B0F19] placeholder:text-[#8A94A3] dark:border-[#222733] dark:bg-[#0D0F12] dark:text-[#EDEFF5] dark:placeholder:text-[#7E8696] transition-colors focus-visible:outline-none focus-visible:border-[#2563EB] focus-visible:ring-2 focus-visible:ring-[#2563EB]/15 disabled:opacity-60',
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'flex w-full rounded-lg border border-[#DCE1EA] bg-white px-3.5 py-2.5 text-sm text-[#0B0F19] placeholder:text-[#8A94A3] dark:border-[#222733] dark:bg-[#0D0F12] dark:text-[#EDEFF5] dark:placeholder:text-[#7E8696] transition-colors focus-visible:outline-none focus-visible:border-[#2563EB] focus-visible:ring-2 focus-visible:ring-[#2563EB]/15 disabled:opacity-60',
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'flex h-10 w-full rounded-lg border border-[#DCE1EA] bg-white px-3 text-sm text-[#0B0F19] dark:border-[#222733] dark:bg-[#0D0F12] dark:text-[#EDEFF5] transition-colors focus-visible:outline-none focus-visible:border-[#2563EB] focus-visible:ring-2 focus-visible:ring-[#2563EB]/15 disabled:opacity-60',
        className,
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn('block text-xs font-medium text-[#374151] dark:text-[#7E8696] mb-1.5', className)}
      {...props}
    />
  );
}

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClass = 'max-w-lg',
}: DialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0F19]/40 dark:bg-black/70 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="dialog-title"
    >
      <div
        className={cn(
          'w-full rounded-2xl bg-white border border-[#E6E9EF] dark:bg-[#14171E] dark:border-[#222733] elevation-soft p-6 max-h-[90vh] overflow-y-auto',
          maxWidthClass,
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h3 id="dialog-title" className="text-lg font-semibold text-[#0B0F19] tracking-tight">
              {title}
            </h3>
            {description ? <p className="text-sm text-[#525D6D] mt-1">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#525D6D] hover:text-[#0B0F19] hover:bg-[#F1F3F7] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  busy = false,
  danger = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  busy?: boolean;
  danger?: boolean;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title} description={description} maxWidthClass="max-w-md">
      <div className="flex items-center justify-end gap-3 pt-2">
        <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          type="button"
          variant={danger ? 'danger' : 'primary'}
          onClick={onConfirm}
          disabled={busy}
        >
          {busy ? 'Working…' : confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}

export function SafeImage({
  src,
  alt,
  className,
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = React.useState(false);

  if (failed) {
    return (
      <div
        className={cn(
          'flex items-center justify-center bg-gradient-to-br from-[#F4F6FA] via-[#EEF2FF] to-[#F5F3FF] text-[#525D6D] text-sm font-medium p-6 text-center',
          className,
        )}
      >
        <span>{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
