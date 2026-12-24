'use client'

import { useEffect, useRef } from 'react'

export function Particles() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let w = 0
    let h = 0
    let raf = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const resize = () => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    const count = window.innerWidth < 640 ? 28 : 56
    const dots = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.6 + 0.4,
      s: Math.random() * 0.25 + 0.05,
      a: Math.random() * Math.PI * 2,
      gold: Math.random() > 0.45,
    }))

    const tick = () => {
      ctx.clearRect(0, 0, w, h)
      for (const d of dots) {
        d.y -= d.s
        d.a += 0.01
        d.x += Math.sin(d.a) * 0.25
        if (d.y < -4) {
          d.y = h + 4
          d.x = Math.random() * w
        }
        const tw = 0.35 + Math.sin(d.a * 3) * 0.25
        ctx.beginPath()
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2)
        ctx.fillStyle = d.gold ? `rgba(164,120,255,${tw})` : `rgba(79,216,224,${tw})`
        ctx.shadowBlur = 10
        ctx.shadowColor = d.gold ? 'rgba(164,120,255,.8)' : 'rgba(79,216,224,.8)'
        ctx.fill()
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
}
