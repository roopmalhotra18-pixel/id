import React, { useState } from 'react';
import { Archive, Download, FileText, Printer, X } from 'lucide-react';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import { CARD_DIMENSIONS } from '../defaults';
import { SchoolBatch } from '../types';
import { renderCardToPngDataUrl } from '../utils/imageHelper';
import { IdCardPreview } from './IdCardPreview';

interface PrintSheetModalProps {
  batch: SchoolBatch;
  onClose: () => void;
}

export const PrintSheetModal: React.FC<PrintSheetModalProps> = ({ batch, onClose }) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(batch.students.map((s) => s.id))
  );
  const [exportStatus, setExportStatus] = useState('');
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);

  const selectedStudents = batch.students.filter((s) => selectedIds.has(s.id));
  const dim = CARD_DIMENSIONS[batch.template.sizePreset];

  const toggleStudent = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedIds.size === batch.students.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(batch.students.map((s) => s.id)));
    }
  };

  const triggerDownload = (href: string, filename: string) => {
    const link = document.createElement('a');
    link.download = filename;
    link.href = href;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadClassZip = async () => {
    if (selectedStudents.length === 0) return;
    setExportStatus('zip');
    setProgress({ current: 0, total: selectedStudents.length });
    try {
      const zip = new JSZip();
      for (let i = 0; i < selectedStudents.length; i++) {
        const student = selectedStudents[i];
        const dataUrl = await renderCardToPngDataUrl(batch.template, student);
        const base64 = dataUrl.split(',')[1];
        const classFolder = (student.className || 'Unassigned')
          .replace(/[^a-zA-Z0-9_-]+/g, '_')
          .slice(0, 40);
        const safeName = `${student.rollNumber}_${student.fullName}`
          .replace(/[^a-zA-Z0-9_-]+/g, '_')
          .slice(0, 60);
        zip.file(`${classFolder}/${safeName}_ID.png`, base64, { base64: true });
        setProgress({ current: i + 1, total: selectedStudents.length });
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const slug = batch.schoolName.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40);
      triggerDownload(url, `${slug}_ID_Cards.zip`);
      URL.revokeObjectURL(url);
    } finally {
      setExportStatus('');
      setProgress(null);
    }
  };

  const handleDownloadA4Pdf = async () => {
    if (selectedStudents.length === 0) return;
    setExportStatus('a4pdf');
    setProgress({ current: 0, total: selectedStudents.length });
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = 210;
      const pageH = 297;
      const cardW = dim.printW;
      const cardH = dim.printH;
      const gap = 6;
      const cols = Math.max(1, Math.floor((pageW - 16 + gap) / (cardW + gap)));
      const rows = Math.max(1, Math.floor((pageH - 16 + gap) / (cardH + gap)));
      const perPage = cols * rows;
      const startX = (pageW - (cols * cardW + (cols - 1) * gap)) / 2;
      const startY = (pageH - (rows * cardH + (rows - 1) * gap)) / 2;

      for (let i = 0; i < selectedStudents.length; i++) {
        const student = selectedStudents[i];
        if (i > 0 && i % perPage === 0) pdf.addPage();
        const slot = i % perPage;
        const col = slot % cols;
        const row = Math.floor(slot / cols);
        const x = startX + col * (cardW + gap);
        const y = startY + row * (cardH + gap);

        const dataUrl = await renderCardToPngDataUrl(batch.template, student);
        pdf.addImage(dataUrl, 'PNG', x, y, cardW, cardH);
        pdf.setDrawColor(180, 180, 180);
        pdf.setLineWidth(0.15);
        pdf.rect(x - 0.5, y - 0.5, cardW + 1, cardH + 1);
        setProgress({ current: i + 1, total: selectedStudents.length });
      }
      const slug = batch.schoolName.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40);
      pdf.save(`${slug}_A4_PrintSheet.pdf`);
    } finally {
      setExportStatus('');
      setProgress(null);
    }
  };

  const handleDownloadIndividualPdf = async () => {
    if (selectedStudents.length === 0) return;
    setExportStatus('singlepdf');
    setProgress({ current: 0, total: selectedStudents.length });
    try {
      const orient = dim.printW > dim.printH ? 'landscape' : 'portrait';
      const pdf = new jsPDF({
        orientation: orient,
        unit: 'mm',
        format: [dim.printW, dim.printH],
      });
      for (let i = 0; i < selectedStudents.length; i++) {
        if (i > 0) pdf.addPage([dim.printW, dim.printH], orient);
        const dataUrl = await renderCardToPngDataUrl(batch.template, selectedStudents[i]);
        pdf.addImage(dataUrl, 'PNG', 0, 0, dim.printW, dim.printH);
        setProgress({ current: i + 1, total: selectedStudents.length });
      }
      const slug = batch.schoolName.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40);
      pdf.save(`${slug}_CR80_Cards.pdf`);
    } finally {
      setExportStatus('');
      setProgress(null);
    }
  };

  const handleDownloadAllPngs = async () => {
    if (selectedStudents.length === 0) return;
    setExportStatus('png');
    setProgress({ current: 0, total: selectedStudents.length });
    try {
      for (let i = 0; i < selectedStudents.length; i++) {
        const student = selectedStudents[i];
        const dataUrl = await renderCardToPngDataUrl(batch.template, student);
        const safeName = `${student.rollNumber}_${student.fullName}`
          .replace(/[^a-zA-Z0-9_-]+/g, '_')
          .slice(0, 60);
        triggerDownload(dataUrl, `${safeName}_ID.png`);
        setProgress({ current: i + 1, total: selectedStudents.length });
        await new Promise((r) => setTimeout(r, 150));
      }
    } finally {
      setExportStatus('');
      setProgress(null);
    }
  };

  return (
    <>
      <div className="no-print fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-6xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 font-display">
                Batch ID Card Production &amp; Export
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {batch.schoolName} · {selectedStudents.length} of {batch.students.length} cards
                selected · {dim.label} ({dim.mmLabel})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleAll}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {selectedIds.size === batch.students.length ? 'Deselect All' : 'Select All'}
              </button>
              <button
                type="button"
                disabled={selectedStudents.length === 0 || Boolean(exportStatus)}
                onClick={handleDownloadClassZip}
                className="h-9 px-3.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100/80 text-xs font-semibold text-blue-900 inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <Archive className="w-3.5 h-3.5" />
                {exportStatus === 'zip' && progress
                  ? `ZIP (${progress.current}/${progress.total})`
                  : 'Class ZIP (300 DPI)'}
              </button>
              <button
                type="button"
                disabled={selectedStudents.length === 0 || Boolean(exportStatus)}
                onClick={handleDownloadA4Pdf}
                className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-blue-700" />
                {exportStatus === 'a4pdf' && progress
                  ? `A4 PDF (${progress.current}/${progress.total})`
                  : 'A4 Sheet PDF'}
              </button>
              <button
                type="button"
                disabled={selectedStudents.length === 0 || Boolean(exportStatus)}
                onClick={handleDownloadIndividualPdf}
                className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-slate-500" />
                {exportStatus === 'singlepdf' && progress
                  ? `PDF (${progress.current}/${progress.total})`
                  : 'CR80 PDF'}
              </button>
              <button
                type="button"
                disabled={selectedStudents.length === 0 || Boolean(exportStatus)}
                onClick={handleDownloadAllPngs}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                PNGs
              </button>
              <button
                type="button"
                disabled={selectedStudents.length === 0}
                onClick={() => window.print()}
                className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-6 bg-slate-100/80">
            {batch.students.length === 0 ? (
              <div className="text-center py-16 text-sm text-slate-500">
                No student records in this batch yet. Share the Teacher Intake Link or import an
                Excel/CSV roster first.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 justify-items-center">
                {batch.students.map((student) => {
                  const checked = selectedIds.has(student.id);
                  return (
                    <div
                      key={student.id}
                      onClick={() => toggleStudent(student.id)}
                      className={`p-3 rounded-xl border bg-white cursor-pointer transition-all ${
                        checked
                          ? 'border-blue-600 ring-2 ring-blue-600/15'
                          : 'border-slate-200 opacity-60 hover:opacity-90'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2.5 text-xs">
                        <span className="font-semibold text-slate-900 truncate max-w-[180px]">
                          {student.fullName}
                        </span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {}}
                          className="rounded accent-blue-700"
                        />
                      </div>
                      <IdCardPreview
                        template={batch.template}
                        student={student}
                        scale={batch.template.sizePreset === 'cr80_landscape' ? 0.56 : 0.72}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Print-Only Millimeter-Accurate A4 Sheet */}
      <div className="hidden print-only-sheet bg-white">
        <div className="flex flex-wrap gap-[6mm] justify-start">
          {selectedStudents.map((student) => (
            <div
              key={student.id}
              className="break-inside-avoid border border-dashed border-slate-300 p-[1mm]"
            >
              <IdCardPreview
                template={batch.template}
                student={student}
                scale={0.63}
              />
            </div>
          ))}
        </div>
      </div>
    </>
  );
};
