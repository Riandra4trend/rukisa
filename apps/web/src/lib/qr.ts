import { encode } from "uqr";

/** QR modules as one SVG path (1 unit per module, 4-module quiet zone included). */
export function qrGeometry(value: string): { size: number; path: string } {
  const { data, size } = encode(value, { ecc: "M", border: 4 });
  let path = "";
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return { size, path };
}

/** Standalone SVG file for printing (forest on white keeps scanners happy). */
export function qrSvgDocument(value: string, pixelsPerModule = 12): string {
  const { size, path } = qrGeometry(value);
  const px = size * pixelsPerModule;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${px}" height="${px}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#ffffff"/><path d="${path}" fill="#232a24"/></svg>
`;
}
