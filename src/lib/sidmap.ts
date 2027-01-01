import { supabase } from './supabase';

const SIDMAP_PROXY_URL = 'https://wivo-passageiro.vercel.app/api/sidmap';

export type SidmapAddress = {
  place_id: string;
  display_name: string;
  lat: string;
  lon: string;
  sid_code?: string | null;
  postal_code?: string | null;
  source: 'sidmap';
};

function normalizeAddress(row: any): SidmapAddress | null {
  const address = row?.address || row?.result || row;
  const coordinates = address?.coordinates;
  if (!coordinates || coordinates.lat == null || (coordinates.lon == null && coordinates.lng == null)) return null;
  return {
    place_id: String(address.code || address.postal_code || address.formatted_address || Math.random()),
    display_name: address.formatted_address || address.short_address || address.code || 'Endereço SIDMAP',
    lat: String(coordinates.lat),
    lon: String(coordinates.lon ?? coordinates.lng),
    sid_code: address.code || null,
    postal_code: address.postal_code || null,
    source: 'sidmap',
  };
}

async function callSidmap(path: string, query: Record<string, string> = {}) {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!session?.access_token) throw new Error('Inicie sessão no WIVO para pesquisar endereços SIDMAP.');
  const params = new URLSearchParams({ path, ...query });
  const response = await fetch(`${SIDMAP_PROXY_URL}?${params.toString()}`, {
    headers: { Authorization: `Bearer ${session.access_token}`, Accept: 'application/json' },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.success !== true) {
    throw new Error(payload?.error?.message || payload?.message || 'Falha na pesquisa SIDMAP.');
  }
  return payload.data;
}

export async function searchSidmapAddresses(term: string): Promise<SidmapAddress[]> {
  const query = term.trim();
  if (query.length < 2) return [];
  const isSidCode = /^[A-Z]{2}-[A-Z0-9]+-[A-Z0-9]+$/i.test(query);
  let data: any;
  if (isSidCode) {
    try {
      data = await callSidmap(`addresses/${encodeURIComponent(query.toUpperCase())}`);
      const exact = normalizeAddress(data);
      if (exact) return [exact];
    } catch { /* tenta a pesquisa por código postal abaixo */ }
    const postalPart = query.split('-').slice(1).join('-');
    if (!postalPart) return [];
    data = await callSidmap('addresses/search', { q: postalPart, limit: '8' });
  } else {
    data = await callSidmap('addresses/search', { q: query, limit: '8' });
  }
  const rows = Array.isArray(data) ? data : data?.addresses || data?.results || (data ? [data] : []);
  return rows.map(normalizeAddress).filter(Boolean) as SidmapAddress[];
}
