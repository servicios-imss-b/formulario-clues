export interface CompressedImageResult {
  dataUrl: string;
  formato: 'webp' | 'jpeg';
  pesoBytes: number;
  anchoPx: number;
  altoPx: number;
}

const MAX_DIMENSION = 1600;
const MAX_ACCEPTED_INPUT_BYTES = 20 * 1024 * 1024; // 20 MB origen

export async function compressFacadePhoto(
  file: File
): Promise<CompressedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('El archivo seleccionado no es una imagen válida.');
  }
  if (file.size > MAX_ACCEPTED_INPUT_BYTES) {
    throw new Error('La fotografía supera el límite de 20 MB antes de compresión.');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error('No se pudo procesar la fotografía capturada.'));
      el.src = bitmapUrl;
    });

    let targetW = img.naturalWidth || img.width;
    let targetH = img.naturalHeight || img.height;

    if (targetW < 200 || targetH < 200) {
      throw new Error(
        'La resolución de la fotografía es demasiado baja (mínimo 200×200 px).'
      );
    }

    if (targetW > MAX_DIMENSION || targetH > MAX_DIMENSION) {
      if (targetW >= targetH) {
        targetH = Math.round((targetH * MAX_DIMENSION) / targetW);
        targetW = MAX_DIMENSION;
      } else {
        targetW = Math.round((targetW * MAX_DIMENSION) / targetH);
        targetH = MAX_DIMENSION;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('El navegador no soporta el procesamiento de imágenes.');
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Intentar conversión a WebP primero; usar JPEG si Safari antiguo no codifica WebP
    let formato: 'webp' | 'jpeg' = 'webp';
    let dataUrl = canvas.toDataURL('image/webp', 0.78);
    if (!dataUrl.startsWith('data:image/webp')) {
      formato = 'jpeg';
      dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    }

    // Reintento con menor calidad si excede 950 KB
    let approxBytes = Math.ceil((dataUrl.split(',')[1]?.length || 0) * 0.75);
    if (approxBytes > 950 * 1024) {
      dataUrl = canvas.toDataURL(
        formato === 'webp' ? 'image/webp' : 'image/jpeg',
        0.6
      );
      approxBytes = Math.ceil((dataUrl.split(',')[1]?.length || 0) * 0.75);
    }

    if (approxBytes > 1.9 * 1024 * 1024) {
      throw new Error(
        'No se pudo comprimir la fotografía por debajo del límite permitido.'
      );
    }

    return {
      dataUrl,
      formato,
      pesoBytes: approxBytes,
      anchoPx: targetW,
      altoPx: targetH,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
