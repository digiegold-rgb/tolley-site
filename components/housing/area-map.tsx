import boundaries from "./area-map-boundaries.json";

export type HousingMapArea = {
  name: string;
  state: string;
  latitude: number;
  longitude: number;
  zoom?: number;
};

const width = 640;
const height = 370;
const centerX = width / 2;
const centerY = height / 2;
const radiusKm = 20;
const projectedRadius = radiusKm / 111.2 * 1000;
const gazetteer = "https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.2026.html";

export function AreaMap({ area }: { area: HousingMapArea }) {
  const label = `${area.name}, ${area.state}`;
  // East/west is adjusted for latitude near Kansas City to keep the display in proportion.
  // The generated county paths use the same projection.
  const x = (area.longitude + 95.7) * 780;
  const y = (39.9 - area.latitude) * 1000;
  const regionAvailable = Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 1450 && y >= 0 && y <= 1700;
  const zoom = typeof area.zoom === "number" && Number.isFinite(area.zoom) ? area.zoom : 10;
  const mapZoom = Math.max(9, Math.min(zoom, 11));
  const scale = Math.min(.72 * 2 ** (mapZoom - 10), (centerY - 53) / projectedRadius);
  const halo = projectedRadius * scale;
  const labelY = centerY + halo + 29;
  const maps = regionAvailable
    ? `https://www.google.com/maps/@?${new URLSearchParams({ api: "1", map_action: "map", center: `${area.latitude},${area.longitude}`, zoom: String(Math.round(mapZoom)) })}`
    : `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: label })}`;

  return (
    <figure className="min-w-0 overflow-hidden rounded-2xl border border-(--tolley-line) bg-(--tolley-surface)">
      <div className="px-4 pt-4 sm:px-5">
        <p className="text-base font-semibold">{label}</p>
        <p className="housing-muted mt-1 text-sm">{regionAvailable ? `Approximate city area · ${radiusKm} km radius` : "Regional map unavailable for this city"}</p>
      </div>
      {regionAvailable && (
        <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} className="mt-3 block h-auto w-full border-y border-(--tolley-line) bg-(--tolley-bg)">
          <g transform={`translate(${centerX} ${centerY}) scale(${scale}) translate(${-x} ${-y})`}>
            {boundaries.counties.map(county => (
              <path
                key={`${county.name}-${county.state}`}
                d={county.path}
                fill={county.marc ? "var(--tolley-raised)" : "var(--tolley-bg)"}
                fillRule="evenodd"
                stroke="var(--tolley-line)"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path d={boundaries.stateBoundary} fill="none" stroke="var(--tolley-muted)" strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
          </g>
          {boundaries.counties.map(county => {
            const labelX = centerX + (county.label[0] - x) * scale;
            const countyY = centerY + (county.label[1] - y) * scale;
            if (labelX < 55 || labelX > width - 55 || countyY < 28 || countyY > height - 20 ||
                Math.hypot(labelX - centerX, countyY - centerY) < 36 ||
                (Math.abs(labelX - centerX) < 125 && Math.abs(countyY - labelY) < 24)) return null;
            return (
              <text key={`${county.name}-${county.state}`} x={labelX} y={countyY} textAnchor="middle" fill="var(--tolley-muted)" fontSize="17" fontWeight="600">
                {county.name} Co.
              </text>
            );
          })}
          <circle cx={centerX} cy={centerY} r={halo} fill="var(--tolley-accent)" opacity=".17" />
          <circle cx={centerX} cy={centerY} r={halo} fill="none" stroke="var(--tolley-accent)" strokeWidth="3.5" />
          <circle cx={centerX} cy={centerY} r="6" fill="var(--tolley-accent)" />
          <text x={centerX} y={labelY} textAnchor="middle" fill="var(--tolley-text)" stroke="var(--tolley-bg)" strokeWidth="6" paintOrder="stroke fill" fontSize="22" fontWeight="700">
            {label}
          </text>
        </svg>
      )}
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 px-4 py-4 text-sm sm:px-5">
        {regionAvailable && (
          <p className="housing-muted max-w-[28rem]">
            Circle is centered on the city’s <a href={gazetteer} className="housing-link underline">Census reference point</a>. <a href={boundaries.sourceUrl} className="housing-link underline">County boundaries</a> shown for context.
          </p>
        )}
        <a href={maps} className="housing-secondary">Open in Google Maps</a>
      </figcaption>
    </figure>
  );
}

export default AreaMap;
