import React from 'react';
import { LayoutDashboard, Calculator, Menu, History, Moon, Sun, LogOut, Settings, BarChart3, CheckSquare, Wallet, Scissors, Package, ChevronDown, Check, MoreHorizontal, PieChart, Percent, Banknote } from 'lucide-react';
import { useTheme } from '../ThemeProvider/ThemeProvider';
import { useGlassStore } from '../../hooks/useGlassStore';
import { newSummaryInfo } from '../../utils/summary';
import { useCuttingEnabled } from '../../utils/workshopPrefs';
import './Layout.css';

// Declare NavItem as a static helper component outside of Layout to comply with react-hooks/static-components
function NavItem({ view, icon: Icon, label, currentView, onViewChange, setSidebarOpen, badge }) {
    return (
        <button
            onClick={() => {
                onViewChange(view);
                setSidebarOpen(false);
            }}
            className={`layout-nav-item ${currentView === view ? 'active' : ''}`}
        >
            <Icon size={20} />
            {label}
            {badge ? <span className="layout-nav-dot" aria-label="جديد" /> : null}
        </button>
    );
}

export function Layout({ children, currentView, onViewChange }) {
    const [isSidebarOpen, setSidebarOpen] = React.useState(false);
    const { theme, toggleTheme } = useTheme();
    const { printSettings, logoutUser, userRole, activeWorkshop, userWorkshops, switchWorkshop, orders = [] } = useGlassStore();
    const [exitConfirmCount, setExitConfirmCount] = React.useState(0);
    const [showExitToast, setShowExitToast] = React.useState(false);
    const [switcherOpen, setSwitcherOpen] = React.useState(false);
    const [switching, setSwitching] = React.useState(false);
    // صفحة التقطيع بتظهر في القائمة بس لو مفعّلة من الإعدادات
    const { enabled: cuttingEnabled } = useCuttingEnabled(activeWorkshop?.id);

    // بادچ «ملخص جديد» على زرار الملخص
    const [hasNewSummary, setHasNewSummary] = React.useState(false);
    React.useEffect(() => {
        const refresh = () => setHasNewSummary(!!newSummaryInfo(activeWorkshop?.id, orders));
        refresh();
        window.addEventListener('summary-seen', refresh);
        window.addEventListener('hashchange', refresh);
        return () => {
            window.removeEventListener('summary-seen', refresh);
            window.removeEventListener('hashchange', refresh);
        };
    }, [activeWorkshop?.id, orders]);

    const ROLE_AR = { owner: 'مالك', accountant: 'محاسب', employee: 'عامل' };
    const hasMultipleWorkshops = (userWorkshops || []).length > 1;

    const handleSwitchWorkshop = async (workshopId) => {
        if (switching) return;
        setSwitching(true);
        await switchWorkshop(workshopId);
        setSwitching(false);
        setSwitcherOpen(false);
        setSidebarOpen(false);
    };

    React.useEffect(() => {
        if (exitConfirmCount > 0) {
            const timer = setTimeout(() => {
                setExitConfirmCount(0);
                setShowExitToast(false);
            }, 2000);
            return () => clearTimeout(timer);
        }
    }, [exitConfirmCount]);

    const handleExit = async () => {
        if (exitConfirmCount === 0) {
            setExitConfirmCount(1);
            setShowExitToast(true);
        } else {
            setShowExitToast(false);
            setExitConfirmCount(0);
            try {
                await logoutUser();
            } catch (err) {
                console.error('Logout failed:', err);
            }
            window.location.hash = ''; // نظّف الـ hash
        }
    };

    return (
        <div className="layout-container">
            {/* Mobile Overlay */}
            <div
                className={`layout-overlay ${isSidebarOpen ? 'active' : ''}`}
                onClick={() => setSidebarOpen(false)}
            />

            {/* Sidebar */}
            <aside className={`layout-sidebar ${isSidebarOpen ? 'open' : ''}`}>
                <div className="layout-sidebar-header">
                    {hasMultipleWorkshops ? (
                        <button
                            className="ws-switcher-btn"
                            onClick={() => setSwitcherOpen(v => !v)}
                            disabled={switching}
                        >
                            <span className="ws-switcher-name">
                                {activeWorkshop?.name || printSettings?.workshop_name || 'نظام إدارة الأعمال'}
                            </span>
                            <ChevronDown size={16} className={`ws-switcher-chevron ${switcherOpen ? 'open' : ''}`} />
                        </button>
                    ) : (
                        printSettings?.workshop_name || 'نظام إدارة الأعمال'
                    )}
                </div>
                {hasMultipleWorkshops && switcherOpen && (
                    <div className="ws-switcher-menu">
                        {userWorkshops.map(w => (
                            <button
                                key={w.workshop_id}
                                className={`ws-switcher-item ${w.workshop_id === activeWorkshop?.id ? 'active' : ''}`}
                                onClick={() => handleSwitchWorkshop(w.workshop_id)}
                                disabled={switching}
                            >
                                <span className="ws-switcher-item-name">{w.name || 'نشاط'}</span>
                                <span className="ws-switcher-item-role">{ROLE_AR[w.role] || w.role}</span>
                                {w.workshop_id === activeWorkshop?.id && <Check size={16} className="ws-switcher-check" />}
                            </button>
                        ))}
                    </div>
                )}
                <div className="layout-sidebar-nav">
                    <NavItem
                        view="dashboard"
                        icon={BarChart3}
                        label="لوحة الإحصائيات"
                        currentView={currentView}
                        onViewChange={onViewChange}
                        setSidebarOpen={setSidebarOpen}
                    />
                    <NavItem
                        view="summary"
                        icon={PieChart}
                        label="ملخص الفترة"
                        currentView={currentView}
                        onViewChange={onViewChange}
                        setSidebarOpen={setSidebarOpen}
                        badge={hasNewSummary}
                    />
                    <NavItem
                        view="calculator"
                        icon={Calculator}
                        label="الحاسبة"
                        currentView={currentView}
                        onViewChange={onViewChange}
                        setSidebarOpen={setSidebarOpen}
                    />
                    <NavItem
                        view="tax"
                        icon={Percent}
                        label="الزكاة والضريبة"
                        currentView={currentView}
                        onViewChange={onViewChange}
                        setSidebarOpen={setSidebarOpen}
                    />
                    {cuttingEnabled && (
                        <NavItem
                            view="cutting"
                            icon={Scissors}
                            label="تقطيع الخامات"
                            currentView={currentView}
                            onViewChange={onViewChange}
                            setSidebarOpen={setSidebarOpen}
                        />
                    )}
                    <NavItem
                        view="inventory"
                        icon={LayoutDashboard}
                        label="المخزن"
                        currentView={currentView}
                        onViewChange={onViewChange}
                        setSidebarOpen={setSidebarOpen}
                    />
                    <NavItem
                        view="stock"
                        icon={Package}
                        label="المخزون"
                        currentView={currentView}
                        onViewChange={onViewChange}
                        setSidebarOpen={setSidebarOpen}
                    />
                    <NavItem
                        view="history"
                        icon={History}
                        label="السجل"
                        currentView={currentView}
                        onViewChange={onViewChange}
                        setSidebarOpen={setSidebarOpen}
                    />
                    {userRole !== 'employee' && (
                        <NavItem
                            view="debts"
                            icon={Wallet}
                            label="دفتر الديون"
                            currentView={currentView}
                            onViewChange={onViewChange}
                            setSidebarOpen={setSidebarOpen}
                        />
                    )}
                    <NavItem
                        view="todos"
                        icon={CheckSquare}
                        label="سجل المهام"
                        currentView={currentView}
                        onViewChange={onViewChange}
                        setSidebarOpen={setSidebarOpen}
                    />
                    {userRole !== 'employee' && (
                        <NavItem
                            view="wages"
                            icon={Banknote}
                            label="أجور العاملين"
                            currentView={currentView}
                            onViewChange={onViewChange}
                            setSidebarOpen={setSidebarOpen}
                        />
                    )}
                    <NavItem
                        view="settings"
                        icon={Settings}
                        label="الإعدادات"
                        currentView={currentView}
                        onViewChange={onViewChange}
                        setSidebarOpen={setSidebarOpen}
                    />
                    <button
                        onClick={handleExit}
                        className={`layout-nav-item exit-btn ${exitConfirmCount > 0 ? 'confirming' : ''}`}
                    >
                        <LogOut size={20} />
                        خروج
                    </button>
                </div>

                <div className="layout-sidebar-footer">
                    <button
                        onClick={toggleTheme}
                        className="layout-nav-item"
                    >
                        {theme === 'light' ? (
                            <>
                                <Moon size={20} />
                                الوضع الليلي
                            </>
                        ) : (
                            <>
                                <Sun size={20} />
                                الوضع النهاري
                            </>
                        )}
                    </button>
                </div>
            </aside>

            {/* Main Content */}
            <main className="layout-main">
                <header className="layout-mobile-header">
                    <button onClick={() => setSidebarOpen(true)}>
                        <Menu size={24} />
                    </button>
                    <span>
                        {currentView === 'dashboard' && 'لوحة الإحصائيات'}
                        {currentView === 'calculator' && 'الحاسبة'}
                        {currentView === 'tax' && 'الزكاة والضريبة'}
                        {currentView === 'inventory' && 'المخزن'}
                        {currentView === 'stock' && 'المخزون'}
                        {currentView === 'history' && 'السجل'}
                        {currentView === 'debts' && 'دفتر الديون'}
                        {currentView === 'cutting' && 'تقطيع الخامات'}
                        {currentView === 'todos' && 'سجل المهام'}
                        {currentView === 'wages' && 'أجور العاملين'}
                        {currentView === 'settings' && 'الإعدادات'}
                    </span>
                </header>

                <div className="layout-content">
                    {children}
                </div>
            </main>


            {/* Mobile bottom tab bar */}
            <nav className="layout-bottom-nav" aria-label="التنقل السريع">
                {[
                    { view: 'calculator', icon: Calculator, label: 'الحاسبة' },
                    { view: 'history', icon: History, label: 'السجل' },
                    { view: 'cutting', icon: Scissors, label: 'التقطيع' },
                    { view: 'dashboard', icon: BarChart3, label: 'الإحصائيات' },
                ].filter(({ view }) => view !== 'cutting' || cuttingEnabled).map(({ view, icon: Icon, label }) => (
                    <button
                        key={view}
                        onClick={() => { onViewChange(view); setSidebarOpen(false); window.scrollTo({ top: 0 }); }}
                        className={`layout-bottom-item ${currentView === view ? 'active' : ''}`}
                    >
                        <Icon size={22} />
                        <span>{label}</span>
                    </button>
                ))}
                <button
                    onClick={() => setSidebarOpen(true)}
                    className={`layout-bottom-item ${['inventory', 'stock', 'debts', 'todos', 'wages', 'settings', 'summary', 'tax'].includes(currentView) ? 'active' : ''}`}
                >
                    <MoreHorizontal size={22} />
                    <span>المزيد</span>
                </button>
            </nav>

            {/* Exit confirmation toast */}
            {showExitToast && (
                <div className="layout-exit-toast">
                    اضغط مرة أخرى لتسجيل الخروج
                </div>
            )}
        </div>
    );
}