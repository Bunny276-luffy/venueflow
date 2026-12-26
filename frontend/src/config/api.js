/**
 * Environment-driven API configuration.
 * No hardcoded localhost URLs: when VITE_API_URL is unset (e.g., standalone Vercel deploy),
 * the simulator runs 100% client-side with zero outbound network requests.
 */

export function getApiBaseUrl() {
  const raw = import.meta.env?.VITE_API_URL;
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\/+$/, '');
}

export async function checkBackendHealth(signal) {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    return { mode: 'standalone', ok: true, label: 'Standalone Client Engine' };
  }

  try {
    const response = await fetch(`${baseUrl}/api/health`, {
      method: 'GET',
      signal,
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) {
      return { mode: 'degraded', ok: false, label: `API HTTP ${response.status}` };
    }
    const data = await response.json();
    return {
      mode: 'connected',
      ok: true,
      label: data?.engine ? `API Linked (${data.engine})` : 'API Connected'
    };
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { mode: 'standalone', ok: true, label: 'Standalone Client Engine' };
    }
    return { mode: 'offline', ok: false, label: 'API Unreachable (Local Fallback)' };
  }
}
