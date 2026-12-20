import React, { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

export interface SignaturePadProps {
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  disabled?: boolean;
  height?: number;
}

/**
 * Touch-friendly HTML5 canvas signature pad (works smoothly with finger on iOS/Android
 * and mouse/trackpad on desktop). Uses crisp dark ink on an off-white signing surface
 * so saved PNG signatures remain legible in both dark and light UI themes.
 */
export function SignaturePad({ value, onChange, disabled = false, height = 168 }: SignaturePadProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const strokeCountRef = useRef(0);
  const [hasInk, setHasInk] = useState(Boolean(value));

  // Initialize crisp Retina canvas & keep backing store sized cleanly
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(260, Math.floor(container.clientWidth));
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#FAFAFB";
    ctx.fillRect(0, 0, width, height);

    // Subtle signing baseline
    ctx.strokeStyle = "#E4E4E7";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(20, height - 34);
    ctx.lineTo(width - 20, height - 34);
    ctx.stroke();

    // Re-hydrate existing signature if present
    if (value) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, width, height);
      };
      img.src = value;
      setHasInk(true);
    }
  }, [height]); // intentionally only on mount / height change to avoid wiping active strokes

  function getRelativePoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const pt = getRelativePoint(e);
    drawingRef.current = true;
    lastPointRef.current = pt;

    ctx.strokeStyle = "#111112";
    ctx.fillStyle = "#111112";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Draw initial dot for crisp taps / i-dots
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2);
    ctx.fill();
    strokeCountRef.current += 1;
    if (!hasInk) setHasInk(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const last = lastPointRef.current;
    if (!canvas || !ctx || !last) return;

    e.preventDefault();
    const pt = getRelativePoint(e);
    ctx.strokeStyle = "#111112";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPointRef.current = pt;
    strokeCountRef.current += 1;
  }

  function finishStroke(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore pointer release race
      }
      if (strokeCountRef.current >= 2) {
        onChange(canvas.toDataURL("image/png"));
      }
    }
  }

  function handleClear() {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !container || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(260, Math.floor(container.clientWidth));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#FAFAFB";
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "#E4E4E7";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(20, height - 34);
    ctx.lineTo(width - 20, height - 34);
    ctx.stroke();

    strokeCountRef.current = 0;
    setHasInk(false);
    onChange(null);
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
          Signature (Sign with your finger or mouse) *
        </span>
        <button
          type="button"
          onClick={handleClear}
          disabled={disabled || !hasInk}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-surface-card-elevated border border-outline-subtle text-on-surface-secondary hover:text-on-surface disabled:opacity-40 cursor-pointer"
        >
          <Icon name="refresh" size={14} />
          Clear
        </button>
      </div>

      <div
        ref={containerRef}
        className="relative w-full rounded-2xl border-2 border-dashed border-outline-strong overflow-hidden bg-[#FAFAFB] select-none"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="block w-full touch-none cursor-crosshair"
          style={{ touchAction: "none" }}
        />
        {!hasInk && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-[#71717A]">
            <Icon name="edit" size={22} />
            <span className="text-xs font-medium">Draw your signature here</span>
          </div>
        )}
        <span className="pointer-events-none absolute left-5 bottom-2 text-[11px] font-medium text-[#A1A1AA]">
          X
        </span>
      </div>
    </div>
  );
}
