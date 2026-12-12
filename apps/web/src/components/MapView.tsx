import { useEffect } from "react";
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { Place } from "../lib/api";

export interface MapMarker {
  key: string;
  place: Place;
  colour: string;
  label: string;
  kind: "pickup" | "dropoff";
  /** Keep the label on screen (default) or show it only on hover and focus. */
  permanent?: boolean;
  /** Draw the marker faded, for a stop that is already done. */
  faded?: boolean;
}

interface Props {
  markers: MapMarker[];
  path?: [number, number][];
  /** When set, clicking the map picks a location. */
  onPick?: (place: Place) => void;
  picking?: string | null;
  /** Where the vehicle is now, during a trip. */
  vehicleAt?: [number, number];
  /** Accessible name for the map, describing what it shows. */
  label?: string;
}

const COLOMBO: [number, number] = [6.9, 79.875];

function ClickToPick({ onPick }: { onPick: (p: Place) => void }) {
  useMapEvents({ click: (e) => onPick({ lat: Number(e.latlng.lat.toFixed(6)), lng: Number(e.latlng.lng.toFixed(6)) }) });
  return null;
}

function FitTo({ points }: { points: [number, number][] }) {
  const map = useMap();
  // Refit only when the set of points really changes, not on every render.
  const key = points.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join(";");
  useEffect(() => {
    if (points.length >= 2) map.fitBounds(points, { padding: [40, 40], maxZoom: 15 });
    else if (points.length === 1) map.setView(points[0]!, 14);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

/** OpenStreetMap map with pickup/drop-off markers and the shared route. */
export default function MapView({ markers, path, onPick, picking, vehicleAt, label = "Map of the route" }: Props) {
  const points = markers.map((m) => [m.place.lat, m.place.lng] as [number, number]);
  return (
    <div role="region" aria-label={label} className="relative isolate h-full min-h-[240px] overflow-hidden rounded-2xl border border-slate-200">
      {picking && (
        <div className="absolute left-1/2 top-3 z-[500] -translate-x-1/2 rounded-full bg-slate-900 px-4 py-1.5 text-sm text-white shadow">
          Click the map to set {picking}
        </div>
      )}
      <MapContainer center={COLOMBO} zoom={13} className="h-full w-full" style={{ cursor: picking ? "crosshair" : undefined }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {onPick && <ClickToPick onPick={onPick} />}
        <FitTo points={path && path.length > 1 ? path : points} />
        {path && path.length > 1 && <Polyline positions={path} pathOptions={{ color: "#0f766e", weight: 5, opacity: 0.8 }} />}
        {markers.map((m) => (
          <CircleMarker
            key={m.key}
            center={[m.place.lat, m.place.lng]}
            radius={m.kind === "pickup" ? 11 : 9}
            pathOptions={{ color: "#fff", weight: 3, fillColor: m.colour, fillOpacity: m.faded ? 0.35 : 1, opacity: m.faded ? 0.5 : 1 }}
          >
            <Tooltip direction="top" offset={[0, -8]} permanent={m.permanent ?? true}>
              {m.label}
            </Tooltip>
          </CircleMarker>
        ))}
        {vehicleAt && (
          <CircleMarker center={vehicleAt} radius={13} pathOptions={{ color: "#fbbf24", weight: 4, fillColor: "#0f172a", fillOpacity: 1 }}>
            <Tooltip direction="right" offset={[12, 0]}>Your ride</Tooltip>
          </CircleMarker>
        )}
      </MapContainer>
    </div>
  );
}
