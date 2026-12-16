import React from 'react';
import { X } from 'lucide-react';
import { CARD_DIMENSIONS } from '../defaults';
import { CardElementId, CardTemplateConfig, StudentRecord } from '../types';
import { QrCodeMatrix } from './QrCodeMatrix';

interface IdCardPreviewProps {
  template: CardTemplateConfig;
  student: StudentRecord;
  selectedElement?: CardElementId | null;
  onSelectElement?: (id: CardElementId) => void;
  onHideElement?: (id: CardElementId) => void;
  interactive?: boolean;
  scale?: number;
  className?: string;
}

export const IdCardPreview: React.FC<IdCardPreviewProps> = ({
  template,
  student,
  selectedElement,
  onSelectElement,
  onHideElement,
  interactive = false,
  scale = 1,
  className = '',
}) => {
  const dim = CARD_DIMENSIONS[template.sizePreset];
  const isLandscape = template.sizePreset === 'cr80_landscape';
  const { background, header, footer, copyright, photo, qrCode, elements } = template;

  const isPresetStudioPaper = background.imageUrl.includes('/src/assets/images/card_bg_');

  const getBackgroundStyle = (): React.CSSProperties => {
    if (background.mode === 'gradient') {
      return {
        backgroundImage: `linear-gradient(${background.gradientAngle}deg, ${background.gradientStart}, ${background.gradientEnd})`,
      };
    }
    return {
      backgroundColor: background.solidColor,
    };
  };

  const renderPatternSvg = () => {
    if (background.pattern === 'none' || background.patternOpacity <= 0) return null;
    const opacity = background.patternOpacity;

    if (background.pattern === 'grid') {
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ opacity }}>
          <defs>
            <pattern id="cc-grid" width="18" height="18" patternUnits="userSpaceOnUse">
              <path d="M 18 0 L 0 0 0 18" fill="none" stroke="#64748B" strokeWidth="0.6" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#cc-grid)" />
        </svg>
      );
    }

    if (background.pattern === 'diagonal') {
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ opacity }}>
          <defs>
            <pattern
              id="cc-diag"
              width="14"
              height="14"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="14" stroke="#64748B" strokeWidth="0.8" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#cc-diag)" />
        </svg>
      );
    }

    if (background.pattern === 'dots') {
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ opacity }}>
          <defs>
            <pattern id="cc-dots" width="16" height="16" patternUnits="userSpaceOnUse">
              <circle cx="8" cy="8" r="1" fill="#64748B" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#cc-dots)" />
        </svg>
      );
    }

    if (background.pattern === 'waves') {
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ opacity }}>
          <defs>
            <pattern id="cc-waves" width="72" height="16" patternUnits="userSpaceOnUse">
              <path
                d="M0 8 Q 18 1, 36 8 T 72 8"
                fill="none"
                stroke="#64748B"
                strokeWidth="0.7"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#cc-waves)" />
        </svg>
      );
    }

    // Guilloche waves
    return (
      <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ opacity }}>
        <defs>
          <pattern id="cc-guilloche" width="80" height="24" patternUnits="userSpaceOnUse">
            <path
              d="M0 12 Q 20 2, 40 12 T 80 12"
              fill="none"
              stroke="#64748B"
              strokeWidth="0.7"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#cc-guilloche)" />
      </svg>
    );
  };

  const wrapElement = (
    id: CardElementId,
    children: React.ReactNode,
    extraClass = ''
  ) => {
    const st = elements[id];
    if (!st || !st.visible) return null;
    const isSelected = interactive && selectedElement === id;

    return (
      <div
        onClick={(e) => {
          if (!interactive || !onSelectElement) return;
          e.stopPropagation();
          onSelectElement(id);
        }}
        className={`relative group ${
          interactive ? 'cursor-pointer transition-shadow rounded-[3px]' : ''
        } ${
          isSelected
            ? 'ring-2 ring-blue-600 ring-offset-1 ring-offset-transparent z-20'
            : interactive
              ? 'hover:ring-1 hover:ring-blue-400/75'
              : ''
        } ${extraClass}`}
        style={{
          transform: `translate(${st.offsetX}px, ${st.offsetY}px)`,
        }}
      >
        {children}
        {isSelected && onHideElement && (
          <button
            type="button"
            title="Remove this element from card"
            onClick={(e) => {
              e.stopPropagation();
              onHideElement(id);
            }}
            className="no-print absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center shadow hover:bg-red-600 transition-colors z-30"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
    );
  };

  const textStyleFor = (id: CardElementId): React.CSSProperties => {
    const st = elements[id];
    if (!st) return {};
    return {
      fontFamily: st.fontFamily,
      fontSize: `${st.fontSize}px`,
      fontWeight: st.fontWeight,
      fontStyle: st.italic ? 'italic' : 'normal',
      textDecoration: st.underline ? 'underline' : 'none',
      textTransform: st.uppercase ? 'uppercase' : 'none',
      textAlign: st.align,
      color: st.color,
      letterSpacing: `${st.letterSpacing}px`,
      lineHeight: 1.28,
    };
  };

  const renderFieldLine = (
    id: CardElementId,
    label: string,
    value: string,
    compact = false
  ) => {
    if (!elements[id]?.visible || !value) return null;
    return wrapElement(
      id,
      <div style={textStyleFor(id)} className={compact ? 'truncate' : 'break-words'}>
        {template.showFieldLabels && label ? (
          <span className="opacity-70 font-medium mr-1">{label}:</span>
        ) : null}
        <span>{value}</span>
      </div>,
      'w-full'
    );
  };

  const initials = student.fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();

  const photoRadius =
    photo.shape === 'circle' ? '9999px' : photo.shape === 'rounded' ? '10px' : '2px';

  const photoBox = wrapElement(
    'studentPhoto',
    <div
      className="overflow-hidden bg-slate-200 flex items-center justify-center shrink-0"
      style={{
        width: isLandscape ? Math.min(96, photo.width) : photo.width,
        height: isLandscape ? Math.min(116, photo.height) : photo.height,
        borderRadius: photoRadius,
        border: `${photo.borderWidth}px solid ${photo.borderColor}`,
      }}
    >
      {student.photoUrl ? (
        <img
          src={student.photoUrl}
          alt={student.fullName}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full bg-slate-200/90 flex flex-col items-center justify-center text-slate-600">
          <span className="text-lg font-bold tracking-tight font-display">{initials || 'ID'}</span>
          <span className="text-[8px] uppercase tracking-wider text-slate-500 mt-0.5">Photo</span>
        </div>
      )}
    </div>
  );

  const logoSize = isLandscape ? Math.min(36, header.logoSize) : header.logoSize;
  const headerLogo =
    header.logoUrl && elements.schoolLogo.visible
      ? wrapElement(
          'schoolLogo',
          <div
            className="bg-white rounded-md overflow-hidden flex items-center justify-center shrink-0 shadow-xs"
            style={{ width: logoSize, height: logoSize }}
          >
            <img
              src={header.logoUrl}
              alt="School Logo"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
        )
      : null;

  const headerH = isLandscape ? Math.min(68, header.height) : header.height;
  const footerH = isLandscape ? Math.min(44, footer.height) : footer.height;

  const qrBlock =
    qrCode.visible && elements.qrCode.visible
      ? wrapElement(
          'qrCode',
          <QrCodeMatrix
            value={`${student.rollNumber}|${student.fullName}|${header.title}`}
            size={isLandscape ? Math.min(52, qrCode.size) : qrCode.size}
          />
        )
      : null;

  return (
    <div
      style={{
        width: dim.width * scale,
        height: dim.height * scale,
      }}
      className={`relative shrink-0 ${className}`}
    >
      <div
        dir={template.language === 'ar' ? 'rtl' : 'ltr'}
        className="relative overflow-hidden flex flex-col select-none shadow-[0_18px_42px_-14px_rgba(15,23,42,0.22)]"
        style={{
          width: dim.width,
          height: dim.height,
          transform: scale !== 1 ? `scale(${scale})` : undefined,
          transformOrigin: 'top left',
          borderRadius: `${background.cornerRadius}px`,
          border: `${background.borderWidth}px solid ${background.borderColor}`,
          ...getBackgroundStyle(),
        }}
      >
        {/* Custom or Curated Background Image */}
        {background.mode === 'image' && background.imageUrl && (
          <img
            src={background.imageUrl}
            alt="Card Background"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            style={{
              opacity: background.imageOpacity,
              transform: isPresetStudioPaper ? 'scale(1.24)' : undefined,
            }}
          />
        )}

        {/* Color Tint Overlay */}
        {background.overlayOpacity > 0 && (
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundColor: background.overlayColor,
              opacity: background.overlayOpacity,
            }}
          />
        )}

        {/* Security Pattern */}
        {renderPatternSvg()}

        {/* Tiled Diagonal Copyright Watermark */}
        {copyright.enabled && copyright.placement === 'watermark' && (
          <div
            className="absolute inset-0 pointer-events-none overflow-hidden flex flex-col justify-center items-center gap-12 z-10"
            style={{ opacity: Math.min(0.3, copyright.opacity) }}
          >
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="-rotate-24 whitespace-nowrap font-semibold tracking-wider"
                style={{
                  color: copyright.color,
                  fontSize: `${Math.max(8, copyright.fontSize + 1)}px`,
                }}
              >
                {copyright.text}
              </div>
            ))}
          </div>
        )}

        {/* Vertical Edge Copyright */}
        {copyright.enabled && copyright.placement === 'edge' && (
          <div
            className="absolute left-1.5 top-1/2 -translate-y-1/2 -rotate-90 origin-center whitespace-nowrap pointer-events-none z-20 font-medium"
            style={{
              opacity: copyright.opacity,
              color: copyright.color,
              fontSize: `${copyright.fontSize}px`,
            }}
          >
            {copyright.text}
          </div>
        )}

        {/* Header */}
        {header.visible && (
          <div
            className="relative z-10 px-3.5 flex items-center shrink-0"
            style={{
              height: headerH,
              backgroundColor: header.bgColor,
              borderBottom: `3px solid ${header.accentBorderColor}`,
            }}
          >
            <div
              className={`w-full flex items-center gap-2.5 ${
                header.logoAlign === 'right'
                  ? 'flex-row-reverse'
                  : header.logoAlign === 'center'
                    ? 'flex-col justify-center gap-1'
                    : 'flex-row'
              }`}
            >
              {headerLogo}
              <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                {wrapElement(
                  'headerTitle',
                  <div style={textStyleFor('headerTitle')} className="truncate">
                    {header.title}
                  </div>
                )}
                {wrapElement(
                  'headerSubtitle',
                  <div style={textStyleFor('headerSubtitle')} className="truncate">
                    {header.subtitle}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Card Body */}
        <div className="relative z-10 flex-1 px-4 py-3 flex flex-col justify-between overflow-hidden">
          {isLandscape ? (
            <div className="flex-1 flex items-center gap-4 min-h-0">
              {photo.align !== 'right' && photoBox}
              <div className="flex-1 min-w-0 flex flex-col gap-1">
                {wrapElement(
                  'studentName',
                  <div style={textStyleFor('studentName')} className="truncate">
                    {student.fullName}
                  </div>
                )}
                {renderFieldLine('className', template.fieldLabels.className, student.className, true)}
                {renderFieldLine('rollNumber', template.fieldLabels.rollNumber, student.rollNumber, true)}
                <div className="mt-0.5 flex flex-col gap-0.5">
                  {renderFieldLine('fatherName', template.fieldLabels.fatherName, student.fatherName, true)}
                  {renderFieldLine('motherName', template.fieldLabels.motherName, student.motherName, true)}
                  {renderFieldLine('dob', template.fieldLabels.dob, student.dob, true)}
                  {renderFieldLine('bloodGroup', template.fieldLabels.bloodGroup, student.bloodGroup, true)}
                  {renderFieldLine('phone', template.fieldLabels.phone, student.phone, true)}
                  {renderFieldLine('address', template.fieldLabels.address, student.address, true)}
                </div>
              </div>
              {photo.align === 'right' && photoBox}
              {qrBlock && <div className="self-end">{qrBlock}</div>}
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between min-h-0">
              <div
                className={`w-full flex ${
                  photo.align === 'left'
                    ? 'justify-start'
                    : photo.align === 'right'
                      ? 'justify-end'
                      : 'justify-center'
                }`}
              >
                {photoBox}
              </div>

              <div className="flex flex-col gap-0.5 my-1">
                {wrapElement(
                  'studentName',
                  <div style={textStyleFor('studentName')} className="leading-tight">
                    {student.fullName}
                  </div>
                )}
                {renderFieldLine('className', template.fieldLabels.className, student.className)}
                {renderFieldLine('rollNumber', template.fieldLabels.rollNumber, student.rollNumber)}
              </div>

              <div className="flex items-end gap-2.5 mt-1">
                {qrBlock && qrCode.align === 'left' && qrBlock}
                <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                  {renderFieldLine('fatherName', template.fieldLabels.fatherName, student.fatherName)}
                  {renderFieldLine('motherName', template.fieldLabels.motherName, student.motherName)}
                  {renderFieldLine('dob', template.fieldLabels.dob, student.dob)}
                  {renderFieldLine('bloodGroup', template.fieldLabels.bloodGroup, student.bloodGroup)}
                  {renderFieldLine('phone', template.fieldLabels.phone, student.phone)}
                  {renderFieldLine('address', template.fieldLabels.address, student.address)}
                </div>
                {qrBlock && qrCode.align !== 'left' && qrBlock}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {footer.visible && (
          <div
            className="relative z-10 px-3.5 py-1.5 flex flex-col justify-center shrink-0"
            style={{
              height: footerH,
              backgroundColor: footer.bgColor,
            }}
          >
            <div className="flex items-end justify-between gap-2">
              <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                {wrapElement(
                  'footerTitle',
                  <div style={textStyleFor('footerTitle')} className="truncate">
                    {footer.authorityTitle}
                  </div>
                )}
                {wrapElement(
                  'footerContact',
                  <div style={textStyleFor('footerContact')} className="truncate">
                    {footer.contactLine}
                  </div>
                )}
              </div>
              {footer.signatureUrl &&
                elements.signatureImage.visible &&
                wrapElement(
                  'signatureImage',
                  <img
                    src={footer.signatureUrl}
                    alt="Authorized Signature"
                    referrerPolicy="no-referrer"
                    className="h-5 max-w-[66px] object-contain brightness-0 invert opacity-90"
                  />
                )}
            </div>

            {copyright.enabled && copyright.placement === 'footer' && (
              <div
                onClick={(e) => {
                  if (!interactive || !onSelectElement) return;
                  e.stopPropagation();
                  onSelectElement('copyrightText');
                }}
                className={`mt-0.5 text-center truncate ${
                  interactive ? 'cursor-pointer hover:underline' : ''
                }`}
                style={{
                  opacity: copyright.opacity,
                  color: copyright.color,
                  fontSize: `${copyright.fontSize}px`,
                }}
              >
                {copyright.text}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
