import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  CreditCard,
  FileDown,
  Headphones,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  getSubscriptionAccessState,
  SUBSCRIPTION_PLANS,
  SUPPORT_PHONE,
} from '../defaults';
import {
  AuthUser,
  PaymentTransactionRecord,
  SubscriptionPlanInfo,
  SubscriptionRequestRecord,
} from '../types';
import { parseApiJson } from '../utils/apiClient';
import { startRazorpayPlanCheckout } from '../utils/razorpayCheckout';

interface SubscriptionPlansWorkspaceProps {
  token: string;
  user: AuthUser;
  supportPhone?: string;
  onUserUpdated: (user: AuthUser) => void;
  onSessionExpired: () => void;
  onDownloadFullBackup?: () => Promise<void>;
  backupBusy?: boolean;
}

export const SubscriptionPlansWorkspace: React.FC<SubscriptionPlansWorkspaceProps> = ({
  token,
  user,
  supportPhone = SUPPORT_PHONE,
  onUserUpdated,
  onSessionExpired,
  onDownloadFullBackup,
  backupBusy = false,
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
  const [transactions, setTransactions] = useState<PaymentTransactionRecord[]>([]);
  const [razorpayConfigured, setRazorpayConfigured] = useState<boolean>(true);
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [checkoutStageText, setCheckoutStageText] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  const [checkoutPlan, setCheckoutPlan] = useState<'monthly' | 'yearly' | null>(null);
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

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
        const data = await parseApiJson<{
          user?: AuthUser;
          plans?: SubscriptionPlanInfo[];
          usage?: { batchesCount: number; customersCount: number };
          requests?: SubscriptionRequestRecord[];
          transactions?: PaymentTransactionRecord[];
          razorpayConfigured?: boolean;
        }>(res);
        if (data.user) onUserUpdated(data.user);
        if (Array.isArray(data.plans)) setPlans(data.plans);
        if (data.usage) setUsage(data.usage);
        if (Array.isArray(data.requests)) setRequests(data.requests);
        if (Array.isArray(data.transactions)) setTransactions(data.transactions);
        if (typeof data.razorpayConfigured === 'boolean') {
          setRazorpayConfigured(data.razorpayConfigured);
        }
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load subscription details.',
      });
    } finally {
      setLoading(false);
    }
  }, [token, onSessionExpired, onUserUpdated]);

  useEffect(() => {
    loadSubscription();
  }, [loadSubscription]);

  const currentPlan = SUBSCRIPTION_PLANS[user.planId] || SUBSCRIPTION_PLANS.free;
  const accessState = getSubscriptionAccessState(user, nowTick);

  const handleRazorpayCheckout = async (planId: 'monthly' | 'yearly') => {
    if (!razorpayConfigured) {
      setCheckoutPlan(planId);
      return;
    }

    setBusyPlan(planId);
    setCheckoutStageText('Preparing Order...');
    setFeedback(null);

    try {
      const result = await startRazorpayPlanCheckout({
        planId,
        token,
        user,
        onSessionExpired,
        onStageChange: (stage) => {
          if (stage === 'creating_order') setCheckoutStageText('Preparing Order...');
          else if (stage === 'awaiting_payment') setCheckoutStageText('Checkout Open...');
          else if (stage === 'verifying') setCheckoutStageText('Verifying Payment...');
        },
      });

      if (result.outcome === 'activated') {
        onUserUpdated(result.user);
        setFeedback({ type: 'success', text: result.message });
        await loadSubscription();
      } else if (result.outcome === 'cancelled') {
        setFeedback({ type: 'info', text: result.message });
      } else if (result.outcome === 'not_configured') {
        setRazorpayConfigured(false);
        setFeedback({ type: 'info', text: result.message });
        setCheckoutPlan(planId);
      } else if (result.outcome === 'failed') {
        setFeedback({ type: 'error', text: result.message });
      }
    } finally {
      setBusyPlan(null);
      setCheckoutStageText('');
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
      const data = await parseApiJson<{ user?: AuthUser; message?: string; error?: string }>(res);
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

  const formatExpiryDateTime = (iso: string) => {
    if (!iso) return 'Active';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Active';
    return d.toLocaleString(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <main className="flex-1 overflow-y-auto p-6 bg-[#F8FAFC]">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Trial / Expiration Status Callout */}
        <div
          className={`rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4 ${
            accessState.isExpired
              ? 'bg-red-50 border-red-200 text-red-950'
              : accessState.hasActivePaidPlan
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-blue-50 border-blue-200 text-slate-900'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            {accessState.isExpired ? (
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            ) : (
              <Clock className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="text-sm font-bold font-display">
                {accessState.isExpired
                  ? '1-Day Trial Expired — Subscribe to Continue ($13/mo or $116/yr)'
                  : accessState.hasActivePaidPlan
                    ? `${currentPlan.name} Active (${accessState.remainingLabel})`
                    : `24-Hour Free Trial Active · ${accessState.remainingLabel}`}
              </div>
              <p className="text-xs opacity-85 leading-relaxed">
                {accessState.isExpired
                  ? `Your 1-day trial ended on ${formatExpiryDateTime(accessState.trialEndsAt)}. Editing, batch/student creation, and Teacher Intake links are paused until you subscribe to Monthly ($13/mo) or Yearly ($116/yr). Full Backup (.json) and CSV exports remain unlocked.`
                  : accessState.hasActivePaidPlan
                    ? `Your subscription is valid until ${formatExpiryDateTime(accessState.activeExpiresAt)}. Need billing help? Call ${supportPhone}.`
                    : `Trial expires on ${formatExpiryDateTime(accessState.trialEndsAt)}. Choose Monthly ($13/mo) or Yearly ($116/yr) below before your 24-hour window ends.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onDownloadFullBackup && (
              <button
                type="button"
                disabled={backupBusy}
                onClick={onDownloadFullBackup}
                className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <FileDown className="w-3.5 h-3.5 text-blue-700" />
                {backupBusy ? 'Downloading...' : 'Download Full Backup (.json)'}
              </button>
            )}
            <a
              href={`tel:${supportPhone}`}
              className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Headphones className="w-3.5 h-3.5" />
              Support: <span className="font-mono">{supportPhone}</span>
            </a>
          </div>
        </div>

        {/* Top Summary & Billing Cadence Selector */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-900 font-display">
              Subscription Plans &amp; Billing
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>
                Account Tier: <strong className="text-slate-900">{currentPlan.name}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {usage.batchesCount} / {currentPlan.maxBatches ?? 'Unlimited'} Batches
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {usage.customersCount} / {currentPlan.maxCustomers ?? 'Unlimited'} Customers
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  accessState.isExpired ? 'text-red-600' : 'text-blue-700'
                }`}
              >
                {accessState.remainingLabel}
              </span>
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
                Monthly ($13/mo)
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
                Yearly ($116/yr · Save 26%)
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
                : feedback.type === 'info'
                  ? 'bg-blue-50 border-blue-200 text-blue-900'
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
                        <span
                          className={`text-[11px] font-semibold ${
                            accessState.isExpired ? 'text-red-600' : 'text-blue-700'
                          }`}
                        >
                          {accessState.isExpired ? 'Trial Expired' : 'Current Tier'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{plan.audience}</p>
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-bold text-slate-900 font-mono tabular-nums">
                        ${plan.priceUsd.toLocaleString('en-US')}
                      </span>
                      <span className="text-xs text-slate-500">
                        {plan.billingCycle === 'trial'
                          ? '/ 24h trial'
                          : plan.billingCycle === 'monthly'
                            ? '/ month'
                            : '/ year ($9.67/mo)'}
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
                    <div
                      className={`w-full h-10 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center ${
                        accessState.isTrialActive
                          ? 'border-blue-200 bg-blue-50 text-blue-800'
                          : accessState.isExpired
                            ? 'border-red-200 bg-red-50 text-red-700'
                            : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      {accessState.isTrialActive
                        ? `Active · ${accessState.remainingLabel}`
                        : accessState.isExpired
                          ? '24-Hour Trial Used'
                          : 'Included at Registration'}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={busyPlan !== null}
                        onClick={() => handleRazorpayCheckout(plan.id as 'monthly' | 'yearly')}
                        className={`w-full h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
                          isHighlighted
                            ? 'bg-slate-900 hover:bg-slate-800 text-white'
                            : 'border border-slate-900 bg-white hover:bg-slate-50 text-slate-900'
                        }`}
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        {busyPlan === plan.id
                          ? checkoutStageText || 'Processing...'
                          : !razorpayConfigured
                            ? `Request ${plan.billingCycle === 'monthly' ? 'Monthly ($13/mo)' : 'Yearly ($116/yr)'}`
                            : isCurrent && accessState.hasActivePaidPlan
                              ? `Renew ${plan.billingCycle === 'monthly' ? 'Monthly — $13/mo' : 'Yearly — $116/yr'}`
                              : `Subscribe ${plan.billingCycle === 'monthly' ? 'Monthly — $13/mo' : 'Yearly — $116/yr'}`}
                      </button>
                      <button
                        type="button"
                        disabled={busyPlan !== null}
                        onClick={() => setCheckoutPlan(plan.id as 'monthly' | 'yearly')}
                        className="w-full text-[11px] font-medium text-slate-500 hover:text-blue-700 hover:underline py-0.5 disabled:opacity-50"
                      >
                        {razorpayConfigured
                          ? 'Or submit manual payment / UTR reference'
                          : `Manual transfer fallback · Helpline ${supportPhone}`}
                      </button>
                    </div>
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
                  <th className="py-2.5 px-6">1-Day Free Trial ($0)</th>
                  <th className="py-2.5 px-6">Studio Monthly ($13/mo)</th>
                  <th className="py-2.5 px-6">Studio Yearly ($116/yr)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-800">Access Window</td>
                  <td className="py-3 px-6 font-mono tabular-nums text-slate-600">24 hours</td>
                  <td className="py-3 px-6 font-mono tabular-nums text-slate-900">30 days</td>
                  <td className="py-3 px-6 font-mono tabular-nums font-semibold text-blue-700">
                    365 days
                  </td>
                </tr>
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
                  <td className="py-3 px-6 font-medium text-slate-800">
                    Backup (.json) &amp; CSV Exports
                  </td>
                  <td className="py-3 px-6 text-emerald-700 font-semibold">Always Unlocked</td>
                  <td className="py-3 px-6 text-emerald-700 font-semibold">Always Unlocked</td>
                  <td className="py-3 px-6 text-emerald-700 font-semibold">Always Unlocked</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-800">Support Helpline</td>
                  <td className="py-3 px-6 font-mono tabular-nums text-slate-600">
                    {supportPhone}
                  </td>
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

        {/* Verified Razorpay Transactions */}
        {transactions.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-blue-700" />
                <h2 className="text-sm font-semibold text-slate-900 font-display">
                  Razorpay Online Payments
                </h2>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                HMAC-Verified Instant Activation
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-6">Plan</th>
                    <th className="py-2.5 px-6 text-right">Amount</th>
                    <th className="py-2.5 px-6">Order / Payment ID</th>
                    <th className="py-2.5 px-6">Status</th>
                    <th className="py-2.5 px-6 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-3 px-6 font-semibold text-slate-900">
                        {SUBSCRIPTION_PLANS[tx.planId]?.name || tx.planId}
                      </td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-slate-800">
                        ${(tx.amountCents / 100).toLocaleString('en-US')} {tx.currency}
                      </td>
                      <td className="py-3 px-6 font-mono text-slate-600">
                        <div>{tx.razorpayOrderId}</div>
                        {tx.razorpayPaymentId && (
                          <div className="text-[11px] text-slate-400">{tx.razorpayPaymentId}</div>
                        )}
                      </td>
                      <td className="py-3 px-6 font-semibold">
                        <span
                          className={
                            tx.status === 'captured'
                              ? 'text-emerald-700'
                              : tx.status === 'failed'
                                ? 'text-red-600'
                                : 'text-amber-700'
                          }
                        >
                          {tx.status === 'captured'
                            ? `Captured${tx.verifiedVia ? ` (${tx.verifiedVia})` : ''}`
                            : tx.status === 'failed'
                              ? 'Failed'
                              : 'Order Created'}
                        </span>
                      </td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-slate-500">
                        {new Date(tx.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Billing Request History */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              <h2 className="text-sm font-semibold text-slate-900 font-display">
                Manual Subscription &amp; Payment Requests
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
              No manual upgrade requests submitted. Use Subscribe Monthly ($13/mo) or Subscribe
              Yearly ($116/yr) above for instant Razorpay activation, or submit a manual reference.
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
                        ${r.amountUsd.toLocaleString('en-US')}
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
                  ${SUBSCRIPTION_PLANS[checkoutPlan].priceUsd.toLocaleString('en-US')} /{' '}
                  {checkoutPlan === 'monthly' ? 'month (30 days)' : 'year (365 days)'}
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
                  Complete payment (${SUBSCRIPTION_PLANS[checkoutPlan].priceUsd} USD) with our
                  billing desk at{' '}
                  <a
                    href={`tel:${supportPhone}`}
                    className="font-mono font-semibold text-blue-700 hover:underline"
                  >
                    {supportPhone}
                  </a>
                  , then enter your transaction / UTR reference below for verification.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Payment / Transaction Reference Number <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={80}
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="e.g. TXN41298500123 or Invoice Ref"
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
                  placeholder="Billing name, school note, or preferred callback time..."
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

