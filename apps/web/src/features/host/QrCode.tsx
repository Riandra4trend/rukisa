import { qrGeometry } from "@/lib/qr";

/** Server-rendered QR (no client JS). Dark modules use currentColor; keep it high-contrast. */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const { size, path } = qrGeometry(value);
  return (
    <svg className={className} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="currentColor" />
    </svg>
  );
}
