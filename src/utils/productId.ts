import { PRODUCT_ID_MAX } from '../types/lists';

export function sanitizeProductId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, PRODUCT_ID_MAX);
  return cleaned || 'unknown_product';
}
