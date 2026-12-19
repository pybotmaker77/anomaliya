import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminAuthProvider } from './auth/AdminAuth';
import { RequireAdmin } from './auth/RequireAdmin';
import { Layout } from './components/Layout';
import { ContractsPage } from './pages/ContractsPage';
import { ContractDetailPage } from './pages/ContractDetailPage';
import { DashboardPage } from './pages/DashboardPage';
import { EntitlementsPage } from './pages/EntitlementsPage';
import { EventsPage } from './pages/EventsPage';
import { KnowledgePage } from './pages/KnowledgePage';
import { LoginPage } from './pages/LoginPage';
import { ModerationPage } from './pages/ModerationPage';
import { TensPage } from './pages/TensPage';
import { UsersPage } from './pages/UsersPage';

export function App() {
  return (
    <AdminAuthProvider>
      <Routes>
        {/* Публичный маршрут: вход оператора (email/password через Supabase Auth). */}
        <Route path="/login" element={<LoginPage />} />
        {/* Защищённая часть админки: без сессии RequireAdmin редиректит на /login. */}
        <Route
          element={
            <RequireAdmin>
              <Layout />
            </RequireAdmin>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="moderation" element={<ModerationPage />} />
          <Route path="entitlements" element={<EntitlementsPage />} />
          <Route path="contracts" element={<ContractsPage />} />
          <Route path="contracts/:id" element={<ContractDetailPage />} />
          <Route path="tens" element={<TensPage />} />
          <Route path="events" element={<EventsPage />} />
          <Route path="knowledge" element={<KnowledgePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </AdminAuthProvider>
  );
}
