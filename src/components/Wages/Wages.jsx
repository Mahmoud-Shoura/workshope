import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Banknote, CalendarDays, Clock, Pencil, Plus, Printer, Save, Trash2, UserRound, Users, X } from 'lucide-react';
import { useGlassStore } from '../../hooks/useGlassStore';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import './Wages.css';

const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

const num = (v) => {
    const n = parseFloat(String(v ?? '').replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : 0;
};

// معرّف فريد للعامل والحساب
const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const todayISO = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const thisMonth = () => todayISO().slice(0, 7);

const showDate = (iso) => {
    if (!iso) return '';
    const [y, m, d] = String(iso).split('-');
    return `${d}/${m}/${y}`;
};

const dayName = (iso) => {
    if (!iso) return '';
    const d = new Date(`${iso}T12:00:00`);
    if (Number.isNaN(d.getTime())) return '';
    try {
        return d.toLocaleDateString('ar-EG', { weekday: 'long' });
    } catch {
        return '';
    }
};

const monthLabel = (month) => {
    if (!month) return '';
    const d = new Date(`${month}-01T12:00:00`);
    if (Number.isNaN(d.getTime())) return month;
    try {
        return d.toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' });
    } catch {
        return month;
    }
};

// طرق حساب الأجر: كل عامل بختار واحدة، والقديم كله بالساعة
const METHODS = {
    hourly: { label: 'بالساعة', chip: 'ساعة', hint: 'جه ومشي وسعر الساعة' },
    daily: { label: 'باليومية', chip: 'يومية', hint: 'عدد الأيام وسعر اليوم' },
    monthly: { label: 'بالشهر', chip: 'شهر', hint: 'الشهر والراتب' },
    piece: { label: 'بالقطعة', chip: 'قطعة', hint: 'عدد القطع وسعر القطعة' },
};
const METHOD_KEYS = ['hourly', 'daily', 'monthly', 'piece'];
const workerMethod = (w) => (w && METHODS[w.method] ? w.method : 'hourly');

function minutesFromTime(t) {
    if (!t) return null;
    const [h, m] = String(t).split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return h * 60 + m;
}

// الوقت بصيغة 12 ساعة زي خانة الوقت بالظبط
const fmt12 = (t) => {
    const mins = minutesFromTime(t);
    if (mins === null) return '';
    const h24 = Math.floor(mins / 60) % 24;
    const mm = String(mins % 60).padStart(2, '0');
    const suffix = h24 < 12 ? 'AM' : 'PM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${String(h12).padStart(2, '0')}:${mm} ${suffix}`;
};

// ساعات الشغل بين وقتين — لو المشي قبل الجه يبقى شغل لليوم اللي بعده
function spanHours(from, to) {
    const a = minutesFromTime(from);
    const b = minutesFromTime(to);
    if (a === null || b === null || a === b) return { hours: 0, nextDay: false };
    const diff = b - a;
    if (diff > 0) return { hours: diff / 60, nextDay: false };
    return { hours: (diff + 1440) / 60, nextDay: true };
}

const hourlyTotals = (entry) => {
    const n = spanHours(entry.nIn, entry.nOut);
    const o = spanHours(entry.oIn, entry.oOut);
    const nTotal = n.hours * num(entry.nRate);
    const oTotal = o.hours * num(entry.oRate);
    return { n, o, nTotal, oTotal, total: nTotal + oTotal };
};

// إجمالي الحساب حسب طريقة العامل — الحسابات القديمة كلها بالساعة زي ما هي
const entryTotal = (entry, method) => {
    if (method === 'daily') return num(entry.qty || 1) * num(entry.rate);
    if (method === 'monthly') return num(entry.rate);
    if (method === 'piece') return num(entry.qty) * num(entry.rate);
    return hourlyTotals(entry).total;
};

const entryHours = (entry, method) => {
    if (method !== 'hourly') return 0;
    const t = hourlyTotals(entry);
    return t.n.hours + t.o.hours;
};

const entryKey = (entry, method) => (method === 'monthly' ? (entry.month || '') : (entry.date || todayISO()));

const entryDateLabel = (entry, method) => (method === 'monthly' ? monthLabel(entry.month) : showDate(entry.date));

const summarize = (entries, method) => {
    let total = 0;
    let normalHours = 0;
    let overtimeHours = 0;
    let pieces = 0;
    let qtyDays = 0;
    const keys = new Set();
    entries.forEach((e) => {
        total += entryTotal(e, method);
        if (method === 'hourly') {
            const t = hourlyTotals(e);
            normalHours += t.n.hours;
            overtimeHours += t.o.hours;
        }
        if (method === 'daily') qtyDays += num(e.qty || 1);
        if (method === 'piece') pieces += num(e.qty);
        const k = entryKey(e, method);
        if (k) keys.add(k);
    });
    const sorted = [...keys].sort();
    return {
        total,
        hours: normalHours + overtimeHours,
        normalHours,
        overtimeHours,
        pieces,
        days: method === 'daily' ? qtyDays : (method === 'monthly' ? 0 : keys.size),
        months: method === 'monthly' ? keys.size : 0,
        entries: entries.length,
        lastKey: sorted.length ? sorted[sorted.length - 1] : '',
    };
};

const emptyEntry = (workerId) => ({
    id: null,
    workerId,
    date: todayISO(),
    month: thisMonth(),
    nIn: '',
    nOut: '',
    nRate: '',
    oIn: '',
    oOut: '',
    oRate: '',
    qty: '1',
    rate: '',
});

function Field({ label, children }) {
    return (
        <label className="wage-field">
            <span className="wage-field-label">{label}</span>
            {children}
        </label>
    );
}

function EntryForm({ form, setForm, onSubmit, onCancel, editing, method }) {
    const normal = spanHours(form.nIn, form.nOut);
    const overtime = spanHours(form.oIn, form.oOut);
    const normalTotal = normal.hours * num(form.nRate);
    const overtimeTotal = overtime.hours * num(form.oRate);
    const hourlyGrand = normalTotal + overtimeTotal;
    const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));

    let grandTotal = hourlyGrand;
    if (method === 'daily') grandTotal = num(form.qty || 1) * num(form.rate);
    else if (method === 'monthly') grandTotal = num(form.rate);
    else if (method === 'piece') grandTotal = num(form.qty) * num(form.rate);

    return (
        <div className="wages-card">
            <div className="wages-top">
                {method === 'monthly' ? (
                    <Field label="الشهر">
                        <input className="wage-input" type="month" value={form.month} onChange={set('month')} dir="ltr" />
                    </Field>
                ) : (
                    <Field label="التاريخ">
                        <input className="wage-input" type="date" value={form.date} onChange={set('date')} dir="ltr" />
                    </Field>
                )}
                <div className="wages-form-label">
                    {editing ? 'بتعدل حساب' : 'حساب جديد'}
                    <span className="wages-form-method">{METHODS[method].label}</span>
                </div>
            </div>

            {method === 'hourly' ? (
                <>
                    <div className="wages-block">
                        <div className="wages-block-head">
                            <Clock size={18} aria-hidden="true" />
                            <span>الساعات العادية</span>
                        </div>
                        <div className="wages-grid">
                            <Field label="جه الساعة">
                                <input className="wage-input" type="time" value={form.nIn} onChange={set('nIn')} dir="ltr" />
                            </Field>
                            <Field label="مشي الساعة">
                                <input className="wage-input" type="time" value={form.nOut} onChange={set('nOut')} dir="ltr" />
                            </Field>
                            <Field label="سعر الساعة">
                                <input className="wage-input" type="number" inputMode="decimal" min="0" step="0.5" value={form.nRate} onChange={set('nRate')} placeholder="0" dir="ltr" />
                            </Field>
                            <div className="wage-result">
                                <span>{money.format(normal.hours)} ساعة</span>
                                <strong>{money.format(normalTotal)} ج.م</strong>
                            </div>
                        </div>
                        {normal.nextDay ? <p className="wages-note">المشي بعد الجه، فاتحسب إنه مشي تاني يوم.</p> : null}
                    </div>

                    <div className="wages-block">
                        <div className="wages-block-head">
                            <Clock size={18} aria-hidden="true" />
                            <span>الساعات الإضافية (الدابل)</span>
                        </div>
                        <div className="wages-grid">
                            <Field label="جه الساعة">
                                <input className="wage-input" type="time" value={form.oIn} onChange={set('oIn')} dir="ltr" />
                            </Field>
                            <Field label="مشي الساعة">
                                <input className="wage-input" type="time" value={form.oOut} onChange={set('oOut')} dir="ltr" />
                            </Field>
                            <Field label="سعر ساعة الإضافي">
                                <input className="wage-input" type="number" inputMode="decimal" min="0" step="0.5" value={form.oRate} onChange={set('oRate')} placeholder="0" dir="ltr" />
                            </Field>
                            <div className="wage-result">
                                <span>{money.format(overtime.hours)} ساعة</span>
                                <strong>{money.format(overtimeTotal)} ج.م</strong>
                            </div>
                        </div>
                        {overtime.nextDay ? <p className="wages-note">المشي بعد الجه، فاتحسب إنه مشي تاني يوم.</p> : null}
                    </div>
                </>
            ) : null}

            {method === 'daily' ? (
                <div className="wages-block">
                    <div className="wages-block-head">
                        <CalendarDays size={18} aria-hidden="true" />
                        <span>اليومية</span>
                    </div>
                    <div className="wages-grid">
                        <Field label="عدد الأيام">
                            <input className="wage-input" type="number" inputMode="decimal" min="0" step="1" value={form.qty} onChange={set('qty')} placeholder="1" dir="ltr" />
                        </Field>
                        <Field label="سعر اليوم">
                            <input className="wage-input" type="number" inputMode="decimal" min="0" step="1" value={form.rate} onChange={set('rate')} placeholder="0" dir="ltr" />
                        </Field>
                        <div className="wage-result">
                            <span>{money.format(num(form.qty || 1))} يوم</span>
                            <strong>{money.format(grandTotal)} ج.م</strong>
                        </div>
                    </div>
                </div>
            ) : null}

            {method === 'monthly' ? (
                <div className="wages-block">
                    <div className="wages-block-head">
                        <CalendarDays size={18} aria-hidden="true" />
                        <span>الشهر</span>
                    </div>
                    <div className="wages-grid">
                        <Field label="الراتب الشهري">
                            <input className="wage-input" type="number" inputMode="decimal" min="0" step="1" value={form.rate} onChange={set('rate')} placeholder="0" dir="ltr" />
                        </Field>
                        <div className="wage-result">
                            <span>{monthLabel(form.month)}</span>
                            <strong>{money.format(grandTotal)} ج.م</strong>
                        </div>
                    </div>
                </div>
            ) : null}

            {method === 'piece' ? (
                <div className="wages-block">
                    <div className="wages-block-head">
                        <Banknote size={18} aria-hidden="true" />
                        <span>بالقطعة</span>
                    </div>
                    <div className="wages-grid">
                        <Field label="عدد القطع">
                            <input className="wage-input" type="number" inputMode="decimal" min="0" step="1" value={form.qty} onChange={set('qty')} placeholder="0" dir="ltr" />
                        </Field>
                        <Field label="سعر القطعة">
                            <input className="wage-input" type="number" inputMode="decimal" min="0" step="0.25" value={form.rate} onChange={set('rate')} placeholder="0" dir="ltr" />
                        </Field>
                        <div className="wage-result">
                            <span>{money.format(num(form.qty))} قطعة</span>
                            <strong>{money.format(grandTotal)} ج.م</strong>
                        </div>
                    </div>
                </div>
            ) : null}

            <div className="wages-total">
                <span>{method === 'monthly' ? 'إجمالي الشهر' : 'الإجمالي'}</span>
                <strong>{money.format(grandTotal)} ج.م</strong>
            </div>

            <div className="wages-actions">
                <button type="button" className="wage-btn primary" onClick={() => onSubmit(grandTotal)}>
                    <Save size={17} aria-hidden="true" />
                    <span>{editing ? 'تحديث الحساب' : 'حفظ الحساب'}</span>
                </button>
                {editing ? (
                    <button type="button" className="wage-btn ghost" onClick={onCancel}>
                        <X size={17} aria-hidden="true" />
                        <span>إلغاء التعديل</span>
                    </button>
                ) : null}
            </div>
        </div>
    );
}

function WagesPrintSheet({ workshopName, rows, totals, onClose }) {
    useEffect(() => {
        document.body.classList.add('wages-print-open');
        return () => document.body.classList.remove('wages-print-open');
    }, []);

    return (
        <div className="wages-print-overlay" role="dialog" aria-modal="true" aria-label="كشف أجور العاملين" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="wages-print-sheet">
                <div className="wages-print-head">
                    <div>
                        <h3>كشف أجور العاملين</h3>
                        <span className="wages-print-sub">{workshopName ? `${workshopName} · ` : ''}{showDate(todayISO())}</span>
                    </div>
                    <span className="wages-print-count">{rows.length} عامل</span>
                </div>
                <table className="wages-print-table">
                    <thead>
                        <tr>
                            <th>العامل</th>
                            <th>الطريقة</th>
                            <th>التفاصيل</th>
                            <th>الساعات</th>
                            <th>الإجمالي</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((r) => (
                            <tr key={r.id}>
                                <td>{r.name}</td>
                                <td>{METHODS[r.method].label}</td>
                                <td>{r.detail}</td>
                                <td>{r.method === 'hourly' ? money.format(r.hours) : '—'}</td>
                                <td className="wages-print-money">{money.format(r.total)} ج.م</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot>
                        <tr>
                            <td colSpan={3}>الإجمالي</td>
                            <td>{money.format(totals.hours)}</td>
                            <td className="wages-print-money">{money.format(totals.total)} ج.م</td>
                        </tr>
                    </tfoot>
                </table>
                <div className="wages-print-actions no-print">
                    <button type="button" className="wage-btn primary" onClick={() => window.print()}>
                        <Printer size={17} aria-hidden="true" />
                        <span>طباعة</span>
                    </button>
                    <button type="button" className="wage-btn ghost" onClick={onClose}>
                        <X size={17} aria-hidden="true" />
                        <span>إغلاق</span>
                    </button>
                </div>
            </div>
        </div>
    );
}

export function Wages() {
    const { activeWorkshop } = useGlassStore();
    const base = `wages_${activeWorkshop?.id || 'default'}`;
    const storageKey = `${base}_v2`;
    const [store, setStore] = useLocalStorage(storageKey, { workers: [], entries: [] });
    const [view, setView] = useState({ type: 'list' });
    const [newWorkerName, setNewWorkerName] = useState('');
    const [newWorkerMethod, setNewWorkerMethod] = useState('hourly');
    const [addingWorker, setAddingWorker] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(null);
    const [form, setForm] = useState(null);
    const [flash, setFlash] = useState('');
    const [printOpen, setPrintOpen] = useState(false);
    const migrated = useRef(false);

    const data = useMemo(() => {
        const workers = Array.isArray(store?.workers) ? store.workers : [];
        const entries = Array.isArray(store?.entries) ? store.entries : [];
        return { workers, entries };
    }, [store]);

    // نقل الحسابات القديمة (v39) إلى نظام العمال — كلها بالساعة
    useEffect(() => {
        if (migrated.current) return;
        migrated.current = true;
        try {
            const flag = `${base}_migrated`;
            if (localStorage.getItem(flag)) return;
            const raw = localStorage.getItem(`${base}_v1`);
            if (!raw) return;
            const legacy = JSON.parse(raw);
            if (!Array.isArray(legacy) || !legacy.length) return;
            if (data.entries.length) { localStorage.setItem(flag, '1'); return; }
            const byName = new Map();
            const workers = [];
            const entries = [];
            legacy.forEach((e, i) => {
                const name = String(e?.name || '').trim() || 'بدون اسم';
                let w = byName.get(name);
                if (!w) {
                    w = { id: `worker-${Date.now()}-${i}`, name, method: 'hourly', createdAt: new Date().toISOString() };
                    byName.set(name, w);
                    workers.push(w);
                }
                entries.push({
                    id: e.id || `entry-${Date.now()}-${i}`,
                    workerId: w.id,
                    date: e.date || todayISO(),
                    nIn: e.nIn || '',
                    nOut: e.nOut || '',
                    nRate: e.nRate || '',
                    oIn: e.oIn || '',
                    oOut: e.oOut || '',
                    oRate: e.oRate || '',
                    savedAt: e.savedAt || new Date().toISOString(),
                });
            });
            setStore({ workers, entries });
            localStorage.setItem(flag, '1');
        } catch {
            /* ignore */
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [base]);

    const activeWorker = view.type === 'worker' ? data.workers.find((w) => w.id === view.workerId) : null;
    const activeMethod = workerMethod(activeWorker);

    const workerEntries = useMemo(() => {
        if (!activeWorker) return [];
        const method = workerMethod(activeWorker);
        return data.entries
            .filter((e) => e.workerId === activeWorker.id)
            .sort((a, b) => String(entryKey(b, method)).localeCompare(String(entryKey(a, method))) || String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
    }, [data.entries, activeWorker]);

    const groups = useMemo(() => {
        const map = new Map();
        workerEntries.forEach((e) => {
            const key = entryKey(e, activeMethod) || todayISO();
            if (!map.has(key)) map.set(key, []);
            map.get(key).push(e);
        });
        return [...map.entries()].map(([key, items]) => ({
            key,
            items,
            total: items.reduce((sum, e) => sum + entryTotal(e, activeMethod), 0),
            hours: items.reduce((sum, e) => sum + entryHours(e, activeMethod), 0),
        }));
    }, [workerEntries, activeMethod]);

    const workerSummary = useMemo(() => summarize(workerEntries, activeMethod), [workerEntries, activeMethod]);

    // إجماليات الصفحة كلها: العاملين والأيام والساعات والفلوس
    const pageTotals = useMemo(() => {
        let hours = 0;
        let days = 0;
        let total = 0;
        data.workers.forEach((w) => {
            const method = workerMethod(w);
            const items = data.entries.filter((e) => e.workerId === w.id);
            const s = summarize(items, method);
            hours += s.hours;
            days += s.days;
            total += s.total;
        });
        return { workers: data.workers.length, hours, days, total };
    }, [data.workers, data.entries]);

    const printRows = useMemo(() => data.workers.map((w) => {
        const method = workerMethod(w);
        const items = data.entries.filter((e) => e.workerId === w.id);
        const s = summarize(items, method);
        let detail = '—';
        if (method === 'hourly') detail = s.entries ? `${money.format(s.entries)} حساب` : '—';
        else if (method === 'daily') detail = s.days ? `${money.format(s.days)} يوم` : '—';
        else if (method === 'monthly') detail = s.months ? `${money.format(s.months)} شهر` : '—';
        else if (method === 'piece') detail = s.pieces ? `${money.format(s.pieces)} قطعة` : '—';
        return { id: w.id, name: w.name, method, detail, hours: s.hours, total: s.total };
    }), [data.workers, data.entries]);

    const openWorker = (workerId) => {
        setView({ type: 'worker', workerId });
        setForm(emptyEntry(workerId));
        setFlash('');
        setConfirmDelete(null);
    };

    const addWorker = () => {
        const name = newWorkerName.trim();
        if (!name) {
            setFlash('اكتب اسم العامل');
            return;
        }
        const exists = data.workers.find((w) => w.name.trim() === name);
        if (exists) {
            setNewWorkerName('');
            setAddingWorker(false);
            setFlash('');
            openWorker(exists.id);
            return;
        }
        const worker = { id: uid('worker'), name, method: newWorkerMethod, createdAt: new Date().toISOString() };
        setStore({ ...data, workers: [worker, ...data.workers] });
        setNewWorkerName('');
        setNewWorkerMethod('hourly');
        setAddingWorker(false);
        setFlash('');
        openWorker(worker.id);
    };

    const changeMethod = (method) => {
        if (!activeWorker) return;
        const hasEntries = data.entries.some((e) => e.workerId === activeWorker.id);
        if (hasEntries) {
            setFlash('الطريقة بتتغيرش بعد ما يبقى فيه حسابات — امسح الحسابات الأول لو لازم.');
            return;
        }
        setStore({
            ...data,
            workers: data.workers.map((w) => (w.id === activeWorker.id ? { ...w, method } : w)),
        });
        setFlash('');
    };

    const removeWorker = (workerId) => {
        setStore({
            workers: data.workers.filter((w) => w.id !== workerId),
            entries: data.entries.filter((e) => e.workerId !== workerId),
        });
        setConfirmDelete(null);
        if (view.type === 'worker' && view.workerId === workerId) setView({ type: 'list' });
    };

    const saveEntry = () => {
        if (!form || !activeWorker) return;
        const method = activeMethod;
        if (method === 'hourly') {
            if (!spanHours(form.nIn, form.nOut).hours && !spanHours(form.oIn, form.oOut).hours) {
                setFlash('اكتب وقت الجه والمشي');
                return;
            }
        } else if (method === 'monthly') {
            if (!form.month) { setFlash('اختار الشهر'); return; }
            if (!num(form.rate)) { setFlash('اكتب الراتب'); return; }
        } else if (method === 'daily') {
            if (!num(form.qty || 1)) { setFlash('اكتب عدد الأيام'); return; }
            if (!num(form.rate)) { setFlash('اكتب سعر اليوم'); return; }
        } else if (method === 'piece') {
            if (!num(form.qty)) { setFlash('اكتب عدد القطع'); return; }
            if (!num(form.rate)) { setFlash('اكتب سعر القطعة'); return; }
        }

        const entry = {
            ...form,
            workerId: activeWorker.id,
            id: form.id || uid('entry'),
            savedAt: new Date().toISOString(),
        };
        const total = entryTotal(entry, method);
        const rest = data.entries.filter((e) => e.id !== entry.id);
        setStore({ workers: data.workers, entries: [entry, ...rest] });
        setForm(emptyEntry(activeWorker.id));
        setFlash(`اتحفظ ${money.format(total)} ج.م على ${activeWorker.name}`);
    };

    const editEntry = (entry) => {
        setForm({ ...emptyEntry(activeWorker?.id), ...entry });
        setFlash('');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const deleteEntry = (id) => {
        setStore({ workers: data.workers, entries: data.entries.filter((e) => e.id !== id) });
        if (form?.id === id) setForm(emptyEntry(activeWorker?.id));
    };

    if (view.type === 'list' || !activeWorker) {
        return (
            <div className="wages-page">
                <div className="wages-head">
                    <h2>أجور العاملين</h2>
                    <p>كل عامل ليه صفحته، وبتختار طريقة حسابه: بالساعة، باليومية، بالشهر، أو بالقطعة.</p>
                </div>

                <div className="wages-overview">
                    <div className="wages-overview-item">
                        <span>العاملين</span>
                        <strong>{money.format(pageTotals.workers)}</strong>
                    </div>
                    <div className="wages-overview-item">
                        <span>الأيام</span>
                        <strong>{money.format(pageTotals.days)}</strong>
                    </div>
                    <div className="wages-overview-item">
                        <span>الساعات</span>
                        <strong>{money.format(pageTotals.hours)}</strong>
                    </div>
                    <div className="wages-overview-item total">
                        <span>الإجمالي</span>
                        <strong>{money.format(pageTotals.total)} ج.م</strong>
                    </div>
                    <button
                        type="button"
                        className="wage-btn ghost wages-print-btn"
                        onClick={() => setPrintOpen(true)}
                        disabled={!data.workers.length}
                    >
                        <Printer size={17} aria-hidden="true" />
                        <span>طباعة كشف الأجور</span>
                    </button>
                </div>

                <div className="wages-card">
                    {addingWorker ? (
                        <div className="wages-add-worker-wrap">
                            <div className="wages-add-worker">
                                <input
                                    className="wage-input"
                                    type="text"
                                    autoFocus
                                    placeholder="اسم العامل"
                                    value={newWorkerName}
                                    onChange={(e) => setNewWorkerName(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === 'Enter') addWorker(); }}
                                />
                                <button type="button" className="wage-btn primary" onClick={addWorker}>
                                    <Plus size={17} aria-hidden="true" />
                                    <span>إضافة</span>
                                </button>
                                <button type="button" className="wage-btn ghost" onClick={() => { setAddingWorker(false); setNewWorkerName(''); setFlash(''); }}>
                                    <X size={17} aria-hidden="true" />
                                </button>
                            </div>
                            <div className="wages-method-pick">
                                <span className="wages-method-pick-label">طريقة الحساب:</span>
                                <div className="wages-method-options">
                                    {METHOD_KEYS.map((key) => (
                                        <button
                                            key={key}
                                            type="button"
                                            className={`wages-method-option${newWorkerMethod === key ? ' active' : ''}`}
                                            onClick={() => setNewWorkerMethod(key)}
                                        >
                                            {METHODS[key].label}
                                        </button>
                                    ))}
                                </div>
                                <span className="wages-method-hint">{METHODS[newWorkerMethod].hint}</span>
                            </div>
                        </div>
                    ) : (
                        <button type="button" className="wage-btn primary wide" onClick={() => { setAddingWorker(true); setFlash(''); }}>
                            <Plus size={17} aria-hidden="true" />
                            <span>عامل جديد</span>
                        </button>
                    )}
                    {flash ? <p className="wages-flash">{flash}</p> : null}
                </div>

                <div className="wages-saved">
                    <div className="wages-saved-head">
                        <Users size={18} aria-hidden="true" />
                        <h3>العاملين</h3>
                        <span className="wages-count">{data.workers.length}</span>
                    </div>
                    {data.workers.length === 0 ? (
                        <p className="wages-empty">مفيش عاملين لسه. دوس «عامل جديد» واكتب الاسم، وهتلاقي له صفحة بحساباته.</p>
                    ) : (
                        <div className="wages-worker-list">
                            {data.workers.map((worker) => {
                                const method = workerMethod(worker);
                                const items = data.entries.filter((e) => e.workerId === worker.id);
                                const s = summarize(items, method);
                                return (
                                    <div key={worker.id} className="wage-worker-card">
                                        <button type="button" className="wage-worker-main" onClick={() => openWorker(worker.id)}>
                                            <span className="wage-worker-name">
                                                <UserRound size={17} aria-hidden="true" />
                                                {worker.name}
                                                <span className="wage-method-chip">{METHODS[method].chip}</span>
                                            </span>
                                            <span className="wage-worker-meta">
                                                {items.length
                                                    ? `${items.length} حساب${s.lastKey ? ` · آخر ${method === 'monthly' ? 'شهر' : 'يوم'} ${method === 'monthly' ? monthLabel(s.lastKey) : showDate(s.lastKey)}` : ''}${method === 'hourly' ? ` · ${money.format(s.hours)} ساعة` : ''}`
                                                    : 'مفيش حسابات لسه'}
                                            </span>
                                            <strong className="wage-worker-total">{money.format(s.total)} ج.م</strong>
                                        </button>
                                        {confirmDelete === worker.id ? (
                                            <button type="button" className="wage-worker-del confirm" onClick={() => removeWorker(worker.id)}>
                                                متأكد؟
                                            </button>
                                        ) : (
                                            <button type="button" className="wage-worker-del" onClick={() => setConfirmDelete(worker.id)} aria-label={`حذف ${worker.name}`}>
                                                <Trash2 size={16} aria-hidden="true" />
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {printOpen ? (
                    <WagesPrintSheet
                        workshopName={activeWorkshop?.name}
                        rows={printRows}
                        totals={pageTotals}
                        onClose={() => setPrintOpen(false)}
                    />
                ) : null}
            </div>
        );
    }

    const method = activeMethod;
    const noEntriesYet = workerEntries.length === 0;

    return (
        <div className="wages-page">
            <div className="wages-worker-head">
                <button type="button" className="wage-back" onClick={() => { setView({ type: 'list' }); setForm(null); setFlash(''); }}>
                    <ArrowRight size={18} aria-hidden="true" />
                    <span>العاملين</span>
                </button>
                <div className="wages-worker-title">
                    <h2>{activeWorker.name}</h2>
                    <p>
                        <span className="wage-method-chip">{METHODS[method].label}</span>
                        {workerEntries.length ? ` · ${workerEntries.length} حساب · الإجمالي ${money.format(workerSummary.total)} ج.م` : ' · مفيش حسابات لسه'}
                    </p>
                </div>
            </div>

            {noEntriesYet ? (
                <div className="wages-method-pick in-worker">
                    <span className="wages-method-pick-label">طريقة الحساب:</span>
                    <div className="wages-method-options">
                        {METHOD_KEYS.map((key) => (
                            <button
                                key={key}
                                type="button"
                                className={`wages-method-option${method === key ? ' active' : ''}`}
                                onClick={() => changeMethod(key)}
                            >
                                {METHODS[key].label}
                            </button>
                        ))}
                    </div>
                    <span className="wages-method-hint">{METHODS[method].hint}</span>
                </div>
            ) : null}

            {form ? (
                <EntryForm
                    form={form}
                    setForm={setForm}
                    editing={!!form.id}
                    method={method}
                    onSubmit={saveEntry}
                    onCancel={() => { setForm(emptyEntry(activeWorker.id)); setFlash(''); }}
                />
            ) : null}
            {flash ? <p className="wages-flash">{flash}</p> : null}

            <div className="wages-days">
                {groups.length === 0 ? (
                    <p className="wages-empty">
                        {method === 'hourly' ? 'اكتب أول حساب فوق: التاريخ وساعة الجه والمشي وسعر الساعة.'
                            : method === 'daily' ? 'اكتب أول يومية فوق: التاريخ وعدد الأيام وسعر اليوم.'
                                : method === 'monthly' ? 'اكتب أول شهر فوق: الشهر والراتب.'
                                    : 'اكتب أول حساب فوق: التاريخ وعدد القطع وسعر القطعة.'}
                    </p>
                ) : (
                    groups.map((group) => (
                        <div key={group.key} className="wage-day">
                            <div className="wage-day-head">
                                <span className="wage-day-name">
                                    <CalendarDays size={16} aria-hidden="true" />
                                    {method === 'monthly' ? monthLabel(group.key) : dayName(group.key)}
                                </span>
                                {method !== 'monthly' ? <span className="wage-day-date">{showDate(group.key)}</span> : null}
                                <span className="wage-day-total">{money.format(group.total)} ج.م</span>
                            </div>
                            <div className="wage-day-items">
                                {group.items.map((entry) => {
                                    const total = entryTotal(entry, method);
                                    return (
                                        <div key={entry.id} className={`wage-entry ${form?.id === entry.id ? 'active' : ''}`}>
                                            <div className="wage-entry-main">
                                                {method === 'hourly' ? (
                                                    <>
                                                        <span className="wage-entry-times" dir="ltr">
                                                            {fmt12(entry.nIn) || '--:--'} – {fmt12(entry.nOut) || '--:--'}
                                                        </span>
                                                        <span className="wage-entry-meta">
                                                            {money.format(hourlyTotals(entry).n.hours)} س × {money.format(num(entry.nRate))}
                                                            {hourlyTotals(entry).o.hours ? ` · إضافي ${money.format(hourlyTotals(entry).o.hours)} س × ${money.format(num(entry.oRate))}` : ''}
                                                        </span>
                                                    </>
                                                ) : method === 'daily' ? (
                                                    <>
                                                        <span className="wage-entry-times">
                                                            {money.format(num(entry.qty || 1))} يوم × {money.format(num(entry.rate))} ج.م
                                                        </span>
                                                        <span className="wage-entry-meta">{showDate(entry.date)}</span>
                                                    </>
                                                ) : method === 'monthly' ? (
                                                    <>
                                                        <span className="wage-entry-times">راتب {monthLabel(entry.month)}</span>
                                                        <span className="wage-entry-meta">راتب شهري</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <span className="wage-entry-times">
                                                            {money.format(num(entry.qty))} قطعة × {money.format(num(entry.rate))} ج.م
                                                        </span>
                                                        <span className="wage-entry-meta">{showDate(entry.date)}</span>
                                                    </>
                                                )}
                                            </div>
                                            <strong className="wage-entry-total">{money.format(total)} ج.م</strong>
                                            <div className="wage-entry-actions">
                                                <button type="button" className="wage-icon-btn" onClick={() => editEntry(entry)} aria-label="تعديل">
                                                    <Pencil size={15} aria-hidden="true" />
                                                </button>
                                                <button type="button" className="wage-icon-btn danger" onClick={() => deleteEntry(entry.id)} aria-label="حذف">
                                                    <Trash2 size={15} aria-hidden="true" />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))
                )}
            </div>

            {workerEntries.length ? (
                <div className="wages-summary">
                    <div className="wages-summary-head">
                        <Banknote size={16} aria-hidden="true" />
                        <span>ملخص {activeWorker.name}</span>
                    </div>
                    <div className={`wages-summary-grid cols-${method === 'hourly' ? 3 : 2}`}>
                        <div className="wage-stat">
                            <span><CalendarDays size={13} aria-hidden="true" /> {method === 'monthly' ? 'الأشهر' : 'الأيام'}</span>
                            <strong>{money.format(method === 'monthly' ? workerSummary.months : workerSummary.days)}</strong>
                        </div>
                        {method === 'hourly' ? (
                            <div className="wage-stat">
                                <span><Clock size={13} aria-hidden="true" /> الساعات</span>
                                <strong>{money.format(workerSummary.hours)}</strong>
                            </div>
                        ) : null}
                        {method === 'piece' ? (
                            <div className="wage-stat">
                                <span>القطع</span>
                                <strong>{money.format(workerSummary.pieces)}</strong>
                            </div>
                        ) : null}
                        <div className="wage-stat total">
                            <span>الإجمالي</span>
                            <strong>{money.format(workerSummary.total)} <em>ج.م</em></strong>
                        </div>
                    </div>
                    {method === 'hourly' ? (
                        workerSummary.overtimeHours ? (
                            <p className="wages-summary-note">
                                منهم إضافي {money.format(workerSummary.overtimeHours)} ساعة · عادي {money.format(workerSummary.normalHours)} ساعة
                            </p>
                        ) : (
                            <p className="wages-summary-note">كل الساعات عادية، مفيش إضافي.</p>
                        )
                    ) : method === 'daily' ? (
                        <p className="wages-summary-note">{money.format(workerSummary.entries)} يومية مسجلة · {money.format(workerSummary.days)} يوم</p>
                    ) : method === 'monthly' ? (
                        <p className="wages-summary-note">{money.format(workerSummary.entries)} راتب مسجل</p>
                    ) : (
                        <p className="wages-summary-note">{money.format(workerSummary.entries)} حساب · {money.format(workerSummary.pieces)} قطعة</p>
                    )}
                </div>
            ) : null}
        </div>
    );
}
