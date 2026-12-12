// OpenAPI 3.1 description of the API, served at /api/openapi.json and shown at /api/docs.
const point = {
  type: "object",
  required: ["lat", "lng"],
  properties: {
    lat: { type: "number", minimum: 5.8, maximum: 9.9, example: 6.9022 },
    lng: { type: "number", minimum: 79.5, maximum: 82.0, example: 79.8607 },
    label: { type: "string", maxLength: 120, example: "University of Colombo" },
  },
} as const;

const quoteRequest = {
  type: "object",
  required: ["vehicle", "pickup", "riders"],
  properties: {
    vehicle: { type: "string", enum: ["tuk", "mini", "car"] },
    pickup: point,
    riders: {
      type: "array",
      minItems: 2,
      maxItems: 4,
      items: { type: "object", required: ["name", "dropoff"], properties: { name: { type: "string", maxLength: 40 }, dropoff: point } },
    },
    roundTo: { type: "integer", enum: [1, 5, 10], default: 10 },
  },
} as const;

const error = { type: "object", properties: { message: { type: "string" }, issues: { type: "array", items: { type: "object" } } } } as const;

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "SamaRide API",
    version: "1.0.0",
    description:
      "Fair fare splitting for shared rides. Each rider pays their Shapley value: the average extra fare they add over every order in which the group could have formed. Fare rates are illustrative.",
  },
  paths: {
    "/api/health": { get: { summary: "Health check", responses: { "200": { description: "Service is up" } } } },
    "/api/vehicles": { get: { summary: "Vehicle types and their fare schedules", responses: { "200": { description: "List of schedules" } } } },
    "/api/quotes": {
      post: {
        summary: "Price a shared ride (not saved)",
        requestBody: { required: true, content: { "application/json": { schema: quoteRequest } } },
        responses: { "200": { description: "Quote with fair split, comparisons and route" }, "400": { description: "Invalid input", content: { "application/json": { schema: error } } } },
      },
    },
    "/api/rides": {
      post: {
        summary: "Price and save a shared ride",
        requestBody: { required: true, content: { "application/json": { schema: quoteRequest } } },
        responses: { "201": { description: "Saved ride with id" }, "400": { description: "Invalid input", content: { "application/json": { schema: error } } } },
      },
    },
    "/api/rides/{id}": {
      get: {
        summary: "A saved ride (used by receipt links)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "The ride" }, "404": { description: "Not found", content: { "application/json": { schema: error } } } },
      },
    },
  },
} as const;
