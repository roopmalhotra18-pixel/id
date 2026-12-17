import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Headphones,
  MessageSquare,
  Phone,
  Send,
  X,
} from 'lucide-react';
import { SUPPORT_HOURS, SUPPORT_PHONE } from '../defaults';
import { SupportCategory, SupportSource } from '../types';
import { parseApiJson } from '../utils/apiClient';

interface SupportModalProps {
  source: SupportSource;
  schoolName?: string;
  shareToken?: string;
  authToken?: string;
  supportPhone?: string;
  onClose: () => void;
  onTicketCreated?: () => void;
}

const CATEGORY_OPTIONS: { value: SupportCategory; label: string }[] = [
  { value: 'portal_help', label: 'Teacher Form & Photo Help' },
  { value: 'card_design', label: 'ID Card Layout & Copyright' },
  { value: 'bulk_import', label: 'Excel / ZIP Bulk Import' },
  { value: 'print_export', label: '300-DPI PNG / PDF Print Export' },
  { value: 'billing_account', label: 'Studio License & Account' },
  { value: 'other', label: 'General Question' },
];

export const SupportModal: React.FC<SupportModalProps> = ({
  source,
  schoolName = 'General Inquiry',
  shareToken,
  authToken,
  supportPhone = SUPPORT_PHONE,
  onClose,
  onTicketCreated,
}) => {
  const [requesterName, setRequesterName] = useState('');
  const [phoneOrEmail, setPhoneOrEmail] = useState('');
  const [category, setCategory] = useState<SupportCategory>(
    source === 'teacher_portal' ? 'portal_help' : 'card_design'
  );
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText(supportPhone);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch('/api/support/tickets', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          source,
          schoolName,
          shareToken,
          requesterName,
          phoneOrEmail,
          category,
          subject,
          message,
        }),
      });
      const body = await parseApiJson<{ ticket?: { ticketCode?: string }; error?: string }>(res);
      if (!res.ok) {
        throw new Error(body.error || 'Could not submit support request.');
      }
      setCreatedCode(body.ticket?.ticketCode || 'SUP-OK');
      setSubject('');
      setMessage('');
      onTicketCreated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send support ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickTips =
    source === 'teacher_portal'
      ? [
          {
            q: 'How do I fix a student typo after submitting?',
            a: 'Locate the student in the Submitted Roster on the right and click Edit to update any field or photo.',
          },
          {
            q: 'Which photo format works best?',
            a: 'Use a clear front-facing portrait photo from your gallery or live camera; photos are auto-sized automatically.',
          },
        ]
      : [
          {
            q: 'How do teacher entries reach Card Studio?',
            a: 'New submissions sync every 10 seconds, or click Sync in the top bar for instant refresh.',
          },
          {
            q: 'How do I add a copyright notice on ID cards?',
            a: 'Click © Copyright in the Formatting Ribbon or configure size, placement, and watermark opacity in the Bg & © tab.',
          },
        ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Headphones className="w-4 h-4 text-blue-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 font-display">
                Customer Support Desk
              </h2>
              <p className="text-xs text-slate-500">
                Direct helpline · Submit a support ticket · {SUPPORT_HOURS}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close support dialog"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Direct Helpline Strip */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Support Helpline Number
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {supportPhone}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Call or message for urgent ID card printing, portal setup, or account help
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`tel:${supportPhone}`}
                className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Phone className="w-3.5 h-3.5" />
                Call {supportPhone}
              </a>
              <a
                href={`https://wa.me/91${supportPhone.replace(/\D/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                WhatsApp
              </a>
              <button
                type="button"
                onClick={handleCopyPhone}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                {copiedPhone ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Ticket Submission Form or Confirmation */}
          {createdCode ? (
            <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Support Ticket Logged ({createdCode})
              </div>
              <p className="text-xs text-emerald-800 leading-relaxed">
                Your request has been saved to the studio support queue. For immediate assistance,
                you can also call or WhatsApp <span className="font-mono font-semibold">{supportPhone}</span>{' '}
                and mention reference <span className="font-mono font-semibold">{createdCode}</span>.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setCreatedCode(null)}
                  className="h-8 px-3 rounded-lg border border-emerald-300 bg-white text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  Submit Another Request
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 font-display">
                  Send a Support Request
                </h3>
                {schoolName && (
                  <span className="text-xs text-slate-500 truncate max-w-[220px]">
                    {schoolName}
                  </span>
                )}
              </div>

              {error && (
                <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Your Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    placeholder="e.g. Priya Sharma"
                    value={requesterName}
                    onChange={(e) => setRequesterName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Phone or Email <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    placeholder="Your mobile number or email"
                    value={phoneOrEmail}
                    onChange={(e) => setPhoneOrEmail(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Topic</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupportCategory)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Subject <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    placeholder="Brief summary of the issue"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Details <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={1200}
                  placeholder="Describe how we can help you..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full p-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {submitting ? 'Sending...' : 'Submit Ticket'}
                </button>
              </div>
            </form>
          )}

          {/* Quick Help Tips */}
          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">Quick Help Answers</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {quickTips.map((tip) => (
                <div
                  key={tip.q}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1"
                >
                  <div className="text-xs font-semibold text-slate-900">{tip.q}</div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{tip.a}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
