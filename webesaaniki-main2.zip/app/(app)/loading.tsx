function Shimmer({ className }: { className: string }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-white/5 bg-white/[0.03] ${className}`}>
      <div className="absolute inset-y-0 w-1/2 animate-shimmer bg-gradient-to-r from-transparent via-white/[0.07] to-transparent" />
    </div>
  )
}

export default function Loading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Memuat">
      <Shimmer className="h-10 w-56" />
      <Shimmer className="h-44" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Shimmer key={i} className="h-28" />
        ))}
      </div>
      <Shimmer className="h-64" />
    </div>
  )
}
