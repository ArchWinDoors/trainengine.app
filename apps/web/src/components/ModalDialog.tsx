import React, { useEffect, useId, useRef } from "react";
import { Icon } from "./Icon";

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

/**
 * Native <dialog closedby="any"> modal opened with showModal(), including the mandatory
 * Safari click-outside-bounds fallback and scroll-containment rules.
 */
export function ModalDialog({
  open,
  onClose,
  title,
  maxWidthClass = "max-w-lg",
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    const handleClose = () => onClose();
    dlg.addEventListener("close", handleClose);

    // Safari fallback for declarative closedby="any"
    const supportsClosedBy = "closedBy" in HTMLDialogElement.prototype;
    const handleBackdropClick = (e: MouseEvent) => {
      if (e.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      const inside =
        r.top <= e.clientY &&
        e.clientY <= r.top + r.height &&
        r.left <= e.clientX &&
        e.clientX <= r.left + r.width;
      if (!inside) dlg.close();
    };

    if (!supportsClosedBy) {
      dlg.addEventListener("click", handleBackdropClick);
    }

    return () => {
      dlg.removeEventListener("close", handleClose);
      if (!supportsClosedBy) {
        dlg.removeEventListener("click", handleBackdropClick);
      }
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      className={`m-auto w-[calc(100vw-1.5rem)] sm:w-[calc(100vw-2rem)] ${maxWidthClass} rounded-2xl bg-surface-card border border-outline text-on-surface p-0 shadow-[0_20px_60px_rgba(0,0,0,0.6)] overflow-x-hidden`}
    >
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-outline-subtle">
        <h2 id={titleId} className="text-base sm:text-lg font-semibold tracking-tight truncate min-w-0">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="w-8 h-8 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-on-surface transition-colors shrink-0"
        >
          <Icon name="close" size={18} />
        </button>
      </div>
      <div className="p-4 sm:p-5 max-h-[80dvh] overflow-y-auto overflow-x-hidden">{children}</div>
    </dialog>
  );
}
