'use client';

import Image from '@tiptap/extension-image';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered, Quote, Redo2, Underline, Undo2, type LucideIcon } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { RICH_TEXT_CLASS } from '@/components/ui/rich-text-view';
import type { RichNode } from '@/domain/rich-text';
import { cn } from '@/lib/cn';
import { IMAGE_TYPES } from '@/lib/file-types';
import { uploadFile } from '@/lib/upload-file';

/**
 * The text box for articles and jobs. It offers only what `richTextSchema` accepts, so
 * nothing written here is lost on saving. Pasted formatting beyond that is dropped.
 */
export function RichTextEditor({
  label,
  initial,
  onChange,
  error,
}: {
  label: string;
  initial: RichNode | null;
  onChange: (content: RichNode) => void;
  error?: string;
}) {
  const imageInput = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string>();
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, code: false, codeBlock: false, strike: false, link: { openOnClick: false } }),
      Image,
    ],
    content: initial ?? undefined,
    // Rendered in the browser only: the server's copy would never match.
    immediatelyRender: false,
    editorProps: {
      attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, class: cn(RICH_TEXT_CLASS, 'min-h-64 px-4 py-3 outline-none') },
    },
    onUpdate: ({ editor: current }) => onChange(current.getJSON() as RichNode),
  });

  async function addImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !editor) return;
    setNote('Uploading…');
    const result = await uploadFile('/api/admin/files', file);
    setNote('error' in result ? result.error : undefined);
    if ('error' in result) return;
    const alt = window.prompt('Describe the image, for people who cannot see it and for search engines') ?? '';
    editor.chain().focus().setImage({ src: `/files/${result.file.id}`, alt }).run();
  }

  return (
    <div className="space-y-2">
      <p className="text-meta font-medium text-ink-800 sm:text-sm">
        {label}
        <span className="ml-0.5 text-danger-500" aria-hidden="true">*</span>
      </p>
      <div className="overflow-hidden rounded-btn border border-border-strong bg-surface focus-within:border-brand-500">
        {editor ? <Toolbar editor={editor} onImage={() => imageInput.current?.click()} /> : null}
        <EditorContent editor={editor} />
      </div>
      <input ref={imageInput} type="file" accept={IMAGE_TYPES.join(',')} onChange={addImage} className="sr-only" tabIndex={-1} aria-label="Image file" />
      <p role="status" className={cn('text-xs', error ? 'text-danger-500' : 'text-ink-500')}>
        {error ?? note ?? 'Use headings to break up long text.'}
      </p>
    </div>
  );
}

function Toolbar({ editor, onImage }: { editor: Editor; onImage: () => void }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      underline: current.isActive('underline'),
      h2: current.isActive('heading', { level: 2 }),
      h3: current.isActive('heading', { level: 3 }),
      bullets: current.isActive('bulletList'),
      numbers: current.isActive('orderedList'),
      quote: current.isActive('blockquote'),
      link: current.isActive('link'),
    }),
  });
  const run = () => editor.chain().focus();

  function link() {
    const current = editor.getAttributes('link').href as string | undefined;
    const href = window.prompt('Link address (leave empty to remove)', current ?? 'https://');
    if (href === null) return;
    if (href.trim() === '' || href.trim() === 'https://') run().extendMarkRange('link').unsetLink().run();
    else run().extendMarkRange('link').setLink({ href: href.trim() }).run();
  }

  const tools: Array<{ label: string; icon: LucideIcon; on?: boolean; act: () => void }> = [
    { label: 'Heading', icon: Heading2, on: active.h2, act: () => run().toggleHeading({ level: 2 }).run() },
    { label: 'Small heading', icon: Heading3, on: active.h3, act: () => run().toggleHeading({ level: 3 }).run() },
    { label: 'Bold', icon: Bold, on: active.bold, act: () => run().toggleBold().run() },
    { label: 'Italic', icon: Italic, on: active.italic, act: () => run().toggleItalic().run() },
    { label: 'Underline', icon: Underline, on: active.underline, act: () => run().toggleUnderline().run() },
    { label: 'Bulleted list', icon: List, on: active.bullets, act: () => run().toggleBulletList().run() },
    { label: 'Numbered list', icon: ListOrdered, on: active.numbers, act: () => run().toggleOrderedList().run() },
    { label: 'Quote', icon: Quote, on: active.quote, act: () => run().toggleBlockquote().run() },
    { label: 'Link', icon: Link2, on: active.link, act: link },
    { label: 'Add image', icon: ImagePlus, act: onImage },
    { label: 'Undo', icon: Undo2, act: () => run().undo().run() },
    { label: 'Redo', icon: Redo2, act: () => run().redo().run() },
  ];

  return (
    <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-0.5 border-b border-border-subtle bg-ink-50 p-1.5">
      {tools.map(({ label, icon: Icon, on, act }) => (
        <button
          key={label}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={on}
          // Keeps the cursor in the text, so typing can carry on at once.
          onMouseDown={(event) => event.preventDefault()}
          onClick={act}
          className="inline-flex size-control-sm items-center justify-center rounded-md text-ink-600 hover:bg-ink-200 aria-pressed:bg-brand-100 aria-pressed:text-brand-700"
        >
          <Icon className="size-4" />
        </button>
      ))}
    </div>
  );
}
