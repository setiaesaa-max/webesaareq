'use client'

import { useActionState, useEffect, useRef, type ComponentProps, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { Button } from '@/components/ui/button'
import type { ActionState } from '@/lib/actions'
import { cn } from '@/lib/utils'

type Props = {
  action: (state: ActionState, f: FormData) => Promise<ActionState>
  children: ReactNode
  className?: string
  noValidate?: boolean
  confirmMessage?: string
  confirmField?: string
  confirmTemplate?: string
  confirmTemplates?: Record<string, string>
  scrollToResult?: boolean
  clearOnSuccess?: boolean
}

export function ActionForm({ action, children, className, noValidate, confirmMessage, confirmField, confirmTemplate, confirmTemplates, scrollToResult, clearOnSuccess }: Props) {
  const [state, formAction] = useActionState(action, null)
  const resultRef = useRef<HTMLDivElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (state?.submitted?.length || state?.rejected?.length) window.dispatchEvent(new CustomEvent('generated-gmail-checked', { detail: { submitted: state.submitted, rejected: state.rejected } }))
  }, [state])
  useEffect(() => {
    if (clearOnSuccess && state?.ok) formRef.current?.reset()
  }, [clearOnSuccess, state])
  useEffect(() => {
    if (!scrollToResult || !state) return
    const frame = requestAnimationFrame(() => {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
    return () => cancelAnimationFrame(frame)
  }, [state, scrollToResult])
  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate={noValidate}
      className={className}
      onSubmit={(event) => {
        const submitter = (event.nativeEvent as SubmitEvent).submitter
        const submitterValue = submitter instanceof HTMLButtonElement ? submitter.value : ''
        const template = confirmTemplates?.[submitterValue] ?? confirmTemplate
        if (confirmMessage || (confirmField && template)) {
          const value = new FormData(event.currentTarget).get(confirmField ?? '')?.toString() ?? ''
          const count = new Set(value.split(/\r?\n/).map((line) => line.trim().toLowerCase()).filter(Boolean)).size
          const message = confirmMessage ?? template?.replace('{count}', String(count))
          if (message && !window.confirm(message)) event.preventDefault()
        }
      }}
    >
      {children}
      <div ref={resultRef} className="flex w-full scroll-mt-24 flex-col gap-5 empty:hidden">
      {state?.msg && (
        <p
          role="status"
          className={cn(
            'w-full animate-in rounded-xl border px-4 py-3 text-sm font-medium duration-500 fade-in slide-in-from-bottom-2',
            state.ok ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' : 'border-rose-400/30 bg-rose-400/10 text-rose-300',
          )}
        >
          {state.msg}
        </p>
      )}
      {!!state?.rejected?.length && (
        <div role="status" className="w-full rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-300">
          <p className="mb-2 font-medium">Gmail ditolak checker ({state.rejected.length})</p>
          <ul className="max-h-56 space-y-1 overflow-y-auto font-mono text-xs">
            {state.rejected.map((item) => (
              <li key={item.gmail} className="flex items-center justify-between gap-3">
                <span className="truncate">{item.gmail}</span>
                <span className="shrink-0 rounded-full border border-rose-400/30 px-2 py-0.5 uppercase">{item.status === 'failed' ? 'gagal dicek' : item.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      </div>
    </form>
  )
}

export function SubmitButton({ pendingText, children, ...props }: ComponentProps<typeof Button> & { pendingText?: string }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" disabled={pending} {...props}>
      {pending && pendingText ? pendingText : children}
    </Button>
  )
}
