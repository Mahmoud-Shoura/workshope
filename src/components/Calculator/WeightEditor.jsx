import React from 'react';
import { Plus, Trash2, Scale } from 'lucide-react';
import { WEIGHT_PRESETS, roundKg, kgToGrams, gramsToKg, formatKgNumber } from '../../utils/weight';
import './WeightEditor.css';

export function WeightEditor({ rows = [], pricePerKg = 0, typeName = '', onChange }) {
    const updateRows = (nextRows) => {
        onChange(JSON.stringify(nextRows));
    };

    const handleAddRow = (initialKg = 0.5) => {
        const next = [
            ...rows.map(r => ({ id: r.id, desc: r.desc || '', weightKg: r.weightKg })),
            { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, desc: '', weightKg: initialKg }
        ];
        updateRows(next);
    };

    const handleRemoveRow = (index) => {
        const next = rows
            .filter((_, i) => i !== index)
            .map(r => ({ id: r.id, desc: r.desc || '', weightKg: r.weightKg }));
        updateRows(next);
    };

    const handleField = (index, field, value) => {
        const next = rows.map((r, i) => {
            if (i !== index) return { id: r.id, desc: r.desc || '', weightKg: r.weightKg };
            return { id: r.id, desc: r.desc || '', weightKg: r.weightKg, [field]: value };
        });
        updateRows(next);
    };

    const handlePreset = (index, presetKg) => {
        handleField(index, 'weightKg', roundKg(presetKg));
    };

    const handleAddDelta = (index, deltaGrams) => {
        const current = Number(rows[index]?.weightKg) || 0;
        const nextKg = Math.max(0, roundKg(current + deltaGrams / 1000));
        handleField(index, 'weightKg', nextKg);
    };

    const handleKgInput = (index, raw) => {
        if (raw === '') {
            handleField(index, 'weightKg', '');
            return;
        }
        const n = parseFloat(raw);
        handleField(index, 'weightKg', isNaN(n) ? '' : Math.max(0, roundKg(n)));
    };

    const handleGramsInput = (index, raw) => {
        if (raw === '') {
            handleField(index, 'weightKg', '');
            return;
        }
        const n = parseFloat(raw);
        handleField(index, 'weightKg', isNaN(n) ? '' : Math.max(0, gramsToKg(n)));
    };

    return (
        <div className="weight-editor">
            <div className="weight-editor-header">
                <div className="weight-header-title">
                    <Scale size={16} />
                    <span>إدخال الأوزان (بالكيلو / الجرام)</span>
                </div>
                <span className="weight-price-badge">
                    {Number(pricePerKg || 0).toLocaleString()} ج.م / كجم
                </span>
            </div>

            {rows.length === 0 ? (
                <div className="weight-empty">
                    <Scale size={28} />
                    <p>لا توجد أوزان مدخلة بعد {typeName ? `لـ ${typeName}` : ''}</p>
                    <div className="weight-empty-quick">
                        {WEIGHT_PRESETS.slice(1, 5).map(p => (
                            <button
                                key={p.kg}
                                type="button"
                                className="weight-quick-start-btn"
                                onClick={() => handleAddRow(p.kg)}
                            >
                                + {p.label} ({p.sub})
                            </button>
                        ))}
                    </div>
                </div>
            ) : (
                <div className="weight-rows-list">
                    {rows.map((row, idx) => {
                        const kgVal = row.weightKg === '' ? '' : Number(row.weightKg) || 0;
                        const gramsVal = row.weightKg === '' ? '' : kgToGrams(kgVal);
                        const rowCost = (Number(kgVal) || 0) * Number(pricePerKg || 0);

                        return (
                            <div key={row.id || idx} className="weight-row-card">
                                <div className="weight-row-top">
                                    <span className="weight-row-index">#{idx + 1}</span>
                                    <input
                                        type="text"
                                        className="weight-desc-input"
                                        value={row.desc || ''}
                                        onChange={(e) => handleField(idx, 'desc', e.target.value)}
                                        placeholder="البيان / الوصف (اختياري)..."
                                    />
                                    <button
                                        type="button"
                                        className="weight-del-btn"
                                        onClick={() => handleRemoveRow(idx)}
                                        title="حذف الوزن"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>

                                {/* أزرار الأوزان الجاهزة (ثمن، ربع، نص، إلا ربع، كيلو...) */}
                                <div className="weight-presets-row">
                                    {WEIGHT_PRESETS.map(preset => {
                                        const isActive = kgVal !== '' && Math.abs(kgVal - preset.kg) < 0.0005;
                                        return (
                                            <button
                                                key={preset.kg}
                                                type="button"
                                                className={`weight-preset-btn ${isActive ? 'active' : ''}`}
                                                onClick={() => handlePreset(idx, preset.kg)}
                                            >
                                                <strong>{preset.label}</strong>
                                                <span>{preset.sub}</span>
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* إدخال متزامن بالكيلو أو بالجرام */}
                                <div className="weight-inputs-grid">
                                    <div className="weight-field">
                                        <label>بالكيلو (كجم)</label>
                                        <div className="weight-input-wrap">
                                            <input
                                                type="number"
                                                inputMode="decimal"
                                                step="0.001"
                                                min="0"
                                                value={kgVal}
                                                onChange={(e) => handleKgInput(idx, e.target.value)}
                                                placeholder="0.5"
                                            />
                                            <span className="weight-unit-suffix">كجم</span>
                                        </div>
                                    </div>

                                    <div className="weight-field">
                                        <label>بالجرام (جم)</label>
                                        <div className="weight-input-wrap">
                                            <input
                                                type="number"
                                                inputMode="numeric"
                                                step="1"
                                                min="0"
                                                value={gramsVal}
                                                onChange={(e) => handleGramsInput(idx, e.target.value)}
                                                placeholder="500"
                                            />
                                            <span className="weight-unit-suffix">جم</span>
                                        </div>
                                    </div>

                                    <div className="weight-row-total-box">
                                        <span className="weight-total-label">سعر البند</span>
                                        <strong className="weight-total-value">{rowCost.toFixed(2)} ج.م</strong>
                                        {kgVal !== '' && kgVal > 0 && (
                                            <span className="weight-total-sub">{formatKgNumber(kgVal)} كجم = {kgToGrams(kgVal)} جم</span>
                                        )}
                                    </div>
                                </div>

                                {/* أزرار زيادة ونقصان سريعة */}
                                <div className="weight-step-row">
                                    <span className="weight-step-label">تعديل سريع:</span>
                                    <button type="button" className="weight-step-btn" onClick={() => handleAddDelta(idx, -250)}>−250 جم</button>
                                    <button type="button" className="weight-step-btn" onClick={() => handleAddDelta(idx, -100)}>−100 جم</button>
                                    <button type="button" className="weight-step-btn plus" onClick={() => handleAddDelta(idx, 100)}>+100 جم</button>
                                    <button type="button" className="weight-step-btn plus" onClick={() => handleAddDelta(idx, 250)}>+250 جم</button>
                                    <button type="button" className="weight-step-btn plus" onClick={() => handleAddDelta(idx, 500)}>+500 جم</button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <button
                type="button"
                className="weight-add-row-btn"
                onClick={() => handleAddRow(0.5)}
            >
                <Plus size={16} />
                <span>إضافة وزن جديد</span>
            </button>
        </div>
    );
}
