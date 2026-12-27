import { supabase } from './supabase';

// صور الحساب القديم: بتتصغّر قبل الرفع عشان الصورة تبقى خفيفة على الموبايل،
// وبتتحفظ في باكت خاص اسمه opening-photos على المسار <workshop_id>/<opening_id>.jpg
export const OPENING_PHOTO_BUCKET = 'opening-photos';

// تصغير الصورة على الجهاز قبل الرفع (صورة الموبايل بتكون 3–5 ميجا)
export function resizeImage(file, maxDim = 1600, quality = 0.82) {
    return new Promise((resolve, reject) => {
        if (!file) { reject(new Error('مفيش صورة')); return; }
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            try {
                const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                const w = Math.max(1, Math.round(img.width * scale));
                const h = Math.max(1, Math.round(img.height * scale));
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                canvas.toBlob((blob) => {
                    URL.revokeObjectURL(url);
                    if (blob) resolve(blob);
                    else reject(new Error('الصورة ماتصغرتش'));
                }, 'image/jpeg', quality);
            } catch (e) {
                URL.revokeObjectURL(url);
                reject(e);
            }
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('الصورة مش مقروءة')); };
        img.src = url;
    });
}

export const openingPhotoPath = (workshopId, openingId) => `${workshopId}/${openingId}.jpg`;

export async function uploadOpeningPhoto(workshopId, openingId, blob) {
    if (!workshopId || !openingId) throw new Error('بيانات ناقصة');
    const path = openingPhotoPath(workshopId, openingId);
    const { error } = await supabase.storage
        .from(OPENING_PHOTO_BUCKET)
        .upload(path, blob, { contentType: 'image/jpeg', upsert: true });
    if (error) throw error;
    return path;
}

// الباكت خاص: بنجيب لينك موقّت للعرض
export async function openingPhotoUrl(path, seconds = 3600) {
    if (!path) return null;
    const { data, error } = await supabase.storage
        .from(OPENING_PHOTO_BUCKET)
        .createSignedUrl(path, seconds);
    if (error) return null;
    return data?.signedUrl || null;
}

export async function deleteOpeningPhoto(path) {
    if (!path) return;
    await supabase.storage.from(OPENING_PHOTO_BUCKET).remove([path]);
}
