'use client'

import { useEffect, useRef, useState } from 'react'

export function Stat({ value, prefix = '', suffix = '', label }: { value: number; prefix?: string; suffix?: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [n, setN] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      if (reduce) return setN(value)
      const t0 = performance.now()
      const step = (now: number) => {
        const p = Math.min((now - t0) / 1600, 1)
        setN(Math.round(value * (1 - Math.pow(1 - p, 4))))
        if (p < 1) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
    io.observe(el)
    return () => io.disconnect()
  }, [value])

  return (
    <div ref={ref} className="flex flex-col items-center gap-1 text-center">
      <span className="gold-text font-display text-3xl font-bold tabular-nums sm:text-4xl">
        {prefix}
        {n.toLocaleString('id-ID')}
        {suffix}
      </span>
      <span className="text-xs tracking-wide text-muted-foreground uppercase">{label}</span>
    </div>
  )
}
