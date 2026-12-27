import React, { useEffect, useState } from 'react';
import { X, Save, Trash2, BookOpen, Camera, Loader2 } from 'lucide-react';
import { useGlassStore } from '../../hooks/useGlassStore';
import { resizeImage, uploadOpeningPhoto, deleteOpeningPhoto, openingPhotoUrl } from '../../lib/openingPhoto';
import { toastSuccess, toastError } from '../Toast/toast';
import './OpeningModal.css';

const today = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const isoToInput = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// نافذة الحساب القديم: مبلغ افتتاحي على العميل، مش فاتورة
export function OpeningModal({ customerName, customerPhone, opening = null, onClose }) {
    const { saveOpening, updateOpening, deleteOpening, activeWorkshop } = useGlassStore();
    const editing = !!opening;
    const [amount, setAmount] = useState(opening ? String(opening.total_cost ?? opening.totalCost ?? '') : '');
    const [ledgerRef, setLedgerRef] = useState(opening?.ledgerRef || '');
    const [date, setDate] = useState(opening ? isoToInput(opening.date) : today());
    const [note, setNote] = useState(opening?.openingNote || '');
    const [busy, setBusy] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    // صورة صفحة الدفتر: ملف جديد مختار، أو مسح الصورة الموجودة
    const [photoFile, setPhotoFile] = useState(null);
    const [photoPreview, setPhotoPreview] = useState('');
    const [photoPath, setPhotoPath] = useState(opening?.photoPath || '');
    const [removePhoto, setRemovePhoto] = useState(false);
    const [photoViewUrl, setPhotoViewUrl] = useState('');
    const [uploading, setUploading] = useState(false);

    // لو الحساب ليه صورة محفوظة، نجيب لينك مؤقت لعرضها
    useEffect(() => {
        let alive = true;
        if (!opening?.photoPath) return undefined;
        openingPhotoUrl(opening.photoPath).then((url) => { if (alive && url) setPhotoViewUrl(url); });
        return () => { alive = false; };
    }, [opening?.photoPath]);

    const pickPhoto = (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        if (!/^image\//.test(file.type)) { toastError('اختار صورة'); return; }
        setPhotoFile(file);
        setRemovePhoto(false);
        setPhotoPreview(URL.createObjectURL(file));
    };

    const submit = async (e) => {
        e.preventDefault();
        const value = Number(String(amount).replace(/[^\d.-]/g, ''));
        if (!Number.isFinite(value) || value <= 0) {
            toastError('اكتب مبلغ الحساب القديم');
            return;
        }
        setBusy(true);
        try {
            let saved = null;
            if (editing) {
                saved = await updateOpening(opening.id, { amount: value, ledgerRef, date, note, photoPath: removePhoto ? '' : photoPath });
                if (!saved) return;
            } else {
                saved = await saveOpening({ customerName, customerPhone, amount: value, ledgerRef, date, note, photoPath: '' });
                if (!saved) return;
            }

            // الصورة: بتتصغّر وبتترفع بعد حفظ الحساب (محتاجة رقم الحساب)
            if (photoFile && saved) {
                setUploading(true);
                try {
                    const blob = await resizeImage(photoFile);
                    const path = await uploadOpeningPhoto(activeWorkshop?.id, saved.id, blob);
                    const linked = await updateOpening(saved.id, { amount: value, ledgerRef, date, note, photoPath: path });
                    if (!linked) throw new Error('link failed');
                    toastSuccess(editing ? 'اتعدّل الحساب القديم مع الصورة' : 'اتسجل الحساب القديم مع صورة الدفتر');
                } catch (err) {
                    console.error('opening photo upload error:', err);
                    toastError('الحساب اتسجل، بس الصورة ماترفعتش. جرّب تاني بعد ما تتأكد إن ملف الصور متشغّل.');
                } finally {
                    setUploading(false);
                }
            } else {
                if (editing && removePhoto && photoPath) {
                    deleteOpeningPhoto(photoPath).catch(() => {});
                }
                toastSuccess(editing ? 'اتعدّل الحساب القديم' : 'اتسجل الحساب القديم على ' + customerName);
            }
            onClose();
        } finally {
            setBusy(false);
        }
    };

    const remove = async () => {
        if (!editing) return;
        if (!confirmDelete) { setConfirmDelete(true); return; }
        setBusy(true);
        try {
            await deleteOpening(opening.id);
            // صورة الدفتر بتتمسح مع الحساب عشان ماتفضلش صور قديمة في التخزين
            if (opening.photoPath) deleteOpeningPhoto(opening.photoPath).catch(() => {});
            toastSuccess('اتمسح الحساب القديم');
            onClose();
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="opening-overlay" role="dialog" aria-modal="true" aria-label="حساب قديم" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <form className="opening-card" onSubmit={submit}>
                <div className="opening-head">
                    <span className="opening-title">
                        <BookOpen size={18} aria-hidden="true" />
                        {editing ? 'تعديل حساب قديم' : 'حساب قديم'}
                    </span>
                    <button type="button" className="opening-close" onClick={onClose} aria-label="إغلاق">
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>

                <p className="opening-customer">{customerName}</p>
                <p className="opening-hint">ده رصيد افتتاحي على العميل من الدفتر القديم — مش فاتورة، ومفيش له رقم فاتورة، ومش بيدخل في إحصائيات البيع.</p>

                <label className="opening-field">
                    <span>المبلغ (ج.م)</span>
                    <input
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0"
                        dir="ltr"
                    />
                </label>

                <label className="opening-field">
                    <span>رقم الحساب القديم (اختياري)</span>
                    <input
                        type="text"
                        value={ledgerRef}
                        onChange={(e) => setLedgerRef(e.target.value)}
                        placeholder="مثال: 124"
                        dir="ltr"
                    />
                </label>

                <label className="opening-field">
                    <span>التاريخ (اختياري)</span>
                    <input type="date" value={date} onChange={(e) => setDate(e.target.value)} dir="ltr" />
                </label>

                <label className="opening-field">
                    <span>ملاحظة (اختياري)</span>
                    <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: رصيد من دفتر 2024" />
                </label>

                <div className="opening-photo">
                    <span className="opening-photo-label">صورة صفحة الدفتر (اختياري)</span>
                    <div className="opening-photo-row">
                        {(photoPreview || (photoViewUrl && !removePhoto)) ? (
                            <img
                                className="opening-photo-thumb"
                                src={photoPreview || photoViewUrl}
                                alt="صورة الحساب القديم"
                            />
                        ) : (
                            <span className="opening-photo-empty"><Camera size={18} aria-hidden="true" /></span>
                        )}
                        <div className="opening-photo-btns">
                            <label className="opening-photo-pick">
                                <Camera size={15} aria-hidden="true" />
                                <span>{photoFile || (photoViewUrl && !removePhoto) ? 'تغيير الصورة' : 'صوّر أو اختار صورة'}</span>
                                <input type="file" accept="image/*" capture="environment" onChange={pickPhoto} hidden />
                            </label>
                            {(photoFile || (photoViewUrl && !removePhoto)) ? (
                                <button
                                    type="button"
                                    className="opening-photo-remove"
                                    onClick={() => { setPhotoFile(null); setPhotoPreview(''); setRemovePhoto(true); }}
                                >
                                    مسح الصورة
                                </button>
                            ) : null}
                        </div>
                    </div>
                    <span className="opening-photo-hint">الصورة بتتصغّر قبل الرفع وبتتحفظ مع الحساب، وتقدر تفتحها في أي وقت تراجع الرقم.</span>
                </div>

                <div className="opening-actions">
                    <button type="submit" className="opening-btn primary" disabled={busy}>
                        {busy && uploading ? <Loader2 size={16} className="opening-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
                        <span>{uploading ? 'بيرفع الصورة...' : (editing ? 'حفظ التعديل' : 'حفظ')}</span>
                    </button>
                    {editing ? (
                        <button type="button" className={`opening-btn danger${confirmDelete ? ' confirm' : ''}`} onClick={remove} disabled={busy}>
                            <Trash2 size={16} aria-hidden="true" />
                            <span>{confirmDelete ? 'متأكد؟' : 'مسح'}</span>
                        </button>
                    ) : null}
                    <button type="button" className="opening-btn ghost" onClick={onClose} disabled={busy}>إلغاء</button>
                </div>
            </form>
        </div>
    );
}
