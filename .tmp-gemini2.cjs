require('dotenv').config();
(async () => {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  for (const model of ['gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash-lite', 'gemini-3.1-flash-lite']) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }], generationConfig: { maxOutputTokens: 8 } }),
      });
      const text = await res.text();
      console.log(model, 'status=' + res.status, text.slice(0, 180).replace(/\s+/g, ' '));
    } catch (e) { console.log(model, 'ERR', String(e && e.message || e).slice(0, 140)); }
  }
})();
