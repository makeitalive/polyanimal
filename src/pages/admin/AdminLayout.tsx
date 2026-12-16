import { NavLink, Outlet } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useAuth } from '@/hooks/useAuth';
import { DemoTag } from '@/components/ui/Badge';
import { Notice } from '@/components/ui/Notice';

const LINKS = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/players', label: 'Players' },
  { to: '/admin/catalog', label: 'Catalog' },
  { to: '/admin/ledger', label: 'Ledger' },
  { to: '/admin/rewards', label: 'Reward pools' },
  { to: '/admin/finance', label: 'Finance' },
  { to: '/admin/memberships', label: 'Memberships' },
  { to: '/admin/audit', label: 'Audit log' },
];

export default function AdminLayout() {
  const { mode } = useAuth();
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-ink text-white"><ShieldCheck className="h-6 w-6" /></span>
        <div><h1 className="font-display text-2xl font-bold leading-tight">Admin dashboard</h1><p className="text-sm text-ink-mute">Players, catalog, ledger, reward pools and finance</p></div>
        {mode === 'demo' && <DemoTag />}
      </div>
      <nav aria-label="Admin sections" className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto rounded-2xl bg-white p-1.5 shadow-card">
        {LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => cn('flex min-h-10 shrink-0 items-center rounded-xl px-4 font-display text-[0.95rem] font-semibold transition', isActive ? 'bg-ink text-white' : 'text-ink-soft hover:bg-leaf-100')}>{l.label}</NavLink>
        ))}
      </nav>
      {mode === 'demo' && <Notice kind="demo" />}
      <Outlet />
    </div>
  );
}
