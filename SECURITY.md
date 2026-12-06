# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `1.0.x` (`main`) | Yes |

## Reporting a Vulnerability

If you discover a security issue (for example: SSRF, RLS bypass, XSS, CSV injection, or credential exposure):

1. **Do not open a public GitHub issue** with exploit details or sensitive logs.
2. Use GitHub's **Private Vulnerability Reporting** on the repository's **Security** tab (or contact `@codedbytejas` directly via GitHub).
3. Include steps to reproduce, affected file/endpoint, and potential impact.

We aim to acknowledge reports within 48 hours and ship a verified fix as quickly as possible.

## Security Design Expectations
- `GEMINI_API_KEY*` secrets must remain server-side (`server/gemini.ts` or Supabase Edge Function secrets) and must **never** use a `VITE_` prefix.
- All user-supplied URLs must pass `sanitizeHttpUrl` (`http:` / `https:` only).
- Feed collection (`/api/collect-feed`) must never target private/loopback/link-local/metadata IP ranges or follow unsafe redirects.
- Supabase Row Level Security (`auth.uid()`) must remain enabled on all 13 database tables.
