import BookingPage from "./pages/BookingPage";
import ReceiptPage from "./pages/ReceiptPage";

/** Two screens only, so a router library is not needed: /ride/:id shows a receipt. */
export default function App() {
  const match = window.location.pathname.match(/^\/ride\/([0-9a-f-]{36})\/?$/i);
  const riderId = new URLSearchParams(window.location.search).get("rider");

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <a href="/" className="flex items-center gap-2 font-bold text-teal-800">
            <img src="/favicon.svg" alt="" className="size-8" />
            <span className="text-xl">SamaRide</span>
          </a>
          <span className="hidden text-sm text-slate-500 sm:inline">Share the ride. Split it fairly.</span>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        {match ? <ReceiptPage rideId={match[1]!} riderId={riderId} /> : <BookingPage />}
      </main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-slate-500">
        Student project. Fare rates are examples. Map data © OpenStreetMap contributors.
      </footer>
    </div>
  );
}
