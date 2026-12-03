/**
 * Text written in the admin editor, stored as a tree rather than as HTML. Only the kinds
 * listed here are accepted (`richTextSchema`) and drawn (`RichTextView`), so there is no
 * markup to sanitise and nothing an editor pastes can run on the page.
 */
export const RICH_NODE_TYPES = [
  'doc',
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'horizontalRule',
  'hardBreak',
  'image',
  'text',
] as const;

export type RichMark = { type: 'bold' | 'italic' | 'underline' } | { type: 'link'; attrs: { href: string } };

export interface RichNode {
  type: (typeof RICH_NODE_TYPES)[number];
  text?: string;
  marks?: RichMark[];
  attrs?: { level?: number; src?: string; alt?: string | null };
  content?: RichNode[];
}

const BLOCKS = new Set<string>(['paragraph', 'heading', 'listItem', 'blockquote']);

/** The words alone, one block per line: for reading time, emptiness and structured data. */
export function toPlainText(node: RichNode | null): string {
  if (!node) return '';
  const collect = (current: RichNode): string => {
    if (current.type === 'text') return current.text ?? '';
    if (current.type === 'hardBreak') return '\n';
    const inner = (current.content ?? []).map(collect).join('');
    return BLOCKS.has(current.type) ? `${inner}\n` : inner;
  };
  return collect(node).replace(/\n{2,}/g, '\n').trim();
}

/** Plain text as a document; a blank line starts a new paragraph. */
export function fromPlainText(text: string): RichNode {
  return {
    type: 'doc',
    content: text.split(/\n\s*\n/).map((paragraph) => ({ type: 'paragraph', content: [{ type: 'text', text: paragraph.trim() }] })),
  };
}
