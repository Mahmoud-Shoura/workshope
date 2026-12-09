// تسجيلات صوتية للمهام — محفوظة على الجهاز نفسه (IndexedDB)، مش على السيرفر.
// المهام نفسها في localStorage، والتسجيل هنا. لو مسحت بيانات الموقع الاتنين بيروحوا.

const DB_NAME = 'workshop_voice_notes';
const STORE = 'notes';
const DB_VERSION = 1;

export const MAX_MS = 120000; // دقيقتين
export const MAX_BYTES = 2 * 1024 * 1024; // 2 ميجا

export function voiceSupported() {
    return typeof window !== 'undefined'
        && !!window.MediaRecorder
        && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

function openDb() {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') { reject(new Error('no-idb')); return; }
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('idb-error'));
    });
}

export async function saveVoiceNote(note) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(note);
        tx.oncomplete = () => { db.close(); resolve(note); };
        tx.onerror = () => { db.close(); reject(tx.error || new Error('idb-error')); };
    });
}

export async function getVoiceNote(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(id);
        req.onsuccess = () => { db.close(); resolve(req.result || null); };
        req.onerror = () => { db.close(); reject(req.error || new Error('idb-error')); };
    });
}

export async function deleteVoiceNote(id) {
    const db = await openDb();
    return new Promise((resolve) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(id);
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onerror = () => { db.close(); resolve(false); };
    });
}

// يمسح أي تسجيل مالوش مهمة في القائمة (تنضيف بعد الحذف)
export async function pruneVoiceNotes(keepIds) {
    try {
        const db = await openDb();
        const keep = new Set(keepIds || []);
        await new Promise((resolve) => {
            const tx = db.transaction(STORE, 'readwrite');
            const store = tx.objectStore(STORE);
            const req = store.getAllKeys();
            req.onsuccess = () => {
                (req.result || []).forEach((k) => { if (!keep.has(k)) store.delete(k); });
            };
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
        });
        db.close();
    } catch { /* مش مشكلة لو فشل التنضيف */ }
}

export function formatDuration(ms) {
    const total = Math.max(0, Math.round((ms || 0) / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
}

export function pickMimeType() {
    if (typeof window === 'undefined' || !window.MediaRecorder) return '';
    const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
    ];
    for (const t of candidates) {
        try { if (MediaRecorder.isTypeSupported(t)) return t; } catch { /* ignore */ }
    }
    return '';
}
