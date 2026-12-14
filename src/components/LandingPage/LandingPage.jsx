import React from 'react';
import './LandingPage.css';
import { Ruler, Wallet, Users, RefreshCw, Check } from 'lucide-react';
import { SITE_NAME, SITE_URL, SITE_URL_TEXT } from '../../utils/site';
import FooterLinks from '../../legal/FooterLinks.jsx';

export function LandingPage({ onGetStarted }) {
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
            <section className="landing-hero">
                <div className="landing-hero-content">
                    <span className="landing-badge">ابدأ مجاناً لمدة 7 أيام بدون كارت ائتمان</span>
                    <h1 className="landing-title">إدارة النشاط التجاري والورش <br /><span className="text-gradient">والشركات والمؤسسات في مكان واحد</span></h1>
                    <p className="landing-subtitle">
                        نظام واحد لإدارة النشاط التجاري وإدارة الورش وإدارة الشركات والمؤسسات وإدارة النشاطات: حساب المساحات، فواتير تتبعت على واتساب، عربون ومتبقي لكل عميل، مخزون وتقطيع خامات، وأرباحك اليومية. بيشتغل من الموبايل والكمبيوتر.</p>
                    <div className="landing-cta-group">
                        <button className="landing-cta-primary" onClick={onGetStarted}>ابدأ التجربة المجانية الآن ←</button>
                        <a href="#plans" className="landing-cta-secondary">مشاهدة خطط الأسعار</a>
                    </div>
                </div>

                <div className="landing-hero-visual" aria-hidden="true">
                    <div className="hero-demo">
                        <div className="hero-stage">
                        <div className="hero-scene scene-1">
                            <div className="hd-head"><span className="hd-dot" />حاسبة المقاسات</div>
                            <div className="hd-row"><span className="hd-dim" dir="ltr">100 × 80 × 2</span><span className="hd-val">1.60 م²</span></div>
                            <div className="hd-row"><span className="hd-dim" dir="ltr">120 × 60 × 1</span><span className="hd-val">0.72 م²</span></div>
                            <div className="hd-total"><span>المساحة</span><strong>2.32 م²</strong></div>
                            <div className="hd-total hd-money"><span>الإجمالي</span><strong>1,000 ج.م</strong></div>
                        </div>
                        <div className="hero-scene scene-2">
                            <div className="hd-head"><span className="hd-dot" />فاتورة 1008</div>
                            <div className="hd-row"><span>الإجمالي</span><span className="hd-val">1,000 ج.م</span></div>
                            <div className="hd-row"><span>العربون</span><span className="hd-val">300 ج.م</span></div>
                            <div className="hd-row"><span>المتبقي</span><span className="hd-val hd-rem">700 ج.م</span></div>
                            <div className="hd-wa"><Check size={15} strokeWidth={3} aria-hidden="true" /> اتبعتت على واتساب</div>
                        </div>
                        <div className="hero-scene scene-3">
                            <div className="hd-head"><span className="hd-dot" />تقطيع الخامات</div>
                            <div className="hd-sheet">
                                <span className="hd-piece p1" />
                                <span className="hd-piece p2" />
                                <span className="hd-offcut">فاضلة</span>
                            </div>
                            <div className="hd-row hd-stock"><span>المخزون</span><span className="hd-val">متبقي 12 لوح</span></div>
                        </div>
                        </div>
                    </div>
                </div>
            </section>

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
