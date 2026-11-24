import { IonIcon } from '@ionic/react';
import { imageOutline, playCircleOutline } from 'ionicons/icons';
import { createElement, Fragment, type MouseEvent, type ReactNode } from 'react';
import type { ReaderNode } from '../../services/reader/sanitize';
import { strings } from '../strings';
import { useLinkSheet } from './LinkSheet';

type Props = {
  nodes: ReaderNode[];
};

type OpenLink = (url: string) => void;

// Table parts may not hold text nodes in the DOM, so their whitespace between rows is skipped.
const TABLE_PARTS = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr']);

function hostOf(url: string): string {
  return new URL(url).host;
}

// The inert image placeholder: nothing loads (D-01), and it keeps the image's shape and alt text.
// A blank canvas sizes it: its width and height attributes give the aspect ratio without a style
// attribute in the body. Children of role="img" are hidden from assistive technology.
function ImagePlaceholder({ node }: { node: Extract<ReaderNode, { type: 'image' }> }) {
  const [width, height] =
    node.width !== null && node.height !== null ? [node.width, node.height] : [16, 9];
  return (
    <span className="reader-image" role="img" aria-label={node.alt === '' ? undefined : node.alt}>
      <canvas
        className="reader-image-sizer"
        width={Math.max(1, Math.round(width))}
        height={Math.max(1, Math.round(height))}
      />
      <IonIcon icon={imageOutline} aria-hidden="true" />
    </span>
  );
}

// A video, audio or embedded frame (D-06): a button to the link sheet when its URL is known.
function MediaPlaceholder({ url, open }: { url: string | null; open: OpenLink }) {
  const content = (
    <>
      <IonIcon icon={playCircleOutline} aria-hidden="true" />
      <span className="reader-media-label">{strings.reader.embeddedMedia}</span>
      {url !== null && <span className="reader-media-host">{hostOf(url)}</span>}
    </>
  );
  if (url === null) {
    return <span className="reader-media">{content}</span>;
  }
  const onClick = (event: MouseEvent) => {
    event.preventDefault();
    // A placeholder inside a link opens its own URL, not the link's.
    event.stopPropagation();
    open(url);
  };
  return (
    <button type="button" className="reader-media" onClick={onClick}>
      {content}
    </button>
  );
}

function renderNodes(nodes: ReaderNode[], open: OpenLink, skipText = false): ReactNode[] {
  return nodes.flatMap((node, index) =>
    skipText && node.type === 'text' ? [] : [renderNode(node, index, open)],
  );
}

function renderNode(node: ReaderNode, key: number, open: OpenLink): ReactNode {
  switch (node.type) {
    case 'text':
      return node.text;
    case 'image':
      return <ImagePlaceholder key={key} node={node} />;
    case 'media':
      return <MediaPlaceholder key={key} url={node.url} open={open} />;
    case 'element':
      return renderElement(node, key, open);
  }
}

// Only the tags the sanitizer allows become elements, each with only the attributes it uses.
function renderElement(
  node: Extract<ReaderNode, { type: 'element' }>,
  key: number,
  open: OpenLink,
): ReactNode {
  const { tag, attrs } = node;
  const children = renderNodes(node.children, open, TABLE_PARTS.has(tag));
  const title = attrs.title;
  switch (tag) {
    case 'a': {
      const href = attrs.href;
      if (href === undefined) {
        return <Fragment key={key}>{children}</Fragment>;
      }
      // A tap never navigates the WebView (D-11).
      const onClick = (event: MouseEvent) => {
        event.preventDefault();
        open(href);
      };
      return (
        <a key={key} href={href} title={title} onClick={onClick}>
          {children}
        </a>
      );
    }
    case 'br':
    case 'hr':
      return createElement(tag, { key });
    case 'pre':
    case 'table':
      return (
        <div key={key} className="reader-scroll-x">
          {createElement(tag, { title }, ...children)}
        </div>
      );
    case 'td':
    case 'th':
      return createElement(
        tag,
        {
          key,
          title,
          colSpan: cellSpan(attrs.colspan),
          rowSpan: cellSpan(attrs.rowspan),
        },
        ...children,
      );
    case 'time':
    case 'del':
    case 'ins':
      return createElement(tag, { key, title, dateTime: attrs.datetime }, ...children);
    case 'p':
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
    case 'strong':
    case 'b':
    case 'em':
    case 'i':
    case 'u':
    case 's':
    case 'sub':
    case 'sup':
    case 'small':
    case 'mark':
    case 'blockquote':
    case 'q':
    case 'cite':
    case 'code':
    case 'kbd':
    case 'samp':
    case 'ul':
    case 'ol':
    case 'li':
    case 'dl':
    case 'dt':
    case 'dd':
    case 'figure':
    case 'figcaption':
    case 'thead':
    case 'tbody':
    case 'tfoot':
    case 'tr':
    case 'caption':
    case 'div':
    case 'span':
    case 'abbr':
      return createElement(tag, { key, title }, ...children);
    default:
      return <Fragment key={key}>{children}</Fragment>;
  }
}

// A colspan or rowspan of 1 to 1000, else none.
function cellSpan(value: string | undefined): number | undefined {
  const span = Number(value);
  return Number.isInteger(span) && span >= 1 && span <= 1000 ? span : undefined;
}

// A sanitized article body, rendered as React elements: never as an HTML string.
export function ArticleBody({ nodes }: Props) {
  const open = useLinkSheet();
  return <div className="reader-body">{renderNodes(nodes, open)}</div>;
}
