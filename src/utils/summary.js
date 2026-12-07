// ملخص الفترة: حساب الفترات (أسبوعي/شهري)، أرقام الملخص، والنصايح المحسوبة من أرقامه هو
// مفيش أي نصيحة جاهزة أو تخمين: أي قاعدة ملهاش بيانات بتتخطى.

import { supabase } from '../lib/supabase';

const DAY_MS = 24 * 60 * 60 * 1000;

export const PERIOD_KINDS = [
    { id: 'weekly', label: 'أسبوعي', unit: 'الأسبوع' },
    { id: 'monthly', label: 'شهري', unit: 'الشهر' },
];

export const MONTHS_AR = [
    'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

// أسبوع الشغل يبدأ السبت وينتهي الجمعة، والشهر شهر ميلادي
export function periodRange(kind, ref = new Date()) {
    const base = startOfDay(ref);
    if (kind === 'monthly') {
        const start = new Date(base.getFullYear(), base.getMonth(), 1);
        const end = endOfDay(new Date(base.getFullYear(), base.getMonth() + 1, 0));
        return { kind: 'monthly', start, end, key: `m:${start.getFullYear()}-${pad2(start.getMonth() + 1)}` };
    }
    const sinceSaturday = (base.getDay() + 1) % 7; // السبت = 6
    const start = new Date(base.getTime() - sinceSaturday * DAY_MS);
    const end = endOfDay(new Date(start.getTime() + 6 * DAY_MS));
    return { kind: 'weekly', start, end, key: `w:${ymd(start)}` };
}

export function previousRange(range) {
    if (range.kind === 'monthly') {
        const start = new Date(range.start.getFullYear(), range.start.getMonth() - 1, 1);
        const end = endOfDay(new Date(start.getFullYear(), start.getMonth() + 1, 0));
        return { kind: 'monthly', start, end, key: `m:${start.getFullYear()}-${pad2(start.getMonth() + 1)}` };
    }
    const start = new Date(range.start.getTime() - 7 * DAY_MS);
    const end = endOfDay(new Date(start.getTime() + 6 * DAY_MS));
    return { kind: 'weekly', start, end, key: `w:${ymd(start)}` };
}

// آخر فترة مكتملة (اللي بنعلن عنها إن ملخصها جاهز)
export function lastCompletedRange(kind, ref = new Date()) {
    return previousRange(periodRange(kind, ref));
}

export function rangeLabel(range) {
    if (!range) return '';
    if (range.kind === 'monthly') {
        return `${MONTHS_AR[range.start.getMonth()]} ${range.start.getFullYear()}`;
    }
    const fmt = (d) => `${d.getDate()} ${MONTHS_AR[d.getMonth()]}`;
    const sameMonth = range.start.getMonth() === range.end.getMonth();
    return sameMonth ? `${fmt(range.start)} - ${fmt(range.end)}` : `${fmt(range.start)} - ${fmt(range.end)}`;
}

export function ordersInRange(orders, range) {
    if (!range) return [];
    const from = range.start.getTime();
    const to = range.end.getTime();
    return (orders || []).filter((o) => {
        if (!o?.date) return false;
        const t = new Date(o.date).getTime();
        return !Number.isNaN(t) && t >= from && t <= to;
    });
}

const orderRemaining = (o) => {
    const total = Number(o.total_cost ?? o.totalCost ?? 0);
    const dep = Number(o.deposit || 0);
    if (o.remaining_balance !== undefined && o.remaining_balance !== null) return Number(o.remaining_balance);
    if (o.remainingBalance !== undefined && o.remainingBalance !== null) return Number(o.remainingBalance);
    return Math.max(0, total - dep);
};

export function computeStats(orders) {
    let revenue = 0;
    let collected = 0;
    let remaining = 0;
    let area = 0;
    let pieces = 0;
    const customers = new Map();
    const types = new Map();
    const unpaid = [];

    (orders || []).forEach((o) => {
        const total = Number(o.total_cost ?? o.totalCost ?? 0);
        const rem = Math.max(0, orderRemaining(o));
        const paid = Math.max(0, total - rem);

        revenue += total;
        collected += paid;
        remaining += rem;

        const name = String(o.customer_name || o.customerName || '').trim() || 'عميل نقدي';
        const c = customers.get(name) || { name, invoices: 0, total: 0, remaining: 0 };
        c.invoices += 1;
        c.total += total;
        c.remaining += rem;
        customers.set(name, c);

        if (rem > 0.01) {
            unpaid.push({
                id: o.id,
                serial: o.serialNumber || o.serial_number || '',
                name,
                total,
                remaining: rem,
                date: o.date,
            });
        }

        (o.items || []).forEach((it) => {
            const qty = Number(it.qty || 0);
            const cost = Number(it.cost || 0);
            const isPiece = it.isPiece || it.unit === 'piece';
            if (isPiece) pieces += qty;
            else area += Number(it.area || 0);

            const tn = it.typeName || 'غير محدد';
            const t = types.get(tn) || { name: tn, qty: 0, area: 0, cost: 0 };
            t.qty += qty;
            t.area += isPiece ? 0 : Number(it.area || 0);
            t.cost += cost;
            types.set(tn, t);
        });
    });

    const typeList = [...types.values()];
    const customerList = [...customers.values()];

    return {
        invoices: (orders || []).length,
        revenue,
        collected,
        remaining,
        area,
        pieces,
        customers: customers.size,
        collectionRate: revenue > 0 ? Math.round((collected / revenue) * 100) : 0,
        unpaidCount: unpaid.length,
        unpaid: unpaid.sort((a, b) => b.remaining - a.remaining),
        topTypesByQty: [...typeList].sort((a, b) => b.qty - a.qty).slice(0, 4),
        topTypesByValue: [...typeList].sort((a, b) => b.cost - a.cost).slice(0, 4),
        topCustomers: [...customerList].sort((a, b) => b.total - a.total).slice(0, 4),
        biggestDebtor: [...customerList].sort((a, b) => b.remaining - a.remaining)[0] || null,
    };
}

// نسبة التغيير عن الفترة اللي فاتت (null لو مفيش بيانات كفاية)
export function changePct(current, previous) {
    const p = Number(previous) || 0;
    const c = Number(current) || 0;
    if (p <= 0) return null;
    return Math.round(((c - p) / p) * 100);
}

const money = (n) => `${(Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م`;
const qtyText = (n) => (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

// جمع عربي بسيط للعبارات
export const invoicesLabel = (n) => {
    const v = Number(n) || 0;
    if (v === 1) return 'فاتورة واحدة';
    if (v === 2) return 'فاتورتين';
    return v <= 10 ? `${v} فواتير` : `${v} فاتورة`;
};
export const customersLabel = (n) => {
    const v = Number(n) || 0;
    if (v === 1) return 'عميل واحد';
    if (v === 2) return 'عميلين';
    return v <= 10 ? `${v} عملاء` : `${v} عميل`;
};

/**
 * النصايح: كلها من أرقامه. كل قاعدة بترجع بس لو عندها بيانات.
 * stats: أرقام الفترة المعروضة، prevStats: الفترة اللي قبلها،
 * inventory: أصناف المخزون (أو [] لو الجدول مش موجود)، periodKind
 */
export function buildAdvice({ stats, prevStats, inventory, periodKind = 'weekly', overall }) {
    const advice = [];
    const unit = periodKind === 'monthly' ? 'الشهر' : 'الأسبوع';
    const inv = Array.isArray(inventory) ? inventory : [];
    // أرقام «دلوقتي» (كل الفواتير) للفلوس والمخزون، وأرقام الفترة للتغيير والأصناف
    const live = overall || stats || {};

    // 1) مخزون وصل للحد الأدنى أو أقل
    const low = inv
        .filter((it) => Number(it.min_quantity || 0) > 0 && Number(it.quantity || 0) <= Number(it.min_quantity || 0))
        .sort((a, b) => Number(a.quantity || 0) - Number(b.quantity || 0));
    if (low.length > 0) {
        const names = low.slice(0, 3).map((it) => `${it.name} (فاضل ${qtyText(it.quantity)} والحد ${qtyText(it.min_quantity)})`);
        advice.push({
            id: 'stock-low',
            tone: 'warn',
            icon: 'package',
            title: low.length === 1 ? 'اطلب خامة قبل ما تخلص' : `اطلب ${low.length} خامات قبل ما تخلص`,
            text: `${names.join('، ')}${low.length > 3 ? ` وكمان ${low.length - 3}` : ''}.`,
        });
    }

    // 2) أكبر عميل عليه فلوس (من كل الفواتير، مش الفترة بس — الفلوس بتفضل عليه)
    const debtor = live.biggestDebtor;
    if (debtor && Number(debtor.remaining) > 0.01) {
        const share = live.remaining > 0 ? Math.round((Number(debtor.remaining) / live.remaining) * 100) : 0;
        advice.push({
            id: 'collect-biggest',
            tone: 'warn',
            icon: 'wallet',
            title: `حصّل من ${debtor.name}`,
            text: `عليه ${money(debtor.remaining)}${share > 0 ? ` — حوالي ${share}% من إجمالي المتبقي عند العملاء` : ''}.`,
        });
    }

    // 3) فواتير لسه فيها متبقي
    if (live.unpaidCount > 0) {
        const totalDue = (live.unpaid || []).reduce((s, u) => s + Number(u.remaining || 0), 0);
        advice.push({
            id: 'unpaid-invoices',
            tone: 'info',
            icon: 'file',
            title: live.unpaidCount === 1
                ? 'فيه فاتورة واحدة لسه فيها متبقي'
                : live.unpaidCount === 2
                    ? 'فيه فاتورتين لسه فيهم متبقي'
                    : `فيه ${live.unpaidCount} فواتير لسه فيهم متبقي`,
            text: `إجمالي المتبقي عليهم ${money(totalDue)}. ابدأ بالأقدم أو بالأكبر.`,
        });
    }

    // 4) أكتر صنف مطلوب + هل المخزون بيغطيه
    const top = stats?.topTypesByQty?.[0];
    if (top && Number(top.qty) > 0) {
        const linked = inv.find((it) => String(it.name || '').trim() === String(top.name || '').trim());
        let extra = '';
        if (linked) {
            extra = Number(linked.quantity || 0) <= Number(linked.min_quantity || 0)
                ? ` ومخزونه قرب يخلص (فاضل ${qtyText(linked.quantity)}).`
                : ` ومخزونه كافي (فاضل ${qtyText(linked.quantity)}).`;
        }
        advice.push({
            id: 'most-wanted',
            tone: 'info',
            icon: 'layers',
            title: `الأكثر طلبًا: ${top.name}`,
            text: `اتطلب ${qtyText(top.qty)} ${top.area > 0 ? `وحوالي ${qtyText(top.area)} م²` : 'قطعة'} في ${unit}.${extra}`,
        });
    }

    // 5) التغيير عن الفترة اللي فاتت
    const revChange = prevStats ? changePct(stats?.revenue, prevStats.revenue) : null;
    if (revChange !== null) {
        if (revChange >= 10) {
            advice.push({
                id: 'up',
                tone: 'good',
                icon: 'up',
                title: `الشغل زاد ${revChange}% عن ${unit} اللي فات`,
                text: `${money(stats.revenue)} مقابل ${money(prevStats.revenue)}. الوقت مناسب إنك تتأكد إن المخزون يكفي.`,
            });
        } else if (revChange <= -10) {
            advice.push({
                id: 'down',
                tone: 'warn',
                icon: 'down',
                title: `الشغل قل ${Math.abs(revChange)}% عن ${unit} اللي فات`,
                text: `${money(stats.revenue)} مقابل ${money(prevStats.revenue)}. شوف أكتر صنف اتطلب قبل كده واعمل عليه عرض.`,
            });
        } else {
            advice.push({
                id: 'flat',
                tone: 'good',
                icon: 'up',
                title: `الشغل ثابت تقريبًا عن ${unit} اللي فات`,
                text: `${money(stats.revenue)} مقابل ${money(prevStats.revenue)} (${revChange > 0 ? '+' : ''}${revChange}%).`,
            });
        }
    }

    // 6) نسبة التحصيل
    if (stats && stats.revenue > 0 && stats.collectionRate < 60) {
        advice.push({
            id: 'collection',
            tone: 'warn',
            icon: 'wallet',
            title: `حوّشت ${stats.collectionRate}% بس من فواتير ${unit}`,
            text: `المحصّل ${money(stats.collected)} من ${money(stats.revenue)}. خلي العربون ثابت قبل الشغل.`,
        });
    }

    return advice;
}

// ───────── تخزين اختيار الفترة (قاعدة البيانات، ولو مش متاحة: على الجهاز) ─────────
const periodLsKey = (workshopId) => `summary_period_${workshopId || 'default'}`;
const seenLsKey = (workshopId) => `summary_seen_${workshopId || 'default'}`;

export function getStoredPeriod(workshopId) {
    try {
        return localStorage.getItem(periodLsKey(workshopId)) || 'weekly';
    } catch {
        return 'weekly';
    }
}

// ───── هل جدول workshop_settings موجود؟ (من غير 404 في الكونسول) ─────
// بنسأل PostgREST عن الـschema مرة واحدة وبنخزّن النتيجة على الجهاز.
// لو الجدول مش موجود، مبنبعتش أي طلب عليه خالص — فالكونسول بيفضل نضيف،
// والبرنامج بيكمل بالاختيار المحفوظ على الجهاز. ولو الجدول اتضاف بعدين،
// بنعيد الفحص بعد 24 ساعة (أو أول ما المستخدم يغيّر الاختيار من الإعدادات).
const tableFlagKey = 'ws_settings_table_v1';
const tableFlagTsKey = 'ws_settings_table_v1_ts';
const TABLE_RECHECK_MS = 24 * 60 * 60 * 1000;

function readTableFlag() {
    try {
        return {
            value: localStorage.getItem(tableFlagKey),
            ts: Number(localStorage.getItem(tableFlagTsKey) || 0),
        };
    } catch {
        return { value: null, ts: 0 };
    }
}

function writeTableFlag(value) {
    try {
        localStorage.setItem(tableFlagKey, value);
        localStorage.setItem(tableFlagTsKey, String(Date.now()));
    } catch {
        // ignore
    }
}

let tableReadyPromise = null;

async function probeTable(force) {
    if (!force) {
        const { value, ts } = readTableFlag();
        if (value === 'yes') return true;
        if (value === 'no' && Date.now() - ts < TABLE_RECHECK_MS) return false;
    }

    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) return false;

    try {
        const res = await fetch(`${url}/rest/v1/`, {
            headers: { apikey: key, Accept: 'application/openapi+json' },
        });
        if (!res.ok) return false; // مش بنخزّن حاجة — نجرب تاني في الجلسة الجاية
        const spec = await res.json();
        const exists = !!(
            spec?.definitions?.workshop_settings ||
            spec?.paths?.['/workshop_settings'] ||
            JSON.stringify(spec).includes('workshop_settings')
        );
        writeTableFlag(exists ? 'yes' : 'no');
        return exists;
    } catch {
        return false;
    }
}

// force = true بيتخطى الذاكرة المحلية ويعيد السؤال (بنستخدمها لما المستخدم يغيّر الاختيار،
// عشان لو الجدول اتضاف بعد كده يشتغل على طول من غير ما نستنى الـ24 ساعة)
export function workshopSettingsTableReady(force = false) {
    if (force) {
        tableReadyPromise = probeTable(true);
        return tableReadyPromise;
    }
    if (tableReadyPromise) return tableReadyPromise;
    tableReadyPromise = probeTable(false);
    return tableReadyPromise;
}

export async function loadSummaryPeriod(workshopId) {
    const local = getStoredPeriod(workshopId);
    if (!workshopId) return local;
    // مفيش جدول؟ بنرجع المحفوظ على الجهاز على طول ومن غير أي طلب
    if (!(await workshopSettingsTableReady())) return local;
    try {
        const { data, error } = await supabase
            .from('workshop_settings')
            .select('summary_period')
            .eq('workshop_id', workshopId)
            .maybeSingle();
        if (!error && data?.summary_period) return data.summary_period;
    } catch {
        // الجدول لسه مش موجود — بنكمل بالاختيار المحفوظ على الجهاز
    }
    return local;
}

export async function saveSummaryPeriod(workshopId, kind) {
    try {
        localStorage.setItem(periodLsKey(workshopId), kind);
    } catch {
        // ignore
    }
    if (!workshopId) return { ok: true, local: true };
    // نفس الحكاية: لو الجدول مش موجود بنحفظ على الجهاز بس، من غير طلب ولا خطأ.
    // هنا بنعيد السؤال (force) عشان لو الجدول اتضاف بعدين يشتغل على طول.
    if (!(await workshopSettingsTableReady(true))) return { ok: true, local: true };
    try {
        const { error } = await supabase
            .from('workshop_settings')
            .upsert({ workshop_id: workshopId, summary_period: kind, updated_at: new Date().toISOString() });
        if (error) return { ok: false, local: true, message: error.message || '' };
    } catch (e) {
        return { ok: false, local: true, message: e?.message || '' };
    }
    return { ok: true };
}

export function getSeenSummaryKey(workshopId) {
    try {
        return localStorage.getItem(seenLsKey(workshopId));
    } catch {
        return null;
    }
}

export function markSummarySeen(workshopId, key) {
    try {
        localStorage.setItem(seenLsKey(workshopId), key);
    } catch {
        // ignore
    }
    try {
        window.dispatchEvent(new Event('summary-seen'));
    } catch {
        // ignore
    }
}

// هل فيه ملخص جديد لسه ما شافهوش؟ (بيرجع بيانات الفترة أو null)
export function newSummaryInfo(workshopId, orders, kind) {
    const periodKind = kind || getStoredPeriod(workshopId);
    const range = lastCompletedRange(periodKind);
    if (getSeenSummaryKey(workshopId) === range.key) return null;
    const list = ordersInRange(orders, range);
    if (list.length === 0) return null;
    return { kind: periodKind, range, count: list.length };
}
