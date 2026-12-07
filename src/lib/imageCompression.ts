export interface CompressedUploadResult {
  blob: Blob;
  extension: string;
  contentType: string;
}

const RASTER_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function loadImageViaDataUrl(file: File): Promise<HTMLImageElement> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to decode image for compression.'));
    image.src = dataUrl;
  });
}

export async function compressImageForUpload(
  file: File,
  maxDimension = 1400,
  quality = 0.84
): Promise<CompressedUploadResult> {
  if (!RASTER_MIME_TYPES.has(file.type)) {
    const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
    return {
      blob: file,
      extension: ext,
      contentType: file.type || 'application/octet-stream',
    };
  }

  let bitmap: ImageBitmap | null = null;
  let fallbackImg: HTMLImageElement | null = null;

  try {
    let sourceWidth = 0;
    let sourceHeight = 0;

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file);
        sourceWidth = bitmap.width;
        sourceHeight = bitmap.height;
      } catch {
        fallbackImg = await loadImageViaDataUrl(file);
        sourceWidth = fallbackImg.width;
        sourceHeight = fallbackImg.height;
      }
    } else {
      fallbackImg = await loadImageViaDataUrl(file);
      sourceWidth = fallbackImg.width;
      sourceHeight = fallbackImg.height;
    }

    const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        blob: file,
        extension: file.name.split('.').pop()?.toLowerCase() || 'jpg',
        contentType: file.type,
      };
    }

    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, width, height);
    } else if (fallbackImg) {
      ctx.drawImage(fallbackImg, 0, 0, width, height);
    }

    const compressedBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), 'image/webp', quality)
    );

    if (!compressedBlob || compressedBlob.size >= file.size) {
      return {
        blob: file,
        extension: file.name.split('.').pop()?.toLowerCase() || 'png',
        contentType: file.type,
      };
    }

    return {
      blob: compressedBlob,
      extension: 'webp',
      contentType: 'image/webp',
    };
  } finally {
    bitmap?.close();
  }
}
