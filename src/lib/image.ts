export const JPEG_QUALITY = 0.75;
export const DETAIL_MAX_EDGE = 1024;
export const BATCH_MAX_EDGE = 800;
export const THUMB_MAX_EDGE = 320;
export const MAX_IMAGES_PER_CALL = 4;
export const MAX_ONE_MEAL_PHOTOS = 4;
export const MAX_SEPARATE_MEAL_PHOTOS = 8;
export const MAX_BATCH_SCREENSHOTS = 20;

/**
 * Never upscale, keep aspect ratio, return integers >= 1
 */
export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } {
  if (width <= maxEdge && height <= maxEdge) {
    return { width: Math.max(1, Math.floor(width)), height: Math.max(1, Math.floor(height)) };
  }
  const ratio = width / height;
  let newWidth = maxEdge;
  let newHeight = Math.round(maxEdge / ratio);
  if (newHeight > maxEdge) {
    newHeight = maxEdge;
    newWidth = Math.round(maxEdge * ratio);
  }
  return { width: Math.max(1, Math.floor(newWidth)), height: Math.max(1, Math.floor(newHeight)) };
}

/**
 * Default chunk size 4; throws on size < 1
 */
export function chunk<T>(items: T[], size: number = MAX_IMAGES_PER_CALL): T[][] {
  if (size < 1) {
    throw new Error('Chunk size must be at least 1');
  }
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size));
  }
  return result;
}

export function progressLabel(current: number, total: number): string {
  return `Reading ${current} of ${total}`;
}

/**
 * Returns kept items and count of dropped ones
 */
export function limitSelection<T>(items: T[], max: number): { kept: T[]; dropped: number } {
  if (items.length <= max) {
    return { kept: [...items], dropped: 0 };
  }
  return { kept: items.slice(0, max), dropped: items.length - max };
}

/**
 * Compress image to JPEG without data URI prefix
 */
export async function compressImage(file: Blob, maxEdge: number): Promise<string> {
  let bitmap: ImageBitmap | null = null;
  try {
    // Try ImageBitmap first (more robust with EXIF orientation)
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Fallback to HTMLImageElement
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    try {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to load image'));
        img.src = objectUrl;
      });
      // Create bitmap from the loaded image
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not create canvas context');
      }
      ctx.drawImage(img, 0, 0);
      bitmap = await createImageBitmap(canvas);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  try {
    const { width: w, height: h } = fitWithin(bitmap.width, bitmap.height, maxEdge);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not create canvas context');
    }
    ctx.drawImage(bitmap, 0, 0, w, h);
    return await new Promise<string>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Failed to compress image'));
            return;
          }
          const reader = new FileReader();
          reader.onloadend = () => {
            const base64 = reader.result as string;
            // Remove data:image/jpeg;base64, prefix
            const match = /^data:image\/jpeg;base64,(.*)$/.exec(base64);
            resolve(match ? match[1] : base64);
          };
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        },
        'image/jpeg',
        JPEG_QUALITY
      );
    });
  } finally {
    bitmap?.close();
  }
}

/**
 * Make a thumbnail (320px long edge) as data:image/jpeg URL
 */
export async function makeThumbnail(file: Blob): Promise<string> {
  const base64 = await compressImage(file, THUMB_MAX_EDGE);
  return `data:image/jpeg;base64,${base64}`;
}

export type ChunkOutcome<T, R> = { results: R[]; failed: T[]; errors: string[] };

/**
 * Strictly sequential processing of chunks. Failed chunks' items collected in failed,
 * successful chunk results kept in order.
 */
export async function processInChunks<T, R>(
  items: T[],
  worker: (chunk: T[], chunkIndex: number) => Promise<R[]>,
  onProgress?: (processedImages: number, total: number) => void,
  size: number = MAX_IMAGES_PER_CALL
): Promise<ChunkOutcome<T, R>> {
  const results: R[] = [];
  const failed: T[] = [];
  const errors: string[] = [];

  const chunks = chunk(items, size);
  let processedCount = 0;

  for (let i = 0; i < chunks.length; i++) {
    const chunkItems = chunks[i];
    try {
      const chunkResults = await worker(chunkItems, i);
      results.push(...chunkResults);
      processedCount += chunkItems.length;
      onProgress?.(processedCount, items.length);
    } catch (err: unknown) {
      failed.push(...chunkItems);
      errors.push(err instanceof Error ? err.message : 'Unknown error');
    }
  }

  return { results, failed, errors };
}
