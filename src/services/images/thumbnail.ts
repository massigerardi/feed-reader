// Makes a reading-list thumbnail from a loaded image: a centre-cropped square at twice the row's
// 72px box, as a JPEG, so the cache keeps a few KB per article rather than the full image.
const THUMBNAIL_PX = 144;
const JPEG_QUALITY = 0.8;

function decode(dataUri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The image did not decode'));
    image.src = dataUri;
  });
}

// The thumbnail as a data:image/jpeg URI, or null when the image cannot be decoded or drawn.
export async function makeThumbnail(dataUri: string): Promise<string | null> {
  try {
    const image = await decode(dataUri);
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    const side = Math.min(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = THUMBNAIL_PX;
    canvas.height = THUMBNAIL_PX;
    const context = canvas.getContext('2d');
    if (context === null || side === 0) {
      return null;
    }
    // JPEG has no alpha: transparent pixels would turn black, so they sit on white. The thumbnail is
    // cached once for both themes, hence a fixed matte rather than a theme colour.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, THUMBNAIL_PX, THUMBNAIL_PX);
    // The largest centred square of the image, scaled to cover the canvas.
    context.drawImage(
      image,
      (width - side) / 2,
      (height - side) / 2,
      side,
      side,
      0,
      0,
      THUMBNAIL_PX,
      THUMBNAIL_PX,
    );
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  } catch {
    return null;
  }
}
