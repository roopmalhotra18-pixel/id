import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  Link2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import { SchoolBatch } from '../types';

interface ShareModalProps {
  batch: SchoolBatch;
  onClose: () => void;
  onTogglePause: () => void;
  onRegenerateToken: () => void;
  onOpenTeacherPreview: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  batch,
  onClose,
  onTogglePause,
  onRegenerateToken,
  onOpenTeacherPreview,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);

  const shareUrl = `${window.location.origin}/?portal=${encodeURIComponent(batch.shareToken)}`;

  const copyText = async (text: string, which: 'link' | 'invite') => {
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      document.body.removeChild(ta);
    }

    if (copied) {
      if (which === 'link') {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      } else {
        setCopiedInvite(true);
        setTimeout(() => setCopiedInvite(false), 2000);
      }
    }
  };

  const inviteMessage = `Hello,\n\nPlease use the official student intake portal below to submit and review student details for ${batch.schoolName} (${batch.batchName} · ${batch.academicYear}):\n\n${shareUrl}\n\nYou can check total submitted students and edit any entry directly from the roster list on that page.`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 font-display">
              Share Teacher Intake Link
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Teachers see only the student data form &amp; editable roster—never your ID card
              designs or studio tools.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <div className="text-xs font-medium text-slate-700 mb-1.5">
              Dedicated Portal URL for {batch.schoolName}
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1 h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 flex items-center gap-2 min-w-0">
                <Link2 className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full bg-transparent text-xs font-mono text-slate-800 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => copyText(shareUrl, 'link')}
                className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Copied' : 'Copy Link'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyText(inviteMessage, 'invite')}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
            >
              {copiedInvite ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-500" />
              )}
              {copiedInvite ? 'Invitation Copied' : 'Copy Ready-to-Send Message'}
            </button>

            <button
              type="button"
              onClick={onOpenTeacherPreview}
              className="h-9 px-3.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100/70 text-xs font-semibold text-blue-900 inline-flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              Preview Teacher View
            </button>

            <a
              href={shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
              Open Link
            </a>
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onTogglePause}
              className={`h-9 px-3.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 ${
                batch.formPaused
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              {batch.formPaused ? (
                <>
                  <PlayCircle className="w-3.5 h-3.5" />
                  Resume Form Intake
                </>
              ) : (
                <>
                  <PauseCircle className="w-3.5 h-3.5" />
                  Pause Submissions
                </>
              )}
            </button>

            {confirmRegen ? (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-600">Old link stops working:</span>
                <button
                  type="button"
                  onClick={() => {
                    onRegenerateToken();
                    setConfirmRegen(false);
                  }}
                  className="h-8 px-3 rounded-md bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRegen(false)}
                  className="h-8 px-2.5 rounded-md border border-slate-200 text-xs text-slate-600"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmRegen(true)}
                className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Regenerate Link
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
