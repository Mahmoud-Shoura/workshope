import React, { useState, useEffect, useRef } from 'react';
import { Mic, Square, Play, Pause, Loader2 } from 'lucide-react';
import {
    voiceSupported, pickMimeType, saveVoiceNote, getVoiceNote, deleteVoiceNote,
    formatDuration, MAX_MS, MAX_BYTES
} from '../../lib/voiceNotes';
import './VoiceNote.css';

// ── زر التسجيل ──
export function VoiceNoteButton({ workshopId, onSaved }) {
    const [recording, setRecording] = useState(false);
    const [elapsed, setElapsed] = useState(0);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const recorderRef = useRef(null);
    const chunksRef = useRef([]);
    const streamRef = useRef(null);
    const startedAtRef = useRef(0);
    const tickRef = useRef(null);
    const capRef = useRef(null);
    const stopReasonRef = useRef('user');

    const supported = voiceSupported();

    const cleanup = () => {
        if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null; }
        if (capRef.current) { clearTimeout(capRef.current); capRef.current = null; }
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(t => { try { t.stop(); } catch { /* ignore */ } });
            streamRef.current = null;
        }
    };

    useEffect(() => () => {
        try { if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop(); } catch { /* ignore */ }
        cleanup();
    }, []);

    const finish = async (blob, durationMs) => {
        cleanup();
        setRecording(false);
        if (!blob || blob.size === 0) { setElapsed(0); return; }
        if (blob.size > MAX_BYTES) {
            setError('التسجيل طويل أوي — سجّل أقل من دقيقتين.');
            setElapsed(0);
            return;
        }
        setSaving(true);
        try {
            const id = `v-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            const note = {
                id,
                blob,
                mime: blob.type || '',
                durationMs,
                sizeBytes: blob.size,
                createdAt: new Date().toISOString(),
                workshopId: workshopId || 'default',
            };
            await saveVoiceNote(note);
            onSaved && onSaved({ audioId: id, durationMs, sizeBytes: blob.size });
            setError('');
        } catch {
            setError('التسجيل ماحفظش على الجهاز. جرّب تاني.');
        } finally {
            setSaving(false);
            setElapsed(0);
        }
    };

    const start = async () => {
        setError('');
        if (!supported) { setError('المتصفح ده مش بيدعم التسجيل الصوتي.'); return; }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            streamRef.current = stream;
            const mime = pickMimeType();
            const rec = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 32000 }) : new MediaRecorder(stream);
            recorderRef.current = rec;
            chunksRef.current = [];
            stopReasonRef.current = 'user';

            rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunksRef.current.push(e.data); };
            rec.onstop = () => {
                const type = rec.mimeType || mime || 'audio/webm';
                const blob = new Blob(chunksRef.current, { type });
                const durationMs = Math.min(MAX_MS, Date.now() - startedAtRef.current);
                finish(blob, durationMs);
            };
            rec.onerror = () => { setError('حصلت مشكلة في التسجيل. جرّب تاني.'); cleanup(); setRecording(false); };

            rec.start();
            startedAtRef.current = Date.now();
            setElapsed(0);
            setRecording(true);
            tickRef.current = setInterval(() => {
                setElapsed(Date.now() - startedAtRef.current);
            }, 250);
            capRef.current = setTimeout(() => {
                stopReasonRef.current = 'cap';
                try { if (rec.state !== 'inactive') rec.stop(); } catch { /* ignore */ }
            }, MAX_MS);
        } catch (e) {
            cleanup();
            const name = e && e.name;
            if (name === 'NotAllowedError' || name === 'SecurityError') {
                setError('محتاج إذن الميكروفون. من إعدادات المتصفح، اسمح للموقع باستخدام الميكروفون وجرب تاني.');
            } else if (name === 'NotFoundError' || name === 'NotReadableError' || name === 'OverconstrainedError') {
                setError('مش لاقي ميكروفون شغال على الجهاز ده.');
            } else {
                setError('التسجيل مابدأش. جرّب تاني.');
            }
            setRecording(false);
        }
    };

    const stop = () => {
        stopReasonRef.current = 'user';
        try { if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop(); } catch { /* ignore */ }
    };

    // لو المستخدم خرج من التطبيق أثناء التسجيل: نوقف ونحفظ اللي اتسجل (زي آيفون)
    useEffect(() => {
        if (!recording) return;
        const onHide = () => { if (document.hidden) stop(); };
        document.addEventListener('visibilitychange', onHide);
        return () => document.removeEventListener('visibilitychange', onHide);
    }, [recording]);

    if (!supported) return null;

    const remaining = Math.max(0, MAX_MS - elapsed);
    const nearEnd = remaining <= 10000;

    if (recording) {
        return (
            <div className="vn-recording" role="status">
                <span className={`vn-dot ${nearEnd ? 'near' : ''}`} />
                <span className={`vn-timer ${nearEnd ? 'near' : ''}`}>{formatDuration(elapsed)}</span>
                <button type="button" className="vn-stop" onClick={stop} aria-label="إيقاف التسجيل">
                    <Square size={16} />
                    <span>إيقاف</span>
                </button>
            </div>
        );
    }

    return (
        <div className="vn-wrap">
            <button
                type="button"
                className="vn-mic-btn"
                onClick={start}
                disabled={saving}
                title="تسجيل ملاحظة صوتية"
                aria-label="تسجيل ملاحظة صوتية"
            >
                {saving ? <Loader2 size={18} className="vn-spin" /> : <Mic size={18} />}
            </button>
            {error && <p className="vn-error">{error}</p>}
        </div>
    );
}

// ── زر التشغيل جوه بند المهمة ──
let currentAudio = null;
let currentStop = null;

export function VoiceTaskItem({ item }) {
    const [playing, setPlaying] = useState(false);
    const [loading, setLoading] = useState(false);
    const [progress, setProgress] = useState(0);
    const [err, setErr] = useState('');
    const urlRef = useRef(null);
    const audioRef = useRef(null);

    useEffect(() => () => {
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        if (audioRef.current) { try { audioRef.current.pause(); } catch { /* ignore */ } }
    }, []);

    const stopPlayback = () => {
        if (audioRef.current) { try { audioRef.current.pause(); audioRef.current.currentTime = 0; } catch { /* ignore */ } }
        setPlaying(false);
        setProgress(0);
        if (currentStop === stopPlayback) currentStop = null;
    };

    const toggle = async (e) => {
        e && e.stopPropagation();
        if (playing) { stopPlayback(); return; }
        setErr('');
        try {
            if (!audioRef.current) {
                setLoading(true);
                const note = await getVoiceNote(item.audioId);
                if (!note || !note.blob) {
                    setErr('التسجيل مش موجود على الجهاز ده.');
                    setLoading(false);
                    return;
                }
                urlRef.current = URL.createObjectURL(note.blob);
                const a = new Audio(urlRef.current);
                a.preload = 'auto';
                a.ontimeupdate = () => {
                    if (a.duration && isFinite(a.duration)) setProgress((a.currentTime / a.duration) * 100);
                };
                a.onended = () => { setPlaying(false); setProgress(0); currentStop = null; };
                audioRef.current = a;
                setLoading(false);
            }
            if (currentAudio && currentAudio !== audioRef.current) {
                try { currentAudio.pause(); } catch { /* ignore */ }
                currentStop && currentStop();
            }
            currentAudio = audioRef.current;
            currentStop = stopPlayback;
            await audioRef.current.play();
            setPlaying(true);
        } catch {
            setLoading(false);
            setErr('التسجيل مش قادر يتشغل هنا.');
        }
    };

    return (
        <span className="vn-item">
            <button type="button" className="vn-play" onClick={toggle} aria-label={playing ? 'إيقاف' : 'تشغيل التسجيل'}>
                {loading ? <Loader2 size={14} className="vn-spin" /> : playing ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <span className="vn-item-dur">{formatDuration(item.durationMs)}</span>
            {playing && <span className="vn-progress"><span style={{ width: `${progress}%` }} /></span>}
            {err && <span className="vn-item-err">{err}</span>}
        </span>
    );
}

export { deleteVoiceNote };
