import { useEffect } from 'react'

// Shown for any path other than the root. Title and noindex apply only while this screen is up.
export function NotFound() {
  useEffect(() => {
    const prevTitle = document.title
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.title = 'Page not found · Voice Finance'
    document.head.appendChild(meta)
    return () => {
      document.title = prevTitle
      meta.remove()
    }
  }, [])

  return (
    <main className="flex h-screen flex-col items-center justify-center gap-3 px-4 text-center text-fg">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="text-sm text-fg-muted">That address isn't part of the review.</p>
      <nav aria-label="Recovery" className="mt-2">
        <a
          href="/"
          className="inline-flex h-9 items-center rounded-md border border-border bg-card-2 px-3 text-sm text-fg hover:bg-card"
        >
          Back to review
        </a>
      </nav>
    </main>
  )
}
