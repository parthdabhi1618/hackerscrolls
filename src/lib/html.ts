import DOMPurify from 'dompurify'

let configured = false
const sanitized = new Map<string, string>()
const MAX_SANITIZED = 400

function configure() {
  if (configured) return
  configured = true
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node instanceof HTMLAnchorElement) {
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noopener noreferrer')
    }
  })
}

/**
 * Sanitize HN-authored HTML (titles, story text, comment text).
 * Allows HN's usual formatting (links, code, blockquotes, lists) and
 * strips anything executable. Links always open externally.
 *
 * Results are memoized: the same title/body is re-rendered on scroll, hover
 * and re-render, and DOMPurify parsing is not free.
 */
export function sanitizeHtml(raw: string | undefined | null): string {
  if (!raw) return ''
  const cached = sanitized.get(raw)
  if (cached !== undefined) return cached

  configure()
  // DOMPurify's default URI policy already restricts href/src to safe schemes
  // (http, https, mailto, tel, …) and blocks data:/vbscript: URIs.
  const clean = DOMPurify.sanitize(raw, {
    FORBID_TAGS: ['img', 'svg', 'iframe', 'style', 'video', 'audio', 'form', 'input', 'button'],
    FORBID_ATTR: ['style', 'id', 'class', 'bgcolor'],
  })

  if (sanitized.size >= MAX_SANITIZED) {
    const oldest = sanitized.keys().next().value
    if (oldest !== undefined) sanitized.delete(oldest)
  }
  sanitized.set(raw, clean)
  return clean
}

