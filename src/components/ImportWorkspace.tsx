import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  FileDown,
  FileJson,
  FileSpreadsheet,
  FolderArchive,
  Lock,
  Phone,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import {
  CustomerRecord,
  RestoreBackupSummary,
  SchoolBatch,
  UserBackupPayload,
} from '../types';
import { parseApiJson } from '../utils/apiClient';

interface ImportWorkspaceProps {
  batch: SchoolBatch;
  allBatches: SchoolBatch[];
  customers: CustomerRecord[];
  lastBackupAt?: string;
  supportPhone: string;
  authHeaders: Record<string, string>;
  onBatchUpdated: (updated: SchoolBatch) => void;
  onBackupRestored: (summary: RestoreBackupSummary) => void;
  onDownloadFullBackup: () => Promise<void>;
  backupBusy?: boolean;
  onSessionExpired: () => void;
  onExportCsv: () => void;
  onExportCustomersCsv: () => void;
  trialExpired?: boolean;
  onOpenPlans?: () => void;
}

interface ParsedStudentRow {
  fullName: string;
  className: string;
  rollNumber: string;
  fatherName: string;
  motherName: string;
  dob: string;
  bloodGroup: string;
  phone: string;
  address: string;
  photoUrl?: string;
  submittedBy?: string;
}

interface ParsedBackupPreview {
  fileName: string;
  exportedAt: string;
  sourceEmail: string;
  batchesCount: number;
  studentsCount: number;
  customersCount: number;
  payload: UserBackupPayload | Record<string, unknown>;
}

function normalizeHeaderKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function mapRawRowToStudent(raw: Record<string, unknown>): ParsedStudentRow | null {
  const entries = Object.entries(raw);
  const pick = (candidates: string[]): string => {
    for (const [k, v] of entries) {
      const nk = normalizeHeaderKey(k);
      if (candidates.some((c) => nk === c || nk.includes(c))) {
        return String(v ?? '').trim();
      }
    }
    return '';
  };

  const fullName = pick(['fullname', 'studentname', 'name']);
  const className = pick(['classname', 'class', 'grade', 'section']);
  if (!fullName) return null;

  return {
    fullName,
    className: className || 'General',
    rollNumber: pick(['rollnumber', 'rollno', 'roll', 'idnumber', 'idno', 'admission']),
    fatherName: pick(['fathername', 'father']),
    motherName: pick(['mothername', 'mother']),
    dob: pick(['dob', 'dateofbirth', 'birthdate', 'birth']),
    bloodGroup: pick(['bloodgroup', 'blood']),
    phone: pick(['phone', 'mobile', 'contact', 'guardianphone']),
    address: pick(['address', 'residence', 'city']),
    photoUrl: typeof raw.photoUrl === 'string' ? raw.photoUrl : '',
    submittedBy: typeof raw.submittedBy === 'string' ? raw.submittedBy : 'Bulk Import',
  };
}

async function compressZipImageBlob(blob: Blob): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(blob);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image'));
    el.src = dataUrl;
  });

  const maxDim = 480;
  const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * ratio));
  const h = Math.max(1, Math.round(img.height * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.84);
}

function formatDateTime(iso?: string): string {
  if (!iso) return 'Not backed up yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not backed up yet';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ImportWorkspace: React.FC<ImportWorkspaceProps> = ({
  batch,
  allBatches,
  customers,
  lastBackupAt,
  supportPhone,
  authHeaders,
  onBatchUpdated,
  onBackupRestored,
  onDownloadFullBackup,
  backupBusy = false,
  onSessionExpired,
  onExportCsv,
  onExportCustomersCsv,
  trialExpired = false,
  onOpenPlans,
}) => {
  const [stagedRows, setStagedRows] = useState<ParsedStudentRow[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  const [restorePreview, setRestorePreview] = useState<ParsedBackupPreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [restoring, setRestoring] = useState(false);
  const [restoreSummary, setRestoreSummary] = useState<RestoreBackupSummary | null>(null);

  const totalStudentsCount = useMemo(
    () => allBatches.reduce((sum, b) => sum + b.students.length, 0),
    [allBatches]
  );

  const downloadExcelTemplate = () => {
    const ws = XLSX.utils.json_to_sheet([
      {
        'Full Name': 'Aarav Malhotra',
        Class: 'Grade 10 - A',
        'Roll Number': 'SX-2026-101',
        'Father Name': 'Rajesh Malhotra',
        'Mother Name': 'Meera Malhotra',
        DOB: '2010-08-14',
        'Blood Group': 'O+',
        Phone: '+91 98765 43210',
        Address: '42 Crescent Maple Road',
      },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    XLSX.writeFile(wb, 'CardCraft_Student_Import_Template.xlsx');
  };

  const handleSpreadsheetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
      const mapped = rawRows.map(mapRawRowToStudent).filter((r): r is ParsedStudentRow => r !== null);
      if (mapped.length === 0) {
        throw new Error('No valid student rows found. Ensure a "Full Name" column is present.');
      }
      setStagedRows(mapped);
      setStatusMsg({
        type: 'success',
        text: `Parsed ${mapped.length} student rows from ${file.name}. Review below and click Import.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to read spreadsheet.',
      });
    }
  };

  const handleTeacherJsonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawList = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.students)
          ? parsed.students
          : [];
      const mapped = rawList
        .map((r: Record<string, unknown>) => mapRawRowToStudent(r))
        .filter((r: ParsedStudentRow | null): r is ParsedStudentRow => r !== null);
      if (mapped.length === 0) {
        throw new Error('JSON file does not contain valid student records.');
      }
      await commitBulkImport(mapped, `Imported ${mapped.length} teacher JSON entries.`);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Invalid teacher JSON file.',
      });
    }
  };

  const commitBulkImport = async (rows: ParsedStudentRow[], successText?: string) => {
    if (rows.length === 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/studio/batches/${encodeURIComponent(batch.id)}/students/bulk`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ students: rows }),
        }
      );
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const body = await parseApiJson<{
        batch?: SchoolBatch;
        added?: number;
        updated?: number;
        error?: string;
      }>(res);
      if (!res.ok || !body.batch) throw new Error(body.error || 'Bulk import failed.');
      onBatchUpdated(body.batch);
      setStagedRows([]);
      setStatusMsg({
        type: 'success',
        text:
          successText ||
          `Imported ${body.added} new records and updated ${body.updated} existing records.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Bulk import failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePhotosZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const zip = await JSZip.loadAsync(file);
      const entries: { rollNumber: string; photoUrl: string }[] = [];
      const files = Object.values(zip.files);
      for (const entry of files) {
        if (entry.dir) continue;
        const lower = entry.name.toLowerCase();
        if (!/\.(jpe?g|png|webp)$/i.test(lower)) continue;
        const baseName = entry.name.split('/').pop() || '';
        const rollStem = baseName.replace(/\.[^/.]+$/, '').trim();
        if (!rollStem) continue;
        const blob = await entry.async('blob');
        const photoUrl = await compressZipImageBlob(blob);
        entries.push({ rollNumber: rollStem, photoUrl });
      }
      if (entries.length === 0) {
        throw new Error('No JPG/PNG/WebP images found inside the ZIP archive.');
      }

      const res = await fetch(`/api/studio/batches/${encodeURIComponent(batch.id)}/photos`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ photos: entries }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const body = await parseApiJson<{ batch?: SchoolBatch; matched?: number; error?: string }>(res);
      if (!res.ok || !body.batch) throw new Error(body.error || 'Failed to match photos.');
      onBatchUpdated(body.batch);
      setStatusMsg({
        type: 'success',
        text: `Matched and attached ${body.matched} portrait photos out of ${entries.length} images.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to process photos ZIP.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusMsg(null);
    setRestoreSummary(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Backup file must be a valid JSON object.');
      }

      // Support full user backup OR single-batch backup JSON cleanly
      let batchesArr: unknown[] = [];
      let customersArr: unknown[] = [];
      if (Array.isArray(parsed.batches) || Array.isArray(parsed.customers)) {
        batchesArr = Array.isArray(parsed.batches) ? parsed.batches : [];
        customersArr = Array.isArray(parsed.customers) ? parsed.customers : [];
      } else if (typeof parsed.schoolName === 'string' && Array.isArray(parsed.students)) {
        batchesArr = [parsed];
      } else {
        throw new Error(
          'Unrecognized backup structure. Upload a CardCraft Studio full backup (.json) or batch backup file.'
        );
      }

      if (batchesArr.length === 0 && customersArr.length === 0) {
        throw new Error('Backup file contains 0 batches and 0 customers.');
      }

      const studentsCount = batchesArr.reduce<number>((sum, b) => {
        if (b && typeof b === 'object' && Array.isArray((b as { students?: unknown[] }).students)) {
          return sum + (b as { students: unknown[] }).students.length;
        }
        return sum;
      }, 0);

      const userMeta =
        parsed.user && typeof parsed.user === 'object'
          ? (parsed.user as Record<string, unknown>)
          : {};

      setRestorePreview({
        fileName: file.name,
        exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
        sourceEmail: typeof userMeta.email === 'string' ? userMeta.email : '',
        batchesCount: batchesArr.length,
        studentsCount,
        customersCount: customersArr.length,
        payload: {
          customers: customersArr,
          batches: batchesArr,
        },
      });
    } catch (err) {
      setRestorePreview(null);
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to parse backup JSON file.',
      });
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    setRestoring(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/studio/backup/restore', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          mode: restoreMode,
          backup: restorePreview.payload,
        }),
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await parseApiJson<Partial<RestoreBackupSummary> & { error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Backup restore failed.');
      }
      const summary = data as RestoreBackupSummary;
      setRestoreSummary(summary);
      setRestorePreview(null);
      onBackupRestored(summary);
      setStatusMsg({
        type: 'success',
        text: `Restored ${summary.batchesRestored} batches, ${summary.studentsRestored} students, and ${summary.customersRestored} customers with fresh Teacher Intake links.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Backup restore failed.',
      });
    } finally {
      setRestoring(false);
    }
  };

  const downloadBatchJsonBackup = () => {
    const blob = new Blob([JSON.stringify(batch, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${batch.schoolName.replace(/[^a-zA-Z0-9]+/g, '_')}_Backup.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <main className="flex-1 overflow-y-auto p-6 bg-[#F8FAFC]">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 font-display">
              Import, Export &amp; Backup — {batch.schoolName}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Download full private workspace backups, export Excel-ready CSV spreadsheets, or
              import rosters and portrait photos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportCsv}
              disabled={batch.students.length === 0}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <FileDown className="w-3.5 h-3.5 text-blue-700" />
              Export Students (CSV)
            </button>
            <button
              type="button"
              onClick={onExportCustomersCsv}
              disabled={customers.length === 0}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <FileDown className="w-3.5 h-3.5 text-blue-700" />
              Export Customers (CSV)
            </button>
            <button
              type="button"
              onClick={downloadBatchJsonBackup}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5"
            >
              <FileJson className="w-3.5 h-3.5 text-blue-700" />
              Batch Backup JSON
            </button>
          </div>
        </div>

        {trialExpired && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-red-900">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  1-Day Trial Expired — Subscribe to Continue ($13/mo or $116/yr)
                </div>
                <p className="mt-0.5 text-red-800">
                  Bulk imports and workspace restores are paused. Your{' '}
                  <strong>Download Full Backup (.json)</strong> and <strong>CSV Exports</strong>{' '}
                  above and below remain unlocked.
                </p>
              </div>
            </div>
            {onOpenPlans && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="h-8 px-3.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold shrink-0"
              >
                Subscribe ($13/mo or $116/yr)
              </button>
            )}
          </div>
        )}

        {statusMsg && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              statusMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {statusMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Full Workspace Backup & Restore Card */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-blue-700 text-xs font-semibold uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4" />
                Private Account Backup &amp; Recovery
              </div>
              <h2 className="text-base font-bold text-slate-900 font-display">
                Full Workspace Backup &amp; Restore (.json)
              </h2>
              <p className="text-xs text-slate-500 max-w-2xl">
                Exports your private customers, all school batches, student records, portrait
                photos, and ID card templates into a timestamped backup file scoped to your
                account.
              </p>
            </div>

            <div className="text-right text-xs">
              <div className="text-slate-500">Last Backup</div>
              <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                {formatDateTime(lastBackupAt)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">School Batches</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                {allBatches.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Student Records</div>
              <div className="text-lg font-bold text-blue-700 tabular-nums mt-0.5">
                {totalStudentsCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Customers</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                {customers.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Recovery Helpline</div>
              <a
                href={`tel:${supportPhone}`}
                className="text-sm font-bold font-mono text-blue-700 hover:underline inline-flex items-center gap-1 mt-1"
              >
                <Phone className="w-3.5 h-3.5" />
                {supportPhone}
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Download Full Backup */}
            <div className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3 bg-slate-50/50">
              <div>
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm font-display">
                  <DatabaseBackup className="w-4 h-4 text-blue-700" />
                  Export Full Account Backup
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Saves `cardcraft-backup-YYYY-MM-DD.json` with all your customers, batches,
                  students, photos, and card designs.
                </p>
              </div>
              <button
                type="button"
                disabled={backupBusy}
                onClick={onDownloadFullBackup}
                className="w-full h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
              >
                <FileDown className="w-3.5 h-3.5" />
                {backupBusy ? 'Preparing Backup...' : 'Download Full Backup (.json)'}
              </button>
            </div>

            {/* Restore From Backup */}
            <div className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3 bg-slate-50/50">
              <div>
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm font-display">
                  <RotateCcw className="w-4 h-4 text-blue-700" />
                  Restore from Backup (.json)
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Upload a saved `.json` backup to merge with existing records or replace your
                  workspace, regenerating valid Teacher Intake links.
                </p>
              </div>
              <label
                className={`w-full h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  trialExpired
                    ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    : 'cursor-pointer bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {trialExpired ? <Lock className="w-3.5 h-3.5" /> : <Upload className="w-3.5 h-3.5" />}
                {trialExpired ? 'Restore Locked (Subscribe to Unlock)' : 'Restore from Backup (.json)'}
                <input
                  type="file"
                  accept=".json,application/json"
                  disabled={restoring || trialExpired}
                  onChange={handleBackupFileSelected}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Restore Preview & Mode Confirmation */}
          {restorePreview && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 font-display">
                    Ready to Restore: {restorePreview.fileName}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                    Contains {restorePreview.batchesCount} batches · {restorePreview.studentsCount}{' '}
                    students · {restorePreview.customersCount} customers
                    {restorePreview.exportedAt
                      ? ` · Exported ${formatDateTime(restorePreview.exportedAt)}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRestorePreview(null)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  className={`cursor-pointer rounded-xl border p-3 flex items-start gap-2.5 bg-white transition-colors ${
                    restoreMode === 'merge'
                      ? 'border-blue-600 ring-1 ring-blue-600'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="restoreMode"
                    value="merge"
                    checked={restoreMode === 'merge'}
                    onChange={() => setRestoreMode('merge')}
                    className="mt-0.5 accent-blue-700"
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Merge with existing records
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Keeps current batches &amp; customers and adds restored batches with fresh
                      Teacher Intake links.
                    </div>
                  </div>
                </label>

                <label
                  className={`cursor-pointer rounded-xl border p-3 flex items-start gap-2.5 bg-white transition-colors ${
                    restoreMode === 'replace'
                      ? 'border-blue-600 ring-1 ring-blue-600'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="restoreMode"
                    value="replace"
                    checked={restoreMode === 'replace'}
                    onChange={() => setRestoreMode('replace')}
                    className="mt-0.5 accent-blue-700"
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Replace current user records
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Replaces only your current workspace records with this backup without touching
                      any other user.
                    </div>
                  </div>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => setRestorePreview(null)}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={restoring}
                  onClick={handleConfirmRestore}
                  className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {restoring ? 'Restoring Workspace...' : 'Confirm & Restore Data'}
                </button>
              </div>
            </div>
          )}

          {/* Post-Restore Summary */}
          {restoreSummary && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-900">
              <div>
                <div className="font-semibold">
                  Restore Complete (
                  {restoreSummary.mode === 'replace' ? 'Replaced Workspace' : 'Merged Records'})
                </div>
                <div className="mt-0.5 tabular-nums">
                  Batches restored: <strong>{restoreSummary.batchesRestored}</strong> · Students
                  restored: <strong>{restoreSummary.studentsRestored}</strong> · Customers
                  restored: <strong>{restoreSummary.customersRestored}</strong>
                </div>
              </div>
              <span className="text-[11px] font-medium text-emerald-800">
                New Teacher Intake Portal links are ready.
              </span>
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card 1: Excel / CSV Import */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-blue-700">
                <FileSpreadsheet className="w-4 h-4" />
                <h2 className="text-sm font-semibold text-slate-900 font-display">
                  Excel / CSV Roster
                </h2>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Upload `.xlsx`, `.xls`, or `.csv` files. Existing ID / Roll numbers are updated
                automatically without duplicates.
              </p>
            </div>
            <div className="space-y-2">
              <label
                className={`w-full h-9 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  trialExpired
                    ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    : 'cursor-pointer bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {trialExpired ? <Lock className="w-3.5 h-3.5" /> : <Upload className="w-3.5 h-3.5" />}
                {trialExpired ? 'Import Locked (Trial Expired)' : 'Upload Excel / CSV'}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  disabled={busy || trialExpired}
                  onChange={handleSpreadsheetUpload}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={downloadExcelTemplate}
                className="w-full h-8 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
              >
                Download Sample Template (.xlsx)
              </button>
            </div>
          </div>

          {/* Card 2: Teacher Portal JSON Import */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-blue-700">
                <FileJson className="w-4 h-4" />
                <h2 className="text-sm font-semibold text-slate-900 font-display">
                  Teacher JSON File
                </h2>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Import `_students.json` files exported offline by school teachers, including
                embedded portrait photos.
              </p>
            </div>
            <label
              className={`w-full h-9 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                trialExpired
                  ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                  : 'cursor-pointer border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700'
              }`}
            >
              {trialExpired ? <Lock className="w-3.5 h-3.5" /> : <Upload className="w-3.5 h-3.5" />}
              {trialExpired ? 'Import Locked' : 'Import Teacher JSON'}
              <input
                type="file"
                accept=".json,application/json"
                disabled={busy || trialExpired}
                onChange={handleTeacherJsonUpload}
                className="hidden"
              />
            </label>
          </div>

          {/* Card 3: Bulk Photos ZIP */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-blue-700">
                <FolderArchive className="w-4 h-4" />
                <h2 className="text-sm font-semibold text-slate-900 font-display">
                  Bulk Photos ZIP
                </h2>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Name each photo by Roll / ID number (e.g. `SX-2026-0412.jpg`), zip the folder, and
                match all portraits in one click.
              </p>
            </div>
            <label
              className={`w-full h-9 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                trialExpired
                  ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                  : 'cursor-pointer border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-800'
              }`}
            >
              {trialExpired ? (
                <Lock className="w-3.5 h-3.5" />
              ) : (
                <Upload className="w-3.5 h-3.5 text-blue-700" />
              )}
              {trialExpired ? 'Photos ZIP Locked' : busy ? 'Processing ZIP...' : 'Upload Photos ZIP'}
              <input
                type="file"
                accept=".zip,application/zip"
                disabled={busy || trialExpired}
                onChange={handlePhotosZipUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Staged Excel Preview Table */}
        {stagedRows.length > 0 && (
          <div className="bg-white border border-blue-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 font-display">
                  Preview Parsed Records ({stagedRows.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Verify columns mapped correctly before merging into {batch.schoolName}.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStagedRows([])}
                  className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Discard
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => commitBulkImport(stagedRows)}
                  className="h-8 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {busy ? 'Importing...' : `Confirm Import (${stagedRows.length})`}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Full Name</th>
                    <th className="py-2.5 px-4">Class</th>
                    <th className="py-2.5 px-4">Roll / ID</th>
                    <th className="py-2.5 px-4">Father Name</th>
                    <th className="py-2.5 px-4">Phone</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stagedRows.slice(0, 60).map((row, idx) => (
                    <tr key={`${row.rollNumber}-${idx}`} className="hover:bg-slate-50/80">
                      <td className="py-2 px-4 font-medium text-slate-900">{row.fullName}</td>
                      <td className="py-2 px-4 text-slate-600">{row.className}</td>
                      <td className="py-2 px-4 font-mono tabular-nums text-blue-700">
                        {row.rollNumber || 'Auto'}
                      </td>
                      <td className="py-2 px-4 text-slate-600">{row.fatherName || '—'}</td>
                      <td className="py-2 px-4 font-mono tabular-nums text-slate-600">
                        {row.phone || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
