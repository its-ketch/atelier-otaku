export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatPrice(cents: number, currency = 'EUR'): string {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency }).format(cents / 100);
}

export function shortRevision(revision: string | null | undefined): string {
  if (!revision) return '—';
  return revision.slice(0, 10);
}

export function imageUrl(
  mediaBaseUrl: string,
  image: { baseKey: string; format: string; variantWidths: number[] } | undefined,
): string | null {
  if (!image || image.variantWidths.length === 0) return null;
  const widths = [...image.variantWidths].sort((a, b) => a - b);
  const width = widths[widths.length - 1];
  if (!width) return null;
  const extension = image.format === 'webp' ? 'webp' : 'jpg';
  return `${mediaBaseUrl}/${image.baseKey}/${width}.${extension}`;
}

export const PRODUCT_STATUS_LABELS: Record<string, string> = {
  draft: 'Borrador',
  published: 'Publicado',
  archived: 'Archivado',
};

export const AVAILABILITY_LABELS: Record<string, string> = {
  available: 'Disponible',
  reserved: 'Reservado',
  sold: 'Vendido',
};

export const COMMISSION_STATUS_LABELS: Record<string, string> = {
  new: 'Nueva',
  replied: 'Respondida',
  archived: 'Archivada',
};
