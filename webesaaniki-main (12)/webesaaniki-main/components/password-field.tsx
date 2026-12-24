'use client'

import { Eye, EyeOff, Lock } from 'lucide-react'
import { useId, useState } from 'react'
import { inputCls } from '@/lib/format'

type PasswordFieldProps = {
  name: string
  autoComplete: string
  placeholder: string
  minLength?: number
}

export function PasswordField({ name, autoComplete, placeholder, minLength }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false)
  const id = useId()

  return (
    <span className="group relative block">
      <label htmlFor={id} className="sr-only">
        Password
      </label>
      <Lock
        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-primary"
        aria-hidden="true"
      />
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        required
        minLength={minLength}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className={`${inputCls} pr-11 pl-10`}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        className="absolute top-1/2 right-2.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label={visible ? 'Sembunyikan password' : 'Lihat password'}
        aria-pressed={visible}
      >
        {visible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
      </button>
    </span>
  )
}
