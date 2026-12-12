import { useEffect, useState } from "react";
import type { VehicleType } from "@samaride/fare-engine";
import { api } from "./api";

/** Vehicle types from the API (loaded once per page). */
export function useVehicles() {
  const [vehicles, setVehicles] = useState<VehicleType[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api
      .vehicles()
      .then((v) => live && setVehicles(v))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, []);
  const byId = (id: string) => vehicles.find((v) => v.id === id);
  return { vehicles, byId, error };
}
