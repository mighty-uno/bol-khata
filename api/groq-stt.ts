export const config = {
  runtime: 'edge',
};

/**
 * Vercel Edge Function proxy for Groq Whisper Large v3 audio transcriptions.
 * Set `LLM_API_KEY` (or `GROQ_API_KEY`) in Vercel Project Settings -> Environment Variables.
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const apiKey = process.env.LLM_API_KEY || process.env.GROQ_API_KEY;
  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: 'LLM_API_KEY is not configured in Vercel Environment Variables.' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }

  try {
    const formData = await req.formData();
    const groqRes = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: formData,
    });

    const responseText = await groqRes.text();
    return new Response(responseText, {
      status: groqRes.status,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Failed to reach Groq Whisper API',
      }),
      { status: 502, headers: { 'Content-Type': 'application/json' } },
    );
  }
}
