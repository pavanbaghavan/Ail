/**
 * Client-side Employee Profile Photo processor.
 * Validates MIME type and resizes/compresses to a lightweight JPEG data URL
 * so photos persist smoothly in localStorage without exceeding browser quota.
 */
export const processProfilePhotoFile = (
  file: File
): Promise<{ success: boolean; dataUrl?: string; error?: string }> => {
  return new Promise((resolve) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type)) {
      resolve({
        success: false,
        error: 'Please select a valid image file (JPG, PNG, or WEBP).',
      });
      return;
    }

    const maxRawBytes = 8 * 1024 * 1024; // 8 MB raw limit before resize
    if (file.size > maxRawBytes) {
      resolve({
        success: false,
        error: 'Image file is too large (max 8 MB). Please pick a smaller photo.',
      });
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      resolve({ success: false, error: 'Failed to read selected image file.' });
    };

    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        resolve({ success: false, error: 'Could not load image data.' });
        return;
      }

      const img = new Image();
      img.onerror = () => {
        resolve({ success: false, error: 'Selected file could not be decoded as an image.' });
      };

      img.onload = () => {
        try {
          const targetSize = 256;
          const canvas = document.createElement('canvas');
          canvas.width = targetSize;
          canvas.height = targetSize;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ success: true, dataUrl: rawDataUrl });
            return;
          }

          // Center-crop square for crisp avatar framing
          const minDim = Math.min(img.width, img.height);
          const sx = Math.max(0, (img.width - minDim) / 2);
          const sy = Math.max(0, (img.height - minDim) / 2);

          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, targetSize, targetSize);
          ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, targetSize, targetSize);

          const compressed = canvas.toDataURL('image/jpeg', 0.82);
          resolve({ success: true, dataUrl: compressed });
        } catch {
          resolve({ success: true, dataUrl: rawDataUrl });
        }
      };

      img.src = rawDataUrl;
    };

    reader.readAsDataURL(file);
  });
};

export const getEmployeeInitials = (name: string): string => {
  const cleaned = (name || '')
    .replace(/\([^)]*\)/g, '')
    .trim();
  if (!cleaned) return 'EQ';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};
