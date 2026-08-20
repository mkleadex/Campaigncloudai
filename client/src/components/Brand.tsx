/**
 * Quiet Infrastructure brand primitive: clear, compact, and always visibly anchored.
 */
import { Link } from "wouter";

type BrandProps = { dark?: boolean; compact?: boolean };

export default function Brand({ dark = false, compact = false }: BrandProps) {
  return (
    <Link href="/" className="group inline-flex items-center gap-2.5" aria-label="CampaignCloud AI home">
      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#0A263C] shadow-[0_8px_20px_rgba(1,26,43,0.22)] transition-transform duration-200 group-hover:-translate-y-0.5">
        <img
          src="/manus-storage/campaigncloud-logo-symbol_cd4ae172.png"
          alt=""
          className="h-8 w-8 object-contain"
        />
      </span>
      {!compact && (
        <span className="flex items-baseline gap-1">
          <span className={`font-display text-[17px] font-extrabold tracking-[-0.075em] ${dark ? "text-white" : "text-[#0A263C]"}`}>Campaign</span>
          <span className="font-mono text-[11px] font-bold tracking-[-0.08em] text-[#19B891]">CLOUD</span>
          <span className={`font-mono text-[9px] font-bold tracking-[-0.04em] ${dark ? "text-[#B5CDD5]" : "text-[#6D838D]"}`}>AI</span>
        </span>
      )}
    </Link>
  );
}
