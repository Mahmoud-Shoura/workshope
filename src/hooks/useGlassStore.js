import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { syncOrderInventory } from '../utils/inventoryLink';
import { toastError } from '../components/Toast/toast';
import { errorText } from '../utils/errorText';
import { isOpening } from '../utils/openings';

export const generateSerialNumber = (orders = []) => {
    let maxNum = 1000;
    (orders || []).forEach(o => {
        const str = o.serialNumber || o.serial_number || '';
        const match = str.match(/\d+/);
        if (match) {
            const n = parseInt(match[0], 10);
            if (n > maxNum && n < 1000000) maxNum = n;
        }
    });
    return `#INV-${maxNum + 1}`;
};

export const normalizeOrder = (o, index = 0, totalOrders = 1) => {
    if (!o) return o;
    let meta = {};
    if (o.status && typeof o.status === 'string' && o.status.trim().startsWith('{')) {
        try {
            meta = JSON.parse(o.status);
        } catch (e) {
            meta = {};
        }
    }
    const kind = meta.kind || o.kind || 'invoice';
    const fallbackSerial = `#INV-${1000 + (totalOrders - index)}`;
    const serialNumber = kind === 'opening'
        ? ''
        : (meta.serialNumber || o.serial_number || o.serialNumber || fallbackSerial);
    return {
        ...o,
        kind,
        ledgerRef: meta.ledgerRef || o.ledgerRef || '',
        photoPath: meta.photoPath || o.photoPath || '',
        openingNote: meta.note || o.openingNote || '',
        status: meta.status || o.status || 'pending',
        serialNumber,
        serial_number: serialNumber,
        adjustments: o.adjustments || meta.adjustments || [],
        activeButtons: o.activeButtons || meta.activeButtons || [],
        baseCost: o.base_cost ?? meta.baseCost ?? o.baseCost ?? 0,
        base_cost: o.base_cost ?? meta.baseCost ?? o.baseCost ?? 0,
        totalArea: o.total_area ?? meta.totalArea ?? o.totalArea ?? 0,
        total_area: o.total_area ?? meta.totalArea ?? o.totalArea ?? 0,
    };
};

const GlassStoreContext = createContext(null);

export function GlassStoreProvider({ children }) {
    const store = useGlassStoreInternal();
    return React.createElement(GlassStoreContext.Provider, { value: store }, children);
}

export function useGlassStore() {
    const context = useContext(GlassStoreContext);
    return context;
}

const DEFAULT_GLASS_TYPES = [
    { name: 'صنف قياسي أ (م²)', price: 400, unit: 'm2' },
    { name: 'صنف قياسي ب (م.ط)', price: 200, unit: 'linear_x2' },
    { name: 'صنف قياسي ج (قطعة)', price: 150, unit: 'piece' },
];

const DEFAULT_CUSTOM_BUTTONS = [
    { name: 'خصم 10%', type: 'discount_percent', value: 10 },
    { name: 'شحن وتوصيل', type: 'fee_fixed', value: 100 },
    { name: 'ضريبة 14%', type: 'fee_percent', value: 14 },
];

const DEFAULT_PRINT_SETTINGS = {
    workshop_name: 'شركة العمل الحديثة',
    owner_name: '',
    tax_number: '',
    address: '',
    phone: '',
    footer_note: 'نشكركم لتعاملكم معنا - شركة العمل الحديثة للخدمات',
};

function useGlassStoreInternal() {
    const [currentUser, setCurrentUser] = useState(null);
    const [activeWorkshop, setActiveWorkshop] = useState(null);
    const [userWorkshops, setUserWorkshops] = useState([]);
    const [userRole, setUserRole] = useState(null);
    const [subscription, setSubscription] = useState(null);

    const [glassTypes, setGlassTypes] = useState([]);
    const [customButtons, setCustomButtons] = useState([]);
    const [orders, setOrders] = useState([]);
    // الحسابات القديمة (أرصدة افتتاحية) — سطور في نفس الجدول بس متعلّمة إنها مش فواتير
    const [openings, setOpenings] = useState([]);
    const [printSettings, setPrintSettings] = useState(DEFAULT_PRINT_SETTINGS);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // يمنع تحميل نفس بيانات المستخدم أكتر من مرة
    const loadedUserRef = useRef(null);

    // دعوات الانضمام المقبولة بعد تسجيل الدخول (بتظهر تأكيد للمستخدم)
    const [invitesAccepted, setInvitesAccepted] = useState(0);
    const acceptInvitesCheckedRef = useRef(false);

    // مفتاح التخزين المحلي لآخر نشاط اختارها المستخدم
    const ACTIVE_WORKSHOP_KEY = 'active_workshop_id';

    // تحميل بيانات نشاط واحدة فقط: الاشتراك + الأصناف + الأزرار + الطلبات + إعدادات الطباعة
    const loadWorkshopScopedData = async (wId, user) => {
        // 2. Fetch Subscription details
        const { data: subData, error: subError } = await supabase
            .from('subscriptions')
            .select('*')
            .eq('workshop_id', wId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (subError) throw subError;

        // VIP / Admin emails list for lifetime trial access
        const VIP_EMAILS = ['mahmoudhameidshoura@gmail.com'];
        const userEmail = user?.email;
        let isVipUser = userEmail && VIP_EMAILS.includes(userEmail.toLowerCase());
        // العضو (محاسب/عامل) بيشتغل على اشتراك صاحب النشاط: لو صاحب النشاط VIP
        // يتعامل العضو كأنه VIP برضه (الدالة بتتحقق في الداتا بيز، ولو لسه ما اتشغلتش بنكمّل عادي)
        if (!isVipUser) {
            try {
                const { data: ownerVip, error: vipErr } = await supabase.rpc('workshop_has_vip_owner', { w_id: wId });
                if (!vipErr && ownerVip === true) isVipUser = true;
            } catch { /* الدالة غير موجودة بعد - تجاهل */ }
        }

        if (isVipUser) {
            setSubscription({
                id: subData?.id || 'vip-lifetime-sub',
                workshop_id: wId,
                plan_id: 'lifetime',
                status: 'active',
                end_date: '2099-12-31T23:59:59.000Z',
                created_at: subData?.created_at || new Date().toISOString()
            });
        } else if (subData) {
            const now = new Date();
            const endDate = new Date(subData.end_date);
            if (now > endDate && subData.status !== 'expired') {
                // Automatically mark as expired if end date passed
                const { data: updatedSub, error: updateError } = await supabase
                    .from('subscriptions')
                    .update({ status: 'expired' })
                    .eq('id', subData.id)
                    .select()
                    .single();
                if (!updateError && updatedSub) {
                    setSubscription(updatedSub);
                } else {
                    setSubscription(subData);
                }
            } else {
                setSubscription(subData);
            }
        } else {
            setSubscription(null);
        }

        // 3. Fetch app data
        const [
            { data: types },
            { data: buttons },
            { data: dbOrders },
            { data: print }
        ] = await Promise.all([
            supabase.from('glass_types').select('*').eq('workshop_id', wId),
            supabase.from('custom_buttons').select('*').eq('workshop_id', wId),
            supabase.from('orders').select('*').eq('workshop_id', wId).order('date', { ascending: false }),
            supabase.from('print_settings').select('*').eq('workshop_id', wId).maybeSingle()
        ]);

        setGlassTypes(types || []);
        setCustomButtons(buttons || []);
        const rawOrders = dbOrders || [];
        const normalizedOrders = rawOrders.map((o, idx) => normalizeOrder(o, idx, rawOrders.length));
        setOrders(normalizedOrders.filter(o => !isOpening(o)));
        setOpenings(normalizedOrders.filter(o => isOpening(o)));
        // رجّع الافتراضي الأول عشان إعدادات نشاط ما تفضلش ظاهرة في نشاط تانية
        setPrintSettings(print || DEFAULT_PRINT_SETTINGS);
    };

    // Load workshop data
    const loadWorkshopData = async (user, force = false, preferredWorkshopId = null) => {
        if (!user) return;
        if (!force && loadedUserRef.current === user.id) return; // منع التكرار
        loadedUserRef.current = user.id;
        const userId = user.id;

        try {
            setLoading(true);
            setError(null);

            // 0. قبول أي دعوات انضمام معلقة مرتبطة بإيميل المستخدم (مرة واحدة في الجلسة)
            // لو الـ function مش موجودة (migration لسه متشغلش) بنكمّل عادي من غير ما نبوظ الدخول
            if (!acceptInvitesCheckedRef.current) {
                acceptInvitesCheckedRef.current = true;
                try {
                    const { data: acceptedCount, error: rpcError } = await supabase.rpc('accept_my_invitations');
                    if (!rpcError && Number(acceptedCount) > 0) {
                        setInvitesAccepted(Number(acceptedCount));
                        // أعد التحميل عشان العضوية الجديدة تظهر
                        await loadWorkshopData(user, true);
                        return;
                    }
                } catch {
                    // الدالة غير موجودة بعد - تجاهل وكمّل
                }
            }

            // 1. Get ALL workshop memberships for this user
            const { data: memberships, error: memError } = await supabase
                .from('workshop_members')
                .select('workshop_id, role, workshops(name)')
                .eq('user_id', userId)
                .order('created_at', { ascending: true });

            if (memError) throw memError;

            const list = (memberships || []).map(m => ({
                workshop_id: m.workshop_id,
                name: m.workshops?.name,
                role: m.role,
            }));
            setUserWorkshops(list);

            if (list.length === 0) {
                // No workshop found yet
                console.log('No workshop found for user, waiting for workshop creation');
                setActiveWorkshop(null);
                setUserRole(null);
                setSubscription(null);
                setGlassTypes([]);
                setCustomButtons([]);
                setOrders([]);
                setPrintSettings(DEFAULT_PRINT_SETTINGS);
                setLoading(false);
                return;
            }

            // اختيار النشاط النشطة: المطلوبة صراحة، وإلا المخزنة محلياً لو لسه عضوية
            // صالحة، وإلا أول عضوية
            let storedId = null;
            try { storedId = localStorage.getItem(ACTIVE_WORKSHOP_KEY); } catch { /* تجاهل */ }
            const chosen =
                (preferredWorkshopId && list.find(w => w.workshop_id === preferredWorkshopId)) ||
                (storedId && list.find(w => w.workshop_id === storedId)) ||
                list[0];

            try { localStorage.setItem(ACTIVE_WORKSHOP_KEY, chosen.workshop_id); } catch { /* تجاهل */ }

            setActiveWorkshop({ id: chosen.workshop_id, name: chosen.name });
            setUserRole(chosen.role);

            await loadWorkshopScopedData(chosen.workshop_id, user);

        } catch (err) {
            console.error('Error loading workshop details:', err);
            loadedUserRef.current = null; // اسمح بإعادة المحاولة
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    // Track Auth state
    useEffect(() => {
        const { data: { subscription: authSubscription } } = supabase.auth.onAuthStateChange(
            (event, session) => {
                if (session?.user) {
                    setCurrentUser(session.user);
                    if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') {
                        // setTimeout عشان نتجنب الـ deadlock بتاع Supabase
                        setTimeout(() => loadWorkshopData(session.user), 0);
                    }
                } else {
                    loadedUserRef.current = null;
                    setCurrentUser(null);
                    setActiveWorkshop(null);
                    setUserRole(null);
                    setSubscription(null);
                    setGlassTypes([]);
                    setCustomButtons([]);
                    setOrders([]);
                    setPrintSettings(DEFAULT_PRINT_SETTINGS);
                    setLoading(false);
                }
            }
        );

        return () => {
            authSubscription?.unsubscribe();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Create a new workshop and populate default values
    const createWorkshop = async (name) => {
        try {
            setLoading(true);
            setError(null);
            const { data: wId, error: rpcError } = await supabase.rpc('create_workshop_with_owner', {
                workshop_name: name
            });

            if (rpcError) throw rpcError;

            if (!wId) {
                throw new Error('فشل في إنشاء النشاط');
            }

            // Create default print settings
            await supabase.from('print_settings').insert({
                workshop_id: wId,
                ...DEFAULT_PRINT_SETTINGS,
                workshop_name: name
            });

            // Create default glass types
            await supabase.from('glass_types').insert(
                DEFAULT_GLASS_TYPES.map(t => ({ ...t, workshop_id: wId }))
            );

            // Create default custom buttons
            await supabase.from('custom_buttons').insert(
                DEFAULT_CUSTOM_BUTTONS.map(b => ({ ...b, workshop_id: wId }))
            );

            // Reload everything for this user and switch to the new workshop
            if (currentUser) {
                await loadWorkshopData(currentUser, true, wId);
            }
            return { success: true };
        } catch (err) {
            console.error('Error creating workshop:', err);
            setError(err.message);
            return { success: false, error: err.message };
        } finally {
            setLoading(false);
        }
    };

    // Glass Type CRUD
    const addGlassType = async (type) => {
        if (!activeWorkshop) {
            return { success: false, error: 'لم يتم تحديد النشاط بعد' };
        }
        const { data, error } = await supabase
            .from('glass_types')
            .insert({ ...type, workshop_id: activeWorkshop.id })
            .select()
            .single();
        if (!error && data) {
            setGlassTypes(prev => [...prev, data]);
            return { success: true, data };
        }
        return { success: false, error: error?.message || 'فشل إضافة الصنف' };
    };

    const updateGlassType = async (id, updatedType) => {
        const { error } = await supabase
            .from('glass_types')
            .update(updatedType)
            .eq('id', id);
        if (!error) {
            setGlassTypes(prev => prev.map(t => (t.id === id ? { ...t, ...updatedType } : t)));
        }
    };

    const deleteGlassType = async (id) => {
        const { error } = await supabase
            .from('glass_types')
            .delete()
            .eq('id', id);
        if (!error) {
            setGlassTypes(prev => prev.filter(t => t.id !== id));
        }
    };

    // Custom Button CRUD
    const addCustomButton = async (button) => {
        if (!activeWorkshop) {
            return { success: false, error: 'لم يتم تحديد النشاط بعد' };
        }
        const { data, error } = await supabase
            .from('custom_buttons')
            .insert({ ...button, workshop_id: activeWorkshop.id })
            .select()
            .single();
        if (!error && data) {
            setCustomButtons(prev => [...prev, data]);
            return { success: true, data };
        }
        return { success: false, error: error?.message || 'فشل إضافة الزر' };
    };

    const updateCustomButton = async (id, updatedButton) => {
        const { error } = await supabase
            .from('custom_buttons')
            .update(updatedButton)
            .eq('id', id);
        if (!error) {
            setCustomButtons(prev => prev.map(b => (b.id === id ? { ...b, ...updatedButton } : b)));
        }
    };

    const deleteCustomButton = async (id) => {
        const { error } = await supabase
            .from('custom_buttons')
            .delete()
            .eq('id', id);
        if (!error) {
            setCustomButtons(prev => prev.filter(b => b.id !== id));
        }
    };

    // Orders CRUD
    const saveOrder = async (order) => {
        if (!activeWorkshop) return null;
        const serialNumber = order.serialNumber || order.serial_number || generateSerialNumber(orders);
        const meta = {
            status: order.status || 'pending',
            serialNumber,
            adjustments: order.adjustments || [],
            activeButtons: order.activeButtons || [],
            baseCost: Number(order.baseCost || 0),
            totalArea: Number(order.totalArea || 0),
        };

        const phone = order.customerPhone || order.phoneNumber || '';

        const insertPayload = {
            workshop_id: activeWorkshop.id,
            customer_name: order.customerName,
            customer_phone: phone,
            total_cost: Number(order.totalCost),
            deposit: Number(order.deposit || 0),
            remaining_balance: Number(order.remainingBalance || 0),
            items: order.items || [],
            payment_history: order.paymentHistory || [],
            status: JSON.stringify(meta),
            date: order.date || new Date().toISOString()
        };

        const { data, error } = await supabase
            .from('orders')
            .insert(insertPayload)
            .select()
            .single();

        if (error) {
            console.error('saveOrder error:', error);
            toastError('الفاتورة ماتحفظتش: ' + errorText(error));
            return null;
        }

        if (data) {
            const normalized = normalizeOrder({
                ...data,
                ...meta,
                customer_phone: phone,
            });
            setOrders(prev => [normalized, ...prev]);

            // خصم المخزون للأصناف المربوطة بالفاتورة (لو فيه)
            // الموظف مش مسموح له يعدل المخزون، فبنحاولش اصلا
            try {
                if (userRole !== 'owner' && userRole !== 'accountant') return normalized;
                const inv = await syncOrderInventory({
                    workshopId: activeWorkshop.id,
                    orderId: data.id,
                    items: insertPayload.items,
                    reason: `فاتورة ${serialNumber}`,
                    createdBy: currentUser?.id || null,
                });
                if (!inv.ok) normalized.inventoryWarning = inv.message;
                else if (inv.changed > 0) normalized.inventoryDeducted = inv.changed;
            } catch (e) {
                normalized.inventoryWarning = e?.message || 'خطأ غير متوقع في المخزون';
            }

            return normalized;
        }
    };

    // ── الحساب القديم: إنشاء/تعديل/مسح ──
    const buildOpeningMeta = (fields) => JSON.stringify({
        kind: 'opening',
        status: 'opening',
        serialNumber: null,
        ledgerRef: String(fields.ledgerRef || '').trim(),
        note: String(fields.note || '').trim(),
        photoPath: String(fields.photoPath || ''),
        adjustments: [],
        activeButtons: [],
        baseCost: 0,
        totalArea: 0,
    });

    const saveOpening = async ({ customerName, customerPhone, amount, ledgerRef, date, note, photoPath }) => {
        if (!activeWorkshop) return null;
        const value = Number(amount) || 0;
        const payload = {
            workshop_id: activeWorkshop.id,
            customer_name: customerName,
            customer_phone: customerPhone || '',
            total_cost: value,
            deposit: 0,
            remaining_balance: value,
            items: [],
            payment_history: [],
            status: buildOpeningMeta({ ledgerRef, note, photoPath }),
            date: date ? new Date(`${date}T10:00:00`).toISOString() : new Date().toISOString(),
        };
        const { data, error } = await supabase.from('orders').insert(payload).select().single();
        if (error) {
            console.error('saveOpening error:', error);
            toastError('الحساب القديم ماتحفظش: ' + errorText(error));
            return null;
        }
        // مهم: status لازم يفضل نص JSON عشان normalizeOrder يقرأ الملاحظة والمسار منه
        const normalized = normalizeOrder({ ...data, ...JSON.parse(payload.status), status: payload.status });
        setOpenings(prev => [normalized, ...prev]);
        return normalized;
    };

    const updateOpening = async (id, { amount, ledgerRef, date, note, photoPath }) => {
        let current = openings.find(o => o.id === id);
        if (!current) {
            // الحساب ممكن يكون لسه اتضاف في نفس اللحظة (رفع الصورة بعد الحفظ مباشرة)
            const { data } = await supabase.from('orders').select('*').eq('id', id).maybeSingle();
            if (!data) return null;
            current = normalizeOrder(data);
        }
        const value = Number(amount) || 0;
        const paid = Number(current.deposit || 0) + (Array.isArray(current.payment_history) ? current.payment_history : [])
            .reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const payload = {
            customer_name: current.customer_name || current.customerName,
            customer_phone: current.customer_phone || current.customerPhone || '',
            total_cost: value,
            remaining_balance: Math.max(0, value - paid),
            status: buildOpeningMeta({ ledgerRef, note, photoPath: photoPath !== undefined ? photoPath : (current.photoPath || '') }),
            date: date ? new Date(`${date}T10:00:00`).toISOString() : current.date,
        };
        const { data, error } = await supabase.from('orders').update(payload).eq('id', id).select().single();
        if (error) {
            console.error('updateOpening error:', error);
            toastError('التعديل ماحصلش: ' + errorText(error));
            return null;
        }
        const normalized = normalizeOrder({ ...data, ...JSON.parse(payload.status), status: payload.status });
        setOpenings(prev => prev.map(o => (o.id === id ? normalized : o)));
        return normalized;
    };

    const deleteOpening = async (id) => {
        const { error } = await supabase.from('orders').delete().eq('id', id);
        if (!error) setOpenings(prev => prev.filter(o => o.id !== id));
    };

    const deleteOrder = async (id) => {
        const order = orders.find(o => o.id === id);
        // رجّع كميات المخزون اللي الفاتورة خصمتها قبل المسح
        if (activeWorkshop?.id && order) {
            try {
                await syncOrderInventory({
                    workshopId: activeWorkshop.id,
                    orderId: id,
                    items: order.items || [],
                    reason: `مسح فاتورة ${order.serialNumber || ''}`.trim(),
                    reverse: true,
                    createdBy: currentUser?.id || null,
                });
            } catch (e) {
                console.error('inventory reverse error:', e);
            }
        }
        const { error } = await supabase
            .from('orders')
            .delete()
            .eq('id', id);
        if (!error) {
            setOrders(prev => prev.filter(o => o.id !== id));
        }
    };

    // تسجيل دفعة على فاتورة موجودة (من سجل العميل من غير تعديل الفاتورة)
    // بيكتب في نفس payment_history اللي سجل الدفعات وكشف الطباعة بيقرأوا منه،
    // وبيرجّع { ok } عشان الشاشة تعرف تعرض نجاح أو خطأ
    const updateOrderPayment = async (orderId, payment) => {
        const order = orders.find(o => o.id === orderId) || openings.find(o => o.id === orderId);
        if (!order) return { ok: false, errorText: 'الفاتورة مش موجودة' };

        const amount = Number(payment?.amount);
        if (!Number.isFinite(amount) || amount <= 0) return { ok: false, errorText: 'المبلغ غير صحيح' };

        const newPayment = {
            id: Date.now().toString(),
            amount,
            note: payment.note || '',
            date: payment.date || new Date().toISOString(),
        };

        const updatedHistory = [...(order.payment_history || []), newPayment];
        const originalDeposit = Number(order.deposit || 0);
        const additionalPaid = updatedHistory.reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const totalPaid = originalDeposit + additionalPaid;
        const newRemaining = Math.max(0, Number(order.total_cost || 0) - totalPaid);

        const { data, error } = await supabase
            .from('orders')
            .update({
                payment_history: updatedHistory,
                remaining_balance: newRemaining
            })
            .eq('id', orderId)
            .select()
            .single();

        if (error) return { ok: false, errorText: errorText(error) };

        const patched = normalizeOrder({ ...order, ...(data || {}), payment_history: updatedHistory, remaining_balance: newRemaining });
        setOrders(prev => prev.map(o => (o.id === orderId ? patched : o)));
        setOpenings(prev => prev.map(o => (o.id === orderId ? patched : o)));
        return { ok: true, payment: newPayment, remaining: newRemaining };
    };

    const markOrderPaid = async (orderId) => {
        const order = orders.find(o => o.id === orderId) || openings.find(o => o.id === orderId);
        if (!order) {
            console.error('markOrderPaid: الفاتورة مش موجودة', orderId);
            return;
        }

        const total = Number(order.total_cost || 0);
        const remaining = order.remaining_balance != null
            ? Number(order.remaining_balance)
            : total - Number(order.deposit || 0);

        if (remaining <= 0) return;

        const newPayment = {
            id: Date.now().toString(),
            amount: remaining,
            note: 'استلام المبلغ المتبقي بالكامل',
            date: new Date().toISOString(),
        };
        const updatedHistory = [...(order.payment_history || []), newPayment];

        const { data, error } = await supabase
            .from('orders')
            .update({ payment_history: updatedHistory, remaining_balance: 0 })
            .eq('id', orderId)
            .select()
            .single();

        if (error) {
            console.error('markOrderPaid error:', error);
            toastError('تسجيل الاستلام ماحصلش: ' + errorText(error));
            return;
        }

        const patched = normalizeOrder({ ...order, ...data, remaining_balance: 0 });
        setOrders(prev => prev.map(o => (o.id === orderId ? patched : o)));
        setOpenings(prev => prev.map(o => (o.id === orderId ? patched : o)));
    };

    const updateOrder = async (orderId, updatedFields) => {
        const order = orders.find(o => o.id === orderId) || openings.find(o => o.id === orderId);
        if (!order) return null;

        const dbFields = {};
        if (updatedFields.customerName !== undefined) dbFields.customer_name = updatedFields.customerName;
        if (updatedFields.customerPhone !== undefined || updatedFields.phoneNumber !== undefined) {
            dbFields.customer_phone = updatedFields.customerPhone || updatedFields.phoneNumber;
        }
        if (updatedFields.totalCost !== undefined) dbFields.total_cost = Number(updatedFields.totalCost);
        if (updatedFields.deposit !== undefined) dbFields.deposit = Number(updatedFields.deposit);
        if (updatedFields.items !== undefined) dbFields.items = updatedFields.items;
        if (updatedFields.paymentHistory !== undefined) dbFields.payment_history = updatedFields.paymentHistory;
        if (updatedFields.date !== undefined) dbFields.date = updatedFields.date;

        const serialNumber = updatedFields.serialNumber || updatedFields.serial_number || order.serialNumber || generateSerialNumber(orders);
        const adjustments = updatedFields.adjustments !== undefined ? updatedFields.adjustments : (order.adjustments || []);
        const activeButtons = updatedFields.activeButtons !== undefined ? updatedFields.activeButtons : (order.activeButtons || []);
        const baseCost = updatedFields.baseCost !== undefined ? Number(updatedFields.baseCost) : (order.baseCost || 0);
        const totalArea = updatedFields.totalArea !== undefined ? Number(updatedFields.totalArea) : (order.totalArea || 0);

        // بنقرا الـmeta القديمة الأول ونحدّث عليها، عشان أي مفتاح موجود (زي kind
        // أو ملاحظة الحساب القديم أو صورة الدفتر) ميتشالش مع التعديل
        let prevMeta = {};
        if (order.status && typeof order.status === 'string' && order.status.trim().startsWith('{')) {
            try { prevMeta = JSON.parse(order.status); } catch { prevMeta = {}; }
        }
        const meta = {
            ...prevMeta,
            status: updatedFields.status || order.status || 'pending',
            serialNumber,
            adjustments,
            activeButtons,
            baseCost,
            totalArea
        };
        dbFields.status = JSON.stringify(meta);

        const originalDeposit = Number(updatedFields.deposit !== undefined ? updatedFields.deposit : order.deposit || 0);
        const totalCostVal = Number(updatedFields.totalCost !== undefined ? updatedFields.totalCost : order.total_cost || 0);
        const history = updatedFields.paymentHistory !== undefined ? updatedFields.paymentHistory : (order.payment_history || []);
        const additionalPaid = history.reduce((sum, p) => sum + Number(p.amount), 0);
        const totalPaid = originalDeposit + additionalPaid;
        const newRemaining = Math.max(0, totalCostVal - totalPaid);
        dbFields.remaining_balance = newRemaining;

        const { error } = await supabase
            .from('orders')
            .update(dbFields)
            .eq('id', orderId);

        if (!error) {
            const merged = normalizeOrder({
                ...order,
                ...dbFields,
                ...meta,
                remaining_balance: newRemaining
            });
            setOrders(prev => prev.map(o => (o.id === orderId ? merged : o)));

            // لو البنود اتغيرت، ظبط فرق المخزون
            if (dbFields.items !== undefined && activeWorkshop?.id && (userRole === 'owner' || userRole === 'accountant')) {
                try {
                    const inv = await syncOrderInventory({
                        workshopId: activeWorkshop.id,
                        orderId,
                        items: dbFields.items,
                        reason: `تعديل فاتورة ${serialNumber}`,
                        createdBy: currentUser?.id || null,
                    });
                    if (!inv.ok) merged.inventoryWarning = inv.message;
                    else if (inv.changed > 0) merged.inventoryDeducted = inv.changed;
                } catch (e) {
                    merged.inventoryWarning = e?.message || 'خطأ غير متوقع في المخزون';
                }
            }

            return merged;
        } else {
            console.error('updateOrder error:', error);
            toastError('التعديل ماتحفظش: ' + errorText(error));
            return null;
        }
    };

    // Print Settings
    const updatePrintSettings = async (settings) => {
        if (!activeWorkshop) return;
        const dbFields = {};
        if (settings.workshopName !== undefined) dbFields.workshop_name = settings.workshopName;
        if (settings.ownerName !== undefined) dbFields.owner_name = settings.ownerName;
        if (settings.taxNumber !== undefined) dbFields.tax_number = settings.taxNumber;
        if (settings.address !== undefined) dbFields.address = settings.address;
        if (settings.phone !== undefined) dbFields.phone = settings.phone;
        if (settings.footerNote !== undefined) dbFields.footer_note = settings.footerNote;

        const { error } = await supabase
            .from('print_settings')
            .upsert({ workshop_id: activeWorkshop.id, ...dbFields });

        if (!error) {
            setPrintSettings(prev => ({ ...prev, ...dbFields }));
        }
    };

    // Auth Actions
    const registerUser = async (email, password) => {
        try {
            const { data, error } = await supabase.auth.signUp({
                email,
                password,
                options: {
                    emailRedirectTo: window.location.origin
                }
            });
            if (error) throw error;
            // لو تأكيد الإيميل مفعّل، مفيش session لحد ما المستخدم يفتح اللينك
            if (!data.session) {
                return { success: true, needsConfirmation: true };
            }
            return { success: true, user: data.user };
        } catch (err) {
            const message = err.message === 'Failed to fetch'
                ? 'فشل الاتصال بخادم Supabase. يرجى التأكد من صحة VITE_SUPABASE_URL في ملف .env.local والاتصال بالإنترنت.'
                : err.message;
            return { success: false, error: message };
        }
    };

    const loginUser = async (email, password) => {
        try {
            const { data, error } = await supabase.auth.signInWithPassword({
                email,
                password
            });
            if (error) throw error;
            return { success: true, user: data.user };
        } catch (err) {
            const message = err.message === 'Failed to fetch'
                ? 'فشل الاتصال بخادم Supabase. يرجى التأكد من صحة VITE_SUPABASE_URL في ملف .env.local والاتصال بالإنترنت.'
                : err.message;
            return { success: false, error: message };
        }
    };

    const resetPassword = async (email) => {
        try {
            const { error } = await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: window.location.origin
            });
            if (error) throw error;
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        }
    };

    const logoutUser = async () => {
        await supabase.auth.signOut();
    };

    // Subscriptions and payments
    const submitPayment = async (subscriptionId, amount, method, ref) => {
        try {
            const { error: pError } = await supabase.from('payments').insert({
                subscription_id: subscriptionId,
                amount,
                method,
                transaction_ref: ref,
                status: 'pending_review'
            });
            if (pError) throw pError;
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        }
    };

    // آخر طلب تحويل معلق لنشاط معيّن (بيظهر بعد إعادة التحميل كمان)
    const getPendingPayment = async (subscriptionId) => {
        if (!subscriptionId) return null;
        try {
            const { data, error } = await supabase
                .from('payments')
                .select('id, amount, method, transaction_ref, created_at, status')
                .eq('subscription_id', subscriptionId)
                .eq('status', 'pending_review')
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (error) return null;
            return data || null;
        } catch {
            return null;
        }
    };

    // مراجعة تحويلات كل الأنشطة — محتاجة الدالتين في ملف الـ SQL
    const adminListPendingPayments = async () => {
        try {
            const { data, error } = await supabase.rpc('admin_list_pending_payments');
            if (error) return { ok: false, error: error.message, rows: [] };
            return { ok: true, rows: data || [] };
        } catch (e) {
            return { ok: false, error: e.message, rows: [] };
        }
    };

    const adminReviewPayment = async (paymentId, action) => {
        try {
            const { data, error } = await supabase.rpc('admin_review_payment', {
                p_payment_id: paymentId,
                p_action: action,
            });
            if (error) return { success: false, error: error.message };
            return { success: true, result: data };
        } catch (e) {
            return { success: false, error: e.message };
        }
    };

    const getPendingPayments = async () => {
        if (!activeWorkshop || userRole !== 'owner') return [];
        const { data, error: pError } = await supabase
            .from('payments')
            .select('*, subscriptions(workshop_id, status, end_date, plan_id, workshops(name))')
            .eq('status', 'pending_review');
        if (pError) return [];
        return data || [];
    };

    // خطط الاشتراك: المدة بالأيام + ربط المبلغ بالخطة (نفس منطق الـ webhook)
    const PLAN_DAYS = { weekly: 7, monthly: 30, yearly: 365 };
    const AMOUNT_TO_PLAN = { 500: 'weekly', 1000: 'monthly', 9500: 'yearly' };

    const confirmPayment = async (paymentId, action = 'confirmed', planOverride = null) => {
        let offer = null;
        try {
            // Get payment details
            const { data: payment, error: pError } = await supabase
                .from('payments')
                .select('*, subscriptions(*)')
                .eq('id', paymentId)
                .single();

            if (pError) throw pError;

            if (action === 'confirmed') {
                // حدّد الخطة من المبلغ المدفوع فعلياً (مش افتراض 30 يوم)
                const planId = AMOUNT_TO_PLAN[Number(payment.amount)] || planOverride;
                const days = planId ? PLAN_DAYS[planId] : null;
                if (!days) {
                    return { success: false, error: 'plan_required', needsPlan: true };
                }

                // Update payment status
                const { error: updatePayError } = await supabase
                    .from('payments')
                    .update({ status: action })
                    .eq('id', paymentId);

                if (updatePayError) throw updatePayError;

                // كمّل من تاريخ نهاية الاشتراك الحالي لو لسه ساري (نفس سلوك الـ webhook)
                const sub = payment.subscriptions || {};
                const now = Date.now();
                const currentEnd = sub.status === 'active' && sub.end_date ? new Date(sub.end_date).getTime() : 0;
                const base = Math.max(now, currentEnd);

                const { error: updateSubError } = await supabase
                    .from('subscriptions')
                    .update({
                        status: 'active',
                        plan_id: planId,
                        start_date: new Date(now).toISOString(),
                        end_date: new Date(base + days * 24 * 60 * 60 * 1000).toISOString()
                    })
                    .eq('id', payment.subscription_id);

                if (updateSubError) throw updateSubError;

                // عرض أول اشتراك شهري: ٦ شهور مجاناً (مرة واحدة لكل نشاط، والقرار في الداتا بيز)
                if (planId === 'monthly') {
                    try {
                        const { data: offerData, error: offerError } = await supabase.rpc('admin_apply_monthly_offer', { p_payment_id: paymentId });
                        if (!offerError && offerData) offer = offerData;
                    } catch { /* الدالة لسه ما اتشغلتش في الداتابيز — التأكيد بيكمل عادي */ }
                }
            } else {
                // رفض الدفعة لا يغيّر الاشتراك
                const { error: updatePayError } = await supabase
                    .from('payments')
                    .update({ status: action })
                    .eq('id', paymentId);

                if (updatePayError) throw updatePayError;
            }

            // Reload info
            if (currentUser) {
                await loadWorkshopData(currentUser, true);
            }
            return { success: true, offer };
        } catch (err) {
            return { success: false, error: err.message };
        }
    };

    // حد الموظفين لكل خطة (اللي مش موجود = غير محدود)
    const PLAN_MEMBER_LIMIT = { weekly: 2 };

    // User management (Owner role only)
    const getWorkshopMembers = async () => {
        if (!activeWorkshop) return [];
        const { data, error } = await supabase
            .from('workshop_members')
            .select('*')
            .eq('workshop_id', activeWorkshop.id);
        if (error) return [];
        return data;
    };

    const inviteMember = async (invitedEmail, role) => {
        if (!activeWorkshop || userRole !== 'owner') return { success: false, error: 'غير مصرح لك' };
        try {
            // حد الموظفين: الخطة الأسبوعية 2، والباقي غير محدود.
            // بيتطبق على الدعوات الجديدة بس — أي عضو موجود بيفضل شغال زي ما هو.
            const planId = subscription?.plan_id || null;
            if (Object.prototype.hasOwnProperty.call(PLAN_MEMBER_LIMIT, planId)) {
                const limit = PLAN_MEMBER_LIMIT[planId];
                const [memRes, invRes] = await Promise.all([
                    supabase.from('workshop_members').select('id, role').eq('workshop_id', activeWorkshop.id),
                    supabase.from('workshop_invitations').select('id').eq('workshop_id', activeWorkshop.id).eq('status', 'pending'),
                ]);
                const employees = (memRes.data || []).filter((m) => m.role !== 'owner').length;
                const pending = (invRes.data || []).length;
                if (employees + pending >= limit) {
                    return {
                        success: false,
                        limitReached: true,
                        error: `خطتك الأسبوعية بتسمح بـ ${limit} موظفين، وعندك ${employees} بالفعل${pending ? ` و${pending} دعوة معلقة` : ''}. عشان تضيف موظف كمان ارقّ للخطة الشهرية (موظفين غير محدودين). الفواتير والشغل الحالي مش بيتأثر.`,
                    };
                }
            }
            // الدعوة بتتسجل في جدول workshop_invitations، والمدعو بينضم فعلياً
            // أول ما يسجل دخوله عن طريق الدالة accept_my_invitations()
            const { error } = await supabase
                .from('workshop_invitations')
                .insert({
                    workshop_id: activeWorkshop.id,
                    email: invitedEmail.toLowerCase().trim(),
                    role: role,
                    invited_by: currentUser?.id || null,
                });
            if (error) throw error;
            return { success: true };
        } catch (err) {
            if (String(err.message || '').includes('workshop_invitations_pending') || err.code === '23505') {
                return { success: false, error: 'فيه دعوة معلقة بالفعل لهذا البريد في نشاطك.' };
            }
            return { success: false, error: err.message };
        }
    };

    // قائمة الدعوات المعلقة (للمالك)
    const getInvitations = async () => {
        if (!activeWorkshop) return { invitations: [], error: null };
        const { data, error } = await supabase
            .from('workshop_invitations')
            .select('*')
            .eq('workshop_id', activeWorkshop.id)
            .eq('status', 'pending')
            .order('created_at', { ascending: false });
        return { invitations: data || [], error };
    };

    // إلغاء دعوة معلقة
    const revokeInvitation = async (invitationId) => {
        try {
            const { error } = await supabase
                .from('workshop_invitations')
                .update({ status: 'revoked' })
                .eq('id', invitationId);
            if (error) throw error;
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        }
    };

    // تغيير دور عضو موجود
    const updateMemberRole = async (memberId, role) => {
        try {
            const { error } = await supabase
                .from('workshop_members')
                .update({ role })
                .eq('id', memberId);
            if (error) throw error;
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        }
    };

    // كل الأنشطة اللي المستخدم عضو فيها مع اشتراك كل نشاط (الاشتراك على مستوى النشاط مش الفرد)
    const getMyWorkshopsWithSubscriptions = async () => {
        if (!currentUser) return { list: [], error: null };
        const { data: memberships, error: memErr } = await supabase
            .from('workshop_members')
            .select('workshop_id, role, workshops(name)')
            .eq('user_id', currentUser.id);
        if (memErr) return { list: [], error: memErr };
        const wIds = (memberships || []).map((m) => m.workshop_id);
        let subs = [];
        if (wIds.length > 0) {
            const { data: subRows, error: subErr } = await supabase
                .from('subscriptions')
                .select('*')
                .in('workshop_id', wIds)
                .order('created_at', { ascending: false });
            if (subErr) return { list: [], error: subErr };
            subs = subRows || [];
        }
        const list = (memberships || []).map((m) => ({
            workshop_id: m.workshop_id,
            name: m.workshops?.name || 'النشاط',
            role: m.role,
            subscription: subs.find((s) => s.workshop_id === m.workshop_id) || null,
        }));
        return { list, error: null };
    };

    // إزالة عضو من النشاط
    const removeMember = async (memberId) => {
        try {
            const { error } = await supabase
                .from('workshop_members')
                .delete()
                .eq('id', memberId);
            if (error) throw error;
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        }
    };

    // التبديل بين ورش المستخدم: بيتحقق إن النشاط من عضوياته، بيصفّي كل البيانات
    // الحالية، وبعدين بيحمّل بيانات النشاط الجديدة فقط (مفيش تسريب بين الأنشطة)
    const switchWorkshop = async (workshopId) => {
        const target = userWorkshops.find(w => w.workshop_id === workshopId);
        if (!target) {
            return { success: false, error: 'لست عضواً في هذا النشاط' };
        }
        if (activeWorkshop?.id === workshopId) {
            return { success: true };
        }

        try { localStorage.setItem(ACTIVE_WORKSHOP_KEY, workshopId); } catch { /* تجاهل */ }

        // صفّي كل بيانات النشاط الحالية قبل التحميل عشان ما يظهرش ولا صف قديم
        setLoading(true);
        setError(null);
        setActiveWorkshop({ id: target.workshop_id, name: target.name });
        setUserRole(target.role);
        setSubscription(null);
        setGlassTypes([]);
        setCustomButtons([]);
        setOrders([]);
        setPrintSettings(DEFAULT_PRINT_SETTINGS);

        try {
            await loadWorkshopScopedData(workshopId, currentUser);
            return { success: true };
        } catch (err) {
            console.error('Error switching workshop:', err);
            setError(err.message);
            return { success: false, error: err.message };
        } finally {
            setLoading(false);
        }
    };

    return {
        loading,
        error,
        currentUser,
        activeWorkshop,
        userWorkshops,
        switchWorkshop,
        userRole,
        subscription,
        glassTypes,
        addGlassType,
        updateGlassType,
        deleteGlassType,
        customButtons,
        addCustomButton,
        updateCustomButton,
        deleteCustomButton,
        orders,
        openings,
        saveOpening,
        updateOpening,
        deleteOpening,
        saveOrder,
        deleteOrder,
        updateOrderPayment,
        markOrderPaid,
        updateOrder,
        printSettings,
        updatePrintSettings,
        registerUser,
        loginUser,
        resetPassword,
        logoutUser,
        createWorkshop,
        submitPayment,
        getPendingPayment,
        adminListPendingPayments,
        adminReviewPayment,
        getPendingPayments,
        confirmPayment,
        getWorkshopMembers,
        inviteMember,
        getInvitations,
        revokeInvitation,
        updateMemberRole,
        removeMember,
        getMyWorkshopsWithSubscriptions,
        invitesAccepted,
        clearInvitesAccepted: () => setInvitesAccepted(0)
    };
}