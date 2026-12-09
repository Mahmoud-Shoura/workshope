// بيانات استلام الدفع — المكان الوحيد اللي بيتغير فيه رقم أو معرّف.
// مفيش أي كومبوننت فيه رقم أو معرّف مكتوب؛ كلهم بيقروا من هنا.
// اللي تحتها فاضي (null أو '') مش بيتعرض في شاشة التحويل خالص.

export const PAYMENT_ACCOUNTS = {
    instapay: {
        enabled: true,
        label: 'InstaPay (انستا باي)',
        handle: 'mhshora@instapay',
        // لينك الدفع اللي بيتبعت للعميل
        link: 'https://ipn.eg/S/mhshora/instapay/1IeIxf',
        // صورة الكيو آر اللي جاية من انستا باي (في public/)
        qr: '/instapay-qr.jpg',
        holder: '',
    },
    wallet: {
        enabled: true,
        label: 'محفظة إتصالات كاش',
        number: '01121779947',
        holder: '',
    },
};

// رقم واتساب الدعم — نفس الرقم حالياً، وأي تغيير سطر واحد هنا
export const SUPPORT_WHATSAPP = '201121779947';

// أسعار احتياطية لو قراءة جدول subscription_plans فشلت
export const PLAN_FALLBACK = [
    { id: 'weekly', name: 'أسبوعية', price_egp: 500, duration_days: 7 },
    { id: 'monthly', name: 'شهرية', price_egp: 1000, duration_days: 30 },
    { id: 'yearly', name: 'سنوية', price_egp: 9500, duration_days: 365 },
];

export const PLAN_NAMES_AR = {
    weekly: 'أسبوعية',
    monthly: 'شهرية',
    yearly: 'سنوية',
    lifetime: 'مدى الحياة',
};

export function instapayReady() {
    return !!(PAYMENT_ACCOUNTS.instapay.enabled && PAYMENT_ACCOUNTS.instapay.handle);
}

export function walletReady() {
    return !!(PAYMENT_ACCOUNTS.wallet.enabled && PAYMENT_ACCOUNTS.wallet.number);
}

export function anyTransferReady() {
    return instapayReady() || walletReady();
}

export function supportWhatsAppLink(text) {
    return `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(text || '')}`;
}
