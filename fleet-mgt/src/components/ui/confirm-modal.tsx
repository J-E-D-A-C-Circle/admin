'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  requireText?: string;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmModal({
  isOpen,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  requireText,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const [typedText, setTypedText] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setTypedText('');
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, loading, onCancel]);

  if (!isOpen) return null;

  const canConfirm = !requireText || typedText.trim().toUpperCase() === requireText.toUpperCase();

  return (
    <div
      className="modal-overlay no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => !loading && onCancel()}
    >
      <div
        className="modal-content"
        style={{ maxWidth: '440px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '10px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background:
                  variant === 'danger'
                    ? 'rgba(239, 68, 68, 0.12)'
                    : 'rgba(var(--primary-gold-rgb), 0.12)',
                color: variant === 'danger' ? 'var(--danger)' : 'var(--primary-gold)',
                flexShrink: 0,
              }}
            >
              <AlertTriangle style={{ width: '16px', height: '16px' }} />
            </div>
            <h3 id="confirm-modal-title">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="modal-close-btn"
            aria-label="Close modal"
          >
            <X style={{ width: '18px', height: '18px' }} />
          </button>
        </div>

        <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: 1.55 }}>
          {description}
        </p>

        {requireText && (
          <div className="form-row">
            <label>
              Type <strong style={{ color: 'var(--danger)' }}>{requireText}</strong> to confirm
            </label>
            <input
              type="text"
              className="form-input"
              placeholder={requireText}
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              disabled={loading}
              autoFocus
            />
          </div>
        )}

        <div className="modal-footer">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="btn btn-secondary"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading || !canConfirm}
            className={`btn ${variant === 'danger' ? 'btn-danger' : 'btn-primary'}`}
            style={{ opacity: loading || !canConfirm ? 0.55 : 1 }}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmModal;
