import Image from 'next/image';
import { Fragment, type ReactNode } from 'react';
import type { RichNode } from '@/domain/rich-text';

/** Type and spacing for written pages. The editor uses it too, so writing looks like reading. */
export const RICH_TEXT_CLASS = [
  'space-y-4 text-body leading-relaxed text-ink-700',
  '[&_h2]:pt-2 [&_h2]:text-h4 [&_h2]:font-bold [&_h2]:text-ink-900 [&_h3]:text-h5 [&_h3]:font-bold [&_h3]:text-ink-900',
  '[&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-6',
  '[&_a]:text-brand-600 [&_a]:underline [&_a]:underline-offset-2 [&_img]:rounded-card',
  '[&_blockquote]:border-l-4 [&_blockquote]:border-brand-200 [&_blockquote]:pl-4 [&_hr]:border-border-subtle',
].join(' ');

/** Draws the kinds in `RICH_NODE_TYPES` and nothing else. All text is escaped by React. */
export function RichTextView({ content }: { content: RichNode }) {
  return <div className={RICH_TEXT_CLASS}>{children(content)}</div>;
}

const children = (node: RichNode): ReactNode => node.content?.map((child, index) => <Fragment key={index}>{draw(child)}</Fragment>);

function draw(node: RichNode): ReactNode {
  switch (node.type) {
    case 'paragraph':
      return <p>{children(node)}</p>;
    case 'heading':
      return node.attrs?.level === 3 ? <h3>{children(node)}</h3> : <h2>{children(node)}</h2>;
    case 'bulletList':
      return <ul>{children(node)}</ul>;
    case 'orderedList':
      return <ol>{children(node)}</ol>;
    case 'listItem':
      return <li>{children(node)}</li>;
    case 'blockquote':
      return <blockquote>{children(node)}</blockquote>;
    case 'horizontalRule':
      return <hr />;
    case 'hardBreak':
      return <br />;
    case 'image':
      return node.attrs?.src ? (
        // The real size isn't stored: these set the space kept for it, and the width wins.
        <Image src={node.attrs.src} alt={node.attrs.alt ?? ''} width={1200} height={800} sizes="(min-width: 768px) 42rem, 100vw" className="h-auto w-full" />
      ) : null;
    case 'text':
      return (node.marks ?? []).reduce<ReactNode>((text, mark) => {
        if (mark.type === 'link') {
          const { href } = mark.attrs;
          return href.startsWith('/') ? <a href={href}>{text}</a> : <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>;
        }
        if (mark.type === 'bold') return <strong>{text}</strong>;
        return mark.type === 'italic' ? <em>{text}</em> : <u>{text}</u>;
      }, node.text);
    case 'doc':
      return null;
  }
}
