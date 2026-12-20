import React, { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon";
import { ModalDialog } from "./ModalDialog";

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
  lookingUp?: boolean;
  lookupError?: string | null;
}

export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
  lookingUp = false,
  lookupError = null,
}: BarcodeScannerModalProps) {
  const readerDomId = useId().replace(/:/g, "");
  const scannerRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
    scanFile: (file: File, showImage?: boolean) => Promise<string>;
  } | null>(null);
  const detectedOnceRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraState, setCameraState] = useState<"starting" | "active" | "error">("starting");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [photoScanning, setPhotoScanning] = useState(false);

  async function stopScanner() {
    const inst = scannerRef.current;
    scannerRef.current = null;
    if (!inst) return;
    try {
      await inst.stop();
    } catch {
      // Already stopped
    }
    try {
      inst.clear();
    } catch {
      // Ignore DOM cleanup errors
    }
  }

  useEffect(() => {
    if (!open) {
      detectedOnceRef.current = false;
      void stopScanner();
      return;
    }

    let cancelled = false;
    detectedOnceRef.current = false;
    setCameraState("starting");
    setCameraError(null);
    setManualCode("");

    async function start() {
      try {
        const mod = await import("html5-qrcode");
        if (cancelled) return;

        // Wait one frame for ModalDialog content DOM to mount
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        if (cancelled) return;

        const formats = [
          mod.Html5QrcodeSupportedFormats.EAN_13,
          mod.Html5QrcodeSupportedFormats.EAN_8,
          mod.Html5QrcodeSupportedFormats.UPC_A,
          mod.Html5QrcodeSupportedFormats.UPC_E,
          mod.Html5QrcodeSupportedFormats.CODE_128,
          mod.Html5QrcodeSupportedFormats.UPC_EAN_EXTENSION,
        ];

        const html5QrCode = new mod.Html5Qrcode(readerDomId, {
          formatsToSupport: formats,
          verbose: false,
        });
        scannerRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: { width: 250, height: 120 },
            aspectRatio: 1.5,
          },
          (decodedText) => {
            if (detectedOnceRef.current) return;
            const digits = decodedText.replace(/\D/g, "");
            if (digits.length < 6) return;
            detectedOnceRef.current = true;
            void stopScanner();
            onDetected(digits);
          },
          () => {
            // Per-frame scan misses are expected; ignore
          }
        );

        if (!cancelled) {
          setCameraState("active");
        } else {
          await stopScanner();
        }
      } catch (err) {
        if (!cancelled) {
          setCameraState("error");
          const msg = err instanceof Error ? err.message : String(err);
          setCameraError(
            msg.toLowerCase().includes("permission") || msg.toLowerCase().includes("notallowed")
              ? "Camera access was blocked. You can scan a barcode photo or enter the barcode digits below."
              : "Live camera unavailable on this device. Scan a barcode photo or type the barcode number below."
          );
        }
      }
    }

    void start();
    return () => {
      cancelled = true;
      void stopScanner();
    };
  }, [open, readerDomId]);

  async function handlePhotoUpload(file: File | undefined) {
    if (!file) return;
    setPhotoScanning(true);
    setCameraError(null);
    try {
      await stopScanner();
      const mod = await import("html5-qrcode");
      const tempId = `${readerDomId}-file`;
      const tempScanner = new mod.Html5Qrcode(tempId, {
        formatsToSupport: [
          mod.Html5QrcodeSupportedFormats.EAN_13,
          mod.Html5QrcodeSupportedFormats.EAN_8,
          mod.Html5QrcodeSupportedFormats.UPC_A,
          mod.Html5QrcodeSupportedFormats.UPC_E,
          mod.Html5QrcodeSupportedFormats.CODE_128,
        ],
        verbose: false,
      });
      const decoded = await tempScanner.scanFile(file, false);
      try {
        tempScanner.clear();
      } catch {
        // ignore
      }
      const digits = decoded.replace(/\D/g, "");
      if (digits.length < 6) {
        setCameraError("Could not read a valid food barcode in that photo. Try closer lighting or enter the digits below.");
      } else {
        onDetected(digits);
      }
    } catch {
      setCameraError("No barcode detected in that photo. Ensure the barcode is sharp and well-lit, or type the digits below.");
    } finally {
      setPhotoScanning(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        void stopScanner();
        onClose();
      }}
      title="Scan Food Barcode"
    >
      <div className="flex flex-col gap-3.5">
        {/* Live camera viewfinder */}
        <div className="relative rounded-2xl overflow-hidden bg-black border border-outline-subtle min-h-[200px] flex items-center justify-center">
          <div id={readerDomId} className="w-full [&_video]:w-full [&_video]:rounded-2xl" />
          <div id={`${readerDomId}-file`} className="hidden" />

          {cameraState === "starting" && !lookingUp && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-card-elevated/90 text-on-surface-secondary text-xs">
              <Icon name="photo_camera" size={26} className="text-primary animate-pulse" />
              <span>Starting camera…</span>
            </div>
          )}

          {lookingUp && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 text-white text-sm font-medium">
              <Icon name="search" size={26} className="text-primary animate-pulse" />
              <span>Looking up product nutrition…</span>
            </div>
          )}

          {cameraState === "error" && !lookingUp && (
            <div className="absolute inset-0 p-4 flex flex-col items-center justify-center text-center gap-2 bg-surface-card-elevated">
              <Icon name="no_photography" size={28} className="text-on-surface-muted" />
              <p className="text-xs text-on-surface-secondary max-w-xs">{cameraError}</p>
            </div>
          )}
        </div>

        {lookupError && (
          <div className="rounded-xl bg-destructive-tint border border-destructive/30 px-3.5 py-2.5 text-xs text-destructive">
            {lookupError}
          </div>
        )}

        {/* Scan barcode from photo button */}
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              void handlePhotoUpload(f);
            }}
          />
          <button
            type="button"
            disabled={photoScanning || lookingUp}
            onClick={() => fileInputRef.current?.click()}
            className="w-full h-10 rounded-xl bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Icon name="photo_camera" size={16} className="text-primary" />
            <span>{photoScanning ? "Reading barcode photo…" : "Snap / Upload Barcode Photo"}</span>
          </button>
        </div>

        {/* Manual barcode digits fallback */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const digits = manualCode.replace(/\D/g, "");
            if (digits.length >= 6) {
              void stopScanner();
              onDetected(digits);
            }
          }}
          className="pt-2 border-t border-outline-subtle flex flex-col gap-2"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
            Or Enter Barcode Number
          </span>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              placeholder="e.g. 9344962001707"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              className="flex-1 min-w-0 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
            />
            <button
              type="submit"
              disabled={manualCode.replace(/\D/g, "").length < 6 || lookingUp}
              className="h-10 px-4 rounded-xl bg-primary hover:bg-primary-hover text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-40 shrink-0"
            >
              Lookup
            </button>
          </div>
          <p className="text-[11px] text-on-surface-muted">
            Powered by TrainEngine Verified Foods &amp; Open Food Facts (AU/NZ &amp; Global).
          </p>
        </form>
      </div>
    </ModalDialog>
  );
}
