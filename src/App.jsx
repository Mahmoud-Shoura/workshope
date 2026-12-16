import { useState, useEffect, useRef } from 'react';
import { Layout } from './components/Layout/Layout';
import { Calculator } from './components/Calculator/Calculator';
import { GlassTypeManager } from './components/GlassTypeManager/GlassTypeManager';
import { History } from './components/History/History';
import { Settings } from './components/Settings/Settings';
import { Dashboard } from './components/Dashboard/Dashboard';
import { TodoLog } from './components/TodoLog/TodoLog';
import { Wages } from './components/Wages/Wages';
import { DebtBook } from './components/DebtBook/DebtBook';
import { CuttingOptimizer } from './components/CuttingOptimizer/CuttingOptimizer';
import { Inventory } from './components/Inventory/Inventory';
import { PeriodSummary } from './components/Summary/PeriodSummary';
import { SummaryBanner } from './components/Summary/SummaryBanner';
import { ThemeProvider } from './components/ThemeProvider/ThemeProvider';
import { LoginPage } from './components/LoginPage/LoginPage';
import { LandingPage } from './components/LandingPage/LandingPage';
import LegalPage from './legal/LegalPage.jsx';
import { LEGAL_SLUGS } from './legal/legalContent.js';
import { SubscriptionBlock } from './components/Subscription/SubscriptionBlock';
import { TaxCalculatorPage } from './components/TaxCalculator/TaxCalculator';
import { useGlassStore, GlassStoreProvider } from './hooks/useGlassStore';
import { useCuttingEnabled } from './utils/workshopPrefs';

// Inner app that has access to the store
function AppContent() {
  const { currentUser, subscription, loading, invitesAccepted, clearInvitesAccepted, activeWorkshop } = useGlassStore();
  // صفحة التقطيع ممكن تتقفل من الإعدادات (مقفولة افتراضياً)
  const { enabled: cuttingEnabled, ready: cuttingReady } = useCuttingEnabled(activeWorkshop?.id);
  const [showAuth, setShowAuth] = useState(false);
  const wasLoggedIn = useRef(false);

  // لما المستخدم يسجل خروج، ارجع للاندنج بيدج
  useEffect(() => {
    if (currentUser) {
      wasLoggedIn.current = true;
    } else if (wasLoggedIn.current) {
      wasLoggedIn.current = false;
      setShowAuth(false);
    }
  }, [currentUser]);

  const VALID_VIEWS = ['dashboard', 'summary', 'calculator', 'tax', 'cutting', 'inventory', 'stock', 'history', 'debts', 'todos', 'wages', 'settings'];

  const getInitialView = () => {
    const hash = window.location.hash.replace('#', '').split('?')[0];
    return VALID_VIEWS.includes(hash) ? hash : 'calculator';
  };

  const [currentView, setCurrentView] = useState(getInitialView);

  useEffect(() => {
    const handleHashChange = () => {
      // الهاش ممكن يكون فيه باراميترز زي #history?c=اسم العميل، والصفحة هي الجزء الأول بس
      const hash = window.location.hash.replace('#', '').split('?')[0];
      // الشروط والخصوصية والاسترجاع بتفتح فوق التطبيق، مش صفحات جواه
      if (LEGAL_SLUGS.includes(hash)) return;
      if (VALID_VIEWS.includes(hash)) {
        setCurrentView(hash);
      } else if (!hash) {
        setCurrentView('calculator');
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    if (!window.location.hash) {
      window.location.hash = 'calculator';
    }
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleViewChange = (view) => {
    window.location.hash = view;
    setCurrentView(view);
  };

  // لو التقطيع مقفول، أي محاولة تفتحه بترجع للحاسبة
  useEffect(() => {
    if (cuttingReady && !cuttingEnabled && currentView === 'cutting') {
      window.location.hash = 'dashboard';
      setCurrentView('dashboard');
    }
  }, [cuttingReady, cuttingEnabled, currentView]);

  if (loading) {
    return (
      <div style={{
        background: '#0f172a',
        height: '100vh',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        color: '#fff',
        fontFamily: 'sans-serif'
      }}>
        <h2>جاري تحميل البيانات...</h2>
      </div>
    );
  }

  // Show landing page if not logged in and hasn't clicked "Get Started"
  if (!currentUser) {
    if (!showAuth) {
      return <LandingPage onGetStarted={() => setShowAuth(true)} />;
    }
    return <LoginPage />;
  }

  // VIP / Admin emails list for lifetime trial access
  const VIP_EMAILS = ['mahmoudhameidshoura@gmail.com'];
  const isVipUser = currentUser?.email && VIP_EMAILS.includes(currentUser.email.toLowerCase());

  // If subscription has expired, prompt to pay
  if (subscription?.status === 'expired' && !isVipUser) {
    return <SubscriptionBlock />;
  }

  return (
    <>
      {invitesAccepted > 0 && (
        <div style={{
          position: 'fixed',
          top: '12px',
          insetInlineStart: '50%',
          transform: 'translateX(50%)',
          zIndex: 2000,
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          background: '#16a34a',
          color: '#fff',
          padding: '10px 18px',
          borderRadius: '10px',
          boxShadow: '0 6px 24px rgba(0,0,0,0.25)',
          fontSize: '14px',
          fontWeight: 600,
        }}>
          <span>تم قبول دعوتك وانضممت للفريق بنجاح.</span>
          <button
            onClick={clearInvitesAccepted}
            style={{
              background: 'rgba(255,255,255,0.2)',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              padding: '4px 12px',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            حسناً
          </button>
        </div>
      )}
    <Layout currentView={currentView} onViewChange={handleViewChange}>
      <SummaryBanner onOpen={() => handleViewChange('summary')} />
      {currentView === 'dashboard' && <Dashboard onViewChange={handleViewChange} />}
      {currentView === 'summary' && <PeriodSummary onViewChange={handleViewChange} />}
      {currentView === 'calculator' && <Calculator />}
      {currentView === 'tax' && <TaxCalculatorPage />}
      {currentView === 'inventory' && <GlassTypeManager />}
      {currentView === 'stock' && <Inventory />}
      {currentView === 'history' && <History onViewChange={handleViewChange} />}
      {currentView === 'debts' && <DebtBook />}
      {currentView === 'cutting' && cuttingEnabled && <CuttingOptimizer />}
      {currentView === 'todos' && <TodoLog onViewChange={handleViewChange} />}
      {currentView === 'wages' && <Wages />}
      {currentView === 'settings' && <Settings />}
    </Layout>
    </>
  );
}

function App() {
  return (
    <ThemeProvider>
      <GlassStoreProvider>
        <AppContent />
        <LegalPage />
      </GlassStoreProvider>
    </ThemeProvider>
  );
}

export default App;