import BookingPage from "./pages/BookingPage";
import HistoryPage from "./pages/HistoryPage";
import ReceiptPage from "./pages/ReceiptPage";
import RidePage from "./pages/RidePage";
import TripPage, { DriverPage } from "./pages/TripPage";
import { navigate, useRoute, type Route } from "./lib/router";

const NAV: { href: string; label: string; route: Route["name"][] }[] = [
  { href: "/", label: "Ride", route: ["ride", "trip", "driver"] },
  { href: "/rides", label: "Your rides", route: ["rides"] },
  { href: "/split", label: "Split a fare", route: ["split", "receipt"] },
];

export default function App() {
  const route = useRoute();

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[1000] focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:shadow">
        Skip to content
      </a>
      <header className="sticky top-0 z-[600] border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <a
            href="/"
            onClick={(e) => (e.preventDefault(), navigate("/"))}
            className="flex items-center gap-2 font-bold text-teal-800"
          >
            <img src="/favicon.svg" alt="" className="size-8" />
            <span className="text-xl">SamaRide</span>
          </a>
          <nav aria-label="Main" className="ml-auto flex gap-1">
            {NAV.map((n) => {
              const current = n.route.includes(route.name);
              return (
                <a
                  key={n.href}
                  href={n.href}
                  aria-current={current ? "page" : undefined}
                  onClick={(e) => (e.preventDefault(), navigate(n.href))}
                  className={`rounded-lg px-2 py-1.5 text-sm font-medium sm:px-3 ${current ? "bg-teal-50 text-teal-800" : "text-slate-600 hover:bg-slate-100"}`}
                >
                  {n.label}
                </a>
              );
            })}
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-4 sm:py-6">
        {route.name === "ride" && <RidePage />}
        {route.name === "trip" && <TripPage key={route.tripId} tripId={route.tripId} />}
        {route.name === "driver" && <DriverPage key={route.tripId} tripId={route.tripId} />}
        {route.name === "rides" && <HistoryPage />}
        {route.name === "split" && <BookingPage />}
        {route.name === "receipt" && <ReceiptPage rideId={route.rideId} riderId={route.riderId} />}
        {route.name === "notFound" && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h1 className="text-xl font-bold">Page not found</h1>
            <p className="mt-1 text-slate-600">
              That link doesn't go anywhere. <a className="text-teal-800 underline" href="/">Book a ride</a> instead.
            </p>
          </div>
        )}
      </main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-slate-500">
        Student project. Drivers and other riders are simulated. SamaRide takes no payments: riders settle with the driver. Map data © OpenStreetMap contributors.
      </footer>
    </div>
  );
}
