/**
 * Standalone Engine Metadata
 * VenueFlow executes 100% client-side in the browser using native JSON ensemble trees
 * trained on empirical Forschungszentrum Jülich + Lyon MADRAS pedestrian trajectory data.
 * No backend API server or VITE_API_URL is required for Vercel deployment.
 */

export const ENGINE_STATUS = Object.freeze({
  mode: 'standalone',
  ok: true,
  label: 'Standalone Browser Engine + Trained Jülich/MADRAS Physics Model',
  shortLabel: 'Standalone Physics Engine',
});

export function getApiBaseUrl() {
  return '';
}

export async function checkBackendHealth() {
  return ENGINE_STATUS;
}
