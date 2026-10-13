"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

/**
 * Reads QR codes from the camera and hands each new code to onCode. Pauses
 * while onCode runs so one ticket is not checked in twice. Cameras need a
 * secure page (https, or localhost).
 */
export function QrScanner({ onCode }: { onCode: (code: string) => Promise<void> }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const busy = useRef(false);
  const lastCode = useRef<{ code: string; at: number } | null>(null);
  const handler = useRef(onCode);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    handler.current = onCode;
  }, [onCode]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("This browser cannot use the camera here. Enter codes by hand below.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      } catch {
        setError("Camera permission was refused. Enter codes by hand below.");
        return;
      }
      const video = videoRef.current;
      if (!video || stopped) return;
      video.srcObject = stream;
      await video.play().catch(() => {});
      tick();
    }

    function tick() {
      if (stopped) return;
      frame = requestAnimationFrame(tick);
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || busy.current || video.readyState < video.HAVE_ENOUGH_DATA) return;

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const found = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
      if (!found?.data) return;

      // The same code stays in view for a while; act on it once.
      const now = Date.now();
      if (lastCode.current && lastCode.current.code === found.data && now - lastCode.current.at < 4000) return;
      lastCode.current = { code: found.data, at: now };

      busy.current = true;
      handler.current(found.data).finally(() => {
        busy.current = false;
      });
    }

    void start();
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</p>
      ) : (
        <video ref={videoRef} muted playsInline className="w-full rounded-2xl bg-navy aspect-square object-cover" />
      )}
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
