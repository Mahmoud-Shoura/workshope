import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useGlassStore } from '../../hooks/useGlassStore';
import { orderRemaining } from '../../utils/orderMoney';
import { isOpening } from '../../utils/openings';
import { toastError, toastSuccess } from '../Toast/toast';
import './History.css';

// نافذة تسجيل دفعة على فاتورة من فواتير العميل.
// بتستخدم نفس دالة المخزن updateOrderPayment، فبتكتب في payment_history
// ونفس المتبقي اللي الفاتورة ودفتر الديون ولوحة الإحصائيات بيقروا منه.
const orderSerial = (order) => (isOpening(order)
    ? 'حساب قديم'
    : (order?.serialNumber || order?.serial_number || '—'));

export function RecordPaymentModal({ customer, onClose }) {
    const { updateOrderPayment } = useGlassStore();
    const openOrders = (customer?.orders || []).filter(o => orderRemaining(o) > 0.01);
    const [orderId, setOrderId] = useState(openOrders[0]?.id || '');
    const [amount, setAmount] = useState('');
    const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [note, setNote] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const amountRef = useRef(null);

    useEffect(() => { amountRef.current?.focus(); }, []);

    // Esc يقفل النافذة زي باقي نوافذ الموقع
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [saving, onClose]);

    const selected = openOrders.find(o => o.id === orderId) || openOrders[0] || null;
    const selectedRemaining = selected ? orderRemaining(selected) : 0;

    const handleSave = async () => {
        if (!selected) { setError('مفيش فاتورة عليها مبلغ متبقي.'); return; }
        const value = Number(String(amount).replace(/,/g, '').trim());
        if (!Number.isFinite(value) || value <= 0) { setError('اكتب مبلغ أكبر من صفر.'); return; }
        if (value > selectedRemaining + 0.009) {
            setError(`المبلغ أكبر من المتبقي على الفاتورة (${selectedRemaining.toLocaleString()} ج.م).`);
            return;
        }
        setSaving(true);
        setError('');
        const isoDate = date ? new Date(date + 'T12:00:00').toISOString() : new Date().toISOString();
        const res = await updateOrderPayment(selected.id, {
            amount: value,
            note: note.trim() || 'دفعة',
            date: isoDate,
        });
        setSaving(false);
        if (!res?.ok) {
            setError('الدفعة ماتسجلتش. جرّب تاني.');
            toastError('تسجيل الدفعة ماحصلش: ' + (res?.errorText || 'خطأ غير معروف'));
            return;
        }
        toastSuccess(`تم تسجيل دفعة ${value.toLocaleString()} ج.م على الفاتورة \u2066${orderSerial(selected)}\u2067`);
        onClose();
    };

    return createPortal(
        <div className="pay-modal-overlay" onClick={e => { if (e.target === e.currentTarget && !saving) onClose(); }}>
            <div className="pay-modal" role="dialog" aria-modal="true" aria-label="تسجيل دفعة">
                <div className="pay-modal-head">
                    <h3>تسجيل دفعة — {customer?.customerName}</h3>
                    <button type="button" className="pay-modal-close" onClick={onClose} disabled={saving} aria-label="إغلاق">
                        <X size={18} />
                    </button>
                </div>

                <div className="pay-modal-body">
                    {openOrders.length === 0 ? (
                        <p className="pay-modal-empty">مفيش فواتير عليها مبلغ متبقي للعميل ده.</p>
                    ) : (
                        <>
                            <label className="pay-field">
                                <span>الفاتورة</span>
                                <select value={selected?.id || ''} onChange={e => { setOrderId(e.target.value); setError(''); }}>
                                    {openOrders.map(o => (
                                        <option key={o.id} value={o.id}>
                                            {`\u2066${orderSerial(o)}\u2067 — متبقي ${orderRemaining(o).toLocaleString()} ج.م`}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className="pay-field">
                                <span>المبلغ (ج.م)</span>
                                <div className="pay-amount-row">
                                    <input
                                        ref={amountRef}
                                        type="number"
                                        inputMode="decimal"
                                        min="0"
                                        step="0.01"
                                        placeholder="0"
                                        value={amount}
                                        onChange={e => { setAmount(e.target.value); setError(''); }}
                                        onKeyDown={e => { if (e.key === 'Enter') handleSave(); }}
                                    />
                                    <button
                                        type="button"
                                        className="pay-fill-remaining"
                                        onClick={() => { setAmount(String(selectedRemaining)); setError(''); }}
                                    >
                                        المتبقي كله ({selectedRemaining.toLocaleString()})
                                    </button>
                                </div>
                            </label>

                            <label className="pay-field">
                                <span>التاريخ</span>
                                <input type="date" value={date} onChange={e => setDate(e.target.value)} />
                            </label>

                            <label className="pay-field">
                                <span>البيان (اختياري)</span>
                                <input
                                    type="text"
                                    placeholder="دفعة نقدية / تحويل / فودافون كاش"
                                    value={note}
                                    onChange={e => setNote(e.target.value)}
                                    maxLength={60}
                                />
                            </label>

                            <p className="pay-modal-hint">
                                الدفعة بتتحفظ على الفاتورة وفي سجل دفعات العميل، والمتبقي في الفاتورة وفي دفتر الديون بيتحدثوا معاها.
                            </p>
                        </>
                    )}
                    {error && <p className="pay-modal-error">{error}</p>}
                </div>

                <div className="pay-modal-actions">
                    <button type="button" className="btn-pay-cancel" onClick={onClose} disabled={saving}>إلغاء</button>
                    <button
                        type="button"
                        className="btn-pay-save"
                        onClick={handleSave}
                        disabled={saving || openOrders.length === 0}
                    >
                        {saving ? 'بيسجل...' : 'حفظ الدفعة'}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
}
