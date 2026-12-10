import { useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { Spinner } from './components/ui';
import { useAuth } from './context/AuthContext';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Signup from './pages/Signup';
import Dashboard from './pages/Dashboard';
import Explore from './pages/Explore';
import OpportunityDetail from './pages/OpportunityDetail';
import Saved from './pages/Saved';
import Tracker from './pages/Tracker';
import Deadlines from './pages/Deadlines';
import ProfilePage from './pages/Profile';
import Settings from './pages/Settings';
import Admin from './pages/Admin';
import ImportOpportunity from './pages/ImportOpportunity';
import NotFound from './pages/NotFound';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading your workspace…
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (user && user.role !== 'admin') {
      // Non-admins get a clear message rather than a blank screen.
      navigate('/app', { replace: true });
    }
  }, [user, navigate]);
  if (!user || user.role !== 'admin') return null;
  return <>{children}</>;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />

        <Route
          path="/app"
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="explore" element={<Explore />} />
          <Route path="opportunities/:slug" element={<OpportunityDetail />} />
          <Route path="import" element={<ImportOpportunity />} />
          <Route path="saved" element={<Saved />} />
          <Route path="tracker" element={<Tracker />} />
          <Route path="deadlines" element={<Deadlines />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="settings" element={<Settings />} />
          <Route
            path="admin"
            element={
              <RequireAdmin>
                <Admin />
              </RequireAdmin>
            }
          />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}
