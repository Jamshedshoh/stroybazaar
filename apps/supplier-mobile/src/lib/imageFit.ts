/** media-api's upload limit (MAX_IMAGE_BYTES in apps/media-api/src/images.ts). */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

// Longest side and JPEG quality, from a gentle shrink to a small image.
const ATTEMPTS = [
  { longSide: 2000, quality: 0.8 },
  { longSide: 1600, quality: 0.7 },
  { longSide: 1280, quality: 0.6 },
  { longSide: 1024, quality: 0.5 },
];

/**
 * Resize/compress attempts to bring a photo under the upload limit, largest first: try each
 * until one fits. Empty when the photo already fits. Never enlarges.
 */
export function fitSteps(width: number, height: number, bytes: number, maxBytes = MAX_UPLOAD_BYTES): { width: number; quality: number }[] {
  if (bytes <= maxBytes) return [];
  return ATTEMPTS.map(({ longSide, quality }) => {
    const scale = Math.min(1, longSide / Math.max(width, height));
    return { width: Math.round(width * scale), quality };
  });
}
