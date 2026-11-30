import { motion } from 'framer-motion';
import { FolderClosed, Network, ShieldCheck, Terminal } from 'lucide-react';

const TABS = [
  { id: 'network', label: 'Network', Icon: Network },
  { id: 'files', label: 'Files', Icon: FolderClosed },
  { id: 'inspector', label: 'Inspector', Icon: ShieldCheck },
  { id: 'console', label: 'Console', Icon: Terminal },
];

export default function Tabs({ tab, onChange, fileCount, eventCount }) {
  return (
    <div className="tabs-wrap">
      <div className="tabs" role="tablist" aria-label="Dashboard sections">
        {TABS.map(({ id, label, Icon }) => {
          const active = tab === id;
          const badge = id === 'files' ? fileCount : id === 'console' ? eventCount : null;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`panel-${id}`}
              id={`tab-${id}`}
              className={`tab ${active ? 'is-active' : ''}`}
              onClick={() => onChange(id)}
            >
              {active && (
                <motion.span
                  layoutId="tabGlow"
                  className="tab-indicator"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />
              )}
              <Icon size={15} />
              <span>{label}</span>
              {badge ? <span className="tab-badge">{badge}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
