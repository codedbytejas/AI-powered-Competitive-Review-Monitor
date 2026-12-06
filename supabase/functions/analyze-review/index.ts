// Supabase Edge Function for production real-time review analysis via Gemini API
// with automatic multi-key failover.
// Deploy with:
//   supabase secrets set GEMINI_API_KEY=key1 GEMINI_API_KEY_2=key2
//   supabase functions deploy analyze-review

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function getEdgeGeminiKeys(): string[] {
  const env = Deno.env.toObject()
  const ordered: string[] = []
  const seen = new Set<string>()
  const push = (v?: string) => {
    const clean = (v ?? '').trim()
    if (!clean || /^your[-_]/i.test(clean) || seen.has(clean)) return
    seen.add(clean)
    ordered.push(clean)
  }
  if (env.GEMINI_API_KEYS) {
    for (const k of env.GEMINI_API_KEYS.split(',')) push(k)
  }
  push(env.GEMINI_API_KEY)
  Object.keys(env)
    .filter((k) => /^GEMINI_API_KEY_\d+$/.test(k))
    .sort((a, b) => Number(a.split('_').pop()) - Number(b.split('_').pop()))
    .forEach((k) => push(env[k]))
  return ordered
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    const { data: { user }, error: userError } = await supabase.auth.getUser()
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const apiKeys = getEdgeGeminiKeys()
    const model = Deno.env.get('GEMINI_MODEL') || 'gemini-2.5-flash'
    if (apiKeys.length === 0) {
      return new Response(JSON.stringify({ error: 'GEMINI_API_KEY secret is not configured' }), {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { reviewText, rating } = await req.json()
    if (typeof reviewText !== 'string' || !reviewText.trim()) {
      return new Response(JSON.stringify({ error: 'reviewText is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const ratingLine = typeof rating === 'number' ? `Star rating: ${rating} / 5\n` : ''
    const prompt = [
      'Analyze this product review and return ONLY JSON:',
      '{"sentiment":"positive"|"neutral"|"negative","sentiment_score":number(-1..1),"confidence_score":number(0..1),"strengths":{},"complaints":{},"feature_requests":{}}',
      'Use verbatim quotes as evidence inside each bucket: {"Theme":{"count":1,"evidence":"verbatim quote"}}.',
      `${ratingLine}Review:\n"""\n${reviewText.trim()}\n"""`,
    ].join('\n')

    const errors: string[] = []
    for (let i = 0; i < apiKeys.length; i++) {
      const apiKey = apiKeys[i]
      try {
        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
            }),
          },
        )
        if (!geminiRes.ok) {
          const errText = await geminiRes.text()
          errors.push(`Key #${i + 1} (${geminiRes.status}): ${errText.slice(0, 120)}`)
          continue
        }
        const payload = await geminiRes.json()
        const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
        const parsed = JSON.parse(rawText)
        return new Response(
          JSON.stringify({
            provider: 'gemini',
            keySlot: i + 1,
            failoverAttempts: i,
            analysis: { ...parsed, model_name: model },
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        )
      } catch (keyErr) {
        errors.push(`Key #${i + 1}: ${keyErr instanceof Error ? keyErr.message : 'failed'}`)
      }
    }

    return new Response(JSON.stringify({ error: `All ${apiKeys.length} Gemini keys failed: ${errors.join(' | ')}` }), {
      status: 502,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Internal error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
