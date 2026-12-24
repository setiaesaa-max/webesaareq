export function AuroraBackground() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />
      <div className="absolute -top-40 -left-32 size-[34rem] animate-float rounded-full bg-primary/30 blur-[120px]" />
      <div className="absolute top-1/3 -right-40 size-[30rem] animate-float-slow rounded-full bg-accent/20 blur-[120px]" />
      <div className="absolute -bottom-48 left-1/3 size-[28rem] animate-float rounded-full bg-fuchsia-500/15 blur-[120px] [animation-delay:-6s]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom,transparent_40%,var(--background)_95%)]" />
    </div>
  )
}
