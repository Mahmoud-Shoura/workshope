// ربط المخزون بالفواتير
// - صنف المخزون ممكن يكون بالعدد (قطعة) أو بالخامة/اللوح بمقاس (طول × عرض).
// - لو الصنف مربوط بصنف فاتورة (glass_type_id)، أي بند فاتورة بيتخصم تلقائيًا.
// - كل خصم بيتسجل في inventory_movements بـ order_id، فبنعرف نرجّع الكمية
//   لما الفاتورة تتعدل أو تتمسح.

import { supabase } from '../lib/supabase';

const EPS = 0.005;

// خطأ معناه إن جداول المخزون لسه مش موجودة في قاعدة البيانات
const isMissingTableError = (error) => {
    if (!error) return false;
    const msg = String(error.message || error.details || error.hint || '');
    return (
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        msg.includes('does not exist') ||
        msg.includes('schema cache')
    );
};

const round3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

// مساحة الخامة الواحدة بالمتر المربع (المقاسات بالسنتيمتر)
export const sheetAreaM2 = (item) => {
    const l = Number(item?.sheet_length) || 0;
    const w = Number(item?.sheet_width) || 0;
    return l > 0 && w > 0 ? (l * w) / 10000 : 0;
};

// هل الصنف بيتخصم بالمساحة؟
export const isSheetItem = (item) => item?.unit === 'sheet' && sheetAreaM2(item) > 0;

// كمية الخصم من صنف مخزون واحد بسبب بند فاتورة واحد
// بيرجع { amount, mode } حيث mode = 'area' | 'count' | 'none'
export function usageForLine(line, item) {
    const qty = Number(line?.qty) || 0;
    const area = Number(line?.area) || 0;
    if (!(qty > 0)) return { amount: 0, mode: 'none' };

    const unit = item?.unit;
    if (unit === 'm2') {
        return { amount: round3(area), mode: 'area' };
    }
    if (unit === 'sheet') {
        const sheetArea = sheetAreaM2(item);
        if (sheetArea > 0 && area > 0) {
            return { amount: round3(area / sheetArea), mode: 'area' };
        }
        return { amount: 0, mode: 'none' };
    }
    return { amount: round3(qty), mode: 'count' };
}

// ملخص الاستهلاك لفاتورة كاملة: Map من itemId -> { qty, item }
export function buildOrderUsage(lines, inventoryItems) {
    const usage = new Map();
    const byType = new Map();
    (inventoryItems || []).forEach((it) => {
        if (!it?.glass_type_id) return;
        if (!byType.has(it.glass_type_id)) byType.set(it.glass_type_id, []);
        byType.get(it.glass_type_id).push(it);
    });

    (lines || []).forEach((line) => {
        const candidates = byType.get(line?.typeId);
        if (!candidates || !candidates.length) return;
        const item = candidates[0];
        const { amount } = usageForLine(line, item);
        if (!(amount > 0)) return;
        const cur = usage.get(item.id) || { qty: 0, item };
        cur.qty = round3(cur.qty + amount);
        usage.set(item.id, cur);
    });

    return usage;
}

// صافي اللي اتخصم قبل كده لنفس الفاتورة (صادر - وارد)
const netForOrder = (movements) => {
    const net = new Map();
    (movements || []).forEach((m) => {
        const q = Number(m.quantity) || 0;
        if (!q) return;
        const sign = m.kind === 'out' ? 1 : m.kind === 'in' ? -1 : 0;
        if (!sign) return;
        net.set(m.item_id, round3((net.get(m.item_id) || 0) + sign * q));
    });
    return net;
};

// مزامنة مخزون فاتورة: بيحسب الفرق بين المطلوب واللي اتخصم قبل كده،
// وبيسجل حركة بالفرق بس (فالتعديل مش بيخصم مرتين).
// reverse = true معناها رجّع كل الكميات (مسح فاتورة).
export async function syncOrderInventory({ workshopId, orderId, items, reason, reverse = false, createdBy = null }) {
    if (!workshopId || !orderId) return { ok: true, changed: 0 };

    const { data: movements, error: moveReadError } = await supabase
        .from('inventory_movements')
        .select('item_id, kind, quantity')
        .eq('order_id', orderId);

    // لو جداول المخزون مش موجودة أصلا، مفيش حاجة نعملها (من غير رسالة خطأ)
    if (moveReadError) {
        if (isMissingTableError(moveReadError)) return { ok: true, changed: 0, skipped: true };
        return { ok: false, message: moveReadError.message || 'مش قادر أقرأ حركات المخزون.' };
    }

    const net = netForOrder(movements);
    let required = new Map();

    if (!reverse) {
        const { data: invItems, error: invError } = await supabase
            .from('inventory_items')
            .select('*')
            .eq('workshop_id', workshopId);
        if (invError) {
            if (isMissingTableError(invError)) return { ok: true, changed: 0, skipped: true };
            return { ok: false, message: invError.message || 'مش قادر أقرأ أصناف المخزون.' };
        }
        required = buildOrderUsage(items, invItems || []);
        // لو مفيش أي صنف مربوط، مفيش حاجة نعملها
        if (required.size === 0 && net.size === 0) return { ok: true, changed: 0 };
    }

    const ids = new Set([...required.keys(), ...net.keys()]);
    let changed = 0;

    for (const itemId of ids) {
        const want = required.get(itemId)?.qty || 0;
        const have = net.get(itemId) || 0;
        const delta = round3(want - have);
        if (Math.abs(delta) < EPS) continue;

        // محتاجين الكمية الحالية للصنف
        const { data: current, error: readError } = await supabase
            .from('inventory_items')
            .select('id, quantity')
            .eq('id', itemId)
            .maybeSingle();
        if (readError || !current) {
            return { ok: false, message: readError?.message || 'الصنف مش موجود في المخزون.' };
        }

        const newQty = round3((Number(current.quantity) || 0) - delta);

        const { error: moveError } = await supabase.from('inventory_movements').insert({
            workshop_id: workshopId,
            item_id: itemId,
            kind: delta > 0 ? 'out' : 'in',
            quantity: Math.abs(delta),
            reason: reason || null,
            order_id: orderId,
            created_by: createdBy,
        });
        if (moveError) {
            return { ok: false, message: moveError.message || 'مش قادر أسجّل حركة المخزون.' };
        }

        const { error: updateError } = await supabase
            .from('inventory_items')
            .update({ quantity: newQty })
            .eq('id', itemId);
        if (updateError) {
            return { ok: false, message: updateError.message || 'مش قادر أحدّث كمية المخزون.' };
        }

        changed += 1;
    }

    return { ok: true, changed };
}
