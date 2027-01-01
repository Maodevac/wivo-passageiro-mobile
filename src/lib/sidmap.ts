import { supabase } from './supabase';

const SIDMAP_PROXY_URL = 'https://wivo-passageiro.vercel.app/api/sidmap';

export type SidmapAddress = {
  id?: string;
  code?: string;
  name?: string;
  address?: string;
  province?: string;
  latitude?: number | string;
  longitude?: number | string;
  [key: string]: unknown;
};

export async function searchSidmapAddresses(query: string): Promise<SidmapAddress[]> {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!session?.access_token) throw new Error('Inicie sessão para pesquisar endereços.');

  const url = new URL(SIDMAP_PROXY_URL);
  url.searchParams.set('path', 'addresses/search');
  url.searchParams.set('q', query);
  url.searchParams.set('limit', '8');

  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: { Authorization: `Bearer ${session.access_token}`, Accept: 'application/json' },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload?.error?.message || payload?.message || 'Falha na pesquisa SIDMAP.';
    throw new Error(message);
  }
  const rows = Array.isArray(payload) ? payload : payload?.data?.addresses || payload?.addresses || payload?.data || payload?.results || [];
  return Array.isArray(rows) ? rows : [];
}
