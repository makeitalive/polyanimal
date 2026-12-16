import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { FullPageLoading, RequireAdmin, RequireAuth } from '@/components/layout/Guards';
import { PageLoading } from '@/components/ui/States';
import Login from '@/pages/Login';
import Dashboard from '@/pages/Dashboard';

// Everything except login + home is code-split so the first paint stays light on phones.
const Collection = lazy(() => import('@/pages/Collection'));
const AnimalDetail = lazy(() => import('@/pages/AnimalDetail'));
const Zoo = lazy(() => import('@/pages/Zoo'));
const Play = lazy(() => import('@/pages/Play'));
const Shop = lazy(() => import('@/pages/Shop'));
const Membership = lazy(() => import('@/pages/Membership'));
const Wallet = lazy(() => import('@/pages/Wallet'));
const Rewards = lazy(() => import('@/pages/Rewards'));
const Leaderboard = lazy(() => import('@/pages/Leaderboard'));
const Profile = lazy(() => import('@/pages/Profile'));
const Players = lazy(() => import('@/pages/Players'));
const PlayerProfile = lazy(() => import('@/pages/PlayerProfile'));

// Admin area: its own chunks, and only reachable by admins (the server enforces this too).
const AdminLayout = lazy(() => import('@/pages/admin/AdminLayout'));
const AdminOverview = lazy(() => import('@/pages/admin/AdminOverview'));
const AdminPlayers = lazy(() => import('@/pages/admin/AdminPlayers'));
const AdminCatalog = lazy(() => import('@/pages/admin/AdminCatalog'));
const AdminLedger = lazy(() => import('@/pages/admin/AdminLedger'));
const AdminRewards = lazy(() => import('@/pages/admin/AdminRewards'));
const AdminFinance = lazy(() => import('@/pages/admin/AdminFinance'));
const AdminMemberships = lazy(() => import('@/pages/admin/AdminMemberships'));
const AdminAudit = lazy(() => import('@/pages/admin/AdminAudit'));

const page = (el: React.ReactNode) => <Suspense fallback={<PageLoading rows={2} />}>{el}</Suspense>;

export default function App() {
  return (
    <Suspense fallback={<FullPageLoading />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route index element={<Dashboard />} />
            <Route path="collection" element={page(<Collection />)} />
            <Route path="collection/:id" element={page(<AnimalDetail />)} />
            <Route path="zoo" element={page(<Zoo />)} />
            <Route path="play" element={page(<Play />)} />
            <Route path="shop" element={page(<Shop />)} />
            <Route path="membership" element={page(<Membership />)} />
            <Route path="wallet" element={page(<Wallet />)} />
            <Route path="rewards" element={page(<Rewards />)} />
            <Route path="leaderboard" element={page(<Leaderboard />)} />
            <Route path="profile" element={page(<Profile />)} />
            <Route path="players" element={page(<Players />)} />
            <Route path="players/:id" element={page(<PlayerProfile />)} />
            <Route path="admin" element={<RequireAdmin />}>
              <Route element={page(<AdminLayout />)}>
                <Route index element={page(<AdminOverview />)} />
                <Route path="players" element={page(<AdminPlayers />)} />
                <Route path="catalog" element={page(<AdminCatalog />)} />
                <Route path="ledger" element={page(<AdminLedger />)} />
                <Route path="rewards" element={page(<AdminRewards />)} />
                <Route path="finance" element={page(<AdminFinance />)} />
                <Route path="memberships" element={page(<AdminMemberships />)} />
                <Route path="audit" element={page(<AdminAudit />)} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
