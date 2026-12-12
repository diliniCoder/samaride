import { MapPinIcon } from "./icons";
import { PRESET_PLACES } from "../lib/format";
import { inputClass } from "./ui";
import type { Place } from "../lib/api";

interface Props {
  id: string;
  label: string;
  value: Place | null;
  onChange: (place: Place) => void;
  onPickOnMap: () => void;
  picking: boolean;
  /** True when a visible <label for={id}> names the field; otherwise `label` names it for screen readers. */
  hasVisibleLabel?: boolean;
}

/** Choose a place from a short list or by clicking the map. */
export default function PlaceField({ id, label, value, onChange, onPickOnMap, picking, hasVisibleLabel = false }: Props) {
  const preset = PRESET_PLACES.find((p) => p.lat === value?.lat && p.lng === value?.lng);
  return (
    <div className="flex items-center gap-2">
      <select
        id={id}
        aria-label={hasVisibleLabel ? undefined : label}
        value={preset ? preset.label : value ? "__map" : ""}
        onChange={(e) => {
          const p = PRESET_PLACES.find((x) => x.label === e.target.value);
          if (p) onChange({ ...p });
        }}
        className={`${inputClass} min-w-0 flex-1`}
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
        className={`grid size-11 shrink-0 place-items-center rounded-xl border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${picking ? "border-teal-600 bg-teal-50 text-teal-700" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}
      >
        <MapPinIcon />
      </button>
    </div>
  );
}
