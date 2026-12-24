'use client'

import { useState } from 'react'
import { inputCls } from '@/lib/format'

export function GmailTextarea({ label }: { label: string }) {
  const [count, setCount] = useState(0)
  return (
    <label className="flex flex-col gap-2 text-sm font-medium">
      <span className="flex items-center justify-between">
        {label}
        <span
          key={count}
          className="animate-in rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums duration-300 zoom-in-75"
        >
          {count} Gmail
        </span>
      </span>
      <textarea
        name="gmail"
        rows={9}
        required
        placeholder={'contoh1@gmail.com\ncontoh2@gmail.com'}
        onChange={(e) => setCount(e.target.value.split('\n').filter((l) => l.trim()).length)}
        className={`${inputCls} resize-y font-mono leading-relaxed`}
      />
    </label>
  )
}
