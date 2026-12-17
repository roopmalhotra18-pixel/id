import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CreditCard,
  Headphones,
  LogOut,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { getSubscriptionAccessState, OWNER_NAME, SUBSCRIPTION_PLANS } from '../defaults';
import {
  AdminUserSummary,
  AuthUser,
  PlatformSettings,
  SubscriptionPlanId,
  SubscriptionRequestRecord,
  SupportTicket,
  SupportTicketStatus,
} from '../types';
import { parseApiJson } from '../utils/apiClient';
import { SupportDeskWorkspace } from './SupportDeskWorkspace';

interface AdminDashboardProps {
  token: string;
  adminUser: AuthUser;
  onSettingsUpdated: (settings: PlatformSettings) => void;
  onLogout: () => void;
  onSessionExpired: () => void;
}

type AdminTab = 'users' | 'subscriptions' | 'settings' | 'support';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  token,
  adminUser,
  onSettingsUpdated,
  onLogout,
  onSessionExpired,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [subscriptionRequests, setSubscriptionRequests] = useState<SubscriptionRequestRecord[]>(
    []
  );
  const [settings, setSettings] = useState<PlatformSettings>({
    allowPublicSignup: true,
    supportPhone: '6264514281',
    platformNotice: '',
  });
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUserSummary | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const authHeaders = useMemo(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  );

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/overview', { headers: authHeaders });
      if (res.status === 401 || res.status === 403) {
        onSessionExpired();
        return;
      }
      const data = await parseApiJson<{
        users?: AdminUserSummary[];
        subscriptionRequests?: SubscriptionRequestRecord[];
        settings?: PlatformSettings;
        tickets?: SupportTicket[];
        error?: string;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load admin console.');
      }
      setUsers(data.users || []);
      setSubscriptionRequests(data.subscriptionRequests || []);
      if (data.settings) {
        setSettings(data.settings);
      }
      setTickets(data.tickets || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin data.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders, onSessionExpired]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const regularUsers = useMemo(() => users.filter((u) => u.role === 'user'), [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.businessName.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
  }, [users, search]);

  const metrics = useMemo(() => {
    const active = regularUsers.filter((u) => u.status === 'active').length;
    const paidSubscribers = regularUsers.filter((u) => u.planId !== 'free').length;
    const pendingUpgrades = subscriptionRequests.filter((r) => r.status === 'pending').length;
    const openTickets = tickets.filter((t) => t.status !== 'resolved').length;
    return {
      totalUsers: regularUsers.length,
      active,
      paidSubscribers,
      pendingUpgrades,
      openTickets,
    };
  }, [regularUsers, subscriptionRequests, tickets]);

  const handleChangeUserPlan = async (u: AdminUserSummary, planId: SubscriptionPlanId) => {
    if (u.role === 'super_admin') return;
    setBusyUserId(u.id);
    setError('');
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(u.id)}/plan`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ planId }),
      });
      if (res.status === 401 || res.status === 403) {
        onSessionExpired();
        return;
      }
      const data = await parseApiJson<{ user?: AuthUser; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to update plan.');
      setUsers((prev) =>
        prev.map((row) => (row.id === u.id ? { ...row, ...(data.user || { planId }) } : row))
      );
      setFeedback(`Updated ${u.fullName} to ${SUBSCRIPTION_PLANS[planId].name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update plan.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResolveSubscriptionRequest = async (
    requestId: string,
    action: 'approve' | 'reject'
  ) => {
    setBusyUserId(requestId);
    setError('');
    try {
      const res = await fetch(
        `/api/admin/subscription-requests/${encodeURIComponent(requestId)}`,
        {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({ action }),
        }
      );
      if (res.status === 401 || res.status === 403) {
        onSessionExpired();
        return;
      }
      const data = await parseApiJson<{
        request?: SubscriptionRequestRecord;
        user?: AuthUser;
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to update request.');
      if (data.request) {
        const resolvedReq = data.request;
        setSubscriptionRequests((prev) =>
          prev.map((r) => (r.id === resolvedReq.id ? resolvedReq : r))
        );
      }
      if (data.user) {
        const resolvedUser = data.user;
        setUsers((prev) =>
          prev.map((row) => (row.id === resolvedUser.id ? { ...row, ...resolvedUser } : row))
        );
      }
      setFeedback(
        action === 'approve'
          ? 'Subscription approved and user plan activated.'
          : 'Subscription request marked declined.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process request.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleUserStatus = async (u: AdminUserSummary) => {
    if (u.role === 'super_admin') return;
    const nextStatus = u.status === 'active' ? 'suspended' : 'active';
    setBusyUserId(u.id);
    setError('');
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(u.id)}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.status === 401 || res.status === 403) {
        onSessionExpired();
        return;
      }
      const data = await parseApiJson<{ error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to update user.');
      setUsers((prev) =>
        prev.map((row) => (row.id === u.id ? { ...row, status: nextStatus } : row))
      );
      setFeedback(
        `${u.fullName} is now ${nextStatus === 'active' ? 'active' : 'suspended'}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user status.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTarget) return;
    setBusyUserId(deleteTarget.id);
    setError('');
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (res.status === 401 || res.status === 403) {
        onSessionExpired();
        return;
      }
      if (!res.ok) {
        const data = await parseApiJson<{ error?: string }>(res).catch(() => ({ error: '' }));
        throw new Error(data.error || 'Failed to delete user.');
      }
      setUsers((prev) => prev.filter((row) => row.id !== deleteTarget.id));
      setFeedback(`Deleted account "${deleteTarget.email}" and all its tenant records.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete user.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setError('');
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify(settings),
      });
      if (res.status === 401 || res.status === 403) {
        onSessionExpired();
        return;
      }
      const data = await parseApiJson<{ settings?: PlatformSettings; error?: string }>(res);
      if (!res.ok || !data.settings) throw new Error(data.error || 'Failed to update settings.');
      setSettings(data.settings);
      onSettingsUpdated(data.settings);
      setFeedback('Platform settings saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save platform settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUpdateTicket = async (
    ticketId: string,
    patch: { status?: SupportTicketStatus; studioNote?: string }
  ) => {
    const res = await fetch(`/api/admin/tickets/${encodeURIComponent(ticketId)}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify(patch),
    });
    if (res.status === 401 || res.status === 403) {
      onSessionExpired();
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setTickets((prev) => prev.map((t) => (t.id === data.ticket.id ? data.ticket : t)));
    }
  };

  const handleDeleteTicket = async (ticketId: string) => {
    const res = await fetch(`/api/admin/tickets/${encodeURIComponent(ticketId)}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (res.status === 401 || res.status === 403) {
      onSessionExpired();
      return;
    }
    if (res.ok) {
      setTickets((prev) => prev.filter((t) => t.id !== ticketId));
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="h-14 bg-white border-b border-slate-200 px-5 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 text-blue-700 whitespace-nowrap shrink-0">
            <ShieldCheck className="w-4 h-4" />
            <span className="text-base font-bold tracking-tight text-slate-900 font-display">
              CardCraft <span className="text-blue-700">Owner Console</span>
            </span>
          </div>
          <span className="hidden sm:inline text-xs text-slate-400">·</span>
          <span className="hidden sm:inline text-xs text-slate-600 truncate">
            {adminUser.fullName || OWNER_NAME} · {adminUser.email}
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`py-4 border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'users'
                ? 'border-slate-900 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Registered Users ({metrics.totalUsers})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('subscriptions')}
            className={`py-4 border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'subscriptions'
                ? 'border-slate-900 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Subscriptions ({metrics.pendingUpgrades})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`py-4 border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'settings'
                ? 'border-slate-900 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Platform Settings
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('support')}
            className={`py-4 border-b-2 whitespace-nowrap shrink-0 ${
              activeTab === 'support'
                ? 'border-slate-900 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Support Queue ({metrics.openTickets})
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadOverview}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5 text-blue-700" />
            Refresh
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </header>

      {/* Mobile Tab Strip */}
      <div className="md:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'users', label: `Users (${metrics.totalUsers})` },
            { id: 'subscriptions', label: `Plans (${metrics.pendingUpgrades})` },
            { id: 'settings', label: 'Settings' },
            { id: 'support', label: `Support (${metrics.openTickets})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              activeTab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      {activeTab === 'support' ? (
        <SupportDeskWorkspace
          tickets={tickets}
          loading={loading}
          onUpdateTicket={handleUpdateTicket}
          onDeleteTicket={handleDeleteTicket}
          onOpenNewTicketModal={() => setActiveTab('support')}
        />
      ) : (
        <main className="flex-1 overflow-y-auto p-6">
          <div className="max-w-6xl mx-auto space-y-6">
            {error && (
              <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}
            {feedback && (
              <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
                <span>{feedback}</span>
                <button
                  type="button"
                  onClick={() => setFeedback('')}
                  className="text-emerald-700 hover:text-emerald-950"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
                <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                  Registered Tenants
                </div>
                <div className="text-3xl font-bold text-slate-900 font-display tabular-nums mt-1">
                  {metrics.totalUsers}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
                <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                  Active Accounts
                </div>
                <div className="text-3xl font-bold text-blue-700 font-display tabular-nums mt-1">
                  {metrics.active}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
                <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                  Paid Plans (Mo / Yr)
                </div>
                <div className="text-3xl font-bold text-emerald-700 font-display tabular-nums mt-1">
                  {metrics.paidSubscribers}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
                <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                  Pending Upgrades
                </div>
                <div className="text-3xl font-bold text-slate-900 font-display tabular-nums mt-1">
                  {metrics.pendingUpgrades}
                </div>
              </div>
            </div>

            {activeTab === 'users' ? (
              <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-blue-700" />
                    <h2 className="text-sm font-semibold text-slate-900 font-display">
                      User Accounts &amp; Tenant Footprint
                    </h2>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search user name, email, workspace, ID..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                {loading ? (
                  <div className="p-6 space-y-3">
                    <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
                    <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
                  </div>
                ) : filteredUsers.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No registered accounts match your search.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                          <th className="py-2.5 px-4">User &amp; ID</th>
                          <th className="py-2.5 px-4">Workspace</th>
                          <th className="py-2.5 px-4">Subscription Plan</th>
                          <th className="py-2.5 px-4 text-right">Customers</th>
                          <th className="py-2.5 px-4 text-right">Batches</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {filteredUsers.map((u) => (
                          <tr key={u.id} className="hover:bg-slate-50/80">
                            <td className="py-3 px-4">
                              <div className="font-semibold text-slate-900">{u.fullName}</div>
                              <div className="text-[11px] text-slate-500">{u.email}</div>
                              <div className="text-[10px] font-mono text-slate-400">{u.id}</div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="text-slate-800 font-medium">{u.businessName}</div>
                              <div className="text-[11px] text-slate-400">
                                {u.role === 'super_admin' ? 'Platform Owner' : 'Tenant Account'}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              {u.role === 'super_admin' ? (
                                <span className="text-[11px] text-slate-400">Owner</span>
                              ) : (
                                <div className="space-y-1">
                                  <select
                                    aria-label={`Plan for ${u.email}`}
                                    disabled={busyUserId === u.id}
                                    value={u.planId}
                                    onChange={(e) =>
                                      handleChangeUserPlan(u, e.target.value as SubscriptionPlanId)
                                    }
                                    className="h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-600"
                                  >
                                    <option value="free">1-Day Trial ($0)</option>
                                    <option value="monthly">Studio Monthly ($13/mo)</option>
                                    <option value="yearly">Studio Yearly ($116/yr)</option>
                                  </select>
                                  <div
                                    className={`text-[11px] font-mono tabular-nums ${
                                      getSubscriptionAccessState(u).isExpired
                                        ? 'text-red-600 font-semibold'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    {getSubscriptionAccessState(u).remainingLabel}
                                  </div>
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                              {u.customerCount}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                              {u.batchCount}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`font-semibold ${
                                  u.status === 'active' ? 'text-emerald-700' : 'text-red-600'
                                }`}
                              >
                                {u.status === 'active' ? 'Active' : 'Suspended'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                              {u.role === 'super_admin' ? (
                                <span className="text-[11px] text-slate-400">Protected</span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyUserId === u.id}
                                    onClick={() => handleToggleUserStatus(u)}
                                    title={u.status === 'active' ? 'Suspend user' : 'Activate user'}
                                    className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                                  >
                                    {u.status === 'active' ? (
                                      <>
                                        <UserX className="w-3.5 h-3.5 text-amber-600" />
                                        Suspend
                                      </>
                                    ) : (
                                      <>
                                        <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                                        Activate
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyUserId === u.id}
                                    onClick={() => setDeleteTarget(u)}
                                    title="Delete user and all data"
                                    className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 inline" />
                                  </button>
                                </>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : activeTab === 'subscriptions' ? (
              <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-blue-700" />
                      <h2 className="text-sm font-semibold text-slate-900 font-display">
                      Subscription Upgrade Requests (Monthly $13 · Yearly $116)
                    </h2>
                  </div>
                </div>
                {subscriptionRequests.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No subscription upgrade requests yet. You can also assign Monthly ($13/mo) or
                    Yearly ($116/yr) plans directly in the Registered Users table.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                          <th className="py-2.5 px-4">Tenant</th>
                          <th className="py-2.5 px-4">Requested Plan</th>
                          <th className="py-2.5 px-4 text-right">Amount</th>
                          <th className="py-2.5 px-4">UTR / Payment Ref</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {subscriptionRequests.map((reqRow) => (
                          <tr key={reqRow.id} className="hover:bg-slate-50/80">
                            <td className="py-3 px-4">
                              <div className="font-semibold text-slate-900">{reqRow.userName}</div>
                              <div className="text-[11px] text-slate-500">{reqRow.userEmail}</div>
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-800">
                              {SUBSCRIPTION_PLANS[reqRow.requestedPlan]?.name ||
                                reqRow.requestedPlan}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                              ${reqRow.amountUsd.toLocaleString('en-US')}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-mono text-slate-800">
                                {reqRow.paymentReference}
                              </div>
                              {reqRow.notes && (
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {reqRow.notes}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 font-semibold">
                              <span
                                className={
                                  reqRow.status === 'approved'
                                    ? 'text-emerald-700'
                                    : reqRow.status === 'rejected'
                                      ? 'text-red-600'
                                      : 'text-amber-700'
                                }
                              >
                                {reqRow.status === 'approved'
                                  ? 'Approved'
                                  : reqRow.status === 'rejected'
                                    ? 'Rejected'
                                    : 'Pending'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                              {reqRow.status === 'pending' ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyUserId === reqRow.id}
                                    onClick={() =>
                                      handleResolveSubscriptionRequest(reqRow.id, 'approve')
                                    }
                                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyUserId === reqRow.id}
                                    onClick={() =>
                                      handleResolveSubscriptionRequest(reqRow.id, 'reject')
                                    }
                                    className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-red-50 text-xs font-medium text-red-600"
                                  >
                                    Reject
                                  </button>
                                </>
                              ) : (
                                <span className="text-[11px] text-slate-400">Processed</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              /* Platform Settings */
              <form
                onSubmit={handleSaveSettings}
                className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs max-w-2xl space-y-5"
              >
                <div className="flex items-center gap-2 border-b border-slate-200 pb-4">
                  <Settings className="w-4 h-4 text-blue-700" />
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 font-display">
                      Global Platform Settings
                    </h2>
                    <p className="text-xs text-slate-500">
                      Control public registration, support helpline display, and site-wide notices.
                    </p>
                  </div>
                </div>

                <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.allowPublicSignup}
                    onChange={(e) =>
                      setSettings((p) => ({ ...p, allowPublicSignup: e.target.checked }))
                    }
                    className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Allow Public Account Sign Up
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      When enabled, anyone visiting the website URL can create their own isolated
                      account and workspace.
                    </p>
                  </div>
                </label>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Official Customer Support Helpline
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={settings.supportPhone}
                    onChange={(e) => setSettings((p) => ({ ...p, supportPhone: e.target.value }))}
                    className="w-full h-10 px-3.5 rounded-lg border border-slate-200 font-mono text-sm text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Site-Wide Announcement Banner (Optional)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={240}
                    value={settings.platformNotice}
                    onChange={(e) => setSettings((p) => ({ ...p, platformNotice: e.target.value }))}
                    placeholder="Optional notice shown on the login screen and user dashboards..."
                    className="w-full p-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600 resize-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="h-10 px-5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {savingSettings ? 'Saving...' : 'Save Platform Settings'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </main>
      )}

      <footer className="h-8 bg-white border-t border-slate-200 px-5 flex items-center justify-between text-[11px] text-slate-500 shrink-0">
        <span>
          &copy; {new Date().getFullYear()} CardCraft Studio · Super-Admin Control Plane
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Headphones className="w-3 h-3 text-blue-700" />
          Helpline: <span className="font-mono font-semibold text-slate-700">{settings.supportPhone}</span>
        </span>
      </footer>

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-red-600" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 font-display">
                  Delete User Account?
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Permanently delete <strong>{deleteTarget.email}</strong> and all of their
                  Customers, ID Card batches, and Subscription records?
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyUserId === deleteTarget.id}
                onClick={handleConfirmDeleteUser}
                className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busyUserId === deleteTarget.id ? 'Deleting...' : 'Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
