/** A forward arrow and open path represent moving an application ahead. */
export function BrandMark({ className = "", size = 28 }: { className?: string; size?: number }) {
  return (
    <svg className={`shrink-0 ${className}`} width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <rect width="32" height="32" rx="10" fill="#087F78" />
      <path d="M9.5 21.5V12a2.5 2.5 0 0 1 2.5-2.5h5" stroke="#B9ECE2" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M12 20.5 22 10.5M16 10.5h6v6" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="21.5" cy="22" r="2" fill="#F4C27C" />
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
