import React, { useState, useEffect, useMemo } from 'react';
import { CreditCard, Copy, Check, X, QrCode, MessageCircle, Clock, AlertTriangle } from 'lucide-react';
import {
    PAYMENT_ACCOUNTS, PLAN_FALLBACK, PLAN_NAMES_AR, instapayReady, walletReady,
    anyTransferReady, supportWhatsAppLink,
} from '../../config/payments';
import { supabase } from '../../lib/supabase';
import './PlansPortal.css';

const fmtPrice = (n) => Number(n || 0).toLocaleString('en-US');
const planTitle = (plan) => PLAN_NAMES_AR[plan?.id] || plan?.name || '';

export function daysLeftFrom(endDate) {
    if (!endDate) return null;
    const end = new Date(endDate);
    const today = new Date();
    const a = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const b = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    return Math.round((b - a) / 86400000);
}

export function statusLabel(subscription) {
    if (!subscription) return { text: 'مفيش اشتراك', tone: 'muted', days: null };
    const days = daysLeftFrom(subscription.end_date);
    if (subscription.status === 'expired' || (days !== null && days < 0)) {
        return { text: 'الاشتراك منتهي', tone: 'danger', days };
    }
    if (subscription.status === 'trial') {
        return {
            text: days === 0 ? 'آخر يوم في التجربة' : days === 1 ? 'فاضل يوم واحد' : `فاضل ${days} أيام`,
            tone: days <= 2 ? 'warn' : 'info',
            days,
        };
    }
    return { text: days === 0 ? 'بينتهي اليوم' : `فاضل ${days} أيام`, tone: days <= 3 ? 'warn' : 'ok', days };
}

function CopyField({ label, value, ltr }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(value);
            } else {
                const ta = document.createElement('textarea');
                ta.value = value;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
        } catch { /* المستخدم يقدر ينسخ بإيده */ }
    };
    return (
        <div className="pp-field">
            <span className="pp-field-label">{label}</span>
            <div className="pp-field-row">
                <span className="pp-field-value" dir={ltr ? 'ltr' : 'rtl'}>{value}</span>
                <button type="button" className={`pp-copy ${copied ? 'done' : ''}`} onClick={copy} aria-label={`نسخ ${label}`}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copied ? 'اتنسخ' : 'نسخ'}</span>
                </button>
            </div>
        </div>
    );
}

// نافذة التحويل: الخطة + المبلغ + طرق الدفع + بيانات الاستلام + واتساب + رقم العملية
export function TransferModal({ plan, subscription, workshopName, onSubmitPayment, onClose, onSubmitted }) {
    const methods = [
        instapayReady() && { id: 'instapay', label: PAYMENT_ACCOUNTS.instapay.label },
        walletReady() && { id: 'wallet', label: PAYMENT_ACCOUNTS.wallet.label },
    ].filter(Boolean);

    const [method, setMethod] = useState(methods[0]?.id || null);
    const [refNumber, setRefNumber] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const dbMethod = method === 'wallet' ? 'vodafone_cash' : 'instapay';

    const messageText = useMemo(() => {
        const lines = [
            'طلب اشتراك جديد — إدارة',
            `النشاط: ${workshopName || '-'}`,
            `الخطة: ${planTitle(plan)} (${fmtPrice(plan.price_egp)} ج.م)`,
        ];
        if (method === 'instapay') {
            lines.push(`الدفع: انستا باي — ${PAYMENT_ACCOUNTS.instapay.handle}`);
            if (PAYMENT_ACCOUNTS.instapay.link) lines.push(`لينك الدفع: ${PAYMENT_ACCOUNTS.instapay.link}`);
        } else if (method === 'wallet') {
            lines.push(`الدفع: ${PAYMENT_ACCOUNTS.wallet.label} — ${PAYMENT_ACCOUNTS.wallet.number}`);
        }
        lines.push('هبعت صورة التحويل هنا إن شاء الله.');
        return lines.join('\n');
    }, [plan, method, workshopName]);

    const submit = async (e) => {
        e.preventDefault();
        if (!method) { setError('اختار طريقة الدفع الأول.'); return; }
        if (!refNumber.trim()) { setError('اكتب رقم العملية أو الرقم اللي حوّلت منه.'); return; }
        setLoading(true);
        setError('');
        const res = await onSubmitPayment(subscription.id, plan.price_egp, dbMethod, refNumber.trim(), plan.id);
        setLoading(false);
        if (res && res.success) {
            onSubmitted && onSubmitted({ plan, method, refNumber: refNumber.trim() });
        } else {
            setError((res && res.error) || 'الطلب ماتبعتش. جرّب تاني.');
        }
    };

    return (
        <div className="pp-overlay" onClick={onClose}>
            <div className="pp-sheet" onClick={(e) => e.stopPropagation()} dir="rtl">
                <div className="pp-sheet-head">
                    <div>
                        <h3>اشتراك {planTitle(plan)}</h3>
                        <p className="pp-amount">{fmtPrice(plan.price_egp)} ج.م <span>/ {plan.duration_days} يوم</span></p>
                    </div>
                    <button type="button" className="pp-close" onClick={onClose} aria-label="إغلاق"><X size={18} /></button>
                </div>

                {!anyTransferReady() ? (
                    <div className="pp-empty">
                        <AlertTriangle size={18} />
                        <p>بيانات التحويل هتتوفر قريباً. كلّم الدعم عشان تكمّل الاشتراك.</p>
                    </div>
                ) : (
                    <form onSubmit={submit}>
                        <div className="pp-methods">
                            {methods.map(m => (
                                <button
                                    key={m.id}
                                    type="button"
                                    className={`pp-method ${method === m.id ? 'active' : ''}`}
                                    onClick={() => setMethod(m.id)}
                                >
                                    {m.label}
                                </button>
                            ))}
                        </div>

                        {method === 'instapay' && (
                            <div className="pp-instructions">
                                <p className="pp-note">
                                    حوّل <strong>{fmtPrice(plan.price_egp)} ج.م</strong> على الحساب ده، وبعدها اكتب رقم العملية تحت.
                                </p>
                                <CopyField label="معرّف انستا باي" value={PAYMENT_ACCOUNTS.instapay.handle} ltr />
                                {PAYMENT_ACCOUNTS.instapay.link && (
                                    <CopyField label="لينك الدفع" value={PAYMENT_ACCOUNTS.instapay.link} ltr />
                                )}
                                {PAYMENT_ACCOUNTS.instapay.qr && (
                                    <div className="pp-qr">
                                        <img src={PAYMENT_ACCOUNTS.instapay.qr} alt="كيو آر انستا باي للتحويل" />
                                        <span><QrCode size={14} /> امسح الكود من تطبيق البنك</span>
                                    </div>
                                )}
                            </div>
                        )}

                        {method === 'wallet' && (
                            <div className="pp-instructions">
                                <p className="pp-note">
                                    حوّل <strong>{fmtPrice(plan.price_egp)} ج.م</strong> على رقم المحفظة ده، وبعدها اكتب رقم العملية تحت.
                                </p>
                                <CopyField label={PAYMENT_ACCOUNTS.wallet.label} value={PAYMENT_ACCOUNTS.wallet.number} ltr />
                            </div>
                        )}

                        <a className="pp-whatsapp" href={supportWhatsAppLink(messageText)} target="_blank" rel="noreferrer">
                            <MessageCircle size={16} />
                            ابعت التفاصيل على واتساب
                        </a>
                        <p className="pp-hint">هتفتح محادثة واتساب مع الدعم وفيها الخطة والمبلغ وبيانات التحويل، وتقدر تبعت صورة التحويل هناك.</p>

                        <div className="pp-ref">
                            <label htmlFor="pp-ref-input">رقم العملية أو الرقم اللي حوّلت منه</label>
                            <input
                                id="pp-ref-input"
                                type="text"
                                inputMode="text"
                                value={refNumber}
                                onChange={(e) => setRefNumber(e.target.value)}
                                placeholder="مثال: 0100xxxxxxx أو رقم العملية"
                            />
                        </div>

                        {error && <p className="pp-error">⚠️ {error}</p>}

                        <button type="submit" className="pp-submit" disabled={loading}>
                            {loading ? 'جاري إرسال الطلب...' : 'أكد إنك حوّلت'}
                        </button>
                        <p className="pp-hint pp-hint-center">هنراجع التحويل ونفعّل الاشتراك، عادةً خلال ساعة في مواعيد العمل.</p>
                        <p className="legal-consent">
                            بالضغط على «أكد إنك حوّلت» أنت موافق على <a href="#terms">شروط الاستخدام</a> و<a href="#refund">سياسة الاسترجاع</a>.
                        </p>
                    </form>
                )}
            </div>
        </div>
    );
}

// شريط التجربة في الداشبورد
export function TrialBanner({ subscription, onSubmitPayment, getPendingPayment, workshopName }) {
    const [open, setOpen] = useState(false);
    const [pending, setPending] = useState(null);
    const [refreshKey, setRefreshKey] = useState(0);
    const plans = usePlansData();

    useEffect(() => {
        let alive = true;
        if (!subscription?.id || !getPendingPayment) return;
        getPendingPayment(subscription.id).then((p) => { if (alive) setPending(p); });
        return () => { alive = false; };
    }, [subscription?.id, getPendingPayment, refreshKey]);

    if (!subscription || subscription.plan_id === 'lifetime') return null;
    const st = statusLabel(subscription);
    if (subscription.status !== 'trial' && subscription.status !== 'expired') return null;
    const urgent = st.tone === 'warn' || st.tone === 'danger';
    const defaultPlan = plans.find(p => p.id === 'monthly') || plans[0];

    if (pending) {
        return (
            <div className="pp-banner pending">
                <span className="pp-banner-icon"><Clock size={18} /></span>
                <div className="pp-banner-text">
                    <strong>طلب اشتراكك تحت المراجعة</strong>
                    <span>
                        استلمنا طلب بمبلغ {fmtPrice(pending.amount)} ج.م
                        {pending.transaction_ref ? <> ورقم العملية <span dir="ltr">{pending.transaction_ref}</span></> : null}
                        {' '}— هنفعّل الاشتراك أول ما نتأكد من التحويل.
                    </span>
                </div>
            </div>
        );
    }

    return (
        <>
            <div className={`pp-banner ${urgent ? 'urgent' : ''}`}>
                <span className="pp-banner-icon">{urgent ? <AlertTriangle size={18} /> : <Clock size={18} />}</span>
                <div className="pp-banner-text">
                    <strong>{subscription.status === 'trial' ? 'فترة تجريبية' : 'الاشتراك منتهي'} — {st.text}</strong>
                    <span>اشترك في أي وقت، والتجربة شغالة بكامل الصلاحيات.</span>
                </div>
                <button type="button" className="pp-banner-btn" onClick={() => setOpen(true)}>
                    {subscription.status === 'trial' ? 'اشترك الآن' : 'جدّد الاشتراك'}
                </button>
            </div>
            {open && defaultPlan && (
                <TransferModal
                    plan={defaultPlan}
                    subscription={subscription}
                    workshopName={workshopName}
                    onSubmitPayment={onSubmitPayment}
                    onClose={() => setOpen(false)}
                    onSubmitted={() => { setOpen(false); setRefreshKey(k => k + 1); }}
                />
            )}
        </>
    );
}

export function usePlansData() {
    const [plans, setPlans] = useState(PLAN_FALLBACK);
    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                const { data, error } = await supabase.from('subscription_plans').select('*');
                if (!error && alive && Array.isArray(data) && data.length) {
                    const order = { weekly: 1, monthly: 2, yearly: 3 };
                    setPlans([...data].sort((a, b) => (order[a.id] || 9) - (order[b.id] || 9)));
                }
            } catch { /* fallback */ }
        })();
        return () => { alive = false; };
    }, []);
    return plans;
}

// هل النشاط لسه ما خدش عرض «أول اشتراك شهري = ٦ شهور مجاناً»؟
// بنقرا من جدول workshop_offers؛ لو الملف لسه ما اتشغلش في الداتابيز بنكمّل عادي
export function useMonthlyOffer(workshopId) {
    const [state, setState] = useState({ ready: false, granted: false, endsAt: null });
    useEffect(() => {
        let alive = true;
        if (!workshopId) { setState({ ready: true, granted: false, endsAt: null }); return undefined; }
        (async () => {
            try {
                const { data, error } = await supabase
                    .from('workshop_offers')
                    .select('starts_at, ends_at')
                    .eq('workshop_id', workshopId)
                    .eq('offer_code', 'monthly_first_six_free')
                    .maybeSingle();
                if (!alive) return;
                if (error) { setState({ ready: true, granted: false, endsAt: null }); return; }
                setState({ ready: true, granted: !!data, endsAt: data?.ends_at || null });
            } catch {
                if (alive) setState({ ready: true, granted: false, endsAt: null });
            }
        })();
        return () => { alive = false; };
    }, [workshopId]);
    return state;
}

// كارت الخطط + الطلب المعلق
export function SubscriptionPlans({ subscription, onSubmitPayment, getPendingPayment, workshopName, variant = 'card' }) {
    const plans = usePlansData();
    const offer = useMonthlyOffer(subscription?.workshop_id);
    const [pending, setPending] = useState(null);
    const [chosen, setChosen] = useState(null);
    const [justSubmitted, setJustSubmitted] = useState(null);
    const st = statusLabel(subscription);

    useEffect(() => {
        let alive = true;
        if (!subscription?.id || !getPendingPayment) return;
        getPendingPayment(subscription.id).then((p) => { if (alive) setPending(p); });
        return () => { alive = false; };
    }, [subscription?.id, getPendingPayment]);

    const isLifetime = subscription?.plan_id === 'lifetime';
    if (isLifetime) return null;

    const shownPending = justSubmitted || pending;

    return (
        <div className={`pp-card ${variant === 'blocking' ? 'blocking' : ''}`}>
            {variant !== 'blocking' && (
                <div className="pp-card-head">
                    <h3><CreditCard size={18} /> الاشتراك والخطط</h3>
                    <span className={`pp-status ${st.tone}`}>{st.text}</span>
                </div>
            )}

            {shownPending ? (
                <div className="pp-pending">
                    <Clock size={18} />
                    <div>
                        <strong>طلبك تحت المراجعة</strong>
                        <p>
                            استلمنا طلب اشتراك {shownPending.planName ? `(${shownPending.planName}) ` : ''}
                            بمبلغ {fmtPrice(shownPending.amount)} ج.م
                            {shownPending.ref ? <> ورقم العملية <span dir="ltr">{shownPending.ref}</span></> : null}.
                            هنفعّل الاشتراك أول ما نتأكد من التحويل.
                        </p>
                        <button
                            type="button"
                            className="pp-link-btn"
                            onClick={() => { setJustSubmitted(null); setPending(null); }}
                        >
                            حوّلت مبلغ تاني؟ ابعت طلب جديد
                        </button>
                    </div>
                </div>
            ) : (
                <>
                    <div className="pp-plans">
                        {plans.map(p => {
                            const days = p.duration_days;
                            const perDay = days ? Math.round(p.price_egp / days) : null;
                            return (
                                <div key={p.id} className={`pp-plan ${p.id === 'monthly' ? 'best' : ''}`}>
                                    {p.id === 'monthly' && <span className="pp-plan-tag">الأكثر طلباً</span>}
                                    {p.id === 'monthly' && offer.ready && !offer.granted && (
                                        <span className="pp-offer-tag">+ ٦ شهور مجاناً أول مرة</span>
                                    )}
                                    <h4>{PLAN_NAMES_AR[p.id] || p.name}</h4>
                                    <p className="pp-plan-price">{fmtPrice(p.price_egp)} <span>ج.م</span></p>
                                    <p className="pp-plan-meta">{days} يوم{perDay ? ` • ${perDay} ج.م/يوم` : ''}</p>
                                    <button type="button" className="pp-plan-btn" onClick={() => setChosen(p)}>
                                        {subscription?.status === 'active' ? 'جدّد' : 'اشترك'}
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                    {!anyTransferReady() && (
                        <p className="pp-hint">بيانات التحويل هتتوفر قريباً — كلّم الدعم.</p>
                    )}
                    <p className="pp-hint">الدفع بتحويل انستا باي أو محفظة موبايل. بعد التحويل بتكتب رقم العملية، وبنفعّل الاشتراك بعد المراجعة.</p>
                </>
            )}

            {chosen && (
                <TransferModal
                    plan={chosen}
                    subscription={subscription}
                    workshopName={workshopName}
                    onSubmitPayment={onSubmitPayment}
                    onClose={() => setChosen(null)}
                    onSubmitted={({ plan, refNumber }) => {
                        setChosen(null);
                        setJustSubmitted({ amount: plan.price_egp, ref: refNumber, planName: PLAN_NAMES_AR[plan.id] || plan.name });
                    }}
                />
            )}
        </div>
    );
}

// ── مراجعة تحويلات كل الأنشطة (لمالك المنصة بس) ──
export function AdminPaymentsReview({ adminListPendingPayments, adminReviewPayment }) {
    const [state, setState] = useState({ loading: true, ok: false, missing: false, rows: [], error: '' });
    const [busyId, setBusyId] = useState(null);

    const load = async () => {
        setState(s => ({ ...s, loading: true }));
        const res = await adminListPendingPayments();
        const missing = !res.ok && /function|schema cache|does not exist|42883|PGRST202/i.test(res.error || '');
        setState({ loading: false, ok: res.ok, missing, rows: res.rows || [], error: res.error || '' });
    };

    useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

    const review = async (id, action) => {
        setBusyId(id);
        const res = await adminReviewPayment(id, action);
        setBusyId(null);
        if (res.success) load();
        else setState(s => ({ ...s, error: res.error || 'ماحصلش' }));
    };

    if (state.loading) return null;
    if (!state.ok && !state.missing) return null; // مش أدمن — مش بيظهرله حاجة

    if (state.missing) {
        return (
            <div className="owner-card">
                <div className="card-header">
                    <h3>مراجعة تحويلات كل الأنشطة</h3>
                </div>
                <p className="settings-hint-line">
                    عشان تقدر تشوف وتأكد تحويلات كل العملاء من هنا، شغّل ملف
                    <span dir="ltr" style={{ margin: '0 6px' }}>supabase/migrations/20261208140000_admin_payments.sql</span>
                    مرة واحدة في Supabase (SQL Editor → Run). الملف بيضيف دالتين بس، ومش بيغيّر أي بيانات موجودة.
                </p>
            </div>
        );
    }

    return (
        <div className="owner-card">
            <div className="card-header">
                <CreditCard className="card-icon" size={20} />
                <h3>مراجعة تحويلات كل الأنشطة</h3>
            </div>
            {state.rows.length === 0 ? (
                <p className="no-payments">مفيش تحويلات معلقة دلوقتي.</p>
            ) : (
                <table className="pp-admin-table">
                    <thead>
                        <tr>
                            <th>النشاط</th>
                            <th>المبلغ</th>
                            <th>الطريقة</th>
                            <th>المرجع</th>
                            <th>التاريخ</th>
                            <th>الإجراء</th>
                        </tr>
                    </thead>
                    <tbody>
                        {state.rows.map(r => (
                            <tr key={r.payment_id}>
                                <td>{r.workshop_name}</td>
                                <td>{fmtPrice(r.amount)} ج.م</td>
                                <td>{r.method === 'instapay' ? 'انستا باي' : 'محفظة موبايل'}</td>
                                <td dir="ltr">{r.transaction_ref}</td>
                                <td>{r.created_at ? new Date(r.created_at).toLocaleDateString('ar-EG') : '-'}</td>
                                <td>
                                    <button
                                        type="button"
                                        className="pp-approve"
                                        disabled={busyId === r.payment_id}
                                        onClick={() => review(r.payment_id, 'confirmed')}
                                    >
                                        <Check size={14} /> تأكيد
                                    </button>
                                    <button
                                        type="button"
                                        className="pp-reject"
                                        disabled={busyId === r.payment_id}
                                        onClick={() => review(r.payment_id, 'rejected')}
                                    >
                                        <X size={14} /> رفض
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {state.error && <p className="pp-error">⚠️ {state.error}</p>}
        </div>
    );
}
