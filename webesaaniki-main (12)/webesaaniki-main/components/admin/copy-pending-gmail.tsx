'use client'

import { useState } from 'react'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function CopyPendingGmail({ gmails }: { gmails: string[] }) {
  const [label, setLabel] = useState('Salin Semua Gmail Menunggu')

  async function copy() {
    try {
      await navigator.clipboard.writeText(gmails.join('\n'))
      setLabel(`${gmails.length} Gmail tersalin`)
    } catch {
      setLabel('Gagal menyalin')
    }
    setTimeout(() => setLabel('Salin Semua Gmail Menunggu'), 2000)
  }

  return (
    <Button onClick={copy} disabled={!gmails.length} size="lg" className="sm:self-start">
      <Copy data-icon="inline-start" /> {label} ({gmails.length})
    </Button>
  )
}
