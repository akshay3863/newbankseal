'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Trash2 } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { Input } from '@/components/ui/input';
import type { AdminListingImage } from '@/domain/admin/listing';
import { LISTING_IMAGE_POLICY, type MediaSignResponse } from '@/domain/media';
import { useApiRequest } from '@/lib/use-api-request';
import { signListingUploadSchema } from '@/lib/validation/admin-media';

/** Upload, order, describe and remove images. The first one is the listing's cover. */
export function ListingImages({ listingId, images }: { listingId: string; images: AdminListingImage[] }) {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();
  const [upload, setUpload] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const base = `/api/admin/listings/${listingId}/media`;
  const busy = pending || upload.busy;

  async function uploadOne(file: File): Promise<boolean> {
    const signed = await send<MediaSignResponse>('/api/admin/media/sign', {
      body: { listingId, mimeType: file.type, bytes: file.size },
      schema: signListingUploadSchema,
    });
    if (!signed) return false;

    // Straight to Cloudinary: the file never passes through our server.
    const form = new FormData();
    for (const [key, value] of Object.entries(signed.data.fields)) form.set(key, value);
    form.set('file', file);
    const response = await fetch(signed.data.uploadUrl, { method: 'POST', body: form }).catch(() => null);
    if (!response?.ok) {
      setUpload({ busy: false, error: `${file.name} could not be uploaded. Please try again.` });
      return false;
    }
    return (await send(base, { body: { publicId: signed.data.fields.public_id } })) !== null;
  }

  async function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    setUpload({ busy: true, error: null });
    // One at a time, so the images keep the order they were chosen in.
    for (const file of files) if (!(await uploadOne(file))) break;
    setUpload((state) => ({ ...state, busy: false }));
    router.refresh();
  }

  async function change(image: AdminListingImage, body: { alt?: string; position?: number }) {
    if (await send(`${base}/${image.id}`, { method: 'PATCH', body })) router.refresh();
  }

  async function remove(image: AdminListingImage) {
    if (!window.confirm('Delete this image?')) return;
    if (await send(`${base}/${image.id}`, { method: 'DELETE' })) router.refresh();
  }

  return (
    <Card className="p-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h5 font-bold text-ink-900">Images</h2>
        <label className="inline-flex h-control-sm cursor-pointer items-center rounded-btn bg-brand-50 px-3.5 text-meta font-medium text-brand-600 focus-within:ring-2 focus-within:ring-brand-500/30 hover:bg-brand-100">
          {busy ? 'Working…' : 'Add images'}
          <input
            type="file"
            multiple
            accept={LISTING_IMAGE_POLICY.allowedMimeTypes.join(',')}
            onChange={onFiles}
            disabled={busy}
            className="sr-only"
          />
        </label>
      </div>
      <p className="mt-1 mb-4 text-xs text-ink-500">JPEG, PNG, WebP or AVIF, up to 10 MB. The first image is the cover.</p>
      <FormAlert message={upload.error ?? Object.values(fieldErrors)[0]?.[0] ?? error} />

      <ul className="grid gap-gap sm:grid-cols-2">
        {images.map((image, index) => (
          <li key={image.id} className="overflow-hidden rounded-card border border-border-subtle">
            <div className="relative aspect-3/2 bg-ink-100">
              <Image src={image.url} alt={image.alt ?? ''} fill sizes="(min-width: 1024px) 20rem, 50vw" className="object-cover" />
            </div>
            <div className="space-y-2 p-3">
              <Input
                aria-label={`Description of image ${index + 1}`}
                placeholder="Describe the image"
                defaultValue={image.alt ?? ''}
                maxLength={200}
                onBlur={(event) => {
                  if (event.target.value.trim() !== (image.alt ?? '')) void change(image, { alt: event.target.value });
                }}
              />
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" aria-label="Move earlier" disabled={busy || index === 0} onClick={() => change(image, { position: index - 1 })}>
                  <ArrowLeft className="size-4" />
                </Button>
                <Button variant="ghost" size="sm" aria-label="Move later" disabled={busy || index === images.length - 1} onClick={() => change(image, { position: index + 1 })}>
                  <ArrowRight className="size-4" />
                </Button>
                <Button variant="ghost" size="sm" aria-label="Delete image" className="ml-auto text-danger-500" disabled={busy} onClick={() => remove(image)}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
