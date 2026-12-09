import React, { useEffect, useMemo, useState } from 'react';
import { Percent, X, Copy, Check, CalendarDays, RotateCcw } from 'lucide-react';
import { ZAKAT_RATE, VAT_DEFAULT_RATE, RATE_LABEL } from '../../config/taxes';
import { useGlassStore } from '../../hooks/useGlassStore';
import { computeStats, ordersInRange, invoicesLabel } from '../../utils/summary';
import './TaxCalculator.css';

// حاسبة الزكاة والضريبة: حاسبة بس، مفيش أي حفظ في قاعدة البيانات ومفيش أي تأثير على الفاتورة
const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// نسبة الضريبة اللي كتبها المستخدم آخر مرة — محفوظة على الجهاز بس
const VAT_RATE_LS_KEY = 'tax_vat_rate_v1';

const readSavedVatRate = () => {
    try {
        const saved = localStorage.getItem(VAT_RATE_LS_KEY);
        if (saved !== null && saved !== '') return saved;
    } catch {
        // ignore
    }
    return String(VAT_DEFAULT_RATE);
};

const saveVatRate = (value) => {
    try {
        localStorage.setItem(VAT_RATE_LS_KEY, value);
    } catch {
        // ignore
    }
};

// نسبة مكتوبة: فاضية = صفر، وأي حاجة مش رقم = صفر
const parseRate = (raw) => {
    const text = String(raw ?? '').trim();
    if (!text) return 0;
    const n = Number(text);
    return Number.isFinite(n) && n >= 0 ? n : 0;
};

const amountText = (n) => (Number(n) > 0 ? String(Number(Number(n).toFixed(2))) : '');

// ───────── جسم الحاسبة (نفس الحاجة في النافذة وفي الصفحة) ─────────
function TaxCalculatorBody({ amount, onAmountChange, onAmountEdited, mode, onModeChange, vatRate, onVatRateChange }) {
    const [copied, setCopied] = useState('');

    const value = Math.max(0, Number(amount) || 0);
    const zakat = (value * ZAKAT_RATE) / 100;
    const vat = parseRate(vatRate);
    const vatAmount = mode === 'before' ? (value * vat) / 100 : (value * vat) / (100 + vat);
    const net = mode === 'before' ? value : value - vatAmount;
    const total = mode === 'before' ? value + vatAmount : value;

    const copy = async (text, key) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(key);
            setTimeout(() => setCopied(''), 1400);
        } catch {
            // ignore
        }
    };

    const rows = [
        {
            key: 'zakat',
            label: 'الزكاة',
            hint: `${RATE_LABEL(ZAKAT_RATE)} من المبلغ (ثابتة)`,
            value: zakat,
            tone: 'zakat',
        },
        {
            key: 'vat',
            label: 'ضريبة القيمة المضافة',
            hint: vat > 0
                ? (mode === 'before' ? `${RATE_LABEL(vat)} من المبلغ` : `${RATE_LABEL(vat)} جوه المبلغ`)
                : 'مفيش نسبة مكتوبة',
            value: vatAmount,
            tone: 'vat',
        },
        {
            key: 'total',
            label: mode === 'before' ? 'الإجمالي بعد الضريبة' : 'المبلغ قبل الضريبة',
            hint: mode === 'before' ? 'المبلغ + الضريبة' : 'المبلغ − الضريبة',
            value: mode === 'before' ? total : net,
            tone: 'total',
        },
    ];

    return (
        <>
            <label className="tax-field-label" htmlFor="tax-amount">المبلغ اللي بتحسب عليه (ج.م)</label>
            <input
                id="tax-amount"
                className="tax-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => {
                    onAmountChange(e.target.value);
                    if (onAmountEdited) onAmountEdited();
                }}
                placeholder="0.00"
            />
            <small className="tax-amount-hint">الرقم ده انت اللي بتختاره — عدّله زي ما تحب.</small>

            <div className="tax-mode">
                <button
                    type="button"
                    className={`tax-mode-opt ${mode === 'before' ? 'active' : ''}`}
                    onClick={() => onModeChange('before')}
                >
                    المبلغ قبل الضريبة
                </button>
                <button
                    type="button"
                    className={`tax-mode-opt ${mode === 'with' ? 'active' : ''}`}
                    onClick={() => onModeChange('with')}
                >
                    شامل الضريبة
                </button>
            </div>

            <div className="tax-rate-field">
                <label htmlFor="tax-vat-rate">نسبة الضريبة %</label>
                <input
                    id="tax-vat-rate"
                    className="tax-rate-input"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={vatRate}
                    onChange={(e) => onVatRateChange(e.target.value)}
                    placeholder="0"
                    aria-label="نسبة الضريبة بالنسبة المئوية"
                />
            </div>

            <div className="tax-rows">
                {rows.map((row) => (
                    <div key={row.key} className={`tax-row ${row.tone}`}>
                        <div className="tax-row-text">
                            <span className="tax-row-label">{row.label}</span>
                            <span className="tax-row-hint">{row.hint}</span>
                        </div>
                        <div className="tax-row-value">
                            <strong>{money(row.value)} ج.م</strong>
                            <button
                                type="button"
                                className="tax-copy"
                                onClick={() => copy(row.value.toFixed(2), row.key)}
                                aria-label="نسخ"
                            >
                                {copied === row.key ? <Check size={14} /> : <Copy size={14} />}
                            </button>
                        </div>
                    </div>
                ))}
            </div>

            <small className="tax-note">
                الرقمين دول تقديرات محسوبة من المبلغ اللي انت كتبته، مش مبالغ مستحقة. رقم مبيعات الفترة مرجع بس.
            </small>
        </>
    );
}

// ───────── زرار + نافذة جوه صفحة الحاسبة ─────────
export function TaxCalculatorButton({ defaultAmount = 0 }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button type="button" className="tax-open-btn" onClick={() => setOpen(true)}>
                <Percent size={15} />
                زكاة / ضريبة
            </button>
            {open && <TaxCalculatorModal initialAmount={defaultAmount} onClose={() => setOpen(false)} />}
        </>
    );
}

function TaxCalculatorModal({ initialAmount, onClose }) {
    const [amount, setAmount] = useState(() => amountText(initialAmount));
    const [mode, setMode] = useState('before');
    const [vatRate, setVatRate] = useState(readSavedVatRate);

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const changeVatRate = (raw) => {
        setVatRate(raw);
        saveVatRate(raw);
    };

    return (
        <div className="tax-overlay" onClick={onClose}>
            <div className="tax-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="حاسبة الزكاة والضريبة">
                <div className="tax-head">
                    <span className="tax-head-icon"><Percent size={18} /></span>
                    <h3>حاسبة الزكاة والضريبة</h3>
                    <button type="button" className="tax-close" onClick={onClose} aria-label="إغلاق">
                        <X size={16} />
                    </button>
                </div>
                <TaxCalculatorBody
                    amount={amount}
                    onAmountChange={setAmount}
                    mode={mode}
                    onModeChange={setMode}
                    vatRate={vatRate}
                    onVatRateChange={changeVatRate}
                />
            </div>
        </div>
    );
}

// ───────── صفحة لوحدها: بتاخد إجمالي مبيعات الفترة اللي يختارها ─────────
const PERIODS = [
    { id: 'today', label: 'اليوم' },
    { id: '7d', label: 'آخر 7 أيام' },
    { id: 'month', label: 'هذا الشهر' },
    { id: 'all', label: 'الكل' },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

const periodRangeFor = (id) => {
    const now = new Date();
    if (id === 'all') return null;
    if (id === 'today') return { start: startOfDay(now), end: endOfDay(now) };
    if (id === '7d') return { start: startOfDay(new Date(now.getTime() - 6 * DAY_MS)), end: endOfDay(now) };
    return {
        start: new Date(now.getFullYear(), now.getMonth(), 1),
        end: endOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    };
};

export function TaxCalculatorPage() {
    const { orders = [] } = useGlassStore();
    const [period, setPeriod] = useState('month');
    const [amount, setAmount] = useState('');
    const [touched, setTouched] = useState(false);
    const [mode, setMode] = useState('before');
    const [vatRate, setVatRate] = useState(readSavedVatRate);

    const { sales, count } = useMemo(() => {
        const range = periodRangeFor(period);
        const list = range ? ordersInRange(orders, range) : (orders || []);
        return { sales: computeStats(list).revenue, count: list.length };
    }, [orders, period]);

    // المبلغ بيتعبّى من مبيعات الفترة، وبس لو المستخدم ماغيّرش المبلغ بنفسه
    useEffect(() => {
        if (touched) return;
        setAmount(amountText(sales));
    }, [sales, touched]);

    const changeVatRate = (raw) => {
        setVatRate(raw);
        saveVatRate(raw);
    };

    const backToPeriodSales = () => {
        setTouched(false);
        setAmount(amountText(sales));
    };

    const periodLabel = PERIODS.find((p) => p.id === period)?.label || '';

    return (
        <div className="tax-page">
            <div className="tax-page-head">
                <h2>الزكاة والضريبة</h2>
                <p>اختار الفترة، والمبلغ بيتعبّى من مبيعاتها كرقم مرجعي تقدر تعدّله زي ما تحب.</p>
            </div>

            <div className="tax-page-card">
                <div className="tax-period">
                    {PERIODS.map((p) => (
                        <button
                            key={p.id}
                            type="button"
                            className={`tax-period-opt ${period === p.id ? 'active' : ''}`}
                            onClick={() => setPeriod(p.id)}
                        >
                            {p.label}
                        </button>
                    ))}
                </div>

                <div className="tax-sales">
                    <span className="tax-sales-icon"><CalendarDays size={17} /></span>
                    <div className="tax-sales-text">
                        <span className="tax-sales-label">مبيعات {periodLabel} — مرجع</span>
                        <strong className="tax-sales-value">{money(sales)} ج.م</strong>
                        <span className="tax-sales-sub">{invoicesLabel(count)} · مش المبلغ اللي بيتحسب عليه</span>
                    </div>
                    {touched && (
                        <button type="button" className="tax-sales-reset" onClick={backToPeriodSales}>
                            <RotateCcw size={14} />
                            رجّع رقم الفترة
                        </button>
                    )}
                </div>

                <TaxCalculatorBody
                    amount={amount}
                    onAmountChange={setAmount}
                    onAmountEdited={() => setTouched(true)}
                    mode={mode}
                    onModeChange={setMode}
                    vatRate={vatRate}
                    onVatRateChange={changeVatRate}
                />
            </div>
        </div>
    );
}

export default TaxCalculatorButton;
