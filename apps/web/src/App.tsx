import BookingPage from "./pages/BookingPage";
import HistoryPage from "./pages/HistoryPage";
import ReceiptPage from "./pages/ReceiptPage";
import RidePage from "./pages/RidePage";
import TripPage, { DriverPage } from "./pages/TripPage";
import { ListIcon, RideIcon, SplitIcon } from "./components/icons";
import { navigate, useRoute, type Route } from "./lib/router";

const NAV: { href: string; label: string; route: Route["name"][]; icon: () => React.ReactNode }[] = [
  { href: "/", label: "Ride", route: ["ride", "trip", "driver"], icon: RideIcon },
  { href: "/rides", label: "Your rides", route: ["rides"], icon: ListIcon },
  { href: "/split", label: "Split a fare", route: ["split", "receipt"], icon: SplitIcon },
];

export default function App() {
  const route = useRoute();

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 antialiased">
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
          <nav aria-label="Main" className="ml-auto hidden gap-1 sm:flex">
            {NAV.map((n) => {
              const current = n.route.includes(route.name);
              return (
                <a
                  key={n.href}
                  href={n.href}
                  aria-current={current ? "page" : undefined}
                  onClick={(e) => (e.preventDefault(), navigate(n.href))}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium ${current ? "bg-teal-50 text-teal-800" : "text-slate-600 hover:bg-slate-100"}`}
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
      <footer className="mx-auto max-w-6xl px-4 pb-24 text-xs text-slate-600 sm:pb-8">
        Student project. Drivers and other riders are simulated. Map data © OpenStreetMap contributors.
      </footer>

      {/* On phones the main links sit at the bottom, within reach of a thumb, as in ride apps. */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-[600] border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden">
        <div className="grid grid-cols-3">
          {NAV.map((n) => {
            const current = n.route.includes(route.name);
            const Icon = n.icon;
            return (
              <a
                key={n.href}
                href={n.href}
                aria-current={current ? "page" : undefined}
                onClick={(e) => (e.preventDefault(), navigate(n.href))}
                className={`flex flex-col items-center gap-0.5 py-2 text-xs font-medium ${current ? "text-teal-800" : "text-slate-600"}`}
              >
                <Icon />
                {n.label}
              </a>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
