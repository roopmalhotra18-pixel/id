import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  CaseUpper,
  ChevronDown,
  Eye,
  EyeOff,
  Italic,
  LayoutTemplate,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react';
import { ELEMENT_LABELS, STUDIO_FONT_OPTIONS } from '../defaults';
import { CardElementId, CardTemplateConfig, ElementStyle, TextAlign } from '../types';

interface FormattingRibbonProps {
  template: CardTemplateConfig;
  selectedElement: CardElementId;
  onSelectElement: (id: CardElementId) => void;
  onUpdateElement: (id: CardElementId, patch: Partial<ElementStyle>) => void;
  onToggleHeader: () => void;
  onToggleFooter: () => void;
  onToggleCopyright: () => void;
  onAlignMedia: (id: 'studentPhoto' | 'schoolLogo' | 'qrCode', align: TextAlign) => void;
  onJumpToInspectorTab: (tab: 'background' | 'headerFooter' | 'cardPhoto' | 'formFields') => void;
  onUndo: () => void;
  canUndo: boolean;
}

const COLOR_SWATCHES = [
  '#0F172A',
  '#1E3A8A',
  '#334155',
  '#991B1B',
  '#14532D',
  '#9A7B3E',
  '#FFFFFF',
  '#E2D0A4',
];

export const FormattingRibbon: React.FC<FormattingRibbonProps> = ({
  template,
  selectedElement,
  onSelectElement,
  onUpdateElement,
  onToggleHeader,
  onToggleFooter,
  onToggleCopyright,
  onAlignMedia,
  onJumpToInspectorTab,
  onUndo,
  canUndo,
}) => {
  const [hiddenMenuOpen, setHiddenMenuOpen] = useState(false);

  const fallbackStyle: ElementStyle = {
    visible: true,
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontSize: 10,
    fontWeight: '500',
    italic: false,
    underline: false,
    uppercase: false,
    align: 'left',
    color: '#0F172A',
    letterSpacing: 0,
    offsetX: 0,
    offsetY: 0,
  };
  const elStyle = template.elements?.[selectedElement] ?? fallbackStyle;
  const isMediaElement =
    selectedElement === 'studentPhoto' ||
    selectedElement === 'schoolLogo' ||
    selectedElement === 'qrCode' ||
    selectedElement === 'signatureImage';

  const currentAlign: TextAlign =
    selectedElement === 'studentPhoto'
      ? template.photo.align
      : selectedElement === 'schoolLogo'
        ? template.header.logoAlign
        : selectedElement === 'qrCode'
          ? template.qrCode.align
          : elStyle.align;

  const hiddenElements = (Object.keys(ELEMENT_LABELS) as CardElementId[]).filter(
    (key) => !(template.elements?.[key]?.visible ?? true)
  );

  const handleAlignClick = (align: TextAlign) => {
    if (
      selectedElement === 'studentPhoto' ||
      selectedElement === 'schoolLogo' ||
      selectedElement === 'qrCode'
    ) {
      onAlignMedia(selectedElement, align);
    } else {
      onUpdateElement(selectedElement, { align });
    }
  };

  return (
    <div className="bg-white border-b border-slate-200 px-3 py-2 flex flex-wrap items-center gap-1.5 select-none">
      {/* Undo */}
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        title="Undo last formatting change"
        className="h-8 px-2.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
      >
        <Undo2 className="w-3.5 h-3.5" />
        Undo
      </button>

      <div className="h-5 w-px bg-slate-200 mx-0.5" />

      {/* Target Element Selector */}
      <div className="relative shrink-0">
        <select
          aria-label="Selected card element"
          value={selectedElement}
          onChange={(e) => onSelectElement(e.target.value as CardElementId)}
          className="h-8 pl-2.5 pr-7 rounded-md border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
        >
          {(Object.keys(ELEMENT_LABELS) as CardElementId[]).map((key) => (
            <option key={key} value={key}>
              {ELEMENT_LABELS[key]} {!(template.elements?.[key]?.visible ?? true) ? '(Hidden)' : ''}
            </option>
          ))}
        </select>
      </div>

      {/* Font Family */}
      <select
        aria-label="Font family"
        disabled={isMediaElement}
        value={elStyle.fontFamily}
        onChange={(e) => onUpdateElement(selectedElement, { fontFamily: e.target.value })}
        className="h-8 px-2 rounded-md border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:opacity-40 cursor-pointer max-w-[156px]"
      >
        {STUDIO_FONT_OPTIONS.map((f) => (
          <option key={f.value} value={f.value}>
            {f.label}
          </option>
        ))}
      </select>

      {/* Font Size Stepper */}
      <div className="flex items-center border border-slate-200 rounded-md overflow-hidden h-8 bg-white shrink-0">
        <button
          type="button"
          disabled={isMediaElement}
          onClick={() =>
            onUpdateElement(selectedElement, {
              fontSize: Math.max(6, Number((elStyle.fontSize - 0.5).toFixed(1))),
            })
          }
          title="Decrease font size"
          className="w-7 h-full flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
        >
          <Minus className="w-3 h-3" />
        </button>
        <span className="px-2 text-xs font-mono tabular-nums text-slate-800 min-w-[38px] text-center border-x border-slate-200">
          {elStyle.fontSize}
        </span>
        <button
          type="button"
          disabled={isMediaElement}
          onClick={() =>
            onUpdateElement(selectedElement, {
              fontSize: Math.min(34, Number((elStyle.fontSize + 0.5).toFixed(1))),
            })
          }
          title="Increase font size"
          className="w-7 h-full flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>

      {/* Bold / Italic / Underline / Uppercase */}
      <div className="flex items-center border border-slate-200 rounded-md overflow-hidden h-8 bg-white shrink-0">
        <button
          type="button"
          disabled={isMediaElement}
          onClick={() =>
            onUpdateElement(selectedElement, {
              fontWeight: elStyle.fontWeight === '700' ? '400' : '700',
            })
          }
          title="Bold"
          className={`w-8 h-full flex items-center justify-center transition-colors disabled:opacity-40 ${
            elStyle.fontWeight === '700'
              ? 'bg-slate-900 text-white'
              : 'text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Bold className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={isMediaElement}
          onClick={() => onUpdateElement(selectedElement, { italic: !elStyle.italic })}
          title="Italic"
          className={`w-8 h-full flex items-center justify-center border-l border-slate-200 transition-colors disabled:opacity-40 ${
            elStyle.italic ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Italic className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={isMediaElement}
          onClick={() => onUpdateElement(selectedElement, { underline: !elStyle.underline })}
          title="Underline"
          className={`w-8 h-full flex items-center justify-center border-l border-slate-200 transition-colors disabled:opacity-40 ${
            elStyle.underline ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Underline className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={isMediaElement}
          onClick={() => onUpdateElement(selectedElement, { uppercase: !elStyle.uppercase })}
          title="Uppercase"
          className={`w-8 h-full flex items-center justify-center border-l border-slate-200 transition-colors disabled:opacity-40 ${
            elStyle.uppercase ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'
          }`}
        >
          <CaseUpper className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Alignment (Left / Center / Right) */}
      <div className="flex items-center border border-slate-200 rounded-md overflow-hidden h-8 bg-white shrink-0">
        <button
          type="button"
          onClick={() => handleAlignClick('left')}
          title="Align Left"
          className={`w-8 h-full flex items-center justify-center transition-colors ${
            currentAlign === 'left'
              ? 'bg-blue-700 text-white'
              : 'text-slate-700 hover:bg-slate-50'
          }`}
        >
          <AlignLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleAlignClick('center')}
          title="Align Center / Middle"
          className={`w-8 h-full flex items-center justify-center border-l border-slate-200 transition-colors ${
            currentAlign === 'center'
              ? 'bg-blue-700 text-white'
              : 'text-slate-700 hover:bg-slate-50'
          }`}
        >
          <AlignCenter className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleAlignClick('right')}
          title="Align Right"
          className={`w-8 h-full flex items-center justify-center border-l border-slate-200 transition-colors ${
            currentAlign === 'right'
              ? 'bg-blue-700 text-white'
              : 'text-slate-700 hover:bg-slate-50'
          }`}
        >
          <AlignRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Text Color */}
      <div className="flex items-center gap-1 border border-slate-200 rounded-md px-1.5 h-8 bg-white shrink-0">
        <label
          title="Text color"
          className="w-5 h-5 rounded border border-slate-300 cursor-pointer overflow-hidden relative flex items-center justify-center"
          style={{ backgroundColor: elStyle.color }}
        >
          <input
            type="color"
            disabled={isMediaElement}
            value={elStyle.color}
            onChange={(e) => onUpdateElement(selectedElement, { color: e.target.value })}
            className="opacity-0 absolute inset-0 cursor-pointer"
          />
        </label>
        <div className="hidden xl:flex items-center gap-0.5 pl-0.5">
          {COLOR_SWATCHES.slice(0, 6).map((sw) => (
            <button
              key={sw}
              type="button"
              disabled={isMediaElement}
              onClick={() => onUpdateElement(selectedElement, { color: sw })}
              title={`Set color ${sw}`}
              className="w-3.5 h-3.5 rounded-xs border border-slate-300/80 hover:scale-110 transition-transform disabled:opacity-40"
              style={{ backgroundColor: sw }}
            />
          ))}
        </div>
      </div>

      {/* Position Nudge */}
      <div className="flex items-center border border-slate-200 rounded-md overflow-hidden h-8 bg-white shrink-0">
        <button
          type="button"
          onClick={() => onUpdateElement(selectedElement, { offsetY: elStyle.offsetY - 2 })}
          title="Nudge up"
          className="w-7 h-full flex items-center justify-center text-slate-600 hover:bg-slate-50"
        >
          <ArrowUp className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => onUpdateElement(selectedElement, { offsetY: elStyle.offsetY + 2 })}
          title="Nudge down"
          className="w-7 h-full flex items-center justify-center border-l border-slate-200 text-slate-600 hover:bg-slate-50"
        >
          <ArrowDown className="w-3 h-3" />
        </button>
        {(elStyle.offsetX !== 0 || elStyle.offsetY !== 0) && (
          <button
            type="button"
            onClick={() => onUpdateElement(selectedElement, { offsetX: 0, offsetY: 0 })}
            title="Reset position offset"
            className="w-7 h-full flex items-center justify-center border-l border-slate-200 text-blue-700 hover:bg-blue-50"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="h-5 w-px bg-slate-200 mx-0.5" />

      {/* Header / Footer / Copyright Quick Toggles */}
      <button
        type="button"
        onClick={onToggleHeader}
        onDoubleClick={() => onJumpToInspectorTab('headerFooter')}
        title="Toggle Header Bar visibility"
        className={`h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
          template.header.visible
            ? 'border-slate-300 bg-slate-900 text-white'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
        }`}
      >
        <LayoutTemplate className="w-3.5 h-3.5" />
        Header
      </button>

      <button
        type="button"
        onClick={onToggleFooter}
        title="Toggle Footer Bar visibility"
        className={`h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
          template.footer.visible
            ? 'border-slate-300 bg-slate-900 text-white'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
        }`}
      >
        <LayoutTemplate className="w-3.5 h-3.5 rotate-180" />
        Footer
      </button>

      <button
        type="button"
        onClick={() => {
          onToggleCopyright();
          onJumpToInspectorTab('background');
        }}
        title="Toggle & configure card Copyright / Watermark"
        className={`h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
          template.copyright.enabled
            ? 'border-blue-700 bg-blue-700 text-white'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
        }`}
      >
        <ShieldCheck className="w-3.5 h-3.5" />
        © Copyright
      </button>

      <div className="h-5 w-px bg-slate-200 mx-0.5" />

      {/* Remove / Hide Selected Element */}
      <button
        type="button"
        onClick={() => onUpdateElement(selectedElement, { visible: !elStyle.visible })}
        title={elStyle.visible ? 'Remove/hide selected field from card' : 'Show selected field'}
        className={`h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
          elStyle.visible
            ? 'border-red-200 bg-red-50/70 text-red-700 hover:bg-red-100/80'
            : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
        }`}
      >
        {elStyle.visible ? (
          <>
            <Trash2 className="w-3.5 h-3.5" />
            Remove Field
          </>
        ) : (
          <>
            <Eye className="w-3.5 h-3.5" />
            Show Field
          </>
        )}
      </button>

      {/* Restore Hidden Elements Dropdown */}
      {hiddenElements.length > 0 && (
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setHiddenMenuOpen((v) => !v)}
            className="h-8 px-2.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
          >
            <EyeOff className="w-3.5 h-3.5 text-slate-500" />
            Hidden ({hiddenElements.length})
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>
          {hiddenMenuOpen && (
            <div className="absolute right-0 mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-xl py-1 z-50">
              <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 border-b border-slate-100">
                Restore Removed Elements
              </div>
              {hiddenElements.map((elKey) => (
                <button
                  key={elKey}
                  type="button"
                  onClick={() => {
                    onUpdateElement(elKey, { visible: true });
                    onSelectElement(elKey);
                    setHiddenMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center justify-between"
                >
                  <span className="truncate">{ELEMENT_LABELS[elKey]}</span>
                  <span className="text-blue-700 font-medium ml-2">Restore</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
