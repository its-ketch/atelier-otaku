export const SITE_URL = 'https://atelierotaku.es';

export const NAV_LINKS = [
  { href: '/', label: 'Inicio' },
  { href: '/coleccion/', label: 'Colección' },
  { href: '/sobre-mi/', label: 'Sobre mí' },
  { href: '/encargos/', label: 'Encargos' },
] as const;

export const STATUS_VIEWS = [
  { slug: 'disponibles', label: 'Disponibles', availability: 'available' },
  { slug: 'reservados', label: 'Reservados', availability: 'reserved' },
  { slug: 'vendidos', label: 'Vendidos', availability: 'sold' },
] as const;

export const AVAILABILITY_LABELS = {
  available: 'Disponible',
  reserved: 'Reservado',
  sold: 'Vendido',
} as const;

export const LEGAL_LINKS = [
  { href: '/privacidad/', label: 'Privacidad' },
  { href: '/aviso-legal/', label: 'Aviso legal' },
] as const;

export function absoluteUrl(path: string): string {
  return new URL(path, SITE_URL).href;
}

export function canonicalPathForTrailingSlash(path: string): string {
  if (path === '/') return '/';
  const [pathname = '/'] = path.split(/[?#]/);
  return pathname.endsWith('/') ? pathname : `${pathname}/`;
}
