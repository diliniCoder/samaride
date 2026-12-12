const rupees = new Intl.NumberFormat("en-LK", { maximumFractionDigits: 2 });

/** "Rs 1,250" (Sri Lankan rupees, grouped). */
export const lkr = (amount: number) => `Rs ${rupees.format(amount)}`;

export const km = (value: number) => `${value.toFixed(1)} km`;

/** "12 Dec 2026, 8:47 pm": the same date style on every screen. */
export const when = (iso: string) => new Date(iso).toLocaleString("en-LK", { dateStyle: "medium", timeStyle: "short" });

/** Colours for up to four riders; each has enough contrast on white for text. */
export const RIDER_COLOURS = ["#2563eb", "#c2410c", "#7c3aed", "#0f766e"] as const;
export const riderColour = (index: number) => RIDER_COLOURS[index % RIDER_COLOURS.length]!;

/** Well-known places in Colombo for quick entry (approximate coordinates). */
export const PRESET_PLACES = [
  { label: "University of Colombo", lat: 6.9022, lng: 79.8607 },
  { label: "Colombo Fort Railway Station", lat: 6.9344, lng: 79.85 },
  { label: "Kollupitiya", lat: 6.9106, lng: 79.8505 },
  { label: "Borella", lat: 6.9147, lng: 79.8778 },
  { label: "Rajagiriya", lat: 6.9097, lng: 79.8946 },
  { label: "Battaramulla", lat: 6.899, lng: 79.918 },
  { label: "Wellawatte", lat: 6.8747, lng: 79.8605 },
  { label: "Dehiwala", lat: 6.8511, lng: 79.8659 },
  { label: "Nugegoda", lat: 6.8649, lng: 79.8997 },
  { label: "Maharagama", lat: 6.8481, lng: 79.9265 },
] as const;
