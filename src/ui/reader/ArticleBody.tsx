import { IonIcon } from '@ionic/react';
import { playCircleOutline } from 'ionicons/icons';
import { createElement, Fragment, type MouseEvent, type ReactNode } from 'react';
import type { ReaderNode } from '../../services/reader/sanitize';
import { strings } from '../strings';
import { ImagePlaceholder } from './ImagePlaceholder';
import { useLinkSheet } from './LinkSheet';
import type { ArticleImages } from './useArticleImages';

type Props = {
  nodes: ReaderNode[];
  images: ArticleImages;
};

type OpenLink = (url: string) => void;

// What rendering needs besides the nodes: the link sheet and the article's images.
type Render = { open: OpenLink; images: ArticleImages };

// Table parts may not hold text nodes in the DOM, so their whitespace between rows is skipped.
const TABLE_PARTS = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr']);

function hostOf(url: string): string {
  return new URL(url).host;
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

function renderNodes(nodes: ReaderNode[], render: Render, skipText = false): ReactNode[] {
  return nodes.flatMap((node, index) =>
    skipText && node.type === 'text' ? [] : [renderNode(node, index, render)],
  );
}

function renderNode(node: ReaderNode, key: number, render: Render): ReactNode {
  switch (node.type) {
    case 'text':
      return node.text;
    case 'image':
      return (
        <ImagePlaceholder
          key={key}
          node={node}
          state={render.images.states.get(node.src)}
          onLoadAll={render.images.loadAll}
          onRetry={render.images.retry}
        />
      );
    case 'media':
      return <MediaPlaceholder key={key} url={node.url} open={render.open} />;
    case 'element':
      return renderElement(node, key, render);
  }
}

// Only the tags the sanitizer allows become elements, each with only the attributes it uses.
function renderElement(
  node: Extract<ReaderNode, { type: 'element' }>,
  key: number,
  render: Render,
): ReactNode {
  const { tag, attrs } = node;
  const children = renderNodes(node.children, render, TABLE_PARTS.has(tag));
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
        render.open(href);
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
export function ArticleBody({ nodes, images }: Props) {
  const open = useLinkSheet();
  return <div className="reader-body">{renderNodes(nodes, { open, images })}</div>;
}
