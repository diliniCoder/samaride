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
    vehicle: { type: "string", enum: ["tuk", "mini", "car"], description: "A bike cannot be shared" },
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

const tripQuoteRequest = {
  type: "object",
  required: ["pickup", "dropoff"],
  properties: { pickup: point, dropoff: point },
} as const;

const tripRequest = {
  type: "object",
  required: ["vehicle", "mode", "pickup", "dropoff", "riderName"],
  properties: {
    vehicle: { type: "string", enum: ["bike", "tuk", "mini", "car"] },
    mode: { type: "string", enum: ["solo", "share"], description: "A bike can only go solo" },
    pickup: point,
    dropoff: point,
    riderName: { type: "string", maxLength: 40, example: "Dilini" },
    paymentMethod: { type: "string", enum: ["cash", "online"], default: "cash", description: "Chosen before the ride; online uses the PayHere sandbox when it is set up, otherwise it is simulated" },
    seed: { type: "integer", minimum: 0, maximum: 4294967295, description: "Replays the same simulated co-riders" },
  },
} as const;

const paymentRequest = {
  type: "object",
  required: ["passengerId", "method"],
  properties: { passengerId: { type: "string", format: "uuid" } },
} as const;

const tripId = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } } as const;

const error = { type: "object", properties: { message: { type: "string" }, issues: { type: "array", items: { type: "object" } } } } as const;

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "SamaRide API",
    version: "1.0.0",
    description:
      "Fair fares for shared rides. Ride flow (/api/trips): book solo or shared; in a shared ride each stretch of road is split equally among the people on board, every sharer pays less than riding alone and the driver earns at least the normal meter fare plus a fee for each extra pickup. Group split (/api/quotes, /api/rides): each rider pays their Shapley value. Co-riders and payments are simulated. Tuk rates follow the Western Province 2026 rates; other rates are examples.",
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
    "/api/trips/quote": {
      post: {
        summary: "Solo fare for every vehicle, and the most a shared seat can cost",
        requestBody: { required: true, content: { "application/json": { schema: tripQuoteRequest } } },
        responses: { "200": { description: "One option per vehicle" }, "400": { description: "Invalid input", content: { "application/json": { schema: error } } } },
      },
    },
    "/api/trips": {
      post: {
        summary: "Book a solo or shared ride (co-riders are simulated)",
        requestBody: { required: true, content: { "application/json": { schema: tripRequest } } },
        responses: { "201": { description: "The trip with stops, legs, fares at every stop and the settlement" }, "400": { description: "Invalid input", content: { "application/json": { schema: error } } } },
      },
    },
    "/api/trips/{id}": {
      get: {
        summary: "A booked trip (used by the trip and receipt pages)",
        parameters: [tripId],
        responses: { "200": { description: "The trip" }, "404": { description: "Not found", content: { "application/json": { schema: error } } } },
      },
    },
    "/api/trips/{id}/payments": {
      post: {
        summary: "Cash payment at drop-off, or simulated Online when PayHere is not set up (no money moves); once per passenger",
        parameters: [tripId],
        requestBody: { required: true, content: { "application/json": { schema: paymentRequest } } },
        responses: {
          "201": { description: "Payment recorded" },
          "404": { description: "Trip or passenger not found", content: { "application/json": { schema: error } } },
          "409": { description: "Already paid, or an Online trip that PayHere confirms", content: { "application/json": { schema: error } } },
        },
      },
    },
    "/api/trips/{id}/payhere/checkout": {
      post: {
        summary: "Signed form fields for PayHere's sandbox checkout page, or { mode: 'simulated' } without PayHere keys",
        parameters: [tripId],
        responses: {
          "200": { description: "Checkout fields (the hash is made on the server; the secret is never sent)" },
          "404": { description: "Trip not found", content: { "application/json": { schema: error } } },
          "409": { description: "A cash trip, or already paid", content: { "application/json": { schema: error } } },
        },
      },
    },
    "/api/payhere/notify": {
      post: {
        summary: "PayHere's server-to-server payment result (form-encoded). Recorded only if md5sig, status 2, amount and LKR match",
        requestBody: { required: true, content: { "application/x-www-form-urlencoded": { schema: { type: "object" } } } },
        responses: {
          "200": { description: "Handled; recorded is false for a repeat or a non-success status" },
          "400": { description: "Bad signature, amount or currency", content: { "application/json": { schema: error } } },
          "404": { description: "PayHere not set up, or trip not found", content: { "application/json": { schema: error } } },
        },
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
