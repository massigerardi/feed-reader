import { IonIcon, IonSpinner } from '@ionic/react';
import { imageOutline } from 'ionicons/icons';
import type { MouseEvent } from 'react';
import type { ReaderNode } from '../../services/reader/sanitize';
import { strings } from '../strings';
import type { ImageState } from './useArticleImages';

type Props = {
  node: Extract<ReaderNode, { type: 'image' }>;
  // Undefined while the cache is being read.
  state: ImageState | undefined;
  onLoadAll: () => void;
  onRetry: (url: string) => void;
};

// One article image (UI-SPEC "Image placeholder"): the loaded image, else a box in its shape. The
// box is idle (a tap loads every image of the article, D-04), loading, or failed (a tap retries
// this image alone); while the cache is read it shows only the icon and takes no tap. A blank
// canvas sizes the box: its width and height attributes give the aspect ratio without a style
// attribute in the body.
export function ImagePlaceholder({ node, state, onLoadAll, onRetry }: Props) {
  if (state?.status === 'loaded' && state.dataUri.startsWith('data:image/')) {
    return (
      <img
        className="reader-image-loaded"
        src={state.dataUri}
        alt={node.alt}
        width={node.width ?? undefined}
        height={node.height ?? undefined}
      />
    );
  }
  const [width, height] =
    node.width !== null && node.height !== null ? [node.width, node.height] : [16, 9];
  const sizer = (
    <canvas
      className="reader-image-sizer"
      width={Math.max(1, Math.round(width))}
      height={Math.max(1, Math.round(height))}
    />
  );
  if (state === undefined || state.status === 'loading') {
    const loading = state !== undefined;
    // Children of role="img" are hidden from assistive technology.
    return (
      <span
        className="reader-image"
        role="img"
        aria-label={node.alt === '' ? undefined : node.alt}
        aria-busy={loading}
      >
        {sizer}
        <span className="reader-image-content">
          {loading ? (
            <IonSpinner className="reader-image-spinner" name="circular" />
          ) : (
            <IonIcon icon={imageOutline} />
          )}
        </span>
      </span>
    );
  }
  const idle = state.status === 'idle';
  const onClick = (event: MouseEvent) => {
    event.preventDefault();
    // A placeholder inside a link loads the image, not the link sheet.
    event.stopPropagation();
    if (idle) {
      onLoadAll();
    } else {
      onRetry(node.src);
    }
  };
  return (
    // Named by its label; the alt text describes it.
    <button
      type="button"
      className="reader-image"
      aria-description={node.alt === '' ? undefined : node.alt}
      onClick={onClick}
    >
      {sizer}
      <span className="reader-image-content">
        <IonIcon icon={imageOutline} aria-hidden="true" />
        <span className="reader-image-label">
          {idle ? strings.reader.images.tapToLoad : strings.reader.images.failed}
        </span>
      </span>
    </button>
  );
}
