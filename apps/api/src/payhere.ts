import { createHash, timingSafeEqual } from "node:crypto";

/**
 * PayHere Checkout API, sandbox only (test mode, no real money).
 * Docs: https://support.payhere.lk/api-&-mobile-sdk/checkout-api
 * Test cards: https://support.payhere.lk/sandbox-and-testing
 */
export const PAYHERE_SANDBOX_CHECKOUT_URL = "https://sandbox.payhere.lk/pay/checkout";
export const PAYHERE_SUCCESS = "2";

export interface PayHereConfig {
  merchantId: string;
  merchantSecret: string;
  /** Public address of this API, used for notify_url. PayHere cannot reach localhost. */
  publicApiUrl: string;
  /** Public address of the web app, used for return_url and cancel_url. */
  publicWebUrl: string;
}

const md5Upper = (text: string) => createHash("md5").update(text, "utf8").digest("hex").toUpperCase();

/** Two decimals, dot separator, no thousands separator: 1000 becomes "1000.00" (as the docs require). */
export function formatAmount(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Amount must be a positive number");
  return amount.toFixed(2);
}

/** hash = UPPER(MD5(merchant_id + order_id + amount + currency + UPPER(MD5(merchant_secret)))) */
export function checkoutHash(merchantId: string, orderId: string, amount: string, currency: string, merchantSecret: string): string {
  return md5Upper(merchantId + orderId + amount + currency + md5Upper(merchantSecret));
}

/** md5sig = UPPER(MD5(merchant_id + order_id + payhere_amount + payhere_currency + status_code + UPPER(MD5(merchant_secret)))) */
export function notifySignature(
  n: Pick<PayHereNotification, "merchant_id" | "order_id" | "payhere_amount" | "payhere_currency" | "status_code">,
  merchantSecret: string,
): string {
  return md5Upper(n.merchant_id + n.order_id + n.payhere_amount + n.payhere_currency + n.status_code + md5Upper(merchantSecret));
}

export interface PayHereNotification {
  merchant_id: string;
  order_id: string;
  payment_id?: string;
  payhere_amount: string;
  payhere_currency: string;
  status_code: string;
  md5sig: string;
  method?: string;
  status_message?: string;
}

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** True only when PayHere signed this notification with our secret, for our merchant. */
export function isGenuineNotification(n: PayHereNotification, config: Pick<PayHereConfig, "merchantId" | "merchantSecret">): boolean {
  if (!n.md5sig || n.merchant_id !== config.merchantId) return false;
  return sameText(n.md5sig.toUpperCase(), notifySignature(n, config.merchantSecret));
}

export interface CheckoutCustomer {
  firstName: string;
  lastName: string;
}

/** The form fields the browser posts to PayHere's sandbox checkout page. */
export function checkoutFields(
  config: PayHereConfig,
  order: { orderId: string; amount: number; items: string; tripPath: string },
  customer: CheckoutCustomer,
): Record<string, string> {
  const amount = formatAmount(order.amount);
  const currency = "LKR";
  const web = config.publicWebUrl.replace(/\/$/, "");
  return {
    merchant_id: config.merchantId,
    return_url: `${web}${order.tripPath}?payhere=return`,
    cancel_url: `${web}${order.tripPath}?payhere=cancel`,
    notify_url: `${config.publicApiUrl.replace(/\/$/, "")}/api/payhere/notify`,
    order_id: order.orderId,
    items: order.items,
    currency,
    amount,
    // Demo contact details: SamaRide has no rider accounts yet. PayHere's page lets the tester edit them.
    first_name: customer.firstName,
    last_name: customer.lastName,
    email: "rider@samaride.example",
    phone: "0771234567",
    address: "No. 1, Galle Road",
    city: "Colombo",
    country: "Sri Lanka",
    hash: checkoutHash(config.merchantId, order.orderId, amount, currency, config.merchantSecret),
  };
}
