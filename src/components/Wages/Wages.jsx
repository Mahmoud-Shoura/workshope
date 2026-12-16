import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Banknote, CalendarDays, Clock, Pencil, Plus, Save, Trash2, UserRound, Users, X } from 'lucide-react';
import { useGlassStore } from '../../hooks/useGlassStore';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import './Wages.css';

const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

const num = (v) => {
    const n = parseFloat(String(v ?? '').replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : 0;
};

const todayISO = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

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

const totalsOf = (entry) => {
    const n = spanHours(entry.nIn, entry.nOut);
    const o = spanHours(entry.oIn, entry.oOut);
    const nTotal = n.hours * num(entry.nRate);
    const oTotal = o.hours * num(entry.oRate);
    return { n, o, nTotal, oTotal, total: nTotal + oTotal };
};

const emptyEntry = (workerId) => ({
    id: null,
    workerId,
    date: todayISO(),
    nIn: '',
    nOut: '',
    nRate: '',
    oIn: '',
    oOut: '',
    oRate: '',
});

function Field({ label, children }) {
    return (
        <label className="wage-field">
            <span className="wage-field-label">{label}</span>
            {children}
        </label>
    );
}

function EntryForm({ form, setForm, onSubmit, onCancel, editing }) {
    const normal = spanHours(form.nIn, form.nOut);
    const overtime = spanHours(form.oIn, form.oOut);
    const normalTotal = normal.hours * num(form.nRate);
    const overtimeTotal = overtime.hours * num(form.oRate);
    const grandTotal = normalTotal + overtimeTotal;
    const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));

    return (
        <div className="wages-card">
            <div className="wages-top">
                <Field label="التاريخ">
                    <input className="wage-input" type="date" value={form.date} onChange={set('date')} dir="ltr" />
                </Field>
                <div className="wages-form-label">{editing ? 'بتعدل حساب' : 'حساب يوم'}</div>
            </div>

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

            <div className="wages-total">
                <span>إجمالي اليوم</span>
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

export function Wages() {
    const { activeWorkshop } = useGlassStore();
    const base = `wages_${activeWorkshop?.id || 'default'}`;
    const storageKey = `${base}_v2`;
    const [store, setStore] = useLocalStorage(storageKey, { workers: [], entries: [] });
    const [view, setView] = useState({ type: 'list' });
    const [newWorkerName, setNewWorkerName] = useState('');
    const [addingWorker, setAddingWorker] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(null);
    const [form, setForm] = useState(null);
    const [flash, setFlash] = useState('');
    const migrated = useRef(false);

    const data = useMemo(() => {
        const workers = Array.isArray(store?.workers) ? store.workers : [];
        const entries = Array.isArray(store?.entries) ? store.entries : [];
        return { workers, entries };
    }, [store]);

    // نقل الحسابات القديمة (v39) إلى نظام العمال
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
                    w = { id: `worker-${Date.now()}-${i}`, name, createdAt: new Date().toISOString() };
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
    const workerEntries = useMemo(() => {
        if (!activeWorker) return [];
        return data.entries
            .filter((e) => e.workerId === activeWorker.id)
            .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
    }, [data.entries, activeWorker]);

    const groups = useMemo(() => {
        const map = new Map();
        workerEntries.forEach((e) => {
            const key = e.date || todayISO();
            if (!map.has(key)) map.set(key, []);
            map.get(key).push(e);
        });
        return [...map.entries()].map(([date, items]) => ({
            date,
            items,
            total: items.reduce((sum, e) => sum + totalsOf(e).total, 0),
            hours: items.reduce((sum, e) => sum + totalsOf(e).n.hours + totalsOf(e).o.hours, 0),
        }));
    }, [workerEntries]);

    const workerTotal = useMemo(() => workerEntries.reduce((sum, e) => sum + totalsOf(e).total, 0), [workerEntries]);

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
        const worker = { id: `worker-${Date.now()}`, name, createdAt: new Date().toISOString() };
        setStore({ ...data, workers: [worker, ...data.workers] });
        setNewWorkerName('');
        setAddingWorker(false);
        setFlash('');
        openWorker(worker.id);
    };

    const removeWorker = (workerId) => {
        setStore({
            workers: data.workers.filter((w) => w.id !== workerId),
            entries: data.entries.filter((e) => e.workerId !== workerId),
        });
        setConfirmDelete(null);
        if (view.type === 'worker' && view.workerId === workerId) setView({ type: 'list' });
    };

    const saveEntry = (total) => {
        if (!form || !activeWorker) return;
        if (!spanHours(form.nIn, form.nOut).hours && !spanHours(form.oIn, form.oOut).hours) {
            setFlash('اكتب وقت الجه والمشي');
            return;
        }
        const entry = {
            ...form,
            workerId: activeWorker.id,
            id: form.id || `entry-${Date.now()}`,
            savedAt: new Date().toISOString(),
        };
        const rest = data.entries.filter((e) => e.id !== entry.id);
        setStore({ workers: data.workers, entries: [entry, ...rest] });
        setForm(emptyEntry(activeWorker.id));
        setFlash(`اتحفظ ${money.format(total)} ج.م على ${activeWorker.name}`);
    };

    const editEntry = (entry) => {
        setForm({ ...entry });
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
                    <p>كل عامل ليه صفحته، وجواها كل أيامه بالتاريخ، وتحسب ساعاته ومستحقه بالساعة وبالدابل.</p>
                </div>

                <div className="wages-card">
                    {addingWorker ? (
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
                                const items = data.entries.filter((e) => e.workerId === worker.id);
                                const total = items.reduce((sum, e) => sum + totalsOf(e).total, 0);
                                const last = [...items].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0];
                                return (
                                    <div key={worker.id} className="wage-worker-card">
                                        <button type="button" className="wage-worker-main" onClick={() => openWorker(worker.id)}>
                                            <span className="wage-worker-name">
                                                <UserRound size={17} aria-hidden="true" />
                                                {worker.name}
                                            </span>
                                            <span className="wage-worker-meta">
                                                {items.length ? `${items.length} حساب${last ? ` · آخر يوم ${showDate(last.date)}` : ''}` : 'مفيش حسابات لسه'}
                                            </span>
                                            <strong className="wage-worker-total">{money.format(total)} ج.م</strong>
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
            </div>
        );
    }

    return (
        <div className="wages-page">
            <div className="wages-worker-head">
                <button type="button" className="wage-back" onClick={() => { setView({ type: 'list' }); setForm(null); setFlash(''); }}>
                    <ArrowRight size={18} aria-hidden="true" />
                    <span>العاملين</span>
                </button>
                <div className="wages-worker-title">
                    <h2>{activeWorker.name}</h2>
                    <p>{workerEntries.length ? `${workerEntries.length} حساب · الإجمالي ${money.format(workerTotal)} ج.م` : 'مفيش حسابات لسه'}</p>
                </div>
            </div>

            {form ? (
                <EntryForm
                    form={form}
                    setForm={setForm}
                    editing={!!form.id}
                    onSubmit={saveEntry}
                    onCancel={() => { setForm(emptyEntry(activeWorker.id)); setFlash(''); }}
                />
            ) : null}
            {flash ? <p className="wages-flash">{flash}</p> : null}

            <div className="wages-days">
                {groups.length === 0 ? (
                    <p className="wages-empty">اكتب أول حساب فوق: التاريخ وساعة الجه والمشي وسعر الساعة.</p>
                ) : (
                    groups.map((group) => (
                        <div key={group.date} className="wage-day">
                            <div className="wage-day-head">
                                <span className="wage-day-name">
                                    <CalendarDays size={16} aria-hidden="true" />
                                    {dayName(group.date)}
                                </span>
                                <span className="wage-day-date">{showDate(group.date)}</span>
                                <span className="wage-day-total">{money.format(group.total)} ج.م</span>
                            </div>
                            <div className="wage-day-items">
                                {group.items.map((entry) => {
                                    const t = totalsOf(entry);
                                    return (
                                        <div key={entry.id} className={`wage-entry ${form?.id === entry.id ? 'active' : ''}`}>
                                            <div className="wage-entry-main">
                                                <span className="wage-entry-times" dir="ltr">
                                                    {fmt12(entry.nIn) || '--:--'} – {fmt12(entry.nOut) || '--:--'}
                                                </span>
                                                <span className="wage-entry-meta">
                                                    {money.format(t.n.hours)} س × {money.format(num(entry.nRate))}
                                                    {t.o.hours ? ` · إضافي ${money.format(t.o.hours)} س × ${money.format(num(entry.oRate))}` : ''}
                                                </span>
                                            </div>
                                            <strong className="wage-entry-total">{money.format(t.total)} ج.م</strong>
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
        </div>
    );
}
