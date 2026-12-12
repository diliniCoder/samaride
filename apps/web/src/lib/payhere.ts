/** Where the rider came back from PayHere's checkout page, read from ?payhere= in the address. */
export type PayHereResult = "return" | "cancel" | null;

export function payHereResult(search: string): PayHereResult {
  const value = new URLSearchParams(search).get("payhere");
  return value === "return" || value === "cancel" ? value : null;
}

/** PayHere's Checkout API takes a normal form POST, so build the form and send the browser there. */
export function submitCheckout(action: string, fields: Record<string, string>, doc: Document = document) {
  const form = doc.createElement("form");
  form.method = "POST";
  form.action = action;
  form.hidden = true;
  for (const [name, value] of Object.entries(fields)) {
    const input = doc.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  doc.body.appendChild(form);
  form.submit();
}

/** Ask again until PayHere's notification has been recorded, or give up after `tries`. */
export async function waitForPayment<T>(load: () => Promise<T>, isPaid: (t: T) => boolean, tries = 15, everyMs = 2000): Promise<T | null> {
  for (let i = 0; i < tries; i++) {
    const latest = await load().catch(() => null);
    if (latest && isPaid(latest)) return latest;
    if (i < tries - 1) await new Promise((r) => setTimeout(r, everyMs));
  }
  return null;
}
