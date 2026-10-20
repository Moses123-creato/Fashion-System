/**
 * Client-side image compression.
 *
 * Phone cameras produce 6–12 MB photos. Nobody needs to store or upload those —
 * a product photo needs roughly 1600px on the long edge at WebP quality 0.82,
 * which lands around 150–400 KB.
 *
 * Why in the browser:
 *   • the bytes never cross the network at their original size
 *   • D1 stores ~2 MB per value, so a compressed image always fits
 *   • the server stays untouched, which is why this is safe to add
 *
 * Uses the browser's own Canvas encoder — no dependency, no upload to a
 * third-party compression service.
 *
 * ⚠️ Video is deliberately NOT compressed here. Re-encoding video in a browser is
 * slow and produces poor results; video keeps its own size guard until the
 * storage moves to R2.
 */

/** Longest edge, in pixels. Larger than this is wasted bytes for product shots. */
const MAX_EDGE = 1600;

/** WebP quality. 0.82 is visually clean for product photography. */
const QUALITY = 0.82;

/** Only bother compressing if it actually saves something worth the CPU. */
const MIN_BYTES = 120_000;

export interface CompressionResult {
  file: File;
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
  /** False when the file passed through untouched. */
  didCompress: boolean;
  note?: string;
}

function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  // `imageOrientation: 'from-image'` applies the EXIF rotation so phone photos
  // do not arrive sideways. Falls back to an <img> where unsupported.
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(
      () => loadViaImgElement(file)
    );
  }
  return loadViaImgElement(file);
}

function loadViaImgElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode this image'));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (canvas.toBlob) {
      canvas.toBlob(resolve, type, quality);
    } else {
      resolve(null);
    }
  });
}

function swapExtension(name: string, ext: string) {
  return name.replace(/\.[^.]+$/, '') + '.' + ext;
}

export async function compressImage(file: File): Promise<CompressionResult> {
  const originalSize = file.size;

  // Small files are left alone — re-encoding costs more than it saves.
  if (originalSize <= MIN_BYTES) {
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      width: 0,
      height: 0,
      didCompress: false,
    };
  }

  let source: ImageBitmap | HTMLImageElement | null = null;

  try {
    source = await loadBitmap(file);

    const srcW = 'naturalWidth' in source ? source.naturalWidth : source.width;
    const srcH = 'naturalHeight' in source ? source.naturalHeight : source.height;

    if (!srcW || !srcH) {
      throw new Error('Image has no dimensions');
    }

    const scale = Math.min(1, MAX_EDGE / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source as CanvasImageSource, 0, 0, width, height);

    // Prefer WebP; fall back to JPEG where the browser cannot encode WebP.
    let blob = await canvasToBlob(canvas, 'image/webp', QUALITY);
    let ext = 'webp';
    let mime = 'image/webp';

    if (!blob) {
      blob = await canvasToBlob(canvas, 'image/jpeg', QUALITY);
      ext = 'jpg';
      mime = 'image/jpeg';
    }

    if (!blob) {
      throw new Error('This browser could not re-encode the image');
    }

    // If encoding made it worse (already-optimised source), keep the original.
    if (blob.size >= originalSize) {
      return {
        file,
        originalSize,
        compressedSize: originalSize,
        width,
        height,
        didCompress: false,
        note: 'Already optimised',
      };
    }

    const compressed = new File([blob], swapExtension(file.name, ext), {
      type: mime,
      lastModified: Date.now(),
    });

    return {
      file: compressed,
      originalSize,
      compressedSize: compressed.size,
      width,
      height,
      didCompress: true,
    };
  } catch (error: any) {
    // Never block an upload because compression failed — send the original and
    // let the server's size guard have the final say.
    return {
      file,
      originalSize,
      compressedSize: originalSize,
      width: 0,
      height: 0,
      didCompress: false,
      note: error?.message || 'Could not compress',
    };
  } finally {
    if (source && 'close' in source && typeof source.close === 'function') {
      source.close();
    }
  }
}
