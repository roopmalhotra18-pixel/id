import { AuthUser, RazorpayOrderPayload } from '../types';
import { parseApiJson } from './apiClient';

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayFailureResponse {
  error?: {
    code?: string;
    description?: string;
    reason?: string;
  };
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: {
    ondismiss?: () => void;
  };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: 'payment.failed', handler: (response: RazorpayFailureResponse) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayInstance;
  }
}

let scriptLoadPromise: Promise<void> | null = null;

export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser environment.'));
  }
  if (window.Razorpay) {
    return Promise.resolve();
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          scriptLoadPromise = null;
          reject(new Error('Unable to load Razorpay Checkout script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) {
        resolve();
      } else {
        scriptLoadPromise = null;
        reject(new Error('Razorpay Checkout failed to initialize.'));
      }
    };
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Unable to load Razorpay Checkout script. Check your internet connection.'));
    };
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

export type RazorpayCheckoutResult =
  | { outcome: 'activated'; user: AuthUser; message: string }
  | { outcome: 'cancelled'; message: string }
  | { outcome: 'not_configured'; message: string }
  | { outcome: 'session_expired'; message: string }
  | { outcome: 'failed'; message: string };

export async function startRazorpayPlanCheckout(params: {
  planId: 'monthly' | 'yearly';
  token: string;
  user: AuthUser;
  onSessionExpired: () => void;
  onStageChange?: (stage: 'creating_order' | 'awaiting_payment' | 'verifying') => void;
}): Promise<RazorpayCheckoutResult> {
  const { planId, token, user, onSessionExpired, onStageChange } = params;

  onStageChange?.('creating_order');

  const createRes = await fetch('/api/payments/razorpay/create-order', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ planId }),
  });

  if (createRes.status === 401) {
    onSessionExpired();
    return { outcome: 'session_expired', message: 'Session expired. Please sign in again.' };
  }

  type OrderResponse = Partial<RazorpayOrderPayload> & { error?: string; code?: string };
  const orderData: OrderResponse = await parseApiJson<OrderResponse>(createRes).catch((err) => ({
    error: err instanceof Error ? err.message : 'Unable to start Razorpay checkout order.',
  }));

  if (createRes.status === 503 && orderData.code === 'RAZORPAY_NOT_CONFIGURED') {
    return {
      outcome: 'not_configured',
      message:
        orderData.error ||
        'Online Razorpay checkout is not configured yet. Please submit a manual upgrade request or call 6264514281.',
    };
  }

  if (!createRes.ok || !orderData.keyId || !orderData.orderId || !orderData.amount) {
    return {
      outcome: 'failed',
      message: orderData.error || 'Unable to start Razorpay checkout order.',
    };
  }

  try {
    await loadRazorpayCheckoutScript();
  } catch (err) {
    return {
      outcome: 'failed',
      message: err instanceof Error ? err.message : 'Unable to load Razorpay Checkout.',
    };
  }

  if (!window.Razorpay) {
    return { outcome: 'failed', message: 'Razorpay Checkout SDK is unavailable.' };
  }

  onStageChange?.('awaiting_payment');

  return new Promise<RazorpayCheckoutResult>((resolve) => {
    let settled = false;
    const finish = (res: RazorpayCheckoutResult) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const rzp = new window.Razorpay!({
      key: orderData.keyId!,
      amount: orderData.amount!,
      currency: orderData.currency || 'USD',
      name: 'CardCraft Studio',
      description:
        planId === 'yearly'
          ? 'Studio Yearly Subscription ($116/yr · 365 days)'
          : 'Studio Monthly Subscription ($13/mo · 30 days)',
      order_id: orderData.orderId!,
      prefill: {
        name: user.fullName,
        email: user.email,
      },
      notes: {
        plan: planId,
        businessName: user.businessName,
      },
      theme: {
        color: '#1D4ED8',
      },
      handler: async (paymentResp: RazorpaySuccessResponse) => {
        onStageChange?.('verifying');
        try {
          const verifyRes = await fetch('/api/payments/razorpay/verify', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              razorpay_order_id: paymentResp.razorpay_order_id,
              razorpay_payment_id: paymentResp.razorpay_payment_id,
              razorpay_signature: paymentResp.razorpay_signature,
            }),
          });

          if (verifyRes.status === 401) {
            onSessionExpired();
            finish({
              outcome: 'session_expired',
              message: 'Session expired during verification. Please sign in again.',
            });
            return;
          }

          type VerifyResponse = {
            ok?: boolean;
            user?: AuthUser;
            message?: string;
            error?: string;
          };
          const verifyBody: VerifyResponse = await parseApiJson<VerifyResponse>(verifyRes).catch(
            (err) => ({
              error:
                err instanceof Error
                  ? err.message
                  : 'Payment signature verification failed. Please contact support (6264514281).',
            })
          );

          if (!verifyRes.ok || !verifyBody.ok || !verifyBody.user) {
            finish({
              outcome: 'failed',
              message:
                verifyBody.error ||
                'Payment signature verification failed. Please contact support (6264514281).',
            });
            return;
          }

          finish({
            outcome: 'activated',
            user: verifyBody.user,
            message: verifyBody.message || 'Subscription activated!',
          });
        } catch {
          finish({
            outcome: 'failed',
            message:
              'Network error verifying payment. If amount was deducted, our webhook will activate your plan or call 6264514281.',
          });
        }
      },
      modal: {
        ondismiss: () => {
          finish({
            outcome: 'cancelled',
            message: 'Checkout was cancelled before payment completed.',
          });
        },
      },
    });

    rzp.on('payment.failed', (failure: RazorpayFailureResponse) => {
      finish({
        outcome: 'failed',
        message:
          failure?.error?.description ||
          failure?.error?.reason ||
          'Payment failed in Razorpay Checkout. Please try again.',
      });
    });

    rzp.open();
  });
}
