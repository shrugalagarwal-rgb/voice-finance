import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { AlertTriangle, Info, X } from 'lucide-react'
import { useStore, type Toast } from '@/lib/store'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

const REFUSAL_MS = 6000

// The store prefixes refusals with "Not in the workbook: "; the title already says it.
const refusalBody = (message: string) => message.replace(/^Not in the workbook:\s*/, '')

function ToastItem({ toast }: { toast: Toast }) {
  const reduce = useReducedMotion()
  const isRefusal = toast.kind === 'refusal'
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const hold = hovered || focused
  // Time left before auto-dismiss; counts down only while the toast is not held.
  const remaining = useRef(REFUSAL_MS)
  const started = useRef(0)

  useEffect(() => {
    if (!isRefusal || hold) return
    started.current = Date.now()
    const timer = setTimeout(() => useStore.getState().dismissToast(toast.id), remaining.current)
    return () => {
      clearTimeout(timer)
      remaining.current -= Date.now() - started.current
    }
  }, [toast.id, isRefusal, hold])

  const dismiss = () => useStore.getState().dismissToast(toast.id)

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      exit={reduce ? undefined : { opacity: 0, x: 16 }}
      transition={{ duration: reduce ? 0 : 0.2, ease: 'easeOut' }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false)
      }}
      className={cn(
        'flex shrink-0 items-start gap-3 rounded-lg border border-border border-l-2 bg-card-2 p-3',
        isRefusal ? 'border-l-manual' : 'border-l-down'
      )}
    >
      {isRefusal ? (
        <Info className="mt-0.5 size-4 shrink-0 text-manual" aria-hidden />
      ) : (
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-down" aria-hidden />
      )}
      <div className="min-w-0 flex-1">
        {isRefusal ? (
          <>
            <p className="text-sm font-medium text-manual">Not in the workbook</p>
            <p className="text-sm text-fg">{refusalBody(toast.message)}</p>
          </>
        ) : (
          <>
            <p className="text-sm font-medium text-down-fg">Error</p>
            <p className="text-sm text-fg">{toast.message}</p>
          </>
        )}
      </div>
      {!isRefusal && toast.retry && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            toast.retry?.()
            dismiss()
          }}
        >
          Retry
        </Button>
      )}
      <Button variant="ghost" size="icon-sm" aria-label="Dismiss" onClick={dismiss}>
        <X aria-hidden />
      </Button>
    </motion.div>
  )
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  const stack = useRef<HTMLDivElement>(null)
  const seen = useRef<string[]>([])
  // Each new message is announced once, through its own region; the visible stack is not a live region.
  const [live, setLive] = useState({ polite: '', assertive: '' })

  useEffect(() => {
    const fresh = toasts.filter((t) => !seen.current.includes(t.id))
    seen.current = toasts.map((t) => t.id)
    const refusal = fresh.filter((t) => t.kind === 'refusal').pop()
    const error = fresh.filter((t) => t.kind === 'error').pop()
    if (refusal) setLive((l) => ({ ...l, polite: `Not in the workbook. ${refusalBody(refusal.message)}` }))
    if (error) setLive((l) => ({ ...l, assertive: error.message }))
  }, [toasts])

  // Keep the newest toast in view when the capped stack overflows.
  useEffect(() => {
    if (stack.current) stack.current.scrollTop = stack.current.scrollHeight
  }, [toasts.length])

  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {live.polite}
      </div>
      <div role="alert" className="sr-only">
        {live.assertive}
      </div>
      <div
        ref={stack}
        className="fixed right-4 bottom-4 z-50 flex max-h-[calc(100vh-2rem)] w-[360px] max-w-[calc(100vw-32px)] flex-col gap-2 overflow-y-auto overscroll-contain"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <ToastItem key={t.id} toast={t} />
          ))}
        </AnimatePresence>
      </div>
    </>
  )
}
