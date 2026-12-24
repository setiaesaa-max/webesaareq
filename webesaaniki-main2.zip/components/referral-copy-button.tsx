'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function ReferralCopyButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)

  async function copyLink() {
    const link = `${window.location.origin}/daftar?ref=${encodeURIComponent(code)}`
    await navigator.clipboard.writeText(link)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <Button type="button" size="sm" variant="outline" onClick={copyLink} aria-label="Salin link referral">
      {copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
      {copied ? 'Tersalin' : 'Salin link referral'}
    </Button>
  )
}
