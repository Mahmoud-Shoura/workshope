// الحساب القديم (الرصيد الافتتاحي) للعميل.
// بيتحفظ كسطر في جدول الفواتير بس متعلّم إنه مش فاتورة: مفيش رقم فاتورة، ومفيش بنود،
// ومش بيدخل في إحصائيات البيع. بيدخل في رصيد العميل ودفتر الديون بس.
export const isOpening = (o) => {
    if (!o) return false;
    if (o.kind === 'opening') return true;
    const raw = o.status;
    if (typeof raw === 'string' && raw.trim().startsWith('{')) {
        try {
            return JSON.parse(raw).kind === 'opening';
        } catch {
            return false;
        }
    }
    return false;
};

// الفواتير الحقيقية بس
export const invoicesOnly = (orders) => (orders || []).filter((o) => !isOpening(o));

// كل سطور العميل: فواتيره + حساباته القديمة
export const withOpenings = (orders, openings) => [...(orders || []), ...(openings || [])];

export const openingRef = (o) => (o && (o.ledgerRef || o.ledger_ref)) || '';
