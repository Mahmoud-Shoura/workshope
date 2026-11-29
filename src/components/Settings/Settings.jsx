import React, { useState, useEffect } from 'react';
import { Save, Printer, Sliders, FileText, Users, CreditCard, Check, X, Plus } from 'lucide-react';
import { useGlassStore } from '../../hooks/useGlassStore';
import './Settings.css';

// خطط الاشتراك: المدة بالأيام + ربط المبلغ بالخطة (نفس منطق الـ webhook)
const PLAN_META = {
    weekly: { name: 'أسبوعية', days: 7 },
    monthly: { name: 'شهرية', days: 30 },
    yearly: { name: 'سنوية', days: 365 },
};
const AMOUNT_TO_PLAN = { 500: 'weekly', 1000: 'monthly', 9500: 'yearly' };

function computeSubscriptionEndDate(payment, planId) {
    if (!payment || !planId) return null;
    const days = PLAN_META[planId].days;
    const sub = payment.subscriptions || {};
    const now = Date.now();
    const currentEnd = sub.status === 'active' && sub.end_date ? new Date(sub.end_date).getTime() : 0;
    const base = Math.max(now, currentEnd);
    return new Date(base + days * 24 * 60 * 60 * 1000);
}

export function Settings() {
    const { 
        printSettings, 
        updatePrintSettings, 
        userRole, 
        getWorkshopMembers, 
        inviteMember, 
        getPendingPayments, 
        confirmPayment,
        activeWorkshop,
        createWorkshop,
        getInvitations,
        revokeInvitation,
        updateMemberRole,
        removeMember,
        getMyWorkshopsWithSubscriptions,
        currentUser
    } = useGlassStore();

    // بيانات اشتراكات الورش (الاشتراك على مستوى الورشة)
    const PLAN_AR = { weekly: 'أسبوعية', monthly: 'شهرية', yearly: 'سنوية', lifetime: 'مدى الحياة' };
    const fmtDateAr = (d) => new Intl.DateTimeFormat('ar-EG-u-ca-gregory', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(d));
    const daysLeft = (end) => Math.ceil((new Date(end).getTime() - Date.now()) / 86400000);

    // هل الخطأ بسبب إن جدول الدعوات لسه مش موجود؟
    const isMissingInvitationsTable = (error) => {
        if (!error) return false;
        const msg = String(error.message || error.details || error.hint || '');
        return (
            error.code === '42P01' ||
            error.code === 'PGRST205' ||
            msg.includes('workshop_invitations') ||
            msg.includes('does not exist') ||
            msg.includes('schema cache')
        );
    };

    const [workshopName, setWorkshopName] = useState(printSettings?.workshop_name || 'ورشة العمل الحديثة');
    const [ownerName, setOwnerName] = useState(printSettings?.owner_name || '');
    const [taxNumber, setTaxNumber] = useState(printSettings?.tax_number || '');
    const [address, setAddress] = useState(printSettings?.address || '');
    const [phone, setPhone] = useState(printSettings?.phone || '');
    const [footerNote, setFooterNote] = useState(printSettings?.footer_note || 'نشكركم لتعاملكم معنا - ورشة العمل الحديثة للخدمات الفنية');
    
    useEffect(() => {
        if (printSettings) {
            setWorkshopName(printSettings.workshop_name || 'ورشة العمل الحديثة');
            setOwnerName(printSettings.owner_name || '');
            setTaxNumber(printSettings.tax_number || '');
            setAddress(printSettings.address || '');
            setPhone(printSettings.phone || '');
            setFooterNote(printSettings.footer_note || 'نشكركم لتعاملكم معنا - ورشة العمل الحديثة للخدمات الفنية');
        }
    }, [printSettings]);
    
    const [savedSuccessfully, setSavedSuccessfully] = useState(false);
    const [showCreateWorkshop, setShowCreateWorkshop] = useState(!activeWorkshop);
    const [newWorkshopName, setNewWorkshopName] = useState('');
    const [workshopLoading, setWorkshopLoading] = useState(false);
    const [workshopError, setWorkshopError] = useState('');

    // Owner management states
    const [members, setMembers] = useState([]);
    const [invitations, setInvitations] = useState([]);
    const [invitationsTableMissing, setInvitationsTableMissing] = useState(false);
    const [pendingPayments, setPendingPayments] = useState([]);
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteRole, setInviteRole] = useState('employee');
    const [inviteError, setInviteError] = useState('');
    const [inviteSuccess, setInviteSuccess] = useState(false);
    const [teamActionError, setTeamActionError] = useState('');
    const [workshopSubs, setWorkshopSubs] = useState([]);

    useEffect(() => {
        // تحميل اشتراكات الورش لكل الأدوار (مش للمالك بس)
        const t = setTimeout(() => {
            getMyWorkshopsWithSubscriptions().then((res) => {
                if (!res.error) setWorkshopSubs(res.list);
            });
        }, 0);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const isOwner = userRole === 'owner';

    // Confirm-payment dialog state (plan derived from amount actually paid)
    const [confirmDialogPayment, setConfirmDialogPayment] = useState(null);
    const [chosenPlan, setChosenPlan] = useState('');
    const [confirmError, setConfirmError] = useState('');
    const [dialogEndDate, setDialogEndDate] = useState(null);

    const getDialogPlan = () => {
        if (!confirmDialogPayment) return null;
        return AMOUNT_TO_PLAN[Number(confirmDialogPayment.amount)] || chosenPlan || null;
    };

    const openConfirmDialog = (payment) => {
        const planId = AMOUNT_TO_PLAN[Number(payment.amount)] || null;
        setConfirmDialogPayment(payment);
        setChosenPlan('');
        setConfirmError('');
        setDialogEndDate(computeSubscriptionEndDate(payment, planId));
    };

    const handlePlanPick = (planId) => {
        setChosenPlan(planId);
        setDialogEndDate(computeSubscriptionEndDate(confirmDialogPayment, planId || null));
    };

    useEffect(() => {
        if (isOwner) {
            loadOwnerPanel();
        }
    }, [isOwner]);

    const loadOwnerPanel = async () => {
        const [memList, payList, invResult] = await Promise.all([
            getWorkshopMembers(),
            getPendingPayments(),
            getInvitations()
        ]);
        setMembers(memList);
        setPendingPayments(payList);
        if (invResult.error && isMissingInvitationsTable(invResult.error)) {
            setInvitationsTableMissing(true);
            setInvitations([]);
        } else {
            setInvitationsTableMissing(false);
            setInvitations(invResult.invitations);
        }
    };

    const handleRevokeInvitation = async (invitationId) => {
        setTeamActionError('');
        const res = await revokeInvitation(invitationId);
        if (res.success) {
            loadOwnerPanel();
        } else {
            setTeamActionError(res.error || 'فشل إلغاء الدعوة');
        }
    };

    const handleUpdateMemberRole = async (memberId, role) => {
        setTeamActionError('');
        const res = await updateMemberRole(memberId, role);
        if (res.success) {
            loadOwnerPanel();
        } else {
            setTeamActionError(res.error || 'فشل تغيير الدور');
        }
    };

    const handleRemoveMember = async (member) => {
        setTeamActionError('');
        if (!window.confirm(`متأكد إنك عايز تزيل ${member.invited_email || 'العضو ده'} من الورشة؟`)) return;
        const res = await removeMember(member.id);
        if (res.success) {
            loadOwnerPanel();
        } else {
            setTeamActionError(res.error || 'فشلت إزالة العضو');
        }
    };

    const handleInvite = async (e) => {
        e.preventDefault();
        setInviteError('');
        setInviteSuccess(false);

        if (!inviteEmail.trim()) return;

        const res = await inviteMember(inviteEmail.trim(), inviteRole);
        if (res.success) {
            setInviteSuccess(true);
            setInviteEmail('');
            loadOwnerPanel();
        } else {
            setInviteError(res.error || 'فشلت دعوة المستخدم');
        }
    };

    const handleConfirmPayment = async (paymentId, decision, planId = null) => {
        const res = await confirmPayment(paymentId, decision, planId);
        if (res.success) {
            setConfirmDialogPayment(null);
            setChosenPlan('');
            setConfirmError('');
            setDialogEndDate(null);
            loadOwnerPanel();
        } else if (res.needsPlan) {
            setConfirmError('المبلغ لا يطابق أي خطة. اختر الخطة يدوياً قبل التأكيد.');
        } else {
            setConfirmError(res.error || 'حدث خطأ أثناء تأكيد الدفع');
        }
    };

    const handleCreateWorkshop = async (e) => {
        e.preventDefault();
        setWorkshopError('');
        
        if (!newWorkshopName.trim()) {
            setWorkshopError('برجاء إدخال اسم الورشة');
            return;
        }

        setWorkshopLoading(true);
        const result = await createWorkshop(newWorkshopName.trim());
        setWorkshopLoading(false);

        if (result.success) {
            setNewWorkshopName('');
            setShowCreateWorkshop(false);
            setWorkshopName(newWorkshopName.trim());
        } else {
            setWorkshopError(result.error || 'فشل في إنشاء الورشة');
        }
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        updatePrintSettings({
            workshopName,
            ownerName,
            taxNumber,
            address,
            phone,
            footerNote
        });
        setSavedSuccessfully(true);
        setTimeout(() => setSavedSuccessfully(false), 3000);
    };

    return (
        <div className="settings-container">
            {/* Create Workshop Modal */}
            {showCreateWorkshop && (isOwner || !activeWorkshop) && (
                <div className="modal-overlay" onClick={() => !workshopLoading && setShowCreateWorkshop(false)}>
                    <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>إنشاء ورشة عمل جديدة</h2>
                        </div>
                        <form onSubmit={handleCreateWorkshop} className="modal-form">
                            <div className="form-field">
                                <label>اسم الورشة</label>
                                <input
                                    type="text"
                                    value={newWorkshopName}
                                    onChange={(e) => setNewWorkshopName(e.target.value)}
                                    placeholder="مثال: ورشة الأمل الحديثة"
                                    autoFocus
                                    disabled={workshopLoading}
                                    required
                                />
                            </div>
                            {workshopError && (
                                <p className="error-message" style={{ color: '#d32f2f', marginBottom: '12px' }}>
                                    ⚠️ {workshopError}
                                </p>
                            )}
                            <div className="modal-actions">
                                <button 
                                    type="button" 
                                    className="btn-cancel"
                                    onClick={() => setShowCreateWorkshop(false)}
                                    disabled={workshopLoading}
                                >
                                    إلغاء
                                </button>
                                <button 
                                    type="submit" 
                                    className="btn-save-settings"
                                    disabled={workshopLoading}
                                >
                                    {workshopLoading ? 'جاري الإنشاء...' : 'إنشاء الورشة'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <div className="settings-header">
                <h2>إعدادات النظام والفاتورة المطبوعة</h2>
                <p className="settings-subtitle">يمكنك هنا تخصيص بيانات الفاتورة المطبوعة والبيانات الضريبية للنشاط التجاري</p>
                {(isOwner || !activeWorkshop) && (
                    <button 
                        className="btn-create-workshop"
                        onClick={() => setShowCreateWorkshop(true)}
                        style={{
                            marginTop: '12px',
                            padding: '10px 16px',
                            background: '#4caf50',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px'
                        }}
                    >
                        <Plus size={18} />
                        إنشاء ورشة جديدة
                    </button>
                )}
            </div>

            <div className="settings-layout">
                {/* Form Section */}
                <form onSubmit={handleSubmit} className="settings-form">
                    <div className="settings-card">
                        <div className="card-header">
                            <Sliders className="card-icon" size={20} />
                            <h3>البيانات الأساسية للفاتورة</h3>
                        </div>
                        
                        <div className="form-grid">
                            <div className="form-field full-width">
                                <label>اسم الورشة / المصنع (يظهر في ترويسة الفاتورة)</label>
                                <input
                                    type="text"
                                    value={workshopName}
                                    onChange={(e) => setWorkshopName(e.target.value)}
                                    placeholder="مثال: مصنع السلام الحديث"
                                    required
                                    disabled={userRole === 'employee'}
                                />
                            </div>

                            <div className="form-field">
                                <label>الرقم الضريبي (يظهر في الفاتورة والرسالة)</label>
                                <input
                                    type="text"
                                    value={taxNumber}
                                    onChange={(e) => setTaxNumber(e.target.value)}
                                    placeholder="مثال: 123-456-789"
                                    disabled={userRole === 'employee'}
                                />
                            </div>

                            <div className="form-field">
                                <label>رقم الهاتف للورشة / المصنع</label>
                                <input
                                    type="text"
                                    value={phone}
                                    onChange={(e) => setPhone(e.target.value)}
                                    placeholder="مثال: 010xxxxxxxx"
                                    disabled={userRole === 'employee'}
                                />
                            </div>

                            <div className="form-field">
                                <label>العنوان</label>
                                <input
                                    type="text"
                                    value={address}
                                    onChange={(e) => setAddress(e.target.value)}
                                    placeholder="مثال: القاهرة، مدينة نصر، شارع الطيران"
                                    disabled={userRole === 'employee'}
                                />
                            </div>

                            <div className="form-field">
                                <label>اسم صاحب العمل / المدير المسؤول</label>
                                <input
                                    type="text"
                                    value={ownerName}
                                    onChange={(e) => setOwnerName(e.target.value)}
                                    placeholder="مثال: أ/ محمد أحمد"
                                    disabled={userRole === 'employee'}
                                />
                            </div>

                            <div className="form-field full-width">
                                <label>ملاحظة التذييل (تظهر في الجزء السفلي للفاتورة)</label>
                                <textarea
                                    value={footerNote}
                                    onChange={(e) => setFooterNote(e.target.value)}
                                    placeholder="شكر وتقدير للعملاء أو شروط الاسترجاع والاستلام..."
                                    rows="3"
                                    disabled={userRole === 'employee'}
                                />
                            </div>
                        </div>
                    </div>

                    <div className="settings-actions">
                        <button type="submit" className="btn-save-settings" disabled={userRole === 'employee'}>
                            <Save size={18} />
                            حفظ الإعدادات
                        </button>
                        {savedSuccessfully && (
                            <span className="save-success-msg">تم حفظ الإعدادات وتحديث الفواتير المطبوعة بنجاح!</span>
                        )}
                    </div>
                </form>

                {/* Print Preview Card */}
                <div className="settings-preview-card">
                    <div className="card-header">
                        <FileText className="card-icon" size={20} />
                        <h3>معاينة حية للترويسة والتذييل</h3>
                    </div>
                    
                    <div className="live-preview-box">
                        <div className="preview-receipt">
                            <div className="preview-receipt-header">
                                <h4>{workshopName || 'اسم الورشة'}</h4>
                                {taxNumber && <p className="tax-badge">الرقم الضريبي: {taxNumber}</p>}
                                <p className="sub-detail">كشف تفصيلي بالقياسات وحسابات العميل</p>
                                <div className="header-divider"></div>
                                <div className="preview-info-row">
                                    <span>العميل: أحمد محمد</span>
                                    <span>التاريخ: {new Date().toLocaleDateString('ar-EG')}</span>
                                </div>
                                {phone && <p className="preview-sub-text">الهاتف: {phone}</p>}
                                {address && <p className="preview-sub-text">العنوان: {address}</p>}
                            </div>
                            
                            <div className="preview-receipt-body">
                                <table className="preview-table">
                                    <thead>
                                        <tr>
                                            <th>الصنف</th>
                                            <th>المقاس</th>
                                            <th>المجموع</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr>
                                            <td>صنف قياسي أ</td>
                                            <td>100 × 80 سم</td>
                                            <td>320 ج.م</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            
                            <div className="preview-receipt-footer">
                                <div className="footer-divider"></div>
                                <p className="preview-footer-note">{footerNote || 'ملاحظة أسفل الفاتورة المطبوعة...'}</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* بيانات اشتراكات الورش - لكل الأدوار */}
            <div className="settings-card subs-card">
                <div className="card-header">
                    <CreditCard className="card-icon" size={20} />
                    <h3>بيانات الاشتراك</h3>
                </div>
                {workshopSubs.length === 0 ? (
                    <p className="subs-none">جاري تحميل بيانات الاشتراك...</p>
                ) : (
                    <div className="subs-list">
                        {workshopSubs.map((w) => {
                            const sub = w.subscription;
                            const days = sub?.end_date ? daysLeft(sub.end_date) : null;
                            const expired = sub?.status === 'expired' || (days !== null && days < 0);
                            const nearExpiry = !expired && days !== null && days <= 3;
                            return (
                                <div key={w.workshop_id} className={`subs-row ${expired ? 'expired' : nearExpiry ? 'near' : ''}`}>
                                    <div className="subs-row-head">
                                        <strong className="subs-row-name">{w.name}</strong>
                                        <span className="subs-badges">
                                            {sub ? (
                                                <span className={`sub-status ${expired ? 'expired' : sub.status}`}>
                                                    {expired ? 'منتهي' : sub.status === 'trial' ? 'فترة تجريبية' : sub.status === 'active' ? 'نشط' : sub.status}
                                                </span>
                                            ) : null}
                                            {nearExpiry && (
                                                <span className="subs-warn-badge">
                                                    {days === 0 ? 'ينتهي اليوم!' : `باقي ${days} ${days === 1 ? 'يوم' : 'أيام'} فقط`}
                                                </span>
                                            )}
                                        </span>
                                    </div>
                                    {sub ? (
                                        <div className="subs-row-dates">
                                            <span><label>الخطة:</label> {sub.plan_id ? (PLAN_AR[sub.plan_id] || sub.plan_id) : 'تجريبية'}</span>
                                            <span><label>تاريخ البداية:</label> {fmtDateAr(sub.start_date)}</span>
                                            <span><label>تاريخ الانتهاء:</label> {fmtDateAr(sub.end_date)}</span>
                                            <span className="subs-days">
                                                <label>المتبقي:</label>{' '}
                                                {days > 0 ? `${days} ${days === 1 ? 'يوم' : days === 2 ? 'يومان' : days <= 10 ? 'أيام' : 'يوم'}` : days === 0 ? 'ينتهي اليوم' : `منتهي منذ ${-days} ${-days === 1 ? 'يوم' : 'أيام'}`}
                                            </span>
                                        </div>
                                    ) : (
                                        <p className="subs-none">لا يوجد اشتراك</p>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Owner/Subscription Portal (Only visible to Workshop Owner) */}
            {isOwner && (
                <div className="owner-portal-layout">
                    {/* Member Management */}
                    <div className="owner-card">
                        <div className="card-header">
                            <Users className="card-icon" size={20} />
                            <h3>إدارة أعضاء الورشة</h3>
                        </div>

                        <form onSubmit={handleInvite} className="invite-form">
                            <div className="invite-inputs">
                                <input
                                    type="email"
                                    value={inviteEmail}
                                    onChange={(e) => setInviteEmail(e.target.value)}
                                    placeholder="البريد الإلكتروني للعضو الجديد"
                                    required
                                />
                                <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
                                    <option value="accountant">محاسب (كامل الصلاحيات المالية)</option>
                                    <option value="employee">عامل (تسجيل مقاسات وطلبات فقط)</option>
                                </select>
                                <button type="submit" className="btn-invite">إرسال دعوة</button>
                            </div>
                            {inviteError && <p className="error-text">⚠️ {inviteError}</p>}
                            {inviteSuccess && <p className="success-text">✔️ تم تسجيل الدعوة! هتتفعل أول ما صاحبها يسجل دخوله.</p>}
                        </form>

                        {invitationsTableMissing ? (
                            <div className="invitations-missing-box">
                                <h4>جدول الدعوات لسه مش متظبط في قاعدة البيانات</h4>
                                <p>
                                    عشان الدعوات تشتغل، شغّل ملف
                                    <span className="invitations-missing-file" dir="ltr">20261128193000_workshop_invitations.sql</span>
                                    مرة واحدة في Supabase:
                                </p>
                                <ol>
                                    <li>افتح لوحة تحكم Supabase وادخل على <strong>SQL Editor</strong>.</li>
                                    <li>انسخ كل اللي في الملف من فولدر <span dir="ltr">supabase/migrations</span> والصقه واضغط <strong>Run</strong>.</li>
                                    <li>ارجع للصفحة دي وحدّثها.</li>
                                </ol>
                                <p className="invitations-missing-note">الملف بيضيف جدول ودالتين جداد بس ومبيقربش من أي بيانات موجودة.</p>
                            </div>
                        ) : (
                            <div className="members-list invitations-list">
                                <h4>الدعوات المعلقة:</h4>
                                {invitations.length === 0 ? (
                                    <p className="no-invitations-text">لا توجد دعوات معلقة حالياً.</p>
                                ) : (
                                    <div className="team-list">
                                        {invitations.map(inv => (
                                            <div key={inv.id} className="team-row">
                                                <span className="team-row-email" dir="ltr">{inv.email}</span>
                                                <span className="team-row-meta">
                                                    {inv.role === 'owner' ? 'المالك' : inv.role === 'accountant' ? 'محاسب' : 'عامل'}
                                                    {' • '}
                                                    {new Date(inv.created_at).toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' })}
                                                </span>
                                                <button
                                                    type="button"
                                                    className="btn-revoke"
                                                    onClick={() => handleRevokeInvitation(inv.id)}
                                                >
                                                    إلغاء الدعوة
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {teamActionError && <p className="error-text">⚠️ {teamActionError}</p>}

                        <div className="members-list">
                            <h4>الأعضاء الحاليون:</h4>
                            <div className="team-list">
                                {members.map(m => {
                                    const isSelf = currentUser?.id && m.user_id === currentUser.id;
                                    const locked = isSelf || m.role === 'owner';
                                    return (
                                    <div key={m.id} className="team-row">
                                        <span className="team-row-email" dir="ltr">
                                            {m.invited_email || m.user_id}
                                        </span>
                                        {locked ? (
                                            <span className="team-row-meta">
                                                {m.role === 'owner' ? 'المالك' : m.role === 'accountant' ? 'محاسب' : 'عامل'}
                                            </span>
                                        ) : (
                                            <select
                                                className="member-role-select"
                                                value={m.role}
                                                onChange={(e) => handleUpdateMemberRole(m.id, e.target.value)}
                                            >
                                                <option value="accountant">محاسب</option>
                                                <option value="employee">عامل</option>
                                            </select>
                                        )}
                                        {m.user_id ? <span className="status-badge active">نشط</span> : <span className="status-badge pending">معلق</span>}
                                        {!locked && (
                                            <button
                                                type="button"
                                                className="btn-remove-member"
                                                onClick={() => handleRemoveMember(m)}
                                            >
                                                إزالة
                                            </button>
                                        )}
                                        {isSelf && <span className="self-hint">أنت</span>}
                                    </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    {/* Subscription & Platform Payments (Admin Simulation) */}
                    <div className="owner-card">
                        <div className="card-header">
                            <CreditCard className="card-icon" size={20} />
                            <h3>الاشتراك والتحويلات المعلقة</h3>
                        </div>

                        <div className="pending-payments-list">
                            <h4>طلبات التحويل المعلقة للمراجعة (بوابة الإدارة):</h4>
                            {pendingPayments.length === 0 ? (
                                <p className="no-payments">لا يوجد طلبات دفع معلقة حالياً للمراجعة.</p>
                            ) : (
                                <table>
                                    <thead>
                                        <tr>
                                            <th>الورشة</th>
                                            <th>المبلغ</th>
                                            <th>الطريقة</th>
                                            <th>المرجع</th>
                                            <th>الإجراء</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {pendingPayments.map(p => (
                                            <tr key={p.id}>
                                                <td>{p.subscriptions?.workshops?.name}</td>
                                                <td>{p.amount} EGP</td>
                                                <td>{p.method === 'instapay' ? 'InstaPay' : 'Vodafone Cash'}</td>
                                                <td>{p.transaction_ref}</td>
                                                <td className="actions-cell">
                                                    <button onClick={() => openConfirmDialog(p)} className="btn-approve" title="تأكيد الدفع">
                                                        <Check size={16} />
                                                    </button>
                                                    <button onClick={() => handleConfirmPayment(p.id, 'rejected')} className="btn-reject" title="رفض">
                                                        <X size={16} />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Confirm Payment Dialog */}
            {confirmDialogPayment && (
                <div className="confirm-pay-overlay" onClick={() => setConfirmDialogPayment(null)}>
                    <div className="confirm-pay-dialog" onClick={(e) => e.stopPropagation()}>
                        <h3>تأكيد استلام التحويل</h3>
                        <div className="confirm-pay-details">
                            <p>الورشة: <strong>{confirmDialogPayment.subscriptions?.workshops?.name || '-'}</strong></p>
                            <p>المبلغ المدفوع: <strong>{confirmDialogPayment.amount} ج.م</strong></p>
                            <p>الطريقة: <strong>{confirmDialogPayment.method === 'instapay' ? 'InstaPay' : confirmDialogPayment.method === 'vodafone_cash' ? 'Vodafone Cash' : confirmDialogPayment.method}</strong></p>
                            <p>المرجع: <strong dir="ltr">{confirmDialogPayment.transaction_ref}</strong></p>
                        </div>

                        {AMOUNT_TO_PLAN[Number(confirmDialogPayment.amount)] ? (
                            <p className="confirm-pay-plan">
                                الخطة المطابقة للمبلغ: <strong>{PLAN_META[AMOUNT_TO_PLAN[Number(confirmDialogPayment.amount)]].name} ({PLAN_META[AMOUNT_TO_PLAN[Number(confirmDialogPayment.amount)]].days} يوم)</strong>
                            </p>
                        ) : (
                            <div className="confirm-pay-plan-picker">
                                <p className="confirm-pay-warning">⚠️ المبلغ لا يطابق سعر أي خطة. اختر الخطة يدوياً:</p>
                                <select value={chosenPlan} onChange={(e) => handlePlanPick(e.target.value)}>
                                    <option value="">اختر الخطة...</option>
                                    <option value="weekly">أسبوعية (7 أيام)</option>
                                    <option value="monthly">شهرية (30 يوم)</option>
                                    <option value="yearly">سنوية (365 يوم)</option>
                                </select>
                            </div>
                        )}

                        {dialogEndDate && (
                            <p className="confirm-pay-enddate">
                                الاشتراك سيكون سارياً حتى: <strong>{dialogEndDate.toLocaleDateString('ar-EG')}</strong>
                            </p>
                        )}

                        {confirmError && <p className="error-text">⚠️ {confirmError}</p>}

                        <div className="confirm-pay-actions">
                            <button
                                className="btn-approve-confirm"
                                disabled={!getDialogPlan()}
                                onClick={() => handleConfirmPayment(confirmDialogPayment.id, 'confirmed', getDialogPlan())}
                            >
                                تأكيد وتفعيل الاشتراك
                            </button>
                            <button className="btn-cancel-dialog" onClick={() => setConfirmDialogPayment(null)}>
                                إلغاء
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
