import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FileDown,
  Package,
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  CustomerRecord,
  InventoryRecord,
  OrderRecord,
  OrderStatus,
  StaffRecord,
} from '../types';

function formatMoney(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(val) ? val : 0);
}

interface ConfirmDeleteModalProps {
  title: string;
  description: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  title,
  description,
  busy,
  onCancel,
  onConfirm,
}) => (
  <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm shadow-2xl p-6 space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-4 h-4 text-red-600" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-900 font-display">{title}</h3>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">{description}</p>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50"
        >
          {busy ? 'Deleting...' : 'Delete Permanently'}
        </button>
      </div>
    </div>
  </div>
);

/* ============================================================================
   1. CUSTOMER DETAILS WORKSPACE
   ============================================================================ */
interface CustomersWorkspaceProps {
  customers: CustomerRecord[];
  loading: boolean;
  onCreate: (payload: Omit<CustomerRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdate: (id: string, payload: Omit<CustomerRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const EMPTY_CUSTOMER_FORM = {
  fullName: '',
  company: '',
  email: '',
  phone: '',
  address: '',
  notes: '',
  status: 'active' as 'active' | 'inactive',
};

export const CustomersWorkspace: React.FC<CustomersWorkspaceProps> = ({
  customers,
  loading,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerRecord | null>(null);
  const [form, setForm] = useState(EMPTY_CUSTOMER_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CustomerRecord | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [customers, search, statusFilter]);

  const counts = useMemo(
    () => ({
      total: customers.length,
      active: customers.filter((c) => c.status === 'active').length,
      inactive: customers.filter((c) => c.status === 'inactive').length,
    }),
    [customers]
  );

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_CUSTOMER_FORM);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (rec: CustomerRecord) => {
    setEditing(rec);
    setForm({
      fullName: rec.fullName,
      company: rec.company,
      email: rec.email,
      phone: rec.phone,
      address: rec.address,
      notes: rec.notes,
      status: rec.status,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (editing) {
        await onUpdate(editing.id, form);
        setFeedback(`Updated customer "${form.fullName}".`);
      } else {
        await onCreate(form);
        setFeedback(`Added customer "${form.fullName}".`);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await onDelete(deleteTarget.id);
      setFeedback(`Removed customer "${deleteTarget.fullName}".`);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Customer Name', 'Organization', 'Email', 'Phone', 'Address', 'Status', 'Notes'];
    const esc = (v: string) => `"${(v || '').replace(/"/g, '""')}"`;
    const rows = customers.map((c) =>
      [c.fullName, c.company, c.email, c.phone, c.address, c.status, c.notes].map(esc).join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'customers-export.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <main className="flex-1 overflow-y-auto p-6 bg-[#F8FAFC]">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-blue-700 text-xs font-semibold uppercase tracking-wider">
              <Users className="w-3.5 h-3.5" />
              Customer Directory
            </div>
            <h1 className="text-xl font-bold text-slate-900 font-display mt-0.5">
              Customer Details
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Private client accounts, contacts, and billing addresses scoped exclusively to your account.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={customers.length === 0}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <FileDown className="w-3.5 h-3.5 text-blue-700" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Customer
            </button>
          </div>
        </div>

        {feedback && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>{feedback}</span>
            <button type="button" onClick={() => setFeedback('')} className="text-emerald-700 hover:text-emerald-950">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Total Customers
            </div>
            <div className="text-3xl font-bold text-slate-900 font-display tabular-nums mt-1">
              {counts.total}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Active Accounts
            </div>
            <div className="text-3xl font-bold text-blue-700 font-display tabular-nums mt-1">
              {counts.active}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Inactive
            </div>
            <div className="text-3xl font-bold text-slate-600 font-display tabular-nums mt-1">
              {counts.inactive}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search customer, organization, email, phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
              {(['all', 'active', 'inactive'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                    statusFilter === st
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">No customers found</p>
              <p className="text-xs text-slate-500">
                Add your first customer to track contact details and link orders.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Customer / Contact</th>
                    <th className="py-2.5 px-4">Organization</th>
                    <th className="py-2.5 px-4">Phone</th>
                    <th className="py-2.5 px-4">Email</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{c.fullName}</div>
                        {c.address && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                            {c.address}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{c.company || '—'}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        {c.phone || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{c.email || '—'}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            c.status === 'active' ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {c.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          title="Edit customer"
                          className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50"
                        >
                          <Pencil className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(c)}
                          title="Delete customer"
                          className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 font-display">
                {editing ? 'Edit Customer' : 'Add Customer'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3 max-h-[75vh] overflow-y-auto">
              {error && (
                <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={form.fullName}
                    onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                    placeholder="e.g. Rajesh Sharma"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Organization / School
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={form.company}
                    onChange={(e) => setForm((p) => ({ ...p, company: e.target.value }))}
                    placeholder="e.g. Sunrise Public School"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, status: e.target.value as 'active' | 'inactive' }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    maxLength={36}
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+91 98765 43210"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    maxLength={120}
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="contact@organization.com"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={form.address}
                    onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                    placeholder="Street, city, pin code"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={form.notes}
                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Delivery preferences, GST info, or billing notes..."
                    className="w-full p-2.5 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600 resize-none"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? 'Saving...' : editing ? 'Save Changes' : 'Create Customer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title="Delete Customer?"
          description={`Are you sure you want to remove "${deleteTarget.fullName}" from your customer directory? This cannot be undone.`}
          busy={busy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </main>
  );
};

/* ============================================================================
   2. CAF STAFF DETAILS WORKSPACE
   ============================================================================ */
interface StaffWorkspaceProps {
  staff: StaffRecord[];
  loading: boolean;
  onCreate: (payload: Omit<StaffRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdate: (id: string, payload: Omit<StaffRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const EMPTY_STAFF_FORM = {
  fullName: '',
  roleTitle: '',
  department: 'CAF Operations',
  employeeCode: '',
  phone: '',
  email: '',
  shift: 'full_day' as 'morning' | 'evening' | 'full_day',
  status: 'active' as 'active' | 'on_leave' | 'inactive',
  joinedDate: '',
};

const SHIFT_LABELS: Record<StaffRecord['shift'], string> = {
  full_day: 'Full Day',
  morning: 'Morning',
  evening: 'Evening',
};

const STAFF_STATUS_LABELS: Record<StaffRecord['status'], string> = {
  active: 'Active',
  on_leave: 'On Leave',
  inactive: 'Inactive',
};

export const StaffWorkspace: React.FC<StaffWorkspaceProps> = ({
  staff,
  loading,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | StaffRecord['status']>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffRecord | null>(null);
  const [form, setForm] = useState(EMPTY_STAFF_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<StaffRecord | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.roleTitle.toLowerCase().includes(q) ||
        m.department.toLowerCase().includes(q) ||
        m.employeeCode.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q)
      );
    });
  }, [staff, search, statusFilter]);

  const counts = useMemo(
    () => ({
      total: staff.length,
      active: staff.filter((m) => m.status === 'active').length,
      onLeave: staff.filter((m) => m.status === 'on_leave').length,
    }),
    [staff]
  );

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_STAFF_FORM);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (m: StaffRecord) => {
    setEditing(m);
    setForm({
      fullName: m.fullName,
      roleTitle: m.roleTitle,
      department: m.department,
      employeeCode: m.employeeCode,
      phone: m.phone,
      email: m.email,
      shift: m.shift,
      status: m.status,
      joinedDate: m.joinedDate,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (editing) {
        await onUpdate(editing.id, form);
        setFeedback(`Updated CAF staff member "${form.fullName}".`);
      } else {
        await onCreate(form);
        setFeedback(`Added CAF staff member "${form.fullName}".`);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save staff record.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await onDelete(deleteTarget.id);
      setFeedback(`Removed staff member "${deleteTarget.fullName}".`);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto p-6 bg-[#F8FAFC]">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-blue-700 text-xs font-semibold uppercase tracking-wider">
              <UserCheck className="w-3.5 h-3.5" />
              Team Roster
            </div>
            <h1 className="text-xl font-bold text-slate-900 font-display mt-0.5">
              CAF Staff Details
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage your CAF coordinators, print operators, field staff, shifts, and employee IDs.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Add CAF Staff
          </button>
        </div>

        {feedback && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>{feedback}</span>
            <button type="button" onClick={() => setFeedback('')} className="text-emerald-700 hover:text-emerald-950">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Total CAF Staff
            </div>
            <div className="text-3xl font-bold text-slate-900 font-display tabular-nums mt-1">
              {counts.total}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Active on Duty
            </div>
            <div className="text-3xl font-bold text-blue-700 font-display tabular-nums mt-1">
              {counts.active}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              On Leave
            </div>
            <div className="text-3xl font-bold text-amber-600 font-display tabular-nums mt-1">
              {counts.onLeave}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name, role, code, department..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
              {(['all', 'active', 'on_leave', 'inactive'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    statusFilter === st
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? 'All' : STAFF_STATUS_LABELS[st]}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">No CAF staff records found</p>
              <p className="text-xs text-slate-500">
                Add staff members to track roles, shifts, and contact numbers.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Code</th>
                    <th className="py-2.5 px-4">Staff Member</th>
                    <th className="py-2.5 px-4">Role &amp; Department</th>
                    <th className="py-2.5 px-4">Shift</th>
                    <th className="py-2.5 px-4">Phone</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-blue-700">
                        {m.employeeCode}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{m.fullName}</div>
                        {m.email && <div className="text-[11px] text-slate-500">{m.email}</div>}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800 font-medium">{m.roleTitle}</div>
                        <div className="text-[11px] text-slate-500">{m.department}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{SHIFT_LABELS[m.shift]}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        {m.phone || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            m.status === 'active'
                              ? 'text-emerald-700'
                              : m.status === 'on_leave'
                                ? 'text-amber-600'
                                : 'text-slate-500'
                          }`}
                        >
                          {STAFF_STATUS_LABELS[m.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          title="Edit staff"
                          className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50"
                        >
                          <Pencil className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(m)}
                          title="Delete staff"
                          className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 font-display">
                {editing ? 'Edit CAF Staff Member' : 'Add CAF Staff Member'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3 max-h-[75vh] overflow-y-auto">
              {error && (
                <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={form.fullName}
                    onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                    placeholder="e.g. Amit Verma"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Employee Code
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={form.employeeCode}
                    onChange={(e) => setForm((p) => ({ ...p, employeeCode: e.target.value }))}
                    placeholder="Auto-generated if blank"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Role / Designation <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={form.roleTitle}
                    onChange={(e) => setForm((p) => ({ ...p, roleTitle: e.target.value }))}
                    placeholder="e.g. CAF Field Coordinator"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Department
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={form.department}
                    onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                    placeholder="CAF Operations"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    maxLength={36}
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+91 98110 22334"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    maxLength={120}
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="staff@company.com"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Shift</label>
                  <select
                    value={form.shift}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, shift: e.target.value as StaffRecord['shift'] }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="full_day">Full Day</option>
                    <option value="morning">Morning</option>
                    <option value="evening">Evening</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, status: e.target.value as StaffRecord['status'] }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="active">Active</option>
                    <option value="on_leave">On Leave</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Joined Date
                  </label>
                  <input
                    type="date"
                    value={form.joinedDate}
                    onChange={(e) => setForm((p) => ({ ...p, joinedDate: e.target.value }))}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? 'Saving...' : editing ? 'Save Changes' : 'Add Staff Member'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title="Remove Staff Member?"
          description={`Remove "${deleteTarget.fullName}" (${deleteTarget.employeeCode}) from your CAF Staff roster?`}
          busy={busy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </main>
  );
};

/* ============================================================================
   3. INVENTORY MANAGEMENT WORKSPACE
   ============================================================================ */
interface InventoryWorkspaceProps {
  items: InventoryRecord[];
  loading: boolean;
  onCreate: (
    payload: Omit<InventoryRecord, 'id' | 'userId' | 'status' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdate: (
    id: string,
    payload: Omit<InventoryRecord, 'id' | 'userId' | 'status' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const EMPTY_INVENTORY_FORM = {
  sku: '',
  itemName: '',
  category: 'PVC Card Stock',
  quantity: 0,
  reorderLevel: 50,
  unitPrice: 0,
  supplier: '',
};

const INVENTORY_STATUS_LABELS: Record<InventoryRecord['status'], string> = {
  in_stock: 'In Stock',
  low_stock: 'Low Stock',
  out_of_stock: 'Out of Stock',
};

export const InventoryWorkspace: React.FC<InventoryWorkspaceProps> = ({
  items,
  loading,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InventoryRecord['status']>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryRecord | null>(null);
  const [form, setForm] = useState(EMPTY_INVENTORY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<InventoryRecord | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.itemName.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.supplier.toLowerCase().includes(q)
      );
    });
  }, [items, search, statusFilter]);

  const metrics = useMemo(() => {
    const totalUnits = items.reduce((sum, i) => sum + i.quantity, 0);
    const lowAlerts = items.filter((i) => i.status !== 'in_stock').length;
    const valuation = items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
    return { skus: items.length, totalUnits, lowAlerts, valuation };
  }, [items]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_INVENTORY_FORM);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (item: InventoryRecord) => {
    setEditing(item);
    setForm({
      sku: item.sku,
      itemName: item.itemName,
      category: item.category,
      quantity: item.quantity,
      reorderLevel: item.reorderLevel,
      unitPrice: item.unitPrice,
      supplier: item.supplier,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (editing) {
        await onUpdate(editing.id, form);
        setFeedback(`Updated inventory item "${form.itemName}".`);
      } else {
        await onCreate(form);
        setFeedback(`Added inventory item "${form.itemName}".`);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save inventory item.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await onDelete(deleteTarget.id);
      setFeedback(`Deleted SKU "${deleteTarget.sku}".`);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto p-6 bg-[#F8FAFC]">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-blue-700 text-xs font-semibold uppercase tracking-wider">
              <Package className="w-3.5 h-3.5" />
              Stock Control
            </div>
            <h1 className="text-xl font-bold text-slate-900 font-display mt-0.5">
              Inventory Management
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Track blank CR80 cards, lanyards, card holders, printer ribbons, and reorder thresholds.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Stock Item
          </button>
        </div>

        {feedback && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>{feedback}</span>
            <button type="button" onClick={() => setFeedback('')} className="text-emerald-700 hover:text-emerald-950">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Total SKUs
            </div>
            <div className="text-3xl font-bold text-slate-900 font-display tabular-nums mt-1">
              {metrics.skus}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Units on Hand
            </div>
            <div className="text-3xl font-bold text-blue-700 font-display tabular-nums mt-1">
              {metrics.totalUnits.toLocaleString()}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Low / Out Alerts
            </div>
            <div className="text-3xl font-bold text-amber-600 font-display tabular-nums mt-1">
              {metrics.lowAlerts}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Stock Valuation
            </div>
            <div className="text-2xl font-bold text-slate-900 font-display tabular-nums mt-1.5">
              {formatMoney(metrics.valuation)}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search SKU, item name, category, supplier..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg overflow-x-auto">
              {(['all', 'in_stock', 'low_stock', 'out_of_stock'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    statusFilter === st
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? 'All' : INVENTORY_STATUS_LABELS[st]}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">No inventory items found</p>
              <p className="text-xs text-slate-500">
                Add stock items to monitor quantities and automatic low-stock alerts.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">SKU</th>
                    <th className="py-2.5 px-4">Item &amp; Category</th>
                    <th className="py-2.5 px-4 text-right">Qty</th>
                    <th className="py-2.5 px-4 text-right">Reorder At</th>
                    <th className="py-2.5 px-4 text-right">Unit Price</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-blue-700">
                        {item.sku}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{item.itemName}</div>
                        <div className="text-[11px] text-slate-500">
                          {item.category}
                          {item.supplier ? ` · ${item.supplier}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {item.quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                        {item.reorderLevel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatMoney(item.unitPrice)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            item.status === 'in_stock'
                              ? 'text-emerald-700'
                              : item.status === 'low_stock'
                                ? 'text-amber-600'
                                : 'text-red-600'
                          }`}
                        >
                          {INVENTORY_STATUS_LABELS[item.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          title="Edit item"
                          className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50"
                        >
                          <Pencil className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          title="Delete item"
                          className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 font-display">
                {editing ? 'Edit Stock Item' : 'Add Stock Item'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3 max-h-[75vh] overflow-y-auto">
              {error && (
                <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Item Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={form.itemName}
                    onChange={(e) => setForm((p) => ({ ...p, itemName: e.target.value }))}
                    placeholder="e.g. Blank CR80 PVC Cards (Box of 500)"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">SKU Code</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={form.sku}
                    onChange={(e) => setForm((p) => ({ ...p, sku: e.target.value }))}
                    placeholder="Auto-generated if blank"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <input
                    type="text"
                    maxLength={60}
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    placeholder="PVC Card Stock, Lanyards, Ribbons..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    value={form.quantity}
                    onChange={(e) => setForm((p) => ({ ...p, quantity: Number(e.target.value) || 0 }))}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Reorder Level
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    value={form.reorderLevel}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, reorderLevel: Number(e.target.value) || 0 }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Unit Price (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.unitPrice}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, unitPrice: Number(e.target.value) || 0 }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Supplier</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={form.supplier}
                    onChange={(e) => setForm((p) => ({ ...p, supplier: e.target.value }))}
                    placeholder="Supplier name"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? 'Saving...' : editing ? 'Save Changes' : 'Add Item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title="Delete Inventory Item?"
          description={`Remove "${deleteTarget.itemName}" (${deleteTarget.sku}) from your inventory?`}
          busy={busy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </main>
  );
};

/* ============================================================================
   4. ORDER MANAGEMENT WORKSPACE
   ============================================================================ */
interface OrdersWorkspaceProps {
  orders: OrderRecord[];
  customers: CustomerRecord[];
  loading: boolean;
  onCreate: (
    payload: Omit<OrderRecord, 'id' | 'userId' | 'orderNumber' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdate: (
    id: string,
    payload: Omit<OrderRecord, 'id' | 'userId' | 'orderNumber' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const EMPTY_ORDER_FORM = {
  customerId: '',
  customerName: '',
  itemSummary: '',
  quantity: 100,
  totalAmount: 0,
  status: 'pending' as OrderStatus,
  dueDate: '',
  notes: '',
};

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  processing: 'Processing',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const OrdersWorkspace: React.FC<OrdersWorkspaceProps> = ({
  orders,
  customers,
  loading,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<OrderRecord | null>(null);
  const [form, setForm] = useState(EMPTY_ORDER_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<OrderRecord | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.itemSummary.toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  const metrics = useMemo(() => {
    const active = orders.filter((o) => o.status === 'pending' || o.status === 'processing').length;
    const completed = orders.filter((o) => o.status === 'completed').length;
    const revenue = orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    return { total: orders.length, active, completed, revenue };
  }, [orders]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_ORDER_FORM);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (o: OrderRecord) => {
    setEditing(o);
    setForm({
      customerId: o.customerId,
      customerName: o.customerName,
      itemSummary: o.itemSummary,
      quantity: o.quantity,
      totalAmount: o.totalAmount,
      status: o.status,
      dueDate: o.dueDate,
      notes: o.notes,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (editing) {
        await onUpdate(editing.id, form);
        setFeedback(`Updated order ${editing.orderNumber}.`);
      } else {
        await onCreate(form);
        setFeedback(`Created order for "${form.customerName}".`);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save order.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await onDelete(deleteTarget.id);
      setFeedback(`Deleted order ${deleteTarget.orderNumber}.`);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto p-6 bg-[#F8FAFC]">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-blue-700 text-xs font-semibold uppercase tracking-wider">
              <ShoppingCart className="w-3.5 h-3.5" />
              Order Pipeline
            </div>
            <h1 className="text-xl font-bold text-slate-900 font-display mt-0.5">
              Order Management
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Track customer print jobs, quantities, delivery dates, and fulfillment status.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            New Order
          </button>
        </div>

        {feedback && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>{feedback}</span>
            <button type="button" onClick={() => setFeedback('')} className="text-emerald-700 hover:text-emerald-950">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Total Orders
            </div>
            <div className="text-3xl font-bold text-slate-900 font-display tabular-nums mt-1">
              {metrics.total}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              In Progress
            </div>
            <div className="text-3xl font-bold text-blue-700 font-display tabular-nums mt-1">
              {metrics.active}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Completed
            </div>
            <div className="text-3xl font-bold text-emerald-700 font-display tabular-nums mt-1">
              {metrics.completed}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Active Value
            </div>
            <div className="text-2xl font-bold text-slate-900 font-display tabular-nums mt-1.5">
              {formatMoney(metrics.revenue)}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search order #, customer, item summary..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg overflow-x-auto">
              {(['all', 'pending', 'processing', 'completed', 'cancelled'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    statusFilter === st
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? 'All' : ORDER_STATUS_LABELS[st]}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">No orders found</p>
              <p className="text-xs text-slate-500">
                Create an order to track customer jobs, quantities, and due dates.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Order #</th>
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-4">Order Summary</th>
                    <th className="py-2.5 px-4 text-right">Qty</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                    <th className="py-2.5 px-4">Due Date</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-blue-700">
                        {o.orderNumber}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{o.customerName}</td>
                      <td className="py-3 px-4 text-slate-700 max-w-[260px] truncate">
                        {o.itemSummary}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {o.quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoney(o.totalAmount)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                        {o.dueDate || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            o.status === 'completed'
                              ? 'text-emerald-700'
                              : o.status === 'processing'
                                ? 'text-blue-700'
                                : o.status === 'pending'
                                  ? 'text-amber-600'
                                  : 'text-slate-400'
                          }`}
                        >
                          {ORDER_STATUS_LABELS[o.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(o)}
                          title="Edit order"
                          className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50"
                        >
                          <Pencil className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(o)}
                          title="Delete order"
                          className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 font-display">
                {editing ? `Edit Order ${editing.orderNumber}` : 'Create Order'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3 max-h-[75vh] overflow-y-auto">
              {error && (
                <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {customers.length > 0 && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Link Existing Customer (Optional)
                    </label>
                    <select
                      value={form.customerId}
                      onChange={(e) => {
                        const cid = e.target.value;
                        const match = customers.find((c) => c.id === cid);
                        setForm((p) => ({
                          ...p,
                          customerId: cid,
                          customerName: match ? match.company || match.fullName : p.customerName,
                        }));
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                    >
                      <option value="">-- Enter customer manually --</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.fullName} {c.company ? `(${c.company})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Customer / School Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={form.customerName}
                    onChange={(e) => setForm((p) => ({ ...p, customerName: e.target.value }))}
                    placeholder="e.g. St. Xavier's High School"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Order Item Summary <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={160}
                    value={form.itemSummary}
                    onChange={(e) => setForm((p) => ({ ...p, itemSummary: e.target.value }))}
                    placeholder="e.g. 500 PVC ID Cards + Printed Lanyards"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    max={1000000}
                    value={form.quantity}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, quantity: Number(e.target.value) || 1 }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Total Amount (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.totalAmount}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, totalAmount: Number(e.target.value) || 0 }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, status: e.target.value as OrderStatus }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="pending">Pending</option>
                    <option value="processing">Processing</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={form.notes}
                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Design instructions or dispatch details..."
                    className="w-full p-2.5 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600 resize-none"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? 'Saving...' : editing ? 'Save Changes' : 'Create Order'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title="Delete Order?"
          description={`Delete order ${deleteTarget.orderNumber} for "${deleteTarget.customerName}"?`}
          busy={busy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </main>
  );
};
