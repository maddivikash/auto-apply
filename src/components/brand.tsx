/** A compact LA monogram, based on the selected brand direction. */
export function BrandMark({ className = "", size = 28 }: { className?: string; size?: number }) {
  return (
    <svg className={`shrink-0 ${className}`} width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <path d="M9 5.5 3.7 22.1c-.7 2.3.9 4.4 3.4 4.4h12" stroke="var(--accent)" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12.1 19.7 19 7.2c1.1-2 3.4-2.1 4.5.1l5.3 13.3" stroke="var(--accent)" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19.2 20.5h3.1l3.3 6H22c-.8 0-1.4-.4-1.8-1.1L18 21.6z" fill="#E9A23C" />
    </svg>
  );
}
export function Brand({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <span className={`inline-flex items-center font-semibold tracking-[-0.03em] text-fg ${size === "lg" ? "gap-3 text-[21px]" : "gap-2.5 text-[17px]"}`}>
      <BrandMark size={size === "lg" ? 30 : 26} />
      <span className="whitespace-nowrap leading-none">Lazy Apply</span>
    </span>
  );
}
