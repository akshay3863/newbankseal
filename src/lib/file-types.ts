/** 4 MB: the largest request our host accepts is 4.5. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PDF_TYPE = 'application/pdf';

const SIGNATURES: ReadonlyArray<{ type: string; matches: (bytes: Uint8Array, text: string) => boolean }> = [
  { type: PDF_TYPE, matches: (_bytes, text) => text.startsWith('%PDF-') },
  { type: 'image/png', matches: (bytes, text) => bytes[0] === 0x89 && text.startsWith('PNG', 1) },
  { type: 'image/jpeg', matches: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  { type: 'image/webp', matches: (_bytes, text) => text.startsWith('RIFF') && text.startsWith('WEBP', 8) },
];

/** What a file is, from its first bytes. Its name and declared type are only what the sender says. */
export function detectFileType(bytes: Uint8Array): string | null {
  const text = String.fromCharCode(...bytes.subarray(0, 12));
  return SIGNATURES.find((signature) => signature.matches(bytes, text))?.type ?? null;
}
