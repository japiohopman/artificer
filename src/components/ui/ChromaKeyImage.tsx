import React, { useEffect, useRef } from 'react';

export interface CropBounds {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

interface ChromaKeyImageProps {
  src: string;
  alt: string;
  className?: string;
  chromaColor?: { r: number; g: number; b: number };
  threshold?: number;
  crop?: CropBounds;
  onError?: () => void;
  style?: React.CSSProperties;
  /** Cap pixel work for inventory thumbs. Default 256. Pass 0 to process full resolution. */
  maxProcessSize?: number;
  /** Skip chroma key and just draw (faster for already-clean art). */
  skipChroma?: boolean;
}

// Shared decoded Image cache — avoids re-fetching the same sheet for every cell
const imageCache = new Map<string, HTMLImageElement>();
const inflight = new Map<string, Promise<HTMLImageElement>>();

function loadImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src);
  if (cached) return Promise.resolve(cached);
  const pending = inflight.get(src);
  if (pending) return pending;

  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    if (src.startsWith('http://') || src.startsWith('https://')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      imageCache.set(src, img);
      inflight.delete(src);
      resolve(img);
    };
    img.onerror = () => {
      inflight.delete(src);
      reject(new Error('image load failed'));
    };
    img.src = src;
  });
  inflight.set(src, p);
  return p;
}

function applyChromaKey(
  data: Uint8ClampedArray,
  _chromaColor: { r: number; g: number; b: number },
  _threshold: number
) {
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const maxOther = Math.max(r, b);
    const diff = g - maxOther;

    if (g > maxOther) {
      let alpha = 255;
      if (diff > 5) {
        const factor = Math.max(0, Math.min(1, (diff - 5) / 30));
        alpha = Math.floor(255 * (1 - factor));
        if (diff > 35) alpha = 0;
        if (g > 160 && diff > 15) alpha = 0;
        data[i + 3] = Math.min(data[i + 3], alpha);
        if (alpha < 255) {
          data[i + 1] = maxOther;
        }
      }
    }
    if (g > 180 && g > r && g > b) {
      data[i + 3] = 0;
    }
  }
}

export const ChromaKeyImage: React.FC<ChromaKeyImageProps> = ({
  src,
  alt,
  className,
  chromaColor = { r: 0, g: 255, b: 0 },
  threshold = 100,
  crop,
  onError,
  style,
  maxProcessSize = 256,
  skipChroma = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    if (!src) return;
    let cancelled = false;

    loadImage(src)
      .then((img) => {
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d', { willReadFrequently: !skipChroma });
        if (!ctx) return;

        let sourceWidth = crop ? crop.sw : img.width;
        let sourceHeight = crop ? crop.sh : img.height;
        const sourceX = crop ? crop.sx : 0;
        const sourceY = crop ? crop.sy : 0;
        if (!sourceWidth || !sourceHeight) return;

        // Downscale large full-frame fallbacks before pixel work
        let destW = sourceWidth;
        let destH = sourceHeight;
        if (maxProcessSize > 0) {
          const longest = Math.max(sourceWidth, sourceHeight);
          if (longest > maxProcessSize) {
            const scale = maxProcessSize / longest;
            destW = Math.max(1, Math.round(sourceWidth * scale));
            destH = Math.max(1, Math.round(sourceHeight * scale));
          }
        }

        canvas.width = destW;
        canvas.height = destH;
        ctx.clearRect(0, 0, destW, destH);
        ctx.drawImage(
          img,
          sourceX,
          sourceY,
          sourceWidth,
          sourceHeight,
          0,
          0,
          destW,
          destH
        );

        if (!skipChroma) {
          const imageData = ctx.getImageData(0, 0, destW, destH);
          applyChromaKey(imageData.data, chromaColor, threshold);
          ctx.putImageData(imageData, 0, 0);
        }
      })
      .catch(() => {
        if (!cancelled && onErrorRef.current) onErrorRef.current();
      });

    return () => {
      cancelled = true;
    };
  }, [src, chromaColor, threshold, crop?.sx, crop?.sy, crop?.sw, crop?.sh, maxProcessSize, skipChroma]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={alt}
      className={className}
      style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', ...style }}
    />
  );
};
