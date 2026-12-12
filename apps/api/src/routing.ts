import { estimateMatrix, type DistanceMatrix, type LatLng } from "@samaride/fare-engine";

export type RoutingSource = "osrm" | "estimate";

export interface MatrixResult {
  distances: DistanceMatrix;
  source: RoutingSource;
}

export interface Router {
  /** Road distances (km) between every pair of points. */
  matrix(points: LatLng[]): Promise<MatrixResult>;
  /** Road geometry for a route visiting the points in order, as [lat, lng] pairs. */
  path(points: LatLng[]): Promise<[number, number][]>;
}

const straightPath = (points: LatLng[]): [number, number][] => points.map((p) => [p.lat, p.lng]);

/** Straight-line estimate; used in tests, offline development and as a fallback. */
export const estimateRouter: Router = {
  async matrix(points) {
    return { distances: estimateMatrix(points), source: "estimate" };
  },
  async path(points) {
    return straightPath(points);
  },
};

type FetchLike = (url: string, init?: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/**
 * Road distances from an OSRM server (Open Source Routing Machine, on OpenStreetMap data).
 * Falls back to the straight-line estimate if the server is slow or unavailable, so a quote
 * always works; the response says which source was used.
 */
export function osrmRouter(baseUrl: string, timeoutMs: number, fetchImpl: FetchLike = fetch as unknown as FetchLike): Router {
  const coords = (points: LatLng[]) => points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
  const get = async (url: string): Promise<unknown> => {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), headers: { "User-Agent": "SamaRide/1.0 (student project)" } });
    if (!res.ok) throw new Error(`OSRM responded ${res.status}`);
    return res.json();
  };

  return {
    async matrix(points) {
      try {
        const data = (await get(`${baseUrl}/table/v1/driving/${coords(points)}?annotations=distance`)) as {
          code?: string;
          distances?: (number | null)[][];
        };
        if (data.code !== "Ok" || !data.distances) throw new Error(`OSRM code ${data.code}`);
        if (data.distances.some((row) => row.some((v) => v === null))) throw new Error("OSRM could not route some points");
        return { distances: data.distances.map((row) => row.map((m) => (m as number) / 1000)), source: "osrm" };
      } catch (error) {
        console.warn("Road distances unavailable, using estimate:", (error as Error).message);
        return estimateRouter.matrix(points);
      }
    },
    async path(points) {
      try {
        const data = (await get(`${baseUrl}/route/v1/driving/${coords(points)}?overview=full&geometries=geojson`)) as {
          code?: string;
          routes?: { geometry: { coordinates: [number, number][] } }[];
        };
        const line = data.routes?.[0]?.geometry.coordinates;
        if (data.code !== "Ok" || !line) throw new Error(`OSRM code ${data.code}`);
        return line.map(([lng, lat]) => [lat, lng]);
      } catch {
        return straightPath(points);
      }
    },
  };
}
