import { animate, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

interface CountUpProps {
  value: number
  format: (n: number) => string
  duration?: number // seconds
}

// Tweens from the last shown value (0 on mount) to `value`. The final frame is `value` itself, so the
// text is format(value) exactly. Reduced motion renders format(value) straight away.
export function CountUp({ value, format, duration = 0.5 }: CountUpProps) {
  const reduce = useReducedMotion()
  const shown = useRef(0)
  const [n, setN] = useState(0)

  useEffect(() => {
    if (reduce) {
      shown.current = value
      return
    }
    const controls = animate(shown.current, value, {
      duration,
      ease: 'easeOut',
      onUpdate: (v) => {
        shown.current = v
        setN(v)
      },
      onComplete: () => {
        shown.current = value
        setN(value)
      },
    })
    return () => controls.stop()
  }, [value, reduce, duration])

  return <>{format(reduce ? value : n)}</>
}
