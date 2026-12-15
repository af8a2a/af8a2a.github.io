/** Prefix an internal path with the configured `base`. External URLs pass through. */
export function url(path: string): string {
  if (/^([a-z]+:)?\/\//i.test(path) || path.startsWith('#')) return path;
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export const isExternal = (href: string) => /^([a-z]+:)?\/\//i.test(href);

export function formatDate(date: Date): string {
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}
