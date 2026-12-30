const euroFormatter = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
});

export function formatPriceCents(cents: number): string {
  return euroFormatter.format(cents / 100);
}

export function formatDateEs(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-ES', { dateStyle: 'long' }).format(date);
}
