import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Headphones,
  MessageSquare,
  Phone,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { SUPPORT_HOURS, SUPPORT_PHONE } from '../defaults';
import { SupportTicket, SupportTicketStatus } from '../types';

interface SupportDeskWorkspaceProps {
  tickets: SupportTicket[];
  loading: boolean;
  onUpdateTicket: (
    ticketId: string,
    patch: { status?: SupportTicketStatus; studioNote?: string }
  ) => Promise<void>;
  onDeleteTicket: (ticketId: string) => Promise<void>;
  onOpenNewTicketModal: () => void;
}

const STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
};

const SOURCE_LABELS: Record<SupportTicket['source'], string> = {
  teacher_portal: 'Teacher Portal',
  studio: 'Editor Studio',
  login_gate: 'Login Gate',
};

export const SupportDeskWorkspace: React.FC<SupportDeskWorkspaceProps> = ({
  tickets,
  loading,
  onUpdateTicket,
  onDeleteTicket,
  onOpenNewTicketModal,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | SupportTicketStatus>('all');
  const [search, setSearch] = useState('');
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const counts = useMemo(() => {
    return {
      open: tickets.filter((t) => t.status === 'open').length,
      in_progress: tickets.filter((t) => t.status === 'in_progress').length,
      resolved: tickets.filter((t) => t.status === 'resolved').length,
    };
  }, [tickets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.ticketCode.toLowerCase().includes(q) ||
        t.requesterName.toLowerCase().includes(q) ||
        t.schoolName.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.phoneOrEmail.toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, search]);

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_PHONE);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleStatusChange = async (ticket: SupportTicket, status: SupportTicketStatus) => {
    setSavingId(ticket.id);
    try {
      await onUpdateTicket(ticket.id, { status });
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveNote = async (ticket: SupportTicket) => {
    const draft = noteDrafts[ticket.id] ?? ticket.studioNote;
    setSavingId(ticket.id);
    try {
      await onUpdateTicket(ticket.id, { studioNote: draft });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto p-6 bg-[#F8FAFC]">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Helpline & Support Desk Header */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-blue-700">
              <Headphones className="w-4 h-4" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                Customer Support System
              </span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 font-display">
              Helpline &amp; Incoming Support Requests
            </h1>
            <p className="text-xs text-slate-500">
              Official Support Number:{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {SUPPORT_PHONE}
              </span>{' '}
              · {SUPPORT_HOURS}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`tel:${SUPPORT_PHONE}`}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5 text-blue-700" />
              Call {SUPPORT_PHONE}
            </a>
            <a
              href={`https://wa.me/91${SUPPORT_PHONE}`}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-700 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              WhatsApp Support
            </a>
            <button
              type="button"
              onClick={handleCopyPhone}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {copiedPhone ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                  Copy Number
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenNewTicketModal}
              className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New Ticket
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Open Requests
            </div>
            <div className="text-3xl font-bold text-blue-700 font-display tabular-nums mt-1">
              {counts.open}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              In Progress
            </div>
            <div className="text-3xl font-bold text-amber-600 font-display tabular-nums mt-1">
              {counts.in_progress}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Resolved
            </div>
            <div className="text-3xl font-bold text-emerald-700 font-display tabular-nums mt-1">
              {counts.resolved}
            </div>
          </div>
        </div>

        {/* Ticket Queue */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search code, name, school, subject..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'open', label: 'Open' },
                  { id: 'in_progress', label: 'In Progress' },
                  { id: 'resolved', label: 'Resolved' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-16 bg-slate-100 rounded-xl animate-pulse" />
              <div className="h-16 bg-slate-100 rounded-xl animate-pulse" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">No support requests found</p>
              <p className="text-xs text-slate-500">
                Tickets submitted from the Teacher Portal, Login Gate, or Studio appear here.
                Customers can also reach you directly at{' '}
                <span className="font-mono font-semibold text-slate-800">{SUPPORT_PHONE}</span>.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((ticket) => {
                const draftNote = noteDrafts[ticket.id] ?? ticket.studioNote;
                const noteChanged = draftNote !== ticket.studioNote;
                return (
                  <div key={ticket.id} className="p-5 space-y-3 hover:bg-slate-50/50">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono tabular-nums font-semibold text-blue-700">
                            {ticket.ticketCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{SOURCE_LABELS[ticket.source]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700">{ticket.schoolName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {new Date(ticket.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900">{ticket.subject}</h3>
                        <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
                          {ticket.message}
                        </p>
                        <div className="text-xs text-slate-500 pt-0.5">
                          From <span className="font-medium text-slate-800">{ticket.requesterName}</span>{' '}
                          ·{' '}
                          <span className="font-mono text-slate-700">{ticket.phoneOrEmail}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Status for ${ticket.ticketCode}`}
                          disabled={savingId === ticket.id}
                          value={ticket.status}
                          onChange={(e) =>
                            handleStatusChange(ticket, e.target.value as SupportTicketStatus)
                          }
                          className={`h-8 px-2.5 rounded-lg border text-xs font-semibold focus:outline-none ${
                            ticket.status === 'resolved'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : ticket.status === 'in_progress'
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : 'border-blue-200 bg-blue-50 text-blue-800'
                          }`}
                        >
                          {(['open', 'in_progress', 'resolved'] as SupportTicketStatus[]).map(
                            (st) => (
                              <option key={st} value={st}>
                                {STATUS_LABELS[st]}
                              </option>
                            )
                          )}
                        </select>
                        <button
                          type="button"
                          onClick={() => onDeleteTicket(ticket.id)}
                          title="Delete ticket"
                          className="h-8 w-8 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        maxLength={600}
                        placeholder="Add studio follow-up or resolution note..."
                        value={draftNote}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                        }
                        className="flex-1 min-w-[220px] h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                      />
                      {noteChanged && (
                        <button
                          type="button"
                          disabled={savingId === ticket.id}
                          onClick={() => handleSaveNote(ticket)}
                          className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                        >
                          Save Note
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </main>
  );
};
