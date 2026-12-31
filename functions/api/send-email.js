/**
 * Cloudflare Pages Function: POST /api/send-email
 * Authenticated server-side relay to EmailJS so EMAILJS_* secrets never reach
 * the browser. Requires a valid Firebase Auth ID token in the Authorization header.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function onRequestPost({ request, env }) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };

  if (!env.FB_API_KEY) {
    return new Response(
      JSON.stringify({ error: 'Server authentication key (FB_API_KEY) is not configured.' }),
      { status: 503, headers }
    );
  }

  // 1. Verify Firebase Auth ID token from Authorization: Bearer <token>
  const authHeader = request.headers.get('Authorization') || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    return new Response(
      JSON.stringify({ error: 'Authentication required to send emails.' }),
      { status: 401, headers }
    );
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FB_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!verifyRes.ok) {
      return new Response(
        JSON.stringify({ error: 'Invalid or expired authentication token.' }),
        { status: 401, headers }
      );
    }

    const verifyData = await verifyRes.json();
    if (!verifyData || !Array.isArray(verifyData.users) || verifyData.users.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Authenticated user account not found.' }),
        { status: 401, headers }
      );
    }
  } catch (_) {
    return new Response(
      JSON.stringify({ error: 'Unable to verify authentication token.' }),
      { status: 502, headers }
    );
  }

  // 2. Check EmailJS encrypted server secrets
  if (
    !env.EMAILJS_SERVICE_ID ||
    !env.EMAILJS_TEMPLATE_ID ||
    !env.EMAILJS_PUBLIC_KEY ||
    !env.EMAILJS_PRIVATE_KEY
  ) {
    return new Response(
      JSON.stringify({
        error:
          'Email relay not configured yet. Add EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, EMAILJS_PUBLIC_KEY, and EMAILJS_PRIVATE_KEY in Cloudflare Pages Secrets.',
      }),
      { status: 503, headers }
    );
  }

  // 3. Parse & validate request body
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), {
      status: 400,
      headers,
    });
  }

  const toName = String(body?.to_name || '').trim().slice(0, 150);
  const toEmail = String(body?.to_email || '').trim().slice(0, 254);
  const subject = String(body?.subject || '').trim().slice(0, 200);
  const message = String(body?.message || '').trim().slice(0, 5000);

  if (!toEmail || !EMAIL_RE.test(toEmail)) {
    return new Response(JSON.stringify({ error: 'Valid recipient email (to_email) is required.' }), {
      status: 400,
      headers,
    });
  }
  if (!subject || !message) {
    return new Response(
      JSON.stringify({ error: 'Email subject and message are required.' }),
      { status: 400, headers }
    );
  }

  // 4. Send via EmailJS REST API server-side
  try {
    const emailRes = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: env.EMAILJS_SERVICE_ID,
        template_id: env.EMAILJS_TEMPLATE_ID,
        user_id: env.EMAILJS_PUBLIC_KEY,
        accessToken: env.EMAILJS_PRIVATE_KEY,
        template_params: {
          to_name: toName || 'Golden Tree User',
          to_email: toEmail,
          subject,
          message,
        },
      }),
    });

    if (!emailRes.ok) {
      const errText = (await emailRes.text().catch(() => '')).slice(0, 200);
      return new Response(
        JSON.stringify({
          error: `Email provider rejected request (${emailRes.status}): ${errText || 'Check EmailJS non-browser API setting & secrets.'}`,
        }),
        { status: 502, headers }
      );
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  } catch (_) {
    return new Response(
      JSON.stringify({ error: 'Failed to reach email delivery service.' }),
      { status: 502, headers }
    );
  }
}
