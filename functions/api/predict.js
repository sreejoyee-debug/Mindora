function jsonResponse(message, status) {
  return new Response(JSON.stringify({ detail: message }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    }
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.MINDORA_API_ORIGIN) {
    return jsonResponse('Prediction API is not configured.', 500);
  }

  let upstreamUrl;
  try {
    const origin = new URL(env.MINDORA_API_ORIGIN);
    if (
      !['https:', 'http:'].includes(origin.protocol) ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash ||
      origin.username ||
      origin.password
    ) {
      throw new Error('Expected an HTTP(S) origin without a path.');
    }
    upstreamUrl = new URL('/predict', origin);
  } catch {
    return jsonResponse('Prediction API origin is invalid.', 500);
  }

  let upstreamResponse;
  try {
    upstreamResponse = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': request.headers.get('Content-Type') || 'application/json',
        Accept: 'application/json'
      },
      body: request.body
    });
  } catch {
    return jsonResponse('Prediction service is unavailable.', 502);
  }

  const headers = new Headers({
    'Cache-Control': 'no-store'
  });
  const contentType = upstreamResponse.headers.get('Content-Type');
  if (contentType) headers.set('Content-Type', contentType);

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    headers
  });
}
