import React, { useState } from 'react';
import { SketchPicker } from 'react-color';

const normalizeHex = (raw) => {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[A-Fa-f0-9]{3}$/.test(cleaned)) {
    return (
      '#' +
      cleaned
        .split('')
        .map((c) => c + c)
        .join('')
        .toLowerCase()
    );
  }
  if (/^[A-Fa-f0-9]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  return null;
};

const hexToRgb = (hex) => {
  const full = normalizeHex(hex);
  if (!full) return null;
  const result = /^#([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(full);
  return result
    ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16),
      }
    : null;
};

const rgbToHsl = (r, g, b) => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
      default:
        break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
};

// WCAG 2.1 relative luminance & contrast ratio
const relativeLuminance = ({ r, g, b }) => {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
};

const contrastRatio = (rgb1, rgb2) => {
  if (!rgb1 || !rgb2) return 1;
  const l1 = relativeLuminance(rgb1);
  const l2 = relativeLuminance(rgb2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
};

const PRESET_COLORS = [
  { name: 'Copper', color: '#e8955f' },
  { name: 'Cobalt', color: '#3b82f6' },
  { name: 'Emerald', color: '#34d399' },
  { name: 'Amber', color: '#fbbf24' },
  { name: 'Coral', color: '#f87171' },
  { name: 'Violet', color: '#a78bfa' },
  { name: 'Sky', color: '#38bdf8' },
  { name: 'Rose', color: '#f472b6' },
  { name: 'Slate', color: '#64748b' },
  { name: 'Obsidian', color: '#0f1117' },
  { name: 'White', color: '#ffffff' },
];

const ColorPicker = () => {
  const [color, setColor] = useState('#e8955f');
  const [hexInput, setHexInput] = useState('#e8955f');
  const [colorHistory, setColorHistory] = useState([
    '#e8955f',
    '#3b82f6',
    '#34d399',
    '#a78bfa',
    '#f87171',
    '#0f1117',
  ]);
  const [copiedLabel, setCopiedLabel] = useState('');

  const selectColor = (hex) => {
    setColor(hex);
    setHexInput(hex);
  };

  const handleColorChange = (colorObj) => {
    selectColor(colorObj.hex);
  };

  const handleHexInputChange = (e) => {
    const val = e.target.value;
    setHexInput(val);
    const valid = normalizeHex(val);
    if (valid) {
      setColor(valid);
    }
  };

  const copyToClipboard = (text, label) => {
    navigator.clipboard.writeText(text);
    setCopiedLabel(label);
    setTimeout(() => setCopiedLabel(''), 1600);
  };

  const addToHistory = () => {
    if (!colorHistory.includes(color)) {
      setColorHistory([color, ...colorHistory.slice(0, 11)]);
    }
  };

  const removeFromHistory = (hex, e) => {
    e.stopPropagation();
    setColorHistory((prev) => prev.filter((c) => c !== hex));
  };

  const rgb = hexToRgb(color);
  const hsl = rgb ? rgbToHsl(rgb.r, rgb.g, rgb.b) : null;
  const whiteContrast = contrastRatio(rgb, { r: 255, g: 255, b: 255 });
  const darkContrast = contrastRatio(rgb, { r: 15, g: 17, b: 23 });

  const colorFormats = [
    { label: 'HEX', value: color.toUpperCase() },
    { label: 'RGB', value: rgb ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : '' },
    { label: 'RGBA', value: rgb ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 1)` : '' },
    { label: 'HSL', value: hsl ? `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)` : '' },
    { label: 'HSLA', value: hsl ? `hsla(${hsl.h}, ${hsl.s}%, ${hsl.l}%, 1)` : '' },
  ];

  const renderWcagBadges = (ratio) => (
    <div className="d-flex gap-1 align-items-center">
      <span className="badge-pill" style={{ fontFamily: 'var(--font-mono)' }}>
        {ratio.toFixed(2)}:1
      </span>
      <span className={`badge-pill ${ratio >= 4.5 ? 'badge-pill--ok' : 'badge-pill--err'}`}>
        AA {ratio >= 4.5 ? '✓' : '✕'}
      </span>
      <span className={`badge-pill ${ratio >= 7 ? 'badge-pill--ok' : 'badge-pill--warn'}`}>
        AAA {ratio >= 7 ? '✓' : '✕'}
      </span>
    </div>
  );

  return (
    <div className="tool-container">
      <div className="tool-header">
        <div className="tool-header-info">
          <h1 className="tool-title">Color Picker & Converter</h1>
          <p className="tool-description">
            Pick colors, convert between HEX/RGB/HSL, manage palettes, and check WCAG contrast ratios.
          </p>
        </div>
        <div className="tool-header-actions">
          <span
            className="badge-pill"
            style={{
              fontFamily: 'var(--font-mono)',
              padding: '5px 10px',
            }}
          >
            <span
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '50%',
                backgroundColor: color,
                display: 'inline-block',
              }}
            />
            {color.toUpperCase()}
          </span>
          <button className="btn btn-primary btn-sm" onClick={addToHistory}>
            + Save to Palette
          </button>
        </div>
      </div>

      <div className="split-layout" style={{ minHeight: 'auto', alignItems: 'start' }}>
        <div className="split-panel">
          <div className="split-panel-header">
            <span>Visual Picker</span>
          </div>
          <div
            className="split-panel-content"
            style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <SketchPicker
                color={color}
                onChange={handleColorChange}
                width="100%"
                styles={{
                  default: {
                    picker: {
                      background: '#151821',
                      boxShadow: 'none',
                      border: '1px solid rgba(255,255,255,0.08)',
                      borderRadius: '8px',
                    },
                  },
                }}
              />
            </div>

            <div className="form-group mb-0">
              <label className="form-label" htmlFor="manual-hex-input">
                Manual HEX Input (supports #RGB or #RRGGBB)
              </label>
              <input
                id="manual-hex-input"
                type="text"
                className="form-control"
                style={{ fontFamily: 'var(--font-mono)' }}
                value={hexInput}
                onChange={handleHexInputChange}
                placeholder="#e8955f"
              />
            </div>
          </div>
        </div>

        <div className="split-panel">
          <div className="split-panel-header">
            <span>Color Formats & Preview</span>
          </div>
          <div className="split-panel-content" style={{ padding: '20px' }}>
            <div
              style={{
                width: '100%',
                height: '86px',
                backgroundColor: color,
                border: '1px solid var(--border-default)',
                borderRadius: '8px',
                marginBottom: '18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: darkContrast > whiteContrast ? '#0f1117' : '#ffffff',
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
                fontSize: '18px',
                letterSpacing: '0.03em',
              }}
            >
              {color.toUpperCase()}
            </div>

            {colorFormats.map((format) => (
              <div key={format.label} className="form-group">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <label className="form-label mb-0">{format.label}</label>
                  <button
                    className={`btn btn-secondary btn-sm ${
                      copiedLabel === format.label ? 'btn-copied' : ''
                    }`}
                    onClick={() => copyToClipboard(format.value, format.label)}
                  >
                    {copiedLabel === format.label ? '✓ Copied' : 'Copy'}
                  </button>
                </div>
                <input
                  type="text"
                  className="form-control"
                  value={format.value}
                  readOnly
                  style={{ fontFamily: 'var(--font-mono)' }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* WCAG Contrast Checker */}
      <div className="tool-section">
        <h3 className="section-title">WCAG Contrast Check</h3>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '14px',
          }}
        >
          <div className="card">
            <div className="card-header d-flex justify-content-between align-items-center">
              <span>On White (#FFFFFF)</span>
              {renderWcagBadges(whiteContrast)}
            </div>
            <div className="card-body">
              <div
                style={{
                  backgroundColor: '#ffffff',
                  color,
                  padding: '14px',
                  borderRadius: '6px',
                  fontWeight: 600,
                }}
              >
                The quick brown fox jumps over the lazy dog.
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header d-flex justify-content-between align-items-center">
              <span>On Dark (#0F1117)</span>
              {renderWcagBadges(darkContrast)}
            </div>
            <div className="card-body">
              <div
                style={{
                  backgroundColor: '#0f1117',
                  color,
                  padding: '14px',
                  borderRadius: '6px',
                  border: '1px solid var(--border-subtle)',
                  fontWeight: 600,
                }}
              >
                The quick brown fox jumps over the lazy dog.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Saved Palette */}
      <div className="tool-section">
        <h3 className="section-title">Saved Palette</h3>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))',
            gap: '10px',
          }}
        >
          {colorHistory.map((historyColor) => (
            <div
              key={historyColor}
              style={{
                height: '62px',
                backgroundColor: historyColor,
                border:
                  historyColor === color
                    ? '2px solid #ffffff'
                    : '1px solid var(--border-default)',
                borderRadius: '8px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                padding: '6px 8px',
                color: '#ffffff',
                textShadow: '0 1px 3px rgba(0,0,0,0.85)',
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                fontWeight: 600,
                position: 'relative',
              }}
              onClick={() => selectColor(historyColor)}
              title={`Select ${historyColor.toUpperCase()}`}
            >
              <span>{historyColor.toUpperCase()}</span>
              <button
                type="button"
                aria-label={`Remove ${historyColor}`}
                onClick={(e) => removeFromHistory(historyColor, e)}
                style={{
                  background: 'rgba(0,0,0,0.45)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '4px',
                  width: '16px',
                  height: '16px',
                  fontSize: '11px',
                  lineHeight: '16px',
                  padding: 0,
                  cursor: 'pointer',
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Quick Presets */}
      <div className="samples-bar">
        <span className="samples-label">Presets:</span>
        {PRESET_COLORS.map((preset) => (
          <button
            key={preset.name}
            className="btn btn-secondary btn-sm"
            onClick={() => selectColor(preset.color)}
          >
            <span
              style={{
                width: '12px',
                height: '12px',
                borderRadius: '3px',
                backgroundColor: preset.color,
                border: '1px solid rgba(255,255,255,0.25)',
                display: 'inline-block',
              }}
            />
            {preset.name}
          </button>
        ))}
      </div>
    </div>
  );
};

export default ColorPicker;
