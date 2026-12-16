import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileDown,
  FileJson,
  FileSpreadsheet,
  FolderArchive,
  Upload,
} from 'lucide-react';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { SchoolBatch, StudentRecord } from '../types';

interface ImportWorkspaceProps {
  batch: SchoolBatch;
  authHeaders: Record<string, string>;
  onBatchUpdated: (updated: SchoolBatch) => void;
  onSessionExpired: () => void;
  onExportCsv: () => void;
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

export const ImportWorkspace: React.FC<ImportWorkspaceProps> = ({
  batch,
  authHeaders,
  onBatchUpdated,
  onSessionExpired,
  onExportCsv,
}) => {
  const [stagedRows, setStagedRows] = useState<ParsedStudentRow[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [busy, setBusy] = useState(false);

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
        Phone: '+1 (415) 602-8814',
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
      const rawList = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.students) ? parsed.students : [];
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
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Bulk import failed.');
      onBatchUpdated(body.batch as SchoolBatch);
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
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Failed to match photos.');
      onBatchUpdated(body.batch as SchoolBatch);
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
              Import &amp; Batch Data — {batch.schoolName}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Bring in school spreadsheets, teacher JSON backups, or bulk portrait ZIPs matched by
              ID / Roll Number.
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
              Export Roster CSV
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
              <label className="cursor-pointer w-full h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors">
                <Upload className="w-3.5 h-3.5" />
                Upload Excel / CSV
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  disabled={busy}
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
            <label className="cursor-pointer w-full h-9 px-3 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors">
              <Upload className="w-3.5 h-3.5" />
              Import Teacher JSON
              <input
                type="file"
                accept=".json,application/json"
                disabled={busy}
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
            <label className="cursor-pointer w-full h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors">
              <Upload className="w-3.5 h-3.5 text-blue-700" />
              {busy ? 'Processing ZIP...' : 'Upload Photos ZIP'}
              <input
                type="file"
                accept=".zip,application/zip"
                disabled={busy}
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
