export default async function handler(req, res) {
  // Only POST; client sends { event_id }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST only' });
  }
  const { event_id } = req.body || {};
  if (!event_id || typeof event_id !== 'string') {
    return res.status(400).json({ error: 'event_id required' });
  }
  const key = process.env.FINGERPRINT_SECRET_API_KEY;
  if (!key) {
    console.error('FINGERPRINT_SECRET_API_KEY not configured');
    return res.status(500).json({ error: 'server misconfigured' });
  }
  try {
    const resp = await fetch('https://api.fpjs.io/v4/events/' + encodeURIComponent(event_id), {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}` }
    });
    const data = await resp.json();
    if (!resp.ok) {
      return res.status(200).json({ found: false, error: data?.error || 'api error' });
    }
    // Return only what we need — never expose Smart Signals or visitorId
    return res.status(200).json({ found: true, topSignal: data?.smartSignals?.[0]?.signal || null });
  } catch (err) {
    console.error('Fingerprint verify error:', err);
    return res.status(200).json({ found: false, error: 'network error' });
  }
}
