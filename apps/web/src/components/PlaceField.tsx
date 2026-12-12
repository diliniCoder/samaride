import { MapPinIcon } from "./icons";
import { PRESET_PLACES } from "../lib/format";
import type { Place } from "../lib/api";

interface Props {
  id: string;
  label: string;
  value: Place | null;
  onChange: (place: Place) => void;
  onPickOnMap: () => void;
  picking: boolean;
}

/** Choose a place from a short list or by clicking the map. */
export default function PlaceField({ id, label, value, onChange, onPickOnMap, picking }: Props) {
  const preset = PRESET_PLACES.find((p) => p.lat === value?.lat && p.lng === value?.lng);
  return (
    <div className="flex items-center gap-2">
      <select
        id={id}
        aria-label={label}
        value={preset ? preset.label : value ? "__map" : ""}
        onChange={(e) => {
          const p = PRESET_PLACES.find((x) => x.label === e.target.value);
          if (p) onChange({ ...p });
        }}
        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
      >
        <option value="" disabled>
          Choose a place…
        </option>
        {value && !preset && <option value="__map">{value.label ?? `Map point (${value.lat.toFixed(4)}, ${value.lng.toFixed(4)})`}</option>}
        {PRESET_PLACES.map((p) => (
          <option key={p.label} value={p.label}>
            {p.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={onPickOnMap}
        aria-pressed={picking}
        aria-label={`Pick ${label} on the map`}
        title="Pick on the map"
        className={`rounded-lg border p-2 ${picking ? "border-teal-600 bg-teal-50 text-teal-700" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}
      >
        <MapPinIcon />
      </button>
    </div>
  );
}
