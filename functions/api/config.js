/**
 * Cloudflare Pages Function: GET /api/config
 * Serves Firebase Web SDK configuration from encrypted Cloudflare Pages
 * environment variables so no API keys or project IDs live in GitHub/HTML.
 */
export async function onRequestGet({ env }) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
  };

  if (!env.FB_API_KEY || !env.FB_DATABASE_URL || !env.FB_PROJECT_ID) {
    return new Response(
      JSON.stringify({
        error: 'Firebase environment variables are not configured on Cloudflare Pages.',
      }),
      { status: 503, headers }
    );
  }

  const config = {
    apiKey: env.FB_API_KEY,
    authDomain: env.FB_AUTH_DOMAIN || `${env.FB_PROJECT_ID}.firebaseapp.com`,
    databaseURL: env.FB_DATABASE_URL,
    projectId: env.FB_PROJECT_ID,
    storageBucket: env.FB_STORAGE_BUCKET || '',
    messagingSenderId: env.FB_MESSAGING_SENDER_ID || '',
    appId: env.FB_APP_ID || '',
  };

  if (env.FB_MEASUREMENT_ID) {
    config.measurementId = env.FB_MEASUREMENT_ID;
  }

  return new Response(JSON.stringify(config), { status: 200, headers });
}
