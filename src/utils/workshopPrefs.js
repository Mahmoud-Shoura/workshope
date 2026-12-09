// تفضيلات النشاط: إظهار/إخفاء صفحة تقطيع الخامات
// التفضيل بيتحفظ في قاعدة البيانات (لو جدول workshop_settings موجود وعنده العمود)،
// ولو مش موجود بيتحفظ على الجهاز. مقفول افتراضياً، ومبيقربش من أي شغل تقطيع محفوظ.

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { workshopSettingsTableReady } from './summary';

export const CUTTING_PREF_EVENT = 'cutting-pref-changed';

const cuttingLsKey = (workshopId) => `cutting_enabled_${workshopId || 'default'}`;

// بيرجع true/false لو فيه اختيار محفوظ، أو null لو المستخدم ماختارش قبل كده
export function getStoredCuttingEnabled(workshopId) {
    try {
        const v = localStorage.getItem(cuttingLsKey(workshopId));
        if (v === '1') return true;
        if (v === '0') return false;
    } catch {
        // ignore
    }
    return null;
}

function setStoredCuttingEnabled(workshopId, on) {
    try {
        localStorage.setItem(cuttingLsKey(workshopId), on ? '1' : '0');
    } catch {
        // ignore
    }
}

function emitCuttingPref(workshopId, enabled) {
    try {
        window.dispatchEvent(new CustomEvent(CUTTING_PREF_EVENT, { detail: { workshopId, enabled } }));
    } catch {
        // ignore
    }
}

// هل الجهاز ده فيه شغل تقطيع محفوظ؟ لو أيوه، منقفلش الصفحة على اللي بيستخدمها
function hasLocalCuttingWork() {
    for (const key of ['cutting_sheet_job', 'cutting_rod_job']) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) continue;
            const job = JSON.parse(raw);
            if (Array.isArray(job?.pieces) && job.pieces.length > 0) return true;
        } catch {
            // ignore
        }
    }
    return false;
}

// القيمة الفورية (قبل أي قراءة من الشبكة): المحفوظ للجهاز، وإلا الشغل الموجود، وإلا مقفول
export function cuttingEnabledNow(workshopId) {
    const stored = getStoredCuttingEnabled(workshopId);
    if (stored !== null) return stored;
    return hasLocalCuttingWork();
}

export async function loadCuttingEnabled(workshopId) {
    const local = cuttingEnabledNow(workshopId);
    if (!workshopId) return local;
    if (!(await workshopSettingsTableReady())) return local;
    try {
        // select('*') مش بنسمي العمود عشان لو العمود لسه مش موجود ميرجعش خطأ
        const { data, error } = await supabase
            .from('workshop_settings')
            .select('*')
            .eq('workshop_id', workshopId)
            .maybeSingle();
        if (!error && data && typeof data.cutting_enabled === 'boolean') {
            setStoredCuttingEnabled(workshopId, data.cutting_enabled);
            return data.cutting_enabled;
        }
    } catch {
        // الجدول أو العمود لسه مش موجود — بنكمل بالمحفوظ على الجهاز
    }
    return local;
}

export async function saveCuttingEnabled(workshopId, on) {
    setStoredCuttingEnabled(workshopId, on);
    emitCuttingPref(workshopId, on);
    if (!workshopId) return { ok: true, local: true };
    if (!(await workshopSettingsTableReady(true))) return { ok: true, local: true };
    try {
        const { error } = await supabase
            .from('workshop_settings')
            .upsert({ workshop_id: workshopId, cutting_enabled: on, updated_at: new Date().toISOString() });
        if (error) return { ok: false, local: true, message: error.message || '' };
    } catch (e) {
        return { ok: false, local: true, message: e?.message || '' };
    }
    return { ok: true };
}

// هوك للقراءة: بيرجع { enabled, ready } وبيتحدث فوراً لو التفضيل اتغير من أي مكان
export function useCuttingEnabled(workshopId) {
    const [enabled, setEnabled] = useState(() => cuttingEnabledNow(workshopId));
    const [ready, setReady] = useState(false);

    useEffect(() => {
        let alive = true;
        setEnabled(cuttingEnabledNow(workshopId));
        setReady(false);
        loadCuttingEnabled(workshopId).then((value) => {
            if (!alive) return;
            setEnabled(value);
            setReady(true);
        });
        const onChange = (e) => {
            const detail = e?.detail;
            if (detail && detail.workshopId !== workshopId) return;
            if (detail) setEnabled(!!detail.enabled);
            else setEnabled(cuttingEnabledNow(workshopId));
        };
        window.addEventListener(CUTTING_PREF_EVENT, onChange);
        return () => {
            alive = false;
            window.removeEventListener(CUTTING_PREF_EVENT, onChange);
        };
    }, [workshopId]);

    return { enabled, ready };
}
