import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, UtensilsCrossed, Plus, Dumbbell, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import { useRef, useEffect, useCallback } from 'react';

const TAB_ROOTS = ['/home', '/workouts', '/track', '/nutrition', '/plan'];

const navItems = [
  { path: '/home', icon: Home, label: 'Home' },
  { path: '/workouts', icon: Dumbbell, label: 'Train' },
  { path: '/track', icon: Plus, label: 'Track', isCenter: true },
  { path: '/nutrition', icon: UtensilsCrossed, label: 'Nutrition' },
  { path: '/plan', icon: Sparkles, label: 'Plan' },
];

const APP_ROUTES = [
  '/home', '/plan', '/track', '/insights', '/goals', '/profile', '/meals',
  '/workouts', '/recovery', '/nutrition', '/customize', '/log-food', '/my-week',
  '/tracking-history', '/personalize', '/onboarding', '/workout-session', '/progress', '/billing',
];

function getTabRoot(pathname) {
  if (pathname === '/') return '/home';
  return TAB_ROOTS.find(r => pathname.startsWith(r)) || null;
}

export default function AppShell({ children }) {
  const location = useLocation();
  const navigate = useNavigate();

  // scrollPositions[tabRoot] = scrollTop
  const scrollPositions = useRef({});
  // Per-tab history stacks: { [tabRoot]: string[] }
  const tabHistories = useRef({});
  const mainRef = useRef(null);
  const prevTabRef = useRef(null);

  const isAppRoute = location.pathname === '/' || APP_ROUTES.some(r => location.pathname.startsWith(r));
  const hideNav = location.pathname.startsWith('/workout-session');
  const currentTab = getTabRoot(location.pathname);

  // Save scroll position of outgoing tab, restore for incoming tab
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;

    const prevTab = prevTabRef.current;

    // Save outgoing tab scroll
    if (prevTab && prevTab !== currentTab) {
      scrollPositions.current[prevTab] = el.scrollTop;
    }

    // Restore incoming tab scroll
    if (currentTab) {
      const saved = scrollPositions.current[currentTab] ?? 0;
      // Use rAF to ensure DOM has painted before restoring
      requestAnimationFrame(() => { el.scrollTop = saved; });
    }

    prevTabRef.current = currentTab;
  }, [location.pathname, currentTab]);

  // Track per-tab history so tapping an active tab pops back to root
  useEffect(() => {
    if (!currentTab) return;
    const stack = tabHistories.current[currentTab] || [];
    // Push if it's a new path
    if (stack[stack.length - 1] !== location.pathname) {
      tabHistories.current[currentTab] = [...stack, location.pathname];
    }
  }, [location.pathname, currentTab]);

  const handleTabPress = useCallback((path) => {
    const isActive = location.pathname === path || location.pathname.startsWith(path + '/');

    if (isActive) {
      // Tap active tab → go back to root of this tab
      const stack = tabHistories.current[path] || [];
      if (stack.length > 1) {
        // Reset stack and navigate to root
        tabHistories.current[path] = [path];
        scrollPositions.current[path] = 0;
        navigate(path, { replace: true });
      } else {
        // Already at root — scroll to top
        if (mainRef.current) mainRef.current.scrollTop = 0;
        scrollPositions.current[path] = 0;
      }
    } else {
      navigate(path);
    }
  }, [location.pathname, navigate]);

  if (!isAppRoute) return children;

  return (
    <div className="min-h-screen font-inter flex flex-col max-w-md mx-auto relative" style={{ background: '#f6f2e8', overscrollBehavior: 'none' }}>
      <main ref={mainRef} className={`flex-1 overflow-y-auto ${hideNav ? 'safe-bottom' : 'pb-24'}`} style={{ overscrollBehavior: 'none' }}>
        {children}
      </main>

      {/* Bottom Navigation */}
      {!hideNav && (
        <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md glass-nav z-50 pb-safe">
          <div className="flex items-center justify-around px-2 py-3">
            {navItems.map(({ path, icon: Icon, label, isCenter }) => {
              const isActive = location.pathname === path || (!isCenter && location.pathname.startsWith(path + '/'));

              if (isCenter) {
                return (
                  <button key={path} onClick={() => handleTabPress(path)} className="relative flex flex-col items-center">
                    <motion.div
                      whileTap={{ scale: 0.92 }}
                      className="w-12 h-12 rounded-2xl flex items-center justify-center -mt-4"
                      style={{
                        background: isActive ? '#c8e000' : '#edeae2',
                        border: isActive ? 'none' : '1px solid #ddd6c8',
                        boxShadow: isActive ? '0 4px 20px rgba(200,224,0,0.45), 0 1px 4px rgba(200,224,0,0.2)' : '0 1px 4px rgba(20,22,19,0.08)',
                      }}
                    >
                      <Icon size={20} style={{ color: isActive ? '#141613' : '#91968e' }} />
                    </motion.div>
                    <span className="text-[10px] mt-1" style={{ color: '#91968e' }}>{label}</span>
                  </button>
                );
              }

              return (
                <button key={path} onClick={() => handleTabPress(path)} className="relative flex flex-col items-center min-w-[44px] min-h-[44px] justify-center">
                  <motion.div whileTap={{ scale: 0.85 }} className="flex flex-col items-center">
                    {isActive && (
                      <motion.div
                        layoutId="nav-aura"
                        className="absolute inset-0 rounded-full"
                        style={{ background: 'rgba(200,224,0,0.12)' }}
                      />
                    )}
                    <Icon size={22} style={{ color: isActive ? '#6b8600' : '#a09a90' }} />
                    <span className="text-[10px] mt-1 font-medium" style={{ color: isActive ? '#6b8600' : '#a09a90' }}>
                      {label}
                    </span>
                  </motion.div>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}