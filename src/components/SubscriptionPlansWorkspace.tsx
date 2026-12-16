import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CreditCard,
  Headphones,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { SUBSCRIPTION_PLANS, SUPPORT_PHONE } from '../defaults';
import {
  AuthUser,
  SubscriptionPlanId,
  SubscriptionPlanInfo,
  SubscriptionRequestRecord,
} from '../types';

interface SubscriptionPlansWorkspaceProps {
  token: string;
  user: AuthUser;
  supportPhone?: string;
  onUserUpdated: (user: AuthUser) => void;
  onSessionExpired: () => void;
}

export const SubscriptionPlansWorkspace: React.FC<SubscriptionPlansWorkspaceProps> = ({
  token,
  user,
  supportPhone = SUPPORT_PHONE,
  onUserUpdated,
  onSessionExpired,
}) => {
  const [billingView, setBillingView] = useState<'monthly' | 'yearly'>(
    user.planId === 'yearly' ? 'yearly' : 'monthly'
  );
  const [plans, setPlans] = useState<SubscriptionPlanInfo[]>(Object.values(SUBSCRIPTION_PLANS));
  const [usage, setUsage] = useState<{ batchesCount: number; customersCount: number }>({
    batchesCount: 0,
    customersCount: 0,
  });
  const [requests, setRequests] = useState<SubscriptionRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [checkoutPlan, setCheckoutPlan] = useState<'monthly' | 'yearly' | null>(null);
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');

  const loadSubscription = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/studio/subscription', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data.user) onUserUpdated(data.user);
        if (Array.isArray(data.plans)) setPlans(data.plans);
        if (data.usage) setUsage(data.usage);
        if (Array.isArray(data.requests)) setRequests(data.requests);
      }
    } finally {
      setLoading(false);
    }
  }, [token, onSessionExpired, onUserUpdated]);

  useEffect(() => {
    loadSubscription();
  }, [loadSubscription]);

  const currentPlan = SUBSCRIPTION_PLANS[user.planId] || SUBSCRIPTION_PLANS.free;

  const handleDirectSelect = async (
    planId: SubscriptionPlanId,
    mode: 'trial' | 'downgrade'
  ) => {
    setBusyPlan(`${planId}_${mode}`);
    setFeedback(null);
    try {
      const res = await fetch('/api/studio/subscription/select', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ planId, mode }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update subscription.');
      if (data.user) onUserUpdated(data.user);
      setFeedback({ type: 'success', text: data.message || 'Subscription updated.' });
      await loadSubscription();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update plan.',
      });
    } finally {
      setBusyPlan(null);
    }
  };

  const handleSubmitUpgradeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutPlan) return;
    setBusyPlan(`${checkoutPlan}_request`);
    setFeedback(null);
    try {
      const res = await fetch('/api/studio/subscription/select', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          planId: checkoutPlan,
          mode: 'request',
          paymentReference,
          notes: paymentNotes,
        }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit upgrade request.');
      if (data.user) onUserUpdated(data.user);
      setFeedback({ type: 'success', text: data.message || 'Upgrade request submitted.' });
      setCheckoutPlan(null);
      setPaymentReference('');
      setPaymentNotes('');
      await loadSubscription();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to submit request.',
      });
    } finally {
      setBusyPlan(null);
    }
  };

  const formatExpiry = (iso: string) => {
    if (!iso) return 'No expiry';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Active';
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  return (
    <main className="flex-1 overflow-y-auto p-6 bg-[#F8FAFC]">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Summary & Billing Cadence Selector */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-900 font-display">
              Subscription Plans &amp; Billing
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>
                Active Plan: <strong className="text-slate-900">{currentPlan.name}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {usage.batchesCount} / {currentPlan.maxBatches ?? 'Unlimited'} Batches
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {usage.customersCount} / {currentPlan.maxCustomers ?? 'Unlimited'} Customers
              </span>
              {user.planExpiresAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-blue-700">
                    Valid until {formatExpiry(user.planExpiresAt)}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
              <button
                type="button"
                onClick={() => setBillingView('monthly')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  billingView === 'monthly'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Monthly Billing
              </button>
              <button
                type="button"
                onClick={() => setBillingView('yearly')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  billingView === 'yearly'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Yearly Billing (Save 25%)
              </button>
            </div>
            <button
              type="button"
              onClick={loadSubscription}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5 text-blue-700" />
              Refresh
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-current opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 3-Column Pricing Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
          {plans.map((plan) => {
            const isCurrent = user.planId === plan.id;
            const isHighlighted =
              (billingView === 'monthly' && plan.id === 'monthly') ||
              (billingView === 'yearly' && plan.id === 'yearly');

            return (
              <div
                key={plan.id}
                className={`bg-white rounded-2xl p-6 flex flex-col justify-between border transition-colors ${
                  isHighlighted
                    ? 'border-blue-600 ring-1 ring-blue-600/15'
                    : 'border-slate-200'
                }`}
              >
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-slate-900 font-display">
                        {plan.name}
                      </h2>
                      {isCurrent && (
                        <span className="text-[11px] font-semibold text-blue-700">
                          Current Plan
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{plan.audience}</p>
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-bold text-slate-900 font-mono tabular-nums">
                        &#8377;{plan.priceInr.toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs text-slate-500">
                        {plan.billingCycle === 'forever'
                          ? '/ forever'
                          : plan.billingCycle === 'monthly'
                            ? '/ month'
                            : '/ year (₹375/mo)'}
                      </span>
                    </div>
                  </div>

                  <ul className="space-y-2.5 pt-2 text-xs text-slate-700">
                    {plan.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-6 mt-6 border-t border-slate-100 space-y-2">
                  {plan.id === 'free' ? (
                    <button
                      type="button"
                      disabled={isCurrent || busyPlan !== null}
                      onClick={() => handleDirectSelect('free', 'downgrade')}
                      className="w-full h-10 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-45"
                    >
                      {isCurrent
                        ? 'Active Starter Plan'
                        : busyPlan === 'free_downgrade'
                          ? 'Switching...'
                          : 'Switch to Starter Free'}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busyPlan !== null}
                        onClick={() => setCheckoutPlan(plan.id as 'monthly' | 'yearly')}
                        className={`w-full h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
                          isHighlighted
                            ? 'bg-slate-900 hover:bg-slate-800 text-white'
                            : 'border border-slate-900 bg-white hover:bg-slate-50 text-slate-900'
                        }`}
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        {isCurrent
                          ? `Renew ${plan.billingCycle === 'monthly' ? 'Monthly' : 'Yearly'}`
                          : `Subscribe ${plan.billingCycle === 'monthly' ? 'Monthly' : 'Yearly'}`}
                      </button>

                      {!isCurrent && (
                        <button
                          type="button"
                          disabled={busyPlan !== null}
                          onClick={() => handleDirectSelect(plan.id, 'trial')}
                          className="w-full h-9 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-800 transition-colors disabled:opacity-50"
                        >
                          {busyPlan === `${plan.id}_trial`
                            ? 'Activating Trial...'
                            : 'Activate 14-Day Free Trial'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Comparison Matrix */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900 font-display">
              Plan Limits &amp; Capability Matrix
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-6">Workspace Resource</th>
                  <th className="py-2.5 px-6">Starter Free</th>
                  <th className="py-2.5 px-6">Pro Monthly (₹499/mo)</th>
                  <th className="py-2.5 px-6">Pro Yearly (₹4,499/yr)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-800">School ID Batches</td>
                  <td className="py-3 px-6 font-mono tabular-nums text-slate-600">2 batches</td>
                  <td className="py-3 px-6 font-mono tabular-nums text-slate-900">25 batches</td>
                  <td className="py-3 px-6 font-mono tabular-nums font-semibold text-blue-700">
                    Unlimited
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-800">Students per Batch</td>
                  <td className="py-3 px-6 font-mono tabular-nums text-slate-600">50 students</td>
                  <td className="py-3 px-6 font-mono tabular-nums text-slate-900">1,000 students</td>
                  <td className="py-3 px-6 font-mono tabular-nums font-semibold text-blue-700">
                    Unlimited
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-800">Customer Directory</td>
                  <td className="py-3 px-6 font-mono tabular-nums text-slate-600">25 records</td>
                  <td className="py-3 px-6 font-mono tabular-nums text-slate-900">Unlimited</td>
                  <td className="py-3 px-6 font-mono tabular-nums font-semibold text-blue-700">
                    Unlimited
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-800">Teacher Intake Portals</td>
                  <td className="py-3 px-6 text-slate-600">Included</td>
                  <td className="py-3 px-6 text-slate-900">Included</td>
                  <td className="py-3 px-6 text-slate-900">Included + Priority</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-800">Support Helpline</td>
                  <td className="py-3 px-6 text-slate-600">Standard Ticket Desk</td>
                  <td className="py-3 px-6 font-mono tabular-nums text-slate-900">
                    {supportPhone}
                  </td>
                  <td className="py-3 px-6 font-mono tabular-nums font-semibold text-blue-700">
                    Priority ({supportPhone})
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Billing Request History */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              <h2 className="text-sm font-semibold text-slate-900 font-display">
                Subscription &amp; Payment Requests
              </h2>
            </div>
            <a
              href={`tel:${supportPhone}`}
              className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1.5"
            >
              <Headphones className="w-3.5 h-3.5" />
              Billing Help: <span className="font-mono">{supportPhone}</span>
            </a>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
            </div>
          ) : requests.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No paid upgrade requests submitted yet. Use Subscribe Monthly or Subscribe Yearly above
              or activate a 14-day trial anytime.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-6">Plan</th>
                    <th className="py-2.5 px-6 text-right">Amount</th>
                    <th className="py-2.5 px-6">Payment Reference</th>
                    <th className="py-2.5 px-6">Status</th>
                    <th className="py-2.5 px-6 text-right">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {requests.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 px-6 font-semibold text-slate-900">
                        {SUBSCRIPTION_PLANS[r.requestedPlan]?.name || r.requestedPlan}
                      </td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-slate-800">
                        &#8377;{r.amountInr.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-6 font-mono text-slate-600">{r.paymentReference}</td>
                      <td className="py-3 px-6 font-semibold">
                        <span
                          className={
                            r.status === 'approved'
                              ? 'text-emerald-700'
                              : r.status === 'rejected'
                                ? 'text-red-600'
                                : 'text-amber-700'
                          }
                        >
                          {r.status === 'approved'
                            ? 'Approved'
                            : r.status === 'rejected'
                              ? 'Declined'
                              : 'Pending Verification'}
                        </span>
                      </td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-slate-500">
                        {new Date(r.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Paid Upgrade Submission Modal */}
      {checkoutPlan && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitUpgradeRequest}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900 font-display">
                  {SUBSCRIPTION_PLANS[checkoutPlan].name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  &#8377;{SUBSCRIPTION_PLANS[checkoutPlan].priceInr.toLocaleString('en-IN')} /{' '}
                  {checkoutPlan === 'monthly' ? '30 days' : '365 days'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                <div className="font-semibold text-slate-900">Activation Steps</div>
                <p className="leading-relaxed">
                  Complete payment via UPI or bank transfer with our billing desk at{' '}
                  <a
                    href={`tel:${supportPhone}`}
                    className="font-mono font-semibold text-blue-700 hover:underline"
                  >
                    {supportPhone}
                  </a>
                  , then enter your transaction/UTR reference below for verification.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  UPI / Transaction Reference Number <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={80}
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="e.g. UTR41298500123 or Invoice Ref"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="Billing name, GST number, or school note..."
                  className="w-full p-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600 resize-none"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyPlan !== null}
                className="h-9 px-5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busyPlan ? 'Submitting...' : 'Submit Upgrade Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
};
