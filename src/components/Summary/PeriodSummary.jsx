import React, { useEffect, useMemo, useState } from 'react';
import {
    CalendarDays, TrendingUp, TrendingDown, Wallet, Users, Layers, FileText,
    Package, Lightbulb, Receipt, ArrowLeft, Info
} from 'lucide-react';
import { useGlassStore } from '../../hooks/useGlassStore';
import { supabase } from '../../lib/supabase';
import {
    PERIOD_KINDS, periodRange, previousRange, rangeLabel, ordersInRange,
    computeStats, changePct, buildAdvice, loadSummaryPeriod, saveSummaryPeriod,
    getStoredPeriod, markSummarySeen, invoicesLabel, customersLabel
} from '../../utils/summary';
import './PeriodSummary.css';

const money = (n) => `${(Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م`;
const qty = (n) => (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const shortDate = (d) => (d ? new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) : '');

const ADVICE_ICONS = {
    package: Package,
    wallet: Wallet,
    file: FileText,
    layers: Layers,
    up: TrendingUp,
    down: TrendingDown,
};

function ChangeChip({ value, suffix = 'عن الفترة اللي فاتت' }) {
    if (value === null || value === undefined) {
        return <span className="sum-chip sum-chip-muted">مفيش فترة سابقة للمقارنة</span>;
    }
    const up = value >= 0;
    const Icon = up ? TrendingUp : TrendingDown;
    return (
        <span className={`sum-chip ${up ? 'sum-chip-up' : 'sum-chip-down'}`}>
            <Icon size={13} />
            <span>{up ? '+' : ''}{value}%</span>
            <span className="sum-chip-note">{suffix}</span>
        </span>
    );
}

function KpiCard({ icon: Icon, tone, label, value, sub, chip }) {
    return (
        <div className={`sum-kpi ${tone || ''}`}>
            <div className="sum-kpi-icon"><Icon size={20} /></div>
            <div className="sum-kpi-body">
                <span className="sum-kpi-label">{label}</span>
                <strong className="sum-kpi-value">{value}</strong>
                {sub && <span className="sum-kpi-sub">{sub}</span>}
                {chip}
            </div>
        </div>
    );
}

export function PeriodSummary({ onViewChange }) {
    const { orders = [], activeWorkshop } = useGlassStore();
    const wId = activeWorkshop?.id;

    const [kind, setKind] = useState(() => getStoredPeriod(wId));
    const [mode, setMode] = useState('last'); // 'last' = آخر فترة مكتملة | 'current' = الفترة الحالية
    const [inventory, setInventory] = useState([]);
    const [periodNotice, setPeriodNotice] = useState('');

    useEffect(() => {
        let alive = true;
        loadSummaryPeriod(wId).then((k) => {
            if (alive && k) setKind(k);
        });
        return () => { alive = false; };
    }, [wId]);

    // أصناف المخزون (لو الجدول لسه مش موجود، النصيحة دي بتتخطى)
    useEffect(() => {
        let alive = true;
        if (!wId) return undefined;
        (async () => {
            try {
                const { data, error } = await supabase
                    .from('inventory_items')
                    .select('*')
                    .eq('workshop_id', wId);
                if (alive && !error) setInventory(data || []);
            } catch {
                // ignore
            }
        })();
        return () => { alive = false; };
    }, [wId]);

    const currentRange = useMemo(() => periodRange(kind), [kind]);
    const lastRange = useMemo(() => previousRange(currentRange), [currentRange]);
    const range = mode === 'last' ? lastRange : currentRange;

    const periodOrders = useMemo(() => ordersInRange(orders, range), [orders, range]);
    const stats = useMemo(() => computeStats(periodOrders), [periodOrders]);
    const prevStats = useMemo(
        () => computeStats(ordersInRange(orders, previousRange(range))),
        [orders, range]
    );
    const overall = useMemo(() => computeStats(orders), [orders]);
    const advice = useMemo(
        () => buildAdvice({ stats, prevStats, inventory, periodKind: kind, overall }),
        [stats, prevStats, inventory, kind, overall]
    );

    // شاف الملخص: نعلّم الفترة دي مقروءة (الجرس/البادچ يختفي)
    useEffect(() => {
        if (mode === 'last') markSummarySeen(wId, range.key);
    }, [mode, range.key, wId]);

    const choosePeriod = async (next) => {
        if (next === kind) return;
        setKind(next);
        const res = await saveSummaryPeriod(wId, next);
        setPeriodNotice(
            res.ok ? '' : 'الاختيار اتحفظ على الجهاز ده، وشغّل ملف الـSQL عشان يتحفظ لكل الأجهزة.'
        );
    };

    const salesChange = changePct(stats.revenue, prevStats.revenue);
    const customersChange = changePct(stats.customers, prevStats.customers);
    const unitWord = kind === 'monthly' ? 'الشهر' : 'الأسبوع';

    return (
        <div className="sum-container">
            {/* ── الترويسة ── */}
            <div className="sum-hero">
                <div className="sum-hero-head">
                    <div className="sum-hero-title">
                        <span className="sum-hero-badge">
                            <CalendarDays size={16} />
                            ملخص {kind === 'monthly' ? 'الشهر' : 'الأسبوع'}
                        </span>
                        <h2>{rangeLabel(range)}</h2>
                        <p className="sum-hero-sub">
                            {mode === 'last'
                                ? 'فترة مكتملة — أرقامها مابتتغيرش'
                                : 'الفترة الحالية — الأرقام بتتحدث مع كل فاتورة'}
                        </p>
                    </div>
                    <div className="sum-switch" role="tablist" aria-label="اختيار الفترة">
                        <button
                            type="button"
                            className={`sum-switch-btn ${mode === 'last' ? 'active' : ''}`}
                            onClick={() => setMode('last')}
                        >
                            آخر فترة
                        </button>
                        <button
                            type="button"
                            className={`sum-switch-btn ${mode === 'current' ? 'active' : ''}`}
                            onClick={() => setMode('current')}
                        >
                            الفترة الحالية
                        </button>
                    </div>
                </div>

                <div className="sum-period-row">
                    <span className="sum-period-label">الملخص كل:</span>
                    {PERIOD_KINDS.map((p) => (
                        <button
                            key={p.id}
                            type="button"
                            className={`sum-period-btn ${kind === p.id ? 'active' : ''}`}
                            onClick={() => choosePeriod(p.id)}
                        >
                            {p.label}
                        </button>
                    ))}
                    {periodNotice && <span className="sum-period-note"><Info size={13} /> {periodNotice}</span>}
                </div>
            </div>

            {/* ── الأرقام ── */}
            <div className="sum-kpi-grid">
                <KpiCard
                    icon={TrendingUp}
                    tone="sum-tone-green"
                    label="إجمالي المبيعات"
                    value={money(stats.revenue)}
                    sub={invoicesLabel(stats.invoices)}
                    chip={<ChangeChip value={salesChange} suffix={`عن ${unitWord} اللي فات`} />}
                />
                <KpiCard
                    icon={Wallet}
                    tone="sum-tone-teal"
                    label="المحصّل"
                    value={money(stats.collected)}
                    sub={`نسبة التحصيل ${stats.collectionRate}%`}
                />
                <KpiCard
                    icon={Receipt}
                    tone="sum-tone-red"
                    label="المتبقي على العملاء"
                    value={money(stats.remaining)}
                    sub={`${invoicesLabel(stats.unpaidCount)} فيها متبقي`}
                />
                <KpiCard
                    icon={Users}
                    tone="sum-tone-blue"
                    label="العملاء"
                    value={customersLabel(stats.customers)}
                    chip={<ChangeChip value={customersChange} suffix="في عدد العملاء" />}
                />
                <KpiCard
                    icon={Layers}
                    tone="sum-tone-amber"
                    label="حجم الشغل"
                    value={stats.area > 0 ? `${qty(stats.area)} م²` : `${qty(stats.pieces)} قطعة`}
                    sub={stats.area > 0 ? `${qty(stats.pieces)} قطعة` : ''}
                />
            </div>

            {stats.invoices === 0 && (
                <div className="sum-empty">
                    <FileText size={22} />
                    <div>
                        <strong>مفيش فواتير في {rangeLabel(range)}</strong>
                        <span>أول ما تحفظ فاتورة في الفترة دي، أرقامها هتظهر هنا.</span>
                    </div>
                </div>
            )}

            {/* ── الشغل والعملاء ── */}
            <div className="sum-columns">
                <section className="sum-card">
                    <header className="sum-card-head">
                        <Layers size={18} />
                        <h3>أكتر حاجة اتطلبت</h3>
                    </header>
                    {stats.topTypesByQty.length === 0 ? (
                        <p className="sum-card-empty">مفيش بنود في الفترة دي.</p>
                    ) : (
                        <ul className="sum-list">
                            {stats.topTypesByQty.map((t) => (
                                <li key={t.name} className="sum-list-row">
                                    <span className="sum-list-name">{t.name}</span>
                                    <span className="sum-list-nums">
                                        <strong>{qty(t.qty)}</strong>
                                        <span>{t.area > 0 ? `${qty(t.area)} م²` : 'قطعة'}</span>
                                    </span>
                                    <span className="sum-list-money">{money(t.cost)}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section className="sum-card">
                    <header className="sum-card-head">
                        <Users size={18} />
                        <h3>أكبر العملاء</h3>
                    </header>
                    {stats.topCustomers.length === 0 ? (
                        <p className="sum-card-empty">مفيش عملاء في الفترة دي.</p>
                    ) : (
                        <ul className="sum-list">
                            {stats.topCustomers.map((c) => (
                                <li key={c.name} className="sum-list-row">
                                    <span className="sum-list-name">{c.name}</span>
                                    <span className="sum-list-nums">
                                        <strong>{money(c.total)}</strong>
                                        <span>{invoicesLabel(c.invoices)}</span>
                                    </span>
                                    <span className={`sum-list-money ${c.remaining > 0.01 ? 'is-due' : ''}`}>
                                        {c.remaining > 0.01 ? `عليه ${money(c.remaining)}` : 'خالص'}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>

            {/* ── فواتير فيها متبقي ── */}
            <section className="sum-card">
                <header className="sum-card-head">
                    <Receipt size={18} />
                    <h3>فواتير لسه فيها متبقي</h3>
                    <span className="sum-card-total">{money(overall.remaining)} على {invoicesLabel(overall.unpaidCount)}</span>
                </header>
                {overall.unpaid.length === 0 ? (
                    <p className="sum-card-empty">كل الفواتير خالصة. تمام.</p>
                ) : (
                    <ul className="sum-list">
                        {overall.unpaid.slice(0, 6).map((u) => (
                            <li key={u.id || `${u.serial}-${u.name}`} className="sum-list-row">
                                <span className="sum-list-name">
                                    {u.name}
                                    {u.serial ? <small className="sum-serial" dir="ltr">{u.serial}</small> : null}
                                </span>
                                <span className="sum-list-nums">
                                    <strong>{money(u.remaining)}</strong>
                                    <span>{shortDate(u.date)}</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {/* ── النصايح ── */}
            <section className="sum-advice">
                <header className="sum-advice-head">
                    <Lightbulb size={18} />
                    <h3>نصايح من أرقامك</h3>
                </header>
                {advice.length === 0 ? (
                    <p className="sum-card-empty">مفيش حاجة محتاجة تصرف في الفترة دي.</p>
                ) : (
                    <div className="sum-advice-grid">
                        {advice.map((a) => {
                            const Icon = ADVICE_ICONS[a.icon] || Info;
                            return (
                                <div key={a.id} className={`sum-advice-card tone-${a.tone}`}>
                                    <span className="sum-advice-icon"><Icon size={18} /></span>
                                    <div className="sum-advice-body">
                                        <strong>{a.title}</strong>
                                        <p>{a.text}</p>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>

            {onViewChange && (
                <button type="button" className="sum-back-btn" onClick={() => onViewChange('dashboard')}>
                    <ArrowLeft size={16} />
                    رجوع للإحصائيات
                </button>
            )}
        </div>
    );
}

export default PeriodSummary;
