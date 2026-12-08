/**
 * First child of a ScrollContent under a pinned header: content fades and blurs out as it scrolls up
 * instead of being cut at a hard edge. Sticky, so at rest it is plain spacing and never dims the first row.
 */
export function ScrollEdgeFade() {
  return <div className="pointer-events-none sticky top-0 z-10 h-6 bg-linear-to-b from-canvas to-canvas/0 backdrop-blur-xs [mask-image:linear-gradient(to_bottom,black,transparent)]" />;
}
