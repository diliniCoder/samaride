// Simple line drawings of each vehicle (no icon library needed).
const base = { width: 40, height: 28, viewBox: "0 0 40 28", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export default function VehicleIcon({ id, className }: { id: string; className?: string }) {
  if (id === "bike")
    return (
      <svg {...base} className={className} aria-hidden>
        <circle cx="9" cy="20" r="5" />
        <circle cx="31" cy="20" r="5" />
        <path d="M9 20l7-9h8l7 9M16 11l-2-4h-3M24 11l2-4h4M19 11l3 9" />
      </svg>
    );
  if (id === "tuk")
    return (
      <svg {...base} className={className} aria-hidden>
        <path d="M6 20V10c0-3 3-6 8-6h10l8 10v6" />
        <path d="M6 20h4M18 20h8M34 20h1" />
        <path d="M14 4v10h18" />
        <circle cx="14" cy="21" r="3" />
        <circle cx="30" cy="21" r="3" />
      </svg>
    );
  return (
    <svg {...base} className={className} aria-hidden>
      <path d={id === "mini" ? "M4 19v-5l4-6h16l6 6h4v5" : "M3 19v-5l5-6h18l6 6h5v5"} />
      <path d="M3 19h4M15 19h10M33 19h4" />
      <circle cx="11" cy="20" r="3" />
      <circle cx="29" cy="20" r="3" />
      <path d={id === "mini" ? "M10 14h18" : "M9 14h22"} />
    </svg>
  );
}
