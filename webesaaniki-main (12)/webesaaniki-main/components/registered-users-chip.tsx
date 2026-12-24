import { Users } from 'lucide-react'
import { CountUp } from '@/components/count-up'

export function RegisteredUsersChip({ count, className = '' }: { count: number; className?: string }) {
  return (
    <div
      title="User terdaftar"
      className={`flex h-7 items-center gap-1.5 rounded-full border border-transparent pr-3 pl-[3px] text-xs whitespace-nowrap [background:linear-gradient(var(--background),var(--background))_padding-box,linear-gradient(90deg,var(--primary),var(--accent))_border-box] ${className}`}
    >
      <span aria-hidden="true" className="flex size-[22px] items-center justify-center rounded-full bg-gradient-to-br from-primary to-accent text-white">
        <Users className="size-3" />
      </span>
      <b className="text-sm font-bold">
        <CountUp value={count} />
      </b>
      <span className="text-muted-foreground">terdaftar</span>
    </div>
  )
}
