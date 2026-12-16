import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Compass, Crown, Gift, Home, LogOut, PawPrint, Search, ShieldCheck, ShoppingBag, Trees, Trophy, User, Wallet } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useAuth } from '@/hooks/useAuth';
import { useGameQuery } from '@/hooks/useGame';
import { Coins, useAnimatedNumber } from '@/components/game/Money';
import { Avatar } from './Avatar';
import { DemoBar } from './DemoBar';
import { Logo } from './Logo';

const primary: { to: string; label: string; icon: typeof Home; end?: boolean; /** Left out of the phone tab bar (it has room for five). */ desktopOnly?: boolean }[] = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/collection', label: 'Collection', icon: PawPrint },
  { to: '/zoo', label: 'My Zoo', icon: Trees },
  { to: '/play', label: 'Play', icon: Compass },
  { to: '/shop', label: 'Shop', icon: ShoppingBag },
  // On phones the wallet is one tap away from the coin chip in the header and from the account menu.
  { to: '/wallet', label: 'Wallet', icon: Wallet, desktopOnly: true },
];
const secondary = [
  { to: '/rewards', label: 'Rewards', icon: Gift },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/players', label: 'Find players', icon: Search },
  { to: '/membership', label: 'Explorer Plus', icon: Crown },
  { to: '/profile', label: 'Profile', icon: User },
];

function CoinChip() {
  const wallet = useGameQuery('getWallet');
  const n = useAnimatedNumber(wallet.data?.coins ?? 0);
  return (
    <Link to="/wallet" aria-label={`Game Coins: ${wallet.data?.coins ?? 0}`} className="inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-full bg-sun-100 px-3.5 text-ink ring-1 ring-sun-300/70 transition hover:bg-sun-200">
      {wallet.data ? <Coins amount={n} /> : <span className="skeleton h-5 w-12" />}
    </Link>
  );
}

function LevelChip() {
  const profile = useGameQuery('getProfile');
  if (!profile.data) return <span className="skeleton h-10 w-16 rounded-full" />;
  return <span className="inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-full bg-lilac-100 px-3.5 font-display font-semibold text-lilac-600 ring-1 ring-lilac-300/60">Lv {profile.data.level}</span>;
}

function AccountMenu() {
  const { session, isAdmin, signOut } = useAuth();
  const profile = useGameQuery('getProfile');
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const item = 'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-ink-soft hover:bg-leaf-100';
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" aria-label="Account menu" className="flex items-center gap-1 rounded-full p-0.5 pr-1.5 hover:bg-leaf-100">
        <Avatar animalId={profile.data?.avatarAnimalId} name={session?.displayName ?? '?'} size={38} plus={profile.data?.plus} />
        <ChevronDown className="hidden h-4 w-4 text-ink-mute sm:block" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl bg-white p-2 shadow-pop animate-rise">
          <div className="px-3 pb-2 pt-1.5">
            <p className="truncate font-display font-semibold">{session?.displayName}</p>
            <p className="truncate text-xs text-ink-mute">{session?.email ?? (isAdmin ? 'Administrator' : 'Player')}</p>
          </div>
          <button role="menuitem" className={cn(item, 'lg:hidden')} onClick={() => { setOpen(false); nav('/wallet'); }}><Wallet className="h-4 w-4" />Wallet</button>
          {secondary.map((s) => (
            <button key={s.to} role="menuitem" className={item} onClick={() => { setOpen(false); nav(s.to); }}><s.icon className="h-4 w-4" />{s.label}</button>
          ))}
          {isAdmin && <button role="menuitem" className={item} onClick={() => { setOpen(false); nav('/admin'); }}><ShieldCheck className="h-4 w-4" />Admin dashboard</button>}
          <div className="my-1 border-t border-ink/8" />
          <button role="menuitem" className={item} onClick={async () => { setOpen(false); await signOut(); nav('/login'); }}><LogOut className="h-4 w-4" />Sign out</button>
        </div>
      )}
    </div>
  );
}

export function AppShell() {
  const { mode, isAdmin } = useAuth();
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) { window.scrollTo({ top: 0 }); return; }
    // A link like /rewards#estimate: the page is lazy-loaded, so wait (briefly) for the target to exist.
    let tries = 0;
    const timer = window.setInterval(() => {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) { el.scrollIntoView({ block: 'start' }); window.clearInterval(timer); }
      else if (++tries > 30) window.clearInterval(timer);
    }, 100);
    return () => window.clearInterval(timer);
  }, [pathname, hash]);

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    cn('flex items-center gap-3 rounded-2xl px-4 py-2.5 font-display text-[0.95rem] font-semibold transition', isActive ? 'bg-leaf-500 text-white shadow-[0_3px_0_var(--color-leaf-700)]' : 'text-ink-soft hover:bg-leaf-100');

  return (
    <div className="min-h-dvh">
      {mode === 'demo' && <DemoBar />}
      <header className="sticky top-0 z-40 border-b border-ink/5 bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4">
          <Link to="/" aria-label="Poly Animal World home"><Logo small /></Link>
          <div className="flex shrink-0 items-center gap-2">
            <LevelChip />
            <CoinChip />
            <AccountMenu />
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-6 px-4 pb-32 pt-5 lg:pb-12">
        <aside className="sticky top-24 hidden h-fit w-60 shrink-0 space-y-1.5 lg:block" aria-label="Main navigation">
          {primary.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={linkCls}><n.icon className="h-5 w-5" />{n.label}</NavLink>)}
          <div className="my-3 border-t border-ink/8" />
          {secondary.map((n) => <NavLink key={n.to} to={n.to} className={linkCls}><n.icon className="h-5 w-5" />{n.label}</NavLink>)}
          {isAdmin && (<><div className="my-3 border-t border-ink/8" /><NavLink to="/admin" className={linkCls}><ShieldCheck className="h-5 w-5" />Admin</NavLink></>)}
        </aside>
        <main id="main" className="min-w-0 flex-1"><Outlet /></main>
      </div>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-ink/8 bg-white/95 backdrop-blur-md [--pb:0.25rem] lg:hidden" aria-label="Main navigation">
        <ul className="mx-auto grid max-w-lg grid-cols-5 px-1 pt-1.5">
          {primary.filter((n) => !n.desktopOnly).map((n) => (
            <li key={n.to}>
              <NavLink to={n.to} end={n.end} className={({ isActive }) => cn('flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-[0.7rem] font-bold transition', isActive ? 'text-leaf-700' : 'text-ink-mute')}>
                {({ isActive }) => (
                  <>
                    <span className={cn('grid h-8 w-12 place-items-center rounded-full transition', isActive && 'bg-leaf-100')}><n.icon className="h-[1.35rem] w-[1.35rem]" /></span>
                    {n.label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
