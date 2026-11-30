import { Moon, RotateCcw, Sun } from 'lucide-react';

export function LogoMark({ size = 34 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="logo-mark">
      <defs>
        <linearGradient id="logoGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <path
        d="M20 3.5 L34.5 11.7 L34.5 28.3 L20 36.5 L5.5 28.3 L5.5 11.7 Z"
        fill="none"
        stroke="url(#logoGrad)"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="20" r="3.6" fill="url(#logoGrad)" />
      <circle cx="20" cy="20" r="8.6" fill="none" stroke="url(#logoGrad)" strokeOpacity="0.55" strokeWidth="1.5" />
    </svg>
  );
}

export default function TopBar({ theme, onToggleTheme, online, total, onReset, busy }) {
  const allOnline = online === total && total > 0;
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand">
          <LogoMark />
          <div className="brand-text">
            <span className="brand-name">Kryvane Mesh</span>
            <span className="brand-sub">encrypted content-addressable store</span>
          </div>
        </div>

        <div className="topbar-actions">
          <span className={`health-pill ${allOnline ? 'ok' : online === 0 ? 'bad' : 'warn'}`}>
            <span className="health-dot" />
            {online}/{total} peers online
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onReset} disabled={!!busy}>
            <RotateCcw size={15} className={busy?.kind === 'reset' ? 'spin' : ''} />
            <span className="hide-sm">Reset network</span>
          </button>
        </div>
      </div>
    </header>
  );
}
