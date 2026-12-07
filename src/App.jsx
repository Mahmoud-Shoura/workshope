import { useState, useEffect, useRef } from 'react';
import { Layout } from './components/Layout/Layout';
import { Calculator } from './components/Calculator/Calculator';
import { GlassTypeManager } from './components/GlassTypeManager/GlassTypeManager';
import { History } from './components/History/History';
import { Settings } from './components/Settings/Settings';
import { Dashboard } from './components/Dashboard/Dashboard';
import { TodoLog } from './components/TodoLog/TodoLog';
import { DebtBook } from './components/DebtBook/DebtBook';
import { CuttingOptimizer } from './components/CuttingOptimizer/CuttingOptimizer';
import { Inventory } from './components/Inventory/Inventory';
import { PeriodSummary } from './components/Summary/PeriodSummary';
import { SummaryBanner } from './components/Summary/SummaryBanner';
import { ThemeProvider } from './components/ThemeProvider/ThemeProvider';
import { LoginPage } from './components/LoginPage/LoginPage';
import { LandingPage } from './components/LandingPage/LandingPage';
import { SubscriptionBlock } from './components/Subscription/SubscriptionBlock';
import { useGlassStore, GlassStoreProvider } from './hooks/useGlassStore';

// Inner app that has access to the store
function AppContent() {
  const { currentUser, subscription, loading, invitesAccepted, clearInvitesAccepted } = useGlassStore();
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

  const VALID_VIEWS = ['dashboard', 'summary', 'calculator', 'cutting', 'inventory', 'stock', 'history', 'debts', 'todos', 'settings'];

  const getInitialView = () => {
    const hash = window.location.hash.replace('#', '');
    return VALID_VIEWS.includes(hash) ? hash : 'calculator';
  };

  const [currentView, setCurrentView] = useState(getInitialView);

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '');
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
    <SummaryBanner onOpen={() => handleViewChange('summary')} />
    <Layout currentView={currentView} onViewChange={handleViewChange}>
      {currentView === 'dashboard' && <Dashboard onViewChange={handleViewChange} />}
      {currentView === 'summary' && <PeriodSummary onViewChange={handleViewChange} />}
      {currentView === 'calculator' && <Calculator />}
      {currentView === 'inventory' && <GlassTypeManager />}
      {currentView === 'stock' && <Inventory />}
      {currentView === 'history' && <History onViewChange={handleViewChange} />}
      {currentView === 'debts' && <DebtBook />}
      {currentView === 'cutting' && <CuttingOptimizer />}
      {currentView === 'todos' && <TodoLog onViewChange={handleViewChange} />}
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
      </GlassStoreProvider>
    </ThemeProvider>
  );
}

export default App;