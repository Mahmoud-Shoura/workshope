import React, { useMemo, useState } from 'react';
import { Search, MessageCircle, Wallet, AlertCircle, X, PlusCircle, BookOpen } from 'lucide-react';
import { useGlassStore } from '../../hooks/useGlassStore';
import { customerBalance } from '../../utils/orderMoney';
import { OpeningModal } from '../History/OpeningModal';
import { isOpening } from '../../utils/openings';
import { RecordPaymentModal } from '../History/RecordPaymentModal';
import './DebtBook.css';

// دفتر الديون: يجمع المتبقي على كل عميل من الفواتير الموجودة
const formatPhone = (raw) => {
    if (!raw) return null;
    let phone = String(raw).replace(/[^0-9+]/g, '');
    if (phone.startsWith('0') && !phone.startsWith('00')) phone = '20' + phone.slice(1);
    phone = phone.replace(/^\+/, '');
    return phone || null;
};

// نفس تنسيق الأرقام اللي في باقي الصفحات: فاصلة آلاف، ومن غير كسور لو الرقم صحيح
const formatMoney = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

export function DebtBook() {
    const { orders = [], openings = [], printSettings, userRole } = useGlassStore();
    const [searchQuery, setSearchQuery] = useState('');
    // العميل اللي بنسجل له دفعة من نفس الشاشة
    const [payFor, setPayFor] = useState(null);
    // نافذة الحساب القديم: null = مقفولة، {name} = عميل
    const [openingFor, setOpeningFor] = useState(null);

    const isEmployee = userRole === 'employee';

    const debtors = useMemo(() => {
        const map = new Map();
        (orders || []).forEach((o) => {
            const name = (o.customer_name || o.customerName || '').trim();
            if (!name) return;
            if (!map.has(name)) {
                map.set(name, { name, phone: null, invoices: 0, orders: [] });
            }
            const entry = map.get(name);
            entry.orders.push(o);
            entry.invoices += 1;
            // خذ أحدث رقم تليفون متاح للعميل (الأوردرات مرتبة من الأحدث)
            if (!entry.phone) {
                const p = formatPhone(o.customer_phone || o.phoneNumber);
                if (p) entry.phone = p;
            }
        });
        // الحسابات القديمة بتتحسب مع العميل زي أي رصيد عليه (من غير ما تتحسب فاتورة)
        (openings || []).forEach((op) => {
            const name = (op.customer_name || op.customerName || '').trim();
            if (!name) return;
            if (!map.has(name)) {
                map.set(name, { name, phone: null, invoices: 0, orders: [] });
            }
            const entry = map.get(name);
            entry.orders.push(op);
            if (!entry.phone) {
                const p = formatPhone(op.customer_phone || op.customerPhone);
                if (p) entry.phone = p;
            }
        });

        // الرصيد بيتحسب على مستوى العميل: لو دفع زيادة على فاتورة، الزيادة بتتخصم من اللي عليه
        return [...map.values()]
            .map((entry) => {
                const balance = customerBalance(entry.orders);
                // المتبقي الجاي من الحسابات القديمة لوحده
                const openingRemaining = entry.orders.reduce((sum, o) => {
                    if (!isOpening(o)) return sum;
                    const paid = Number(o.deposit || 0) + (Array.isArray(o.payment_history) ? o.payment_history : [])
                        .reduce((s2, p) => s2 + Number(p.amount || 0), 0);
                    return sum + Math.max(0, Number(o.total_cost ?? o.totalCost ?? 0) - paid);
                }, 0);
                const openingsCount = entry.orders.filter(isOpening).length;
                return {
                    ...entry,
                    remaining: balance.remaining,
                    credit: balance.credit,
                    paid: balance.paid,
                    total: balance.total,
                    openingRemaining,
                    openingsCount,
                };
            })
            .filter(d => d.remaining > 0.01)
            .sort((a, b) => b.remaining - a.remaining);
    }, [orders, openings]);

    const filtered = useMemo(() => {
        const q = searchQuery.trim();
        if (!q) return debtors;
        const digits = q.replace(/[^0-9]/g, '').replace(/^0+/, '');
        return debtors.filter(d =>
            d.name.includes(q) || (digits.length > 0 && d.phone && d.phone.includes(digits))
        );
    }, [debtors, searchQuery]);

    const grandTotal = useMemo(
        () => filtered.reduce((sum, d) => sum + d.remaining, 0),
        [filtered]
    );

    // فواتير عميل واحد، بشكل اللي نافذة تسجيل الدفعة محتاجاه
    const customerFor = (name) => ({
        customerName: name,
        orders: [
            ...(orders || []).filter((o) => ((o.customer_name || o.customerName || '').trim()) === name),
            ...(openings || []).filter((o) => ((o.customer_name || o.customerName || '').trim()) === name),
        ],
    });

    // فتح فواتير العميل في السجل (السجل بيقرأ اسم العميل من الهاش)
    const openCustomer = (name) => {
        window.location.hash = 'history?c=' + encodeURIComponent(name);
    };

    const buildReminderMessage = (debtor) => {
        const workshopName = printSettings?.workshop_name || 'النشاط';
        const amount = debtor.remaining.toFixed(2);
        return (
            `أستاذ ${debtor.name}، تحية طيبة من ${workshopName}.\n` +
            `نود تذكير حضرتك بالمبلغ المتبقي على حسابك: ${amount} ج.م.\n` +
            `برجاء التكرم بالسداد في أقرب وقت، وشكراً لتعاملكم معنا.`
        );
    };

    if (isEmployee) {
        return (
            <div className="debtbook-container">
                <div className="debtbook-empty">
                    <AlertCircle size={40} />
                    <p>دفتر الديون متاح لصاحب النشاط والمحاسب فقط.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="debtbook-container">
            <div className="debtbook-header">
                <h2 className="debtbook-title">
                    <Wallet size={22} />
                    دفتر الديون
                </h2>
                <div className="debtbook-search-wrap">
                    <Search size={18} className="debtbook-search-icon" />
                    <input
                        type="text"
                        className={'debtbook-search' + (searchQuery ? ' has-clear' : '')}
                        placeholder="ابحث باسم العميل أو رقم الهاتف..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Escape') setSearchQuery(''); }}
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            className="debtbook-search-clear"
                            onClick={() => setSearchQuery('')}
                            aria-label="مسح البحث"
                            title="مسح البحث"
                        >
                            <X size={16} />
                        </button>
                    )}
                </div>
            </div>

            <div className="debtbook-total-card">
                <span className="debtbook-total-label">إجمالي المبالغ المستحقة على العملاء</span>
                <strong className="debtbook-total-value">{formatMoney(grandTotal)} ج.م</strong>
                <span className="debtbook-total-count">{filtered.length} عميل عليهم مستحقات</span>
            </div>

            {filtered.length > 0 && (
                <p className="debtbook-hint">اضغط على أي عميل تفتح فواتيره وتشوف المتبقي جاي من إيه.</p>
            )}

            {filtered.length === 0 ? (
                <div className="debtbook-empty">
                    <Wallet size={40} />
                    <p>{searchQuery ? 'لا توجد نتائج مطابقة للبحث.' : 'ممتاز! لا توجد مبالغ مستحقة على أي عميل حالياً.'}</p>
                </div>
            ) : (
                <div className="debtbook-list">
                    {filtered.map((d) => (
                        <div
                            key={d.name}
                            className="debtbook-row debtbook-row-clickable"
                            role="button"
                            tabIndex={0}
                            title={`افتح فواتير ${d.name}`}
                            onClick={() => openCustomer(d.name)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    openCustomer(d.name);
                                }
                            }}
                        >
                            <div className="debtbook-row-info">
                                <strong className="debtbook-row-name">{d.name}</strong>
                                <span className="debtbook-row-meta">
                                    {d.phone ? (
                                        <span dir="ltr">{d.phone}</span>
                                    ) : (
                                        <span className="debtbook-no-phone">لا يوجد رقم محفوظ</span>
                                    )}
                                    {' • '}
                                    {d.invoices > 0 ? `${d.invoices} فاتورة` : 'حساب قديم'}
                                    {d.invoices > 0 && d.openingsCount > 0 ? (
                                        <>
                                            {' • '}
                                            <span className="debtbook-opening-note">
                                                منها {formatMoney(d.openingRemaining)} ج.م حساب قديم
                                            </span>
                                        </>
                                    ) : null}
                                </span>
                            </div>
                            <div className="debtbook-row-side">
                                <strong className="debtbook-row-amount">{formatMoney(d.remaining)} ج.م</strong>
                                <div className="debtbook-row-actions">
                                <button
                                    type="button"
                                    className="debtbook-pay-btn"
                                    title="تسجيل دفعة على فاتورة العميل"
                                    aria-label={`تسجيل دفعة لـ ${d.name}`}
                                    onClick={(e) => { e.stopPropagation(); setPayFor(d.name); }}
                                >
                                    <PlusCircle size={16} />
                                    دفعة
                                </button>
                                {!isEmployee && (
                                    <button
                                        type="button"
                                        className="debtbook-opening-btn"
                                        title="رصيد افتتاحي من الدفتر القديم — مش فاتورة"
                                        aria-label={`حساب قديم لـ ${d.name}`}
                                        onClick={(e) => { e.stopPropagation(); setOpeningFor({ name: d.name, phone: d.phone }); }}
                                    >
                                        <BookOpen size={16} />
                                        حساب قديم
                                    </button>
                                )}
                                {d.phone ? (
                                    <a
                                        className="debtbook-whatsapp-btn"
                                        href={`https://wa.me/${d.phone}?text=${encodeURIComponent(buildReminderMessage(d))}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title="إرسال تذكير واتساب"
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        <MessageCircle size={16} />
                                        تذكير واتساب
                                    </a>
                                ) : (
                                    <span
                                        className="debtbook-whatsapp-btn disabled"
                                        title="أضف رقم الهاتف في فاتورة العميل لتفعيل التذكير"
                                    >
                                        <MessageCircle size={16} />
                                        تذكير واتساب
                                    </span>
                                )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {payFor && (
                <RecordPaymentModal
                    customer={customerFor(payFor)}
                    onClose={() => setPayFor(null)}
                />
            )}

            {openingFor && (
                <OpeningModal
                    customerName={openingFor.name}
                    customerPhone={openingFor.phone}
                    onClose={() => setOpeningFor(null)}
                />
            )}
        </div>
    );
}
