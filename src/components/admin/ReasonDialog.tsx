import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';

/**
 * Admin actions that change money, balances, access or history always ask for a written reason.
 * The reason is stored with the action in the audit log.
 */
export function ReasonDialog({
  open, title, intro, confirmLabel, danger, minLength = 5, pending, onClose, onConfirm, children,
}: {
  open: boolean;
  title: string;
  intro?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  minLength?: number;
  pending?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  /** Extra fields shown above the reason. */
  children?: ReactNode;
}) {
  const [reason, setReason] = useState('');
  useEffect(() => { if (open) setReason(''); }, [open]);
  const err = reason.trim().length > 0 && reason.trim().length < minLength ? `Add a few more words (at least ${minLength} characters).` : null;
  return (
    <Modal open={open} onClose={onClose} locked={pending} title={title}
      footer={<><Button variant="ghost" onClick={onClose} disabled={pending}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} loading={pending} disabled={reason.trim().length < minLength} onClick={() => onConfirm(reason.trim())}>{confirmLabel}</Button></>}>
      <div className="space-y-4">
        {intro && <div className="text-sm text-ink-soft">{intro}</div>}
        {children}
        <Field label="Reason (saved in the audit log)" error={err}>{(id) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is this change needed?" aria-invalid={!!err} />}</Field>
      </div>
    </Modal>
  );
}
