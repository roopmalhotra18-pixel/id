import React, { useState } from 'react';
import {
  CreditCard,
  FileSpreadsheet,
  Globe,
  Image as ImageIcon,
  LayoutTemplate,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CARD_DIMENSIONS,
  CARD_LOCALIZED_LABELS,
  CURATED_BACKGROUNDS,
  LANGUAGE_OPTIONS,
} from '../defaults';
import {
  CardSizePreset,
  CardTemplateConfig,
  CopyrightPlacement,
  FormFieldsConfig,
  PhotoShape,
  SchoolBatch,
  SecurityPattern,
  SupportedLanguage,
} from '../types';
import { compressImageFile } from '../utils/imageHelper';

export type InspectorTab = 'background' | 'headerFooter' | 'cardPhoto' | 'formFields';

interface DesignInspectorProps {
  batch: SchoolBatch;
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  onUpdateTemplate: (updater: (prev: CardTemplateConfig) => CardTemplateConfig) => void;
  onUpdateBatchMeta: (patch: {
    schoolName?: string;
    batchName?: string;
    academicYear?: string;
    teacherInstructions?: string;
    formFields?: FormFieldsConfig;
  }) => void;
}

export const DesignInspector: React.FC<DesignInspectorProps> = ({
  batch,
  activeTab,
  onChangeTab,
  onUpdateTemplate,
  onUpdateBatchMeta,
}) => {
  const [uploadError, setUploadError] = useState('');
  const { template } = batch;

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'background' | 'logo' | 'signature'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError('');
    try {
      const maxDim = target === 'background' ? 1100 : 500;
      const mime = target === 'background' ? 'image/jpeg' : 'image/png';
      const dataUrl = await compressImageFile(file, maxDim, mime, 0.88);
      if (target === 'background') {
        onUpdateTemplate((prev) => ({
          ...prev,
          background: { ...prev.background, mode: 'image', imageUrl: dataUrl },
        }));
      } else if (target === 'logo') {
        onUpdateTemplate((prev) => ({
          ...prev,
          header: { ...prev.header, logoUrl: dataUrl },
          elements: { ...prev.elements, schoolLogo: { ...prev.elements.schoolLogo, visible: true } },
        }));
      } else {
        onUpdateTemplate((prev) => ({
          ...prev,
          footer: { ...prev.footer, signatureUrl: dataUrl },
          elements: {
            ...prev.elements,
            signatureImage: { ...prev.elements.signatureImage, visible: true },
          },
        }));
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to process image.');
    }
  };

  const applyCuratedPreset = (preset: (typeof CURATED_BACKGROUNDS)[number]) => {
    onUpdateTemplate((prev) => ({
      ...prev,
      header: {
        ...prev.header,
        bgColor: preset.headerBg,
        accentBorderColor: preset.accentColor,
      },
      footer: {
        ...prev.footer,
        bgColor: preset.footerBg,
      },
      background: {
        ...prev.background,
        mode: preset.mode,
        imageUrl: preset.imageUrl,
        solidColor: preset.solidColor,
        gradientStart: ('gradientStart' in preset ? preset.gradientStart : undefined) ?? '#FFFFFF',
        gradientEnd: ('gradientEnd' in preset ? preset.gradientEnd : undefined) ?? '#E2E8F0',
        overlayColor: preset.overlayColor,
        overlayOpacity: preset.overlayOpacity,
      },
      photo: {
        ...prev.photo,
        borderColor: preset.accentColor,
      },
      elements: {
        ...prev.elements,
        studentName: { ...prev.elements.studentName, color: preset.primaryText },
        className: { ...prev.elements.className, color: preset.accentColor },
        rollNumber: { ...prev.elements.rollNumber, color: preset.mutedText },
        fatherName: { ...prev.elements.fatherName, color: preset.primaryText },
        motherName: { ...prev.elements.motherName, color: preset.mutedText },
        dob: { ...prev.elements.dob, color: preset.mutedText },
        phone: { ...prev.elements.phone, color: preset.primaryText },
        address: { ...prev.elements.address, color: preset.mutedText },
      },
    }));
  };

  const handleLanguageChange = (lang: SupportedLanguage) => {
    const localized = CARD_LOCALIZED_LABELS[lang] || CARD_LOCALIZED_LABELS.en;
    onUpdateTemplate((prev) => ({
      ...prev,
      language: lang,
      fieldLabels: { ...localized },
    }));
  };

  return (
    <aside className="w-full lg:w-[340px] xl:w-[360px] bg-white border-l border-slate-200 flex flex-col shrink-0 h-full overflow-hidden">
      {/* Segmented Inspector Tabs */}
      <div className="p-2 border-b border-slate-200 bg-slate-50/70">
        <div className="grid grid-cols-4 gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => onChangeTab('background')}
            className={`py-1.5 px-1 rounded-md text-[11px] font-semibold transition-colors flex flex-col items-center gap-0.5 ${
              activeTab === 'background'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Bg &amp; ©</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('headerFooter')}
            className={`py-1.5 px-1 rounded-md text-[11px] font-semibold transition-colors flex flex-col items-center gap-0.5 ${
              activeTab === 'headerFooter'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>Head/Foot</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('cardPhoto')}
            className={`py-1.5 px-1 rounded-md text-[11px] font-semibold transition-colors flex flex-col items-center gap-0.5 ${
              activeTab === 'cardPhoto'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Card/Photo</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('formFields')}
            className={`py-1.5 px-1 rounded-md text-[11px] font-semibold transition-colors flex flex-col items-center gap-0.5 ${
              activeTab === 'formFields'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Form</span>
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
          {uploadError}
        </div>
      )}

      {/* Scrollable Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 text-slate-900">
        {activeTab === 'background' && (
          <>
            {/* Copyright & Watermark Protection (Top visibility) */}
            <section className="space-y-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-blue-700" />
                  <h3 className="text-xs font-semibold text-slate-900">
                    Copyright &amp; Watermark
                  </h3>
                </div>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={template.copyright.enabled}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        copyright: { ...prev.copyright, enabled: e.target.checked },
                      }))
                    }
                    className="rounded accent-blue-700"
                  />
                  Enabled
                </label>
              </div>

              {template.copyright.enabled && (
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Copyright / Security Notice Text
                    </label>
                    <input
                      type="text"
                      value={template.copyright.text}
                      maxLength={90}
                      onChange={(e) =>
                        onUpdateTemplate((prev) => ({
                          ...prev,
                          copyright: { ...prev.copyright, text: e.target.value },
                        }))
                      }
                      className="w-full h-8 px-2.5 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Placement</label>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-lg">
                      {(
                        [
                          { id: 'footer', label: 'Footer' },
                          { id: 'edge', label: 'Side Edge' },
                          { id: 'watermark', label: 'Watermark' },
                        ] as { id: CopyrightPlacement; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateTemplate((prev) => ({
                              ...prev,
                              copyright: { ...prev.copyright, placement: opt.id },
                            }))
                          }
                          className={`py-1 text-[11px] font-medium rounded-md transition-colors ${
                            template.copyright.placement === opt.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 items-center">
                    <label className="flex items-center justify-between border border-slate-200 bg-white rounded-md px-2 py-1.5">
                      <span className="text-[11px] text-slate-600">Color</span>
                      <input
                        type="color"
                        value={template.copyright.color}
                        onChange={(e) =>
                          onUpdateTemplate((prev) => ({
                            ...prev,
                            copyright: { ...prev.copyright, color: e.target.value },
                          }))
                        }
                        className="w-5 h-5 cursor-pointer"
                      />
                    </label>
                    <div>
                      <div className="flex justify-between text-[10px] text-slate-500">
                        <span>Size</span>
                        <span className="font-mono tabular-nums">
                          {template.copyright.fontSize}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={6}
                        max={14}
                        step={0.5}
                        value={template.copyright.fontSize}
                        onChange={(e) =>
                          onUpdateTemplate((prev) => ({
                            ...prev,
                            copyright: {
                              ...prev.copyright,
                              fontSize: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full accent-blue-700"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] text-slate-500">
                        <span>Opacity</span>
                        <span className="font-mono tabular-nums">
                          {Math.round(template.copyright.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={Math.round(template.copyright.opacity * 100)}
                        onChange={(e) =>
                          onUpdateTemplate((prev) => ({
                            ...prev,
                            copyright: {
                              ...prev.copyright,
                              opacity: Number(e.target.value) / 100,
                            },
                          }))
                        }
                        className="w-full accent-blue-700"
                      />
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Curated Luxury Presets */}
            <section className="space-y-2.5 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900">Card Background Themes</h3>
                <span className="text-[11px] text-slate-500">1-click theme</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {CURATED_BACKGROUNDS.map((preset) => {
                  const active =
                    template.background.mode === preset.mode &&
                    (preset.mode !== 'image' || template.background.imageUrl === preset.imageUrl);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyCuratedPreset(preset)}
                      className={`w-full px-2.5 py-2 rounded-lg border text-left flex items-center gap-2.5 transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50/60'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="w-7 h-7 rounded border border-slate-300 shrink-0 overflow-hidden"
                        style={{ backgroundColor: preset.solidColor }}
                      >
                        {preset.imageUrl && (
                          <img
                            src={preset.imageUrl}
                            alt={preset.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover scale-125"
                          />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {preset.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {preset.mode === 'image'
                            ? 'Textured cardstock'
                            : preset.mode === 'gradient'
                              ? 'Smooth gradient'
                              : 'Minimal solid'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Custom Background Mode */}
            <section className="space-y-3 pt-4 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-900">Custom Background</h3>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['solid', 'gradient', 'image'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        background: { ...prev.background, mode },
                      }))
                    }
                    className={`py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                      template.background.mode === mode
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              {template.background.mode === 'solid' && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-700">Background Color</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-slate-500">
                      {template.background.solidColor}
                    </span>
                    <input
                      type="color"
                      value={template.background.solidColor}
                      onChange={(e) =>
                        onUpdateTemplate((prev) => ({
                          ...prev,
                          background: { ...prev.background, solidColor: e.target.value },
                        }))
                      }
                      className="w-8 h-7 rounded border border-slate-300 cursor-pointer"
                    />
                  </div>
                </div>
              )}

              {template.background.mode === 'gradient' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between border border-slate-200 rounded-md px-2.5 py-1.5">
                      <span className="text-xs text-slate-600">Start</span>
                      <input
                        type="color"
                        value={template.background.gradientStart}
                        onChange={(e) =>
                          onUpdateTemplate((prev) => ({
                            ...prev,
                            background: { ...prev.background, gradientStart: e.target.value },
                          }))
                        }
                        className="w-6 h-6 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between border border-slate-200 rounded-md px-2.5 py-1.5">
                      <span className="text-xs text-slate-600">End</span>
                      <input
                        type="color"
                        value={template.background.gradientEnd}
                        onChange={(e) =>
                          onUpdateTemplate((prev) => ({
                            ...prev,
                            background: { ...prev.background, gradientEnd: e.target.value },
                          }))
                        }
                        className="w-6 h-6 cursor-pointer"
                      />
                    </label>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                      <span>Gradient Angle</span>
                      <span className="font-mono tabular-nums">
                        {template.background.gradientAngle}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      value={template.background.gradientAngle}
                      onChange={(e) =>
                        onUpdateTemplate((prev) => ({
                          ...prev,
                          background: {
                            ...prev.background,
                            gradientAngle: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full accent-blue-700"
                    />
                  </div>
                </div>
              )}

              {template.background.mode === 'image' && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <label className="flex-1 cursor-pointer h-9 px-3 rounded-lg border border-dashed border-slate-300 hover:border-blue-600 hover:bg-blue-50/40 flex items-center justify-center gap-2 text-xs font-medium text-slate-700 transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Background Image
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleImageUpload(e, 'background')}
                        className="hidden"
                      />
                    </label>
                    {template.background.imageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateTemplate((prev) => ({
                            ...prev,
                            background: { ...prev.background, imageUrl: '', mode: 'solid' },
                          }))
                        }
                        title="Remove background image"
                        className="h-9 px-2.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                      <span>Image Opacity</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(template.background.imageOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={Math.round(template.background.imageOpacity * 100)}
                      onChange={(e) =>
                        onUpdateTemplate((prev) => ({
                          ...prev,
                          background: {
                            ...prev.background,
                            imageOpacity: Number(e.target.value) / 100,
                          },
                        }))
                      }
                      className="w-full accent-blue-700"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                      <span>Readability Tint Overlay</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(template.background.overlayOpacity * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={template.background.overlayColor}
                        onChange={(e) =>
                          onUpdateTemplate((prev) => ({
                            ...prev,
                            background: { ...prev.background, overlayColor: e.target.value },
                          }))
                        }
                        className="w-7 h-6 rounded border border-slate-300 cursor-pointer shrink-0"
                      />
                      <input
                        type="range"
                        min={0}
                        max={85}
                        value={Math.round(template.background.overlayOpacity * 100)}
                        onChange={(e) =>
                          onUpdateTemplate((prev) => ({
                            ...prev,
                            background: {
                              ...prev.background,
                              overlayOpacity: Number(e.target.value) / 100,
                            },
                          }))
                        }
                        className="flex-1 accent-blue-700"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Security Pattern */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-slate-700">Security Pattern</label>
                  <select
                    value={template.background.pattern}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        background: {
                          ...prev.background,
                          pattern: e.target.value as SecurityPattern,
                        },
                      }))
                    }
                    className="h-7 px-2 rounded border border-slate-200 bg-white text-xs text-slate-800"
                  >
                    <option value="none">None</option>
                    <option value="guilloche">Guilloche Waves</option>
                    <option value="waves">Micro Sine Waves</option>
                    <option value="grid">Precision Grid</option>
                    <option value="dots">Micro Dot Matrix</option>
                    <option value="diagonal">Diagonal Security</option>
                  </select>
                </div>
                {template.background.pattern !== 'none' && (
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                      <span>Pattern Strength</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(template.background.patternOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={35}
                      value={Math.round(template.background.patternOpacity * 100)}
                      onChange={(e) =>
                        onUpdateTemplate((prev) => ({
                          ...prev,
                          background: {
                            ...prev.background,
                            patternOpacity: Number(e.target.value) / 100,
                          },
                        }))
                      }
                      className="w-full accent-blue-700"
                    />
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {activeTab === 'headerFooter' && (
          <>
            {/* Header Controls */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900">Card Header &amp; Logo</h3>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={template.header.visible}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        header: { ...prev.header, visible: e.target.checked },
                      }))
                    }
                    className="rounded accent-blue-700"
                  />
                  Show Header
                </label>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    School / Institution Name
                  </label>
                  <input
                    type="text"
                    value={template.header.title}
                    maxLength={80}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        header: { ...prev.header, title: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2.5 rounded-md border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    Header Subtitle / Session
                  </label>
                  <input
                    type="text"
                    value={template.header.subtitle}
                    maxLength={80}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        header: { ...prev.header, subtitle: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2.5 rounded-md border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center justify-between border border-slate-200 rounded-md px-2.5 py-1.5">
                    <span className="text-[11px] text-slate-600">Header Bg</span>
                    <input
                      type="color"
                      value={template.header.bgColor}
                      onChange={(e) =>
                        onUpdateTemplate((prev) => ({
                          ...prev,
                          header: { ...prev.header, bgColor: e.target.value },
                        }))
                      }
                      className="w-6 h-5 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between border border-slate-200 rounded-md px-2.5 py-1.5">
                    <span className="text-[11px] text-slate-600">Accent Line</span>
                    <input
                      type="color"
                      value={template.header.accentBorderColor}
                      onChange={(e) =>
                        onUpdateTemplate((prev) => ({
                          ...prev,
                          header: { ...prev.header, accentBorderColor: e.target.value },
                        }))
                      }
                      className="w-6 h-5 cursor-pointer"
                    />
                  </label>
                </div>

                {/* School Crest Upload */}
                <div className="pt-1 space-y-2">
                  <div className="flex items-center gap-2">
                    <label className="flex-1 cursor-pointer h-8 px-2.5 rounded-md border border-dashed border-slate-300 hover:border-blue-600 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700">
                      <Upload className="w-3.5 h-3.5" />
                      {template.header.logoUrl ? 'Replace Crest / Logo' : 'Upload School Logo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleImageUpload(e, 'logo')}
                        className="hidden"
                      />
                    </label>
                    {template.header.logoUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateTemplate((prev) => ({
                            ...prev,
                            header: { ...prev.header, logoUrl: '' },
                          }))
                        }
                        title="Remove logo"
                        className="h-8 px-2 rounded-md border border-slate-200 text-slate-500 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 items-center">
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>Logo Size</span>
                        <span className="font-mono tabular-nums">{template.header.logoSize}px</span>
                      </div>
                      <input
                        type="range"
                        min={24}
                        max={56}
                        value={template.header.logoSize}
                        onChange={(e) =>
                          onUpdateTemplate((prev) => ({
                            ...prev,
                            header: { ...prev.header, logoSize: Number(e.target.value) },
                          }))
                        }
                        className="w-full accent-blue-700"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500 mb-1">Logo Side</span>
                      <div className="grid grid-cols-3 gap-0.5 bg-slate-100 p-0.5 rounded">
                        {(['left', 'center', 'right'] as const).map((a) => (
                          <button
                            key={a}
                            type="button"
                            onClick={() =>
                              onUpdateTemplate((prev) => ({
                                ...prev,
                                header: { ...prev.header, logoAlign: a },
                              }))
                            }
                            className={`py-0.5 text-[10px] font-medium rounded capitalize ${
                              template.header.logoAlign === a
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600'
                            }`}
                          >
                            {a}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Footer Controls */}
            <section className="space-y-3 pt-4 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900">Card Footer &amp; Signatory</h3>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={template.footer.visible}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        footer: { ...prev.footer, visible: e.target.checked },
                      }))
                    }
                    className="rounded accent-blue-700"
                  />
                  Show Footer
                </label>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    Authority / Signatory Label
                  </label>
                  <input
                    type="text"
                    value={template.footer.authorityTitle}
                    maxLength={60}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        footer: { ...prev.footer, authorityTitle: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2.5 rounded-md border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    Campus Address / Helpline Line
                  </label>
                  <input
                    type="text"
                    value={template.footer.contactLine}
                    maxLength={80}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        footer: { ...prev.footer, contactLine: e.target.value },
                      }))
                    }
                    className="w-full h-8 px-2.5 rounded-md border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <label className="flex items-center justify-between border border-slate-200 rounded-md px-2.5 py-1.5">
                  <span className="text-[11px] text-slate-600">Footer Background</span>
                  <input
                    type="color"
                    value={template.footer.bgColor}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        footer: { ...prev.footer, bgColor: e.target.value },
                      }))
                    }
                    className="w-6 h-5 cursor-pointer"
                  />
                </label>
                <div className="flex items-center gap-2">
                  <label className="flex-1 cursor-pointer h-8 px-2.5 rounded-md border border-dashed border-slate-300 hover:border-blue-600 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700">
                    <Upload className="w-3.5 h-3.5" />
                    {template.footer.signatureUrl ? 'Replace Signature' : 'Upload Signature PNG'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleImageUpload(e, 'signature')}
                      className="hidden"
                    />
                  </label>
                  {template.footer.signatureUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateTemplate((prev) => ({
                          ...prev,
                          footer: { ...prev.footer, signatureUrl: '' },
                        }))
                      }
                      className="h-8 px-2 rounded-md border border-slate-200 text-slate-500 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </section>
          </>
        )}

        {activeTab === 'cardPhoto' && (
          <>
            {/* Card Language */}
            <section className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-blue-700" />
                <h3 className="text-xs font-semibold text-slate-900">Card Label Language</h3>
              </div>
              <select
                value={template.language}
                onChange={(e) => handleLanguageChange(e.target.value as SupportedLanguage)}
                className="w-full h-8 px-2.5 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </section>

            {/* Card Size & Orientation */}
            <section className="space-y-2.5 pt-4 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-900">Card Dimensions (Global CR80)</h3>
              <div className="space-y-1.5">
                {(Object.keys(CARD_DIMENSIONS) as CardSizePreset[]).map((preset) => {
                  const info = CARD_DIMENSIONS[preset];
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        onUpdateTemplate((prev) => ({ ...prev, sizePreset: preset }))
                      }
                      className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between transition-colors ${
                        template.sizePreset === preset
                          ? 'border-blue-600 bg-blue-50/50'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className="text-xs font-semibold text-slate-900">{info.label}</span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">
                        {info.mmLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Corner Radius</span>
                    <span className="font-mono tabular-nums">
                      {template.background.cornerRadius}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={template.background.cornerRadius}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        background: { ...prev.background, cornerRadius: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-700"
                  />
                </div>
                <label className="flex items-center justify-between border border-slate-200 rounded-md px-2.5 py-1.5">
                  <span className="text-[11px] text-slate-600">Border</span>
                  <input
                    type="color"
                    value={template.background.borderColor}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        background: { ...prev.background, borderColor: e.target.value },
                      }))
                    }
                    className="w-6 h-5 cursor-pointer"
                  />
                </label>
              </div>
            </section>

            {/* Student Photo Frame */}
            <section className="space-y-3 pt-4 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-900">Student Portrait Frame</h3>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['rounded', 'square', 'circle'] as PhotoShape[]).map((sh) => (
                  <button
                    key={sh}
                    type="button"
                    onClick={() =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        photo: { ...prev.photo, shape: sh },
                      }))
                    }
                    className={`py-1 text-xs font-medium rounded-md capitalize ${
                      template.photo.shape === sh
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {sh}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Width</span>
                    <span className="font-mono tabular-nums">{template.photo.width}px</span>
                  </div>
                  <input
                    type="range"
                    min={64}
                    max={124}
                    value={template.photo.width}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        photo: { ...prev.photo, width: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-700"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Height</span>
                    <span className="font-mono tabular-nums">{template.photo.height}px</span>
                  </div>
                  <input
                    type="range"
                    min={72}
                    max={142}
                    value={template.photo.height}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        photo: { ...prev.photo, height: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-700"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center justify-between border border-slate-200 rounded-md px-2.5 py-1.5">
                  <span className="text-[11px] text-slate-600">Frame Color</span>
                  <input
                    type="color"
                    value={template.photo.borderColor}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        photo: { ...prev.photo, borderColor: e.target.value },
                      }))
                    }
                    className="w-6 h-5 cursor-pointer"
                  />
                </label>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Border px</span>
                    <span className="font-mono tabular-nums">{template.photo.borderWidth}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={5}
                    value={template.photo.borderWidth}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        photo: { ...prev.photo, borderWidth: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-blue-700"
                  />
                </div>
              </div>
            </section>

            {/* QR & Field Labels */}
            <section className="space-y-3 pt-4 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900">Verification QR &amp; Labels</h3>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={template.qrCode.visible}
                    onChange={(e) =>
                      onUpdateTemplate((prev) => ({
                        ...prev,
                        qrCode: { ...prev.qrCode, visible: e.target.checked },
                        elements: {
                          ...prev.elements,
                          qrCode: { ...prev.elements.qrCode, visible: e.target.checked },
                        },
                      }))
                    }
                    className="rounded accent-blue-700"
                  />
                  Show QR
                </label>
              </div>
              <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                <span>Show field label prefixes (e.g. &ldquo;Father:&rdquo;)</span>
                <input
                  type="checkbox"
                  checked={template.showFieldLabels}
                  onChange={(e) =>
                    onUpdateTemplate((prev) => ({
                      ...prev,
                      showFieldLabels: e.target.checked,
                    }))
                  }
                  className="rounded accent-blue-700"
                />
              </label>
            </section>
          </>
        )}

        {activeTab === 'formFields' && (
          <>
            <section className="space-y-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  Teacher Portal Configuration
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Control what teachers see and enter on their shared intake link. Teachers cannot
                  view or modify ID card designs.
                </p>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Batch Label</label>
                  <input
                    type="text"
                    value={batch.batchName}
                    maxLength={80}
                    onChange={(e) => onUpdateBatchMeta({ batchName: e.target.value })}
                    className="w-full h-8 px-2.5 rounded-md border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Academic Year</label>
                  <input
                    type="text"
                    value={batch.academicYear}
                    maxLength={30}
                    onChange={(e) => onUpdateBatchMeta({ academicYear: e.target.value })}
                    className="w-full h-8 px-2.5 rounded-md border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    Instructions for Teachers
                  </label>
                  <textarea
                    rows={3}
                    maxLength={360}
                    value={batch.teacherInstructions}
                    onChange={(e) => onUpdateBatchMeta({ teacherInstructions: e.target.value })}
                    className="w-full p-2.5 rounded-md border border-slate-200 text-xs text-slate-900 resize-none focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-200">
                <h4 className="text-[11px] font-semibold text-slate-700">
                  Included Form Fields
                </h4>
                {(
                  [
                    { key: 'requirePhoto', label: 'Require student portrait photo' },
                    { key: 'showFamilyNames', label: "Collect Father's & Mother's Name" },
                    { key: 'showDob', label: 'Collect Date of Birth' },
                    { key: 'showBloodGroup', label: 'Collect Blood Group' },
                    { key: 'showPhone', label: 'Collect Guardian / Emergency Phone' },
                    { key: 'showAddress', label: 'Collect Residential Address' },
                  ] as { key: keyof FormFieldsConfig; label: string }[]
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between py-1 text-xs text-slate-700 cursor-pointer"
                  >
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      checked={batch.formFields[item.key]}
                      onChange={(e) =>
                        onUpdateBatchMeta({
                          formFields: {
                            ...batch.formFields,
                            [item.key]: e.target.checked,
                          },
                        })
                      }
                      className="rounded accent-blue-700"
                    />
                  </label>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
};
