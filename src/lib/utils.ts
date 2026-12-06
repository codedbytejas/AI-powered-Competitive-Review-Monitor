import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Validates and returns an http/https URL, blocking javascript:, data:, or malformed URLs.
 */
export function sanitizeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

/**
 * Checks whether a string is a valid http/https URL.
 */
export function isValidHttpUrl(value: string): boolean {
  return sanitizeHttpUrl(value) !== null
}

/**
 * Normalizes a website input (allows bare domain like example.com by prefixing https://)
 * while rejecting dangerous schemes like javascript: or data:.
 */
export function normalizeWebsiteUrl(value: string | null | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const hasScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)
  const candidate = hasScheme ? trimmed : `https://${trimmed}`
  return sanitizeHttpUrl(candidate)
}

/**
 * Escapes a single cell for RFC-4180 CSV export and neutralizes spreadsheet formula prefixes.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value == null ? '' : String(value)
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

/**
 * Extracts a readable message from standard Errors or Supabase PostgREST error objects.
 */
export function getErrorMessage(err: unknown, fallback = 'Unexpected error.'): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message
    if (typeof msg === 'string' && msg.trim()) return msg
  }
  return fallback
}
