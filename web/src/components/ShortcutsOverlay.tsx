import { Fragment, useLayoutEffect, useRef } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'

// Keys from HANDOFF §11.4. Esc closes this dialog (Base UI handles it); the source drawer handles its own Esc.
const SHORTCUTS: [string, string][] = [
  ['1', 'Run review'],
  ['2', 'Details for the selected row, or the first exception'],
  ['R', 'Reset the screen'],
  ['?', 'Show or hide this list'],
  ['Esc', 'Close this list or the sources drawer'],
]

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  keysOn: boolean
  onKeysOnChange: (on: boolean) => void
}

// Base UI Dialog moves focus in and traps it. It only restores HTML elements, so the opener
// (possibly an SVG bar) is focused here, the same way SourceDrawer does it.
export function ShortcutsOverlay({ open, onOpenChange, keysOn, onKeysOnChange }: Props) {
  const opener = useRef<Element | null>(null)
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement
  }, [open])

  const returnFocus = () => {
    const el = opener.current as HTMLElement | null
    if (el?.isConnected && typeof el.focus === 'function') {
      el.focus()
      return false
    }
    return true
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-bg/70" />
        <Dialog.Popup
          finalFocus={returnFocus}
          className="fixed top-1/2 left-1/2 z-50 flex w-[min(360px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-lg border border-border bg-card p-5 text-sm text-fg shadow-lg outline-none"
        >
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title className="text-sm font-medium text-fg">Keyboard shortcuts</Dialog.Title>
            <Dialog.Close aria-label="Close shortcuts" render={<Button variant="ghost" size="icon-sm" />}>
              <XIcon />
            </Dialog.Close>
          </div>
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2">
            {SHORTCUTS.map(([key, label]) => (
              <Fragment key={key}>
                <dt>
                  <kbd className="num rounded border border-border px-1.5 py-0.5 text-xs text-fg">{key}</kbd>
                </dt>
                <dd className="text-fg-muted">{label}</dd>
              </Fragment>
            ))}
          </dl>
          <label className="flex items-center justify-between gap-3 border-t border-border pt-3">
            <span>Keyboard shortcuts</span>
            <span className="ml-auto text-fg-muted" aria-hidden>
              {keysOn ? 'On' : 'Off'}
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={keysOn}
              onChange={(e) => onKeysOnChange(e.target.checked)}
              className="size-4 accent-accent"
            />
          </label>
          <p className="text-xs text-fg-muted">Shortcuts are off while you type in a field. The ? key always works.</p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
