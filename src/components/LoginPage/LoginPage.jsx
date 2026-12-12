import React, { useState, useEffect } from 'react';
import { useGlassStore } from '../../hooks/useGlassStore';
import './LoginPage.css';
import { Mail, Lock, Eye, EyeOff, Factory, CheckCircle2, AlertTriangle } from 'lucide-react';
import { SITE_NAME, SITE_TAGLINE } from '../../utils/site';

export function LoginPage() {
    const { loginUser, registerUser, resetPassword, createWorkshop, currentUser, activeWorkshop, loading: storeLoading } = useGlassStore();
    const [mode, setMode] = useState('login'); // 'login' | 'register' | 'create_workshop' | 'forgot'
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [workshopName, setWorkshopName] = useState('');
    const [error, setError] = useState('');
    const [info, setInfo] = useState('');
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setInfo('');
        setLoading(true);

        try {
            if (mode === 'forgot') {
                if (!email.trim()) {
                    setError('برجاء إدخال البريد الإلكتروني');
                    setLoading(false);
                    return;
                }
                const result = await resetPassword(email.trim());
                if (!result?.success) {
                    setError(result?.error || 'حدث خطأ غير متوقع');
                } else {
                    setInfo('لو البريد ده مسجل عندنا، هيوصلك لينك إعادة تعيين كلمة السر خلال دقائق. اتفقد بريدك.');
                }
                setLoading(false);
                return;
            }
            if (mode === 'register') {
                if (!email.trim() || !password) {
                    setError('برجاء ملء جميع الحقول');
                    setLoading(false);
                    return;
                }
                if (password.length < 6) {
                    setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
                    setLoading(false);
                    return;
                }
                if (password !== confirmPassword) {
                    setError('كلمتا المرور غير متطابقتين');
                    setLoading(false);
                    return;
                }
                const result = await registerUser(email.trim(), password);
                if (!result?.success) {
                    setError(result?.error || 'حدث خطأ غير متوقع');
                } else if (result.needsConfirmation) {
                    // الحساب اتعمل بس لازم تأكيد الإيميل قبل الدخول
                    setMode('login');
                    setPassword('');
                    setConfirmPassword('');
                    setInfo('تم إرسال لينك التأكيد على بريدك. افتحه ثم سجّل دخولك.');
                } else {
                    setMode('create_workshop');
                }
            } else if (mode === 'login') {
                if (!email.trim() || !password) {
                    setError('برجاء إدخال البريد الإلكتروني وكلمة المرور');
                    setLoading(false);
                    return;
                }
                const result = await loginUser(email.trim(), password);
                if (!result?.success) {
                    setError(result?.error || 'حدث خطأ غير متوقع');
                }
            } else if (mode === 'create_workshop') {
                if (!workshopName.trim()) {
                    setError('برجاء إدخال اسم النشاط');
                    setLoading(false);
                    return;
                }
                const result = await createWorkshop(workshopName.trim());
                if (!result?.success) {
                    setError(result?.error || 'حدث خطأ غير متوقع');
                }
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    // If user logged in but has no workshop (and not in create_workshop mode already)
    useEffect(() => {
        if (currentUser && !activeWorkshop && !storeLoading && mode !== 'create_workshop') {
            setMode('create_workshop');
        }
    }, [currentUser, activeWorkshop, storeLoading, mode]);

    return (
        <div className="login-overlay">
            <div className="login-blob login-blob-1" />
            <div className="login-blob login-blob-2" />
            <div className="login-blob login-blob-3" />

            <div className="login-card">
                <div className="login-brand">
                    <div className="login-logo">
                        <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <rect x="4" y="4" width="40" height="40" rx="10" fill="url(#glassGrad)" opacity="0.15" />
                            <path d="M12 36 L24 12 L36 36 Z" stroke="url(#glassGrad)" strokeWidth="2.5" fill="none" strokeLinejoin="round" />
                            <path d="M16 28 L32 28" stroke="url(#glassGrad)" strokeWidth="2" strokeLinecap="round" />
                            <defs>
                                <linearGradient id="glassGrad" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stopColor="#6366f1" />
                                    <stop offset="100%" stopColor="#06b6d4" />
                                </linearGradient>
                            </defs>
                        </svg>
                    </div>
                    <h1 className="login-brand-name">{SITE_NAME}</h1>
                    <p className="login-brand-sub">{SITE_TAGLINE}</p>
                </div>

                {mode !== 'create_workshop' && mode !== 'forgot' && (
                    <div className="login-tabs">
                        <button
                            className={`login-tab ${mode === 'login' ? 'active' : ''}`}
                            onClick={() => { setMode('login'); setError(''); setInfo(''); }}
                            type="button"
                        >
                            تسجيل الدخول
                        </button>
                        <button
                            className={`login-tab ${mode === 'register' ? 'active' : ''}`}
                            onClick={() => { setMode('register'); setError(''); setInfo(''); }}
                            type="button"
                        >
                            حساب جديد
                        </button>
                    </div>
                )}

                <form className="login-form" onSubmit={handleSubmit} autoComplete="off">
                    {mode === 'forgot' ? (
                        <div className="login-field">
                            <label>البريد الإلكتروني لحسابك</label>
                            <div className="login-input-wrapper">
                                <span className="login-input-icon"><Mail size={16} aria-hidden="true" /></span>
                                <input
                                    type="email"
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                    placeholder="yourname@example.com"
                                    autoFocus
                                    autoComplete="email"
                                />
                            </div>
                        </div>
                    ) : mode === 'create_workshop' ? (
                        <div className="login-field">
                            <label>اسم نشاطك الجديد</label>
                            <div className="login-input-wrapper">
                                <span className="login-input-icon"><Factory size={16} aria-hidden="true" /></span>
                                <input
                                    type="text"
                                    value={workshopName}
                                    onChange={e => setWorkshopName(e.target.value)}
                                    placeholder="مثال: شركة الأمل الحديثة"
                                    autoFocus
                                />
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="login-field">
                                <label>البريد الإلكتروني</label>
                                <div className="login-input-wrapper">
                                    <span className="login-input-icon"><Mail size={16} aria-hidden="true" /></span>
                                    <input
                                        type="email"
                                        value={email}
                                        onChange={e => setEmail(e.target.value)}
                                        placeholder="yourname@example.com"
                                        autoFocus
                                        autoComplete="email"
                                    />
                                </div>
                            </div>

                            <div className="login-field">
                                <label>كلمة المرور</label>
                                <div className="login-input-wrapper">
                                    <span className="login-input-icon"><Lock size={16} aria-hidden="true" /></span>
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        value={password}
                                        onChange={e => setPassword(e.target.value)}
                                        placeholder="أدخل كلمة المرور"
                                        autoComplete="current-password"
                                    />
                                    <button
                                        type="button"
                                        className="login-show-pw"
                                        onClick={() => setShowPassword(v => !v)}
                                        tabIndex={-1}
                                    >
                                        {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                                    </button>
                                </div>
                            </div>

                            {mode === 'register' && (
                                <div className="login-field">
                                    <label>تأكيد كلمة المرور</label>
                                    <div className="login-input-wrapper">
                                        <span className="login-input-icon"><Lock size={16} aria-hidden="true" /></span>
                                        <input
                                            type={showPassword ? 'text' : 'password'}
                                            value={confirmPassword}
                                            onChange={e => setConfirmPassword(e.target.value)}
                                            placeholder="أعد إدخال كلمة المرور"
                                            autoComplete="new-password"
                                        />
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    {info && (
                        <div className="login-error" style={{ color: '#16a34a' }}>
                            <CheckCircle2 size={16} aria-hidden="true" /> {info}
                        </div>
                    )}

                    {error && (
                        <div className="login-error">
                            <AlertTriangle size={16} aria-hidden="true" /> {error}
                        </div>
                    )}

                    <button
                        type="submit"
                        className={`login-submit-btn ${loading ? 'loading' : ''}`}
                        disabled={loading}
                    >
                        {loading ? (
                            <span className="login-spinner" />
                        ) : mode === 'forgot' ? (
                            'إرسال لينك إعادة التعيين →'
                        ) : mode === 'login' ? (
                            'دخول →'
                        ) : mode === 'register' ? (
                            'إنشاء الحساب →'
                        ) : (
                            'تأكيد وإنشاء النشاط →'
                        )}
                    </button>

                    {(mode === 'register' || mode === 'create_workshop') && (
                        <p className="login-legal">
                            بإنشاء الحساب أنت موافق على <a href="#terms">شروط الاستخدام</a> و<a href="#privacy">سياسة الخصوصية</a>.
                        </p>
                    )}
                </form>

                {mode === 'login' && (
                    <p className="login-footer-text">
                        <button
                            type="button"
                            className="login-switch-link"
                            onClick={() => { setMode('forgot'); setError(''); setInfo(''); }}
                        >
                            نسيت كلمة السر؟
                        </button>
                    </p>
                )}
                {mode !== 'create_workshop' && (
                    <p className="login-footer-text">
                        {mode === 'forgot' ? 'اتذكرتها؟ ' : mode === 'login' ? 'ليس لديك حساب؟ ' : 'لديك حساب بالفعل؟ '}
                        <button
                            type="button"
                            className="login-switch-link"
                            onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setInfo(''); }}
                        >
                            {mode === 'login' ? 'أنشئ حساباً' : 'سجل دخولك'}
                        </button>
                    </p>
                )}
            </div>
        </div>
    );
}