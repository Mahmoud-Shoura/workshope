import React, { useEffect, useRef, useState } from 'react';
import './LandingPage.css';
import { Ruler, Wallet, Users, RefreshCw, Check, Play, Volume2, VolumeX, X } from 'lucide-react';
import { SITE_NAME, SITE_URL, SITE_URL_TEXT } from '../../utils/site';
import FooterLinks from '../../legal/FooterLinks.jsx';

const HERO_VIDEO_SRC = '/media/intro.mp4';
const HERO_VIDEO_POSTER = '/media/poster-intro.jpg';
const HERO_SOUND_KEY = 'edara_hero_sound';

const CLIPS = [
    { id: 'ws1', src: '/media/ws1_v6.mp4', poster: '/media/poster-ws1_v6.jpg', title: 'الحاسبة بتحسب المقاسات بدل الآلة', dur: '0:23' },
    { id: 'ws2', src: '/media/ws2_v3.mp4', poster: '/media/poster-ws2_v3.jpg', title: 'دفتر الديون: مين عليه فلوس وكام', dur: '0:27' },
    { id: 'ws3', src: '/media/ws3_v3.mp4', poster: '/media/poster-ws3_v3.jpg', title: 'تقطيع الخامات من غير فايض', dur: '0:27' },
    { id: 'ws4', src: '/media/ws4_v1.mp4', poster: '/media/poster-ws4_v1.jpg', title: 'صلاحيات: كل واحد يشوف اللي يخصه', dur: '0:24' },
    { id: 'ws5', src: '/media/ws5_music.mp4', poster: '/media/poster-ws5_music.jpg', title: 'تسعير سريع وانت واقف مع العميل', dur: '0:12' },
    { id: 'ws6', src: '/media/ws6_stock.mp4', poster: '/media/poster-ws6_stock.jpg', title: 'المخزون ينبهك قبل ما الخامة تخلص', dur: '0:15' },
    { id: 'ws7', src: '/media/ws7_whatsapp_v3.mp4', poster: '/media/poster-ws7_whatsapp_v3.jpg', title: 'الفاتورة على واتساب في ثانية', dur: '0:22' },
    { id: 'ws8', src: '/media/ws8_stats_v2.mp4', poster: '/media/poster-ws8_stats_v2.jpg', title: 'لوحة الإحصائيات: شغلك عامل إيه', dur: '0:12' },
];

export function LandingPage({ onGetStarted }) {
    const heroVideoRef = useRef(null);
    const [heroSoundOn, setHeroSoundOn] = useState(false);
    const [openClip, setOpenClip] = useState(null);

    // Start the hero video only after the page has painted and gone idle,
    // so it never competes with the first paint.
    useEffect(() => {
        const v = heroVideoRef.current;
        if (!v) return undefined;
        const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduce) return undefined;
        let cancelled = false;
        let idleHandle = null;
        const start = () => {
            if (cancelled) return;
            if (!v.getAttribute('src')) {
                v.src = HERO_VIDEO_SRC;
                v.load();
            }
            const playPromise = v.play();
            if (playPromise && playPromise.catch) playPromise.catch(() => {});
        };
        const schedule = () => {
            // politeness: on a slow or data-saving connection keep the poster and skip the download
            const conn = navigator.connection;
            if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) return;
            // give the first paint and the main bundle a head start
            const delayed = () => {
                if (window.requestIdleCallback) idleHandle = window.requestIdleCallback(start, { timeout: 2500 });
                else idleHandle = window.setTimeout(start, 600);
            };
            idleHandle = window.setTimeout(delayed, 900);
        };
        if (document.readyState === 'complete') schedule();
        else window.addEventListener('load', schedule, { once: true });
        return () => {
            cancelled = true;
            window.removeEventListener('load', schedule);
            if (window.cancelIdleCallback && idleHandle) window.cancelIdleCallback(idleHandle);
        };
    }, []);

    // Sound comes on with the first interaction anywhere on the page, unless he muted it himself.
    useEffect(() => {
        const turnOn = () => {
            const v = heroVideoRef.current;
            if (!v) return;
            let pref = null;
            try { pref = localStorage.getItem(HERO_SOUND_KEY); } catch { pref = null; }
            if (pref === 'off') return;
            if (!v.getAttribute('src')) { v.src = HERO_VIDEO_SRC; v.load(); }
            v.muted = false;
            setHeroSoundOn(true);
            const playPromise = v.play();
            if (playPromise && playPromise.catch) playPromise.catch(() => {});
        };
        const cleanup = () => {
            window.removeEventListener('pointerdown', onFirst, true);
            window.removeEventListener('touchstart', onFirst, true);
            window.removeEventListener('keydown', onFirst, true);
        };
        const onFirst = (e) => {
            if (e && e.target && e.target.closest && e.target.closest('[data-hero-sound-btn]')) return;
            cleanup();
            turnOn();
        };
        window.addEventListener('pointerdown', onFirst, true);
        window.addEventListener('touchstart', onFirst, true);
        window.addEventListener('keydown', onFirst, true);
        return cleanup;
    }, []);

    // While a clip is open the hero video pauses, so two sounds never play at once.
    useEffect(() => {
        const v = heroVideoRef.current;
        if (!v) return;
        if (openClip) {
            v.pause();
        } else if (v.getAttribute('src')) {
            const playPromise = v.play();
            if (playPromise && playPromise.catch) playPromise.catch(() => {});
        }
    }, [openClip]);

    useEffect(() => {
        if (!openClip) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') setOpenClip(null); };
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = prev;
            window.removeEventListener('keydown', onKey);
        };
    }, [openClip]);

    const toggleHeroSound = () => {
        const v = heroVideoRef.current;
        if (!v) return;
        if (!v.getAttribute('src')) { v.src = HERO_VIDEO_SRC; v.load(); }
        const nextOn = v.muted;
        v.muted = !nextOn;
        setHeroSoundOn(nextOn);
        try { localStorage.setItem(HERO_SOUND_KEY, nextOn ? 'on' : 'off'); } catch { /* ignore */ }
        const playPromise = v.play();
        if (playPromise && playPromise.catch) playPromise.catch(() => {});
    };
    return (
        <div className="landing-container">
            {/* Nav */}
            <nav className="landing-nav">
                <div className="landing-logo-container">
                    <div className="landing-logo" aria-hidden="true">
                        <svg viewBox="0 0 64 64" width="40" height="40">
                            <defs>
                                <linearGradient id="landingMarkGrad" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stopColor="#6366f1" />
                                    <stop offset="100%" stopColor="#06b6d4" />
                                </linearGradient>
                            </defs>
                            <rect width="64" height="64" rx="14" fill="url(#landingMarkGrad)" />
                            <rect x="13" y="13" width="25" height="25" rx="4" fill="#ffffff" />
                            <rect x="27" y="27" width="24" height="24" rx="4" fill="#ffffff" fillOpacity="0.55" />
                        </svg>
                    </div>
                    <span className="landing-brand">{SITE_NAME}</span>
                </div>
                <button className="landing-nav-btn" onClick={onGetStarted}>دخول / تسجيل</button>
            </nav>

            {/* Hero */}
            <section className="landing-hero landing-hero--video">
                <div className="hero-video-layer" aria-hidden="true">
                    <video
                        ref={heroVideoRef}
                        className="hero-video"
                        poster={HERO_VIDEO_POSTER}
                        muted
                        loop
                        playsInline
                        preload="none"
                        disablePictureInPicture
                    />
                    <div className="hero-video-scrim" />
                </div>
                <div className="landing-hero-content">
                    <span className="landing-badge">ابدأ مجاناً لمدة 7 أيام بدون كارت ائتمان</span>
                    <h1 className="landing-title">برنامج إدارة الورشة والمصنع والمحل <br /><span className="text-gradient">من الطلب لأجور العاملين</span></h1>
                    <p className="landing-subtitle">
                        إدارة الورش والمصانع والمحلات من الموبايل أو الكمبيوتر: سجّل الطلب، اطبع الفاتورة وابعتها على واتساب، المخزون بيتخصم لوحده، تقطيع الخامات بحساب دقيق، وأجور العاملين بالساعة. والفريق كله بصلاحيات: العامل بيسجل شغله والمالك بيشوف الأرقام.</p>
                    <div className="landing-cta-group">
                        <button className="landing-cta-primary" onClick={onGetStarted}>ابدأ التجربة المجانية الآن ←</button>
                        <a href="#plans" className="landing-cta-secondary">مشاهدة خطط الأسعار</a>
                    </div>
                    <div className="hero-sound-row">
                        <button
                            type="button"
                            className="hero-sound-btn"
                            data-hero-sound-btn
                            onClick={toggleHeroSound}
                            aria-pressed={heroSoundOn}
                        >
                            {heroSoundOn
                                ? <VolumeX size={16} strokeWidth={2.2} aria-hidden="true" />
                                : <Volume2 size={16} strokeWidth={2.2} aria-hidden="true" />}
                            <span>{heroSoundOn ? 'كتم الصوت' : 'شغّل الصوت'}</span>
                        </button>
                        <span className="hero-sound-note">الفيديو التعريفي · 0:33</span>
                    </div>
                </div>
            </section>

            {/* Short explainer clips */}
            <section className="landing-clips" id="clips">
                <h2 className="section-title">شرح سريع في فيديوهات قصيرة</h2>
                <p className="landing-clips-sub">دوس على أي فيديو تشوفه — الفيديو نفسه مبيتحمّلش غير لما تدوس.</p>
                <div className="clips-row">
                    {CLIPS.map((clip) => (
                        <button
                            key={clip.id}
                            type="button"
                            className="clip-card"
                            onClick={() => setOpenClip(clip)}
                            aria-label={`تشغيل فيديو: ${clip.title}`}
                        >
                            <span className="clip-poster" style={{ backgroundImage: `url(${clip.poster})` }}>
                                <span className="clip-play" aria-hidden="true"><Play size={20} strokeWidth={2.4} /></span>
                                <span className="clip-dur">{clip.dur}</span>
                            </span>
                            <span className="clip-title">{clip.title}</span>
                        </button>
                    ))}
                </div>
            </section>

            {openClip && (
                <div className="clip-modal" role="dialog" aria-modal="true" aria-label={openClip.title} onClick={() => setOpenClip(null)}>
                    <button type="button" className="clip-modal-close" onClick={() => setOpenClip(null)} aria-label="إغلاق">
                        <X size={20} strokeWidth={2.4} aria-hidden="true" />
                    </button>
                    <div className="clip-modal-inner" onClick={(e) => e.stopPropagation()}>
                        <video
                            key={openClip.id}
                            className="clip-video"
                            src={openClip.src}
                            poster={openClip.poster}
                            controls
                            autoPlay
                            playsInline
                            preload="none"
                        />
                        <div className="clip-modal-title">{openClip.title}</div>
                    </div>
                </div>
            )}

            {/* Features */}
            <section className="landing-features">
                <h2 className="section-title">لماذا تختار تطبيق إدارة؟</h2>
                <div className="features-grid">
                    <div className="feature-card">
                        <div className="feature-icon"><Ruler size={40} strokeWidth={1.6} aria-hidden="true" /></div>
                        <h3>حسابات وتقطيع دقيق</h3>
                        <p>احسب المساحات بالمتر المربع تلقائياً وتفادى هدر خامات التشغيل بفضل حاسبة القياسات الذكية.</p>
                    </div>
                    <div className="feature-card">
                        <div className="feature-icon"><Wallet size={40} strokeWidth={1.6} aria-hidden="true" /></div>
                        <h3>إدارة مالية كاملة</h3>
                        <p>سجل العربون والمتبقي على كل طلب وراقب الأرباح اليومية والشهرية مع تقارير محاسبية مفصلة.</p>
                    </div>
                    <div className="feature-card">
                        <div className="feature-icon"><Users size={40} strokeWidth={1.6} aria-hidden="true" /></div>
                        <h3>تعدد المستخدمين والصلاحيات</h3>
                        <p>أضف محاسبين أو عمال لنشاطك بصلاحيات محددة. العمال يضيفون القياسات والمالك يرى التقارير المالية والفوترة.</p>
                    </div>
                    <div className="feature-card">
                        <div className="feature-icon"><RefreshCw size={40} strokeWidth={1.6} aria-hidden="true" /></div>
                        <h3>مزامنة سحابية كاملة</h3>
                        <p>افتح التطبيق من هاتفك في موقع العمل أو من الكمبيوتر في المكتب. بياناتك متزامنة لحظياً وبأمان تام.</p>
                    </div>
                </div>
            </section>

            {/* Audience / use cases */}
            <section className="landing-audience" id="who">
                <h2 className="section-title">إدارة النشاط التجاري والورش والشركات والمؤسسات</h2>
                <p className="audience-intro">
                    نفس النظام بيمسك أي نشاط: تجاري أو ورشة أو شركة أو مؤسسة. الفرق في اللي انت بتبيعه، مش في البرنامج.
                </p>
                <div className="audience-grid">
                    <div className="audience-card">
                        <h3>إدارة النشاط التجاري</h3>
                        <p>طلبات وعملاء وفواتير ومخزون ودفتر ديون في مكان واحد، من الموبايل أو الكمبيوتر.</p>
                    </div>
                    <div className="audience-card">
                        <h3>إدارة الورش</h3>
                        <p>حساب المساحات وتقطيع الخامات، ألواح أو أعواد، وكل قطعة مربوطة بفاتورتها، والمخزون بيتخصم لوحده.</p>
                    </div>
                    <div className="audience-card">
                        <h3>إدارة الشركات والمؤسسات</h3>
                        <p>فريق بصلاحيات: المالك بيشوف كل حاجة، المحاسب بيشوف الأرقام، والعامل بيسجل شغله من غير ما يشوف الحسابات.</p>
                    </div>
                    <div className="audience-card">
                        <h3>إدارة النشاطات</h3>
                        <p>أي نشاط تاني: محل، سوبر ماركت، ترزي، مطعم. سجّل الطلب، اطبع الفاتورة، وتابع المتبقي على كل عميل.</p>
                    </div>
                </div>
                <p className="audience-note">
                    لو بتدوّر على برنامج لإدارة النشاط التجاري أو إدارة الورش أو إدارة الشركات والمؤسسات أو إدارة النشاطات، جرّبه ٧ أيام مجاناً.
                </p>
            </section>

            {/* Trades: workshops / factories / shops */}
            <section className="landing-trades" id="trades">
                <h2 className="section-title">إدارة الورش والمصانع والمحلات</h2>
                <p className="trades-intro">
                    البرنامج واحد، واللي بيتغيّر هو شغلك انت. تحت كل نوع مكتوب إيه اللي بيمسكه عنك بالظبط.
                </p>
                <div className="trades-list">
                    <article className="trade-block">
                        <h3>إدارة الورش</h3>
                        <p className="trade-lead">
                            الورشة مش بتقف على الفاتورة. عندك طلب، وخامة بتتقطع، وعميل بيسأل على المتبقي، وعامل بيسأل على حسابه — والبرنامج بيمسك الأربعة مع بعض.
                        </p>
                        <ul className="trade-points">
                            <li><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span>الطلب والعربون والمتبقي على كل عميل، والفاتورة بتطلع على واتساب في ثانية.</span></li>
                            <li><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span>تقطيع الخامات: ألواح أو أعواد، بتحسب القطع والهالك قبل ما تقطع، والمخزون بيتخصم لوحده.</span></li>
                            <li><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span>أجور العاملين بالساعة: جه كام ومشي كام وسعر الساعة والدبل بسعره، وكل عامل ليه صفحته وأيامه.</span></li>
                        </ul>
                        <p className="trade-note">برنامج إدارة الورشة شغال من الموبايل وانت واقف في الورشة، ومن الكمبيوتر في المكتب.</p>
                    </article>
                    <article className="trade-block">
                        <h3>إدارة المصنع</h3>
                        <p className="trade-lead">
                            المصنع محتاج أرقام ماسكة من أول الخامة لحد ما الشغل يخرج، مش دفاتر في كل حتة ومحاسب بيجمع آخر الشهر.
                        </p>
                        <ul className="trade-points">
                            <li><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span>كل طلب عميل ليه فاتورته وحالته، فبتعرف هو واقف فين من غير ما تنزل تسأل.</span></li>
                            <li><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span>المخزون بيتخصم مع كل قطعة بتتقطع، فبتعرف الخامة اللي قرّبت تخلص قبل ما تقف عليك.</span></li>
                            <li><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span>صلاحيات لكل مستوى: المشرف بيسجل شغل الفريق، والمالك بيشوف التكلفة والأرباح والزكاة والضريبة.</span></li>
                        </ul>
                        <p className="trade-note">إدارة المصنع مش محتاجة برنامج تاني: نفس الطلب، نفس المخزون، نفس الفاتورة، ونفس صلاحيات الفريق.</p>
                    </article>
                    <article className="trade-block">
                        <h3>إدارة محلات</h3>
                        <p className="trade-lead">
                            المحل بيقف على حاجتين: البيعة، واللي على الناس. البرنامج بيمسك الاتنين من غير دفتر ولا حسابات على الورق.
                        </p>
                        <ul className="trade-points">
                            <li><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span>سجّل البيعة واطبع الفاتورة، أو ابعتها على واتساب للعميل على طول.</span></li>
                            <li><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span>المخزون بيتخصم لوحده مع كل بيعة، وبتشوف اللي قرّب يخلص قبل ما يخلص.</span></li>
                            <li><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span>دفتر ديون لكل عميل: اللي دفع واللي عليه، وتسجيل الدفعة في ثانية.</span></li>
                        </ul>
                        <p className="trade-note">إدارة محلات من غير ما تسيب المحل: من الموبايل، والفاتورة بتوصل للعميل وهو واقف قصادك.</p>
                    </article>
                </div>
                <p className="trades-cta">
                    بتدوّر على برنامج إدارة ورشة، أو إدارة مصنع، أو إدارة محلات؟ جرّب «إدارة» ٧ أيام مجاناً، من غير كارت ائتمان.
                </p>
            </section>

            {/* Pricing */}
            <section id="plans" className="landing-pricing">
                <h2 className="section-title">خطط أسعار مرنة ومناسبة لعملك</h2>
                <p className="pricing-desc">جميع الخطط تشمل فترة تجريبية مجانية لمدة 7 أيام بكامل الصلاحيات</p>
                <div className="pricing-offer">
                    <span className="pricing-offer-tag">عرض الإطلاق</span>
                    <p className="pricing-offer-text">
                        أول مرة تشترك في <strong>الخطة الشهرية</strong>، ليك <strong>٦ شهور مجاناً</strong> بعد الشهر اللي دفعته.
                    </p>
                </div>
                <div className="plans-grid">
                    <div className="plan-card">
                        <span className="plan-badge">أسبوعي</span>
                        <h3>الخطة الأسبوعية</h3>
                        <div className="plan-price">500 <span className="currency">جنيه مصري</span></div>
                        <ul className="plan-features">
                            <li>تجربة مجانية 7 أيام</li>
                            <li>حسابات وطلبات غير محدودة</li>
                            <li>إضافة حتى 2 موظفين</li>
                            <li>مزامنة بين الأجهزة</li>
                        </ul>
                        <button className="plan-btn" onClick={onGetStarted}>اختر الخطة الأسبوعية</button>
                    </div>
                    <div className="plan-card featured">
                        <span className="plan-badge-featured">الأكثر شعبية</span>
                        <span className="plan-badge">شهري</span>
                        <h3>الخطة الشهرية</h3>
                        <div className="plan-price">1000 <span className="currency">جنيه مصري</span></div>
                        <ul className="plan-features">
                            <li className="plan-feature-offer">أول اشتراك شهري: ٦ شهور مجاناً</li>
                            <li>تجربة مجانية 7 أيام</li>
                            <li>حسابات وطلبات غير محدودة</li>
                            <li>إضافة عدد غير محدود من الموظفين</li>
                            <li>تقارير مالية تفصيلية للمالك</li>
                            <li>دعم فني متميز</li>
                        </ul>
                        <button className="plan-btn featured" onClick={onGetStarted}>اختر الخطة الشهرية</button>
                    </div>
                    <div className="plan-card">
                        <span className="plan-badge">سنوي</span>
                        <h3>الخطة السنوية</h3>
                        <div className="plan-price">9500 <span className="currency">جنيه مصري</span></div>
                        <span className="save-badge">توفير أكثر من 20%</span>
                        <ul className="plan-features">
                            <li>تجربة مجانية 7 أيام</li>
                            <li>كل مميزات الخطة الشهرية</li>
                            <li>توفير كبير مقارنة بالدفع الشهري</li>
                            <li>أولوية الدعم الفني وتحديثات حصرية</li>
                        </ul>
                        <button className="plan-btn" onClick={onGetStarted}>اختر الخطة السنوية</button>
                    </div>
                </div>
                <p className="pricing-fineprint">
                    عرض الست شهور لمرة واحدة لكل نشاط، وبيتضاف بعد تأكيد تحويل أول شهر في الخطة الشهرية، ومش بيتجدد ومش بيتحوّل لخطة تانية.
                </p>
            </section>

            {/* Footer */}
            <footer className="landing-footer">
                <p>© {new Date().getFullYear()} {SITE_NAME}. جميع الحقوق محفوظة.</p>
                <FooterLinks />
                <p className="landing-footer-site"><a href={SITE_URL} dir="ltr">{SITE_URL_TEXT}</a></p>
            </footer>
        </div>
    );
}
