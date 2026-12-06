export interface CompressedUploadResult {
  blob: Blob;
  extension: string;
  contentType: string;
}

const RASTER_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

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

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to decode image for compression.'));
      image.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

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

    ctx.drawImage(img, 0, 0, width, height);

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
    URL.revokeObjectURL(objectUrl);
  }
}
