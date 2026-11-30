import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronRight, Copy, FolderClosed, HardDrive, Power, Trash2, X } from 'lucide-react';
import { NODE_CAPACITY, buildTree, nodeUsage } from '../lib/mesh';
import { formatBytes, copyText } from '../lib/format';

function TreeNode({ node, depth, plainByHash }) {
  const [open, setOpen] = useState(depth < 2);

  if (node.file) {
    const plain = plainByHash.get(node.file.hash);
    return (
      <div className="tree-file" style={{ paddingLeft: `${8 + depth * 14}px` }}>
        <span className="mono tree-file-hash">{node.name.slice(0, 10)}…</span>
        <span className="mono tree-file-size">{formatBytes(node.file.encSize)}</span>
        {plain ? <span className="tree-file-name" title={plain.name}>{plain.name}</span> : null}
      </div>
    );
  }

  const children = [...node.children.values()].sort(
    (a, b) => (a.file ? 1 : 0) - (b.file ? 1 : 0) || a.name.localeCompare(b.name),
  );

  return (
    <div>
      <button
        type="button"
        className="tree-folder"
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <ChevronRight size={12} className={`tree-chevron ${open ? 'open' : ''}`} />
        <FolderClosed size={13} />
        <span className="mono">{node.name}</span>
      </button>
      {open && children.map((child) => (
        <TreeNode key={child.name} node={child} depth={depth + 1} plainByHash={plainByHash} />
      ))}
    </div>
  );
}

export default function NodeDrawer({ node, onClose, onToggle, onWipe, onCopy }) {
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setConfirming(false);
    setCopied(false);
  }, [node?.port]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!node) return null;

  const usage = nodeUsage(node);
  const ratio = Math.min(1, usage.total / NODE_CAPACITY);
  const tree = buildTree(node.objects);
  const plainByHash = new Map(node.plain.map((entry) => [entry.hash, entry]));

  const handleCopy = async () => {
    const ok = await copyText(node.id);
    if (ok) {
      setCopied(true);
      onCopy?.();
      setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <>
      <motion.div
        className="drawer-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Node ${node.port} details`}
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 320, damping: 34 }}
      >
        <header className="drawer-head">
          <div>
            <div className="drawer-title">
              <span className={`status-dot ${node.online ? 'on' : 'off'}`} />
              <span className="mono drawer-port">:{node.port}</span>
              <span className="chip chip-soft">{node.online ? 'online' : 'offline'}</span>
            </div>
            <p className="drawer-root mono">{node.root}</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close node panel">
            <X size={17} />
          </button>
        </header>

        <div className="drawer-body">
          <section className="drawer-block">
            <p className="drawer-label">Node ID</p>
            <div className="copy-row">
              <code className="mono copy-value">{node.id}</code>
              <button type="button" className="icon-btn tiny" onClick={handleCopy} aria-label="Copy node id">
                <Copy size={13} />
              </button>
            </div>
            {copied ? <p className="copied-note">copied to clipboard</p> : null}
            <p className="drawer-note">
              bootstrap: {node.bootstrap.map((port) => `:${port}`).join(', ')}
            </p>
          </section>

          <section className="drawer-block">
            <div className="drawer-label-row">
              <p className="drawer-label">Storage usage</p>
              <span className="mono">{formatBytes(usage.total)} / {formatBytes(NODE_CAPACITY)}</span>
            </div>
            <div className="usage-bar">
              <span style={{ width: `${Math.max(ratio * 100, usage.total ? 2 : 0)}%` }} />
            </div>
            <div className="usage-split mono">
              <span>{formatBytes(usage.local)} plaintext</span>
              <span>{formatBytes(usage.encrypted)} encrypted</span>
            </div>
          </section>

          <section className="drawer-block">
            <p className="drawer-label">Local plaintext (owner view)</p>
            {node.plain.length ? (
              <ul className="plain-list">
                {node.plain.map((entry) => (
                  <li key={entry.hash}>
                    <HardDrive size={13} />
                    <span className="plain-name">{entry.name}</span>
                    <span className="mono plain-size">{formatBytes(entry.size)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="drawer-empty">No plaintext on this disk.</p>
            )}
          </section>

          <section className="drawer-block">
            <p className="drawer-label">Encrypted store</p>
            <div className="tree">
              {node.objects.length ? (
                <TreeNode node={tree} depth={0} plainByHash={plainByHash} />
              ) : (
                <p className="drawer-empty">Disk is empty — every byte on this node is gone.</p>
              )}
            </div>
          </section>

          <section className="drawer-actions">
            <button type="button" className="btn btn-ghost" onClick={() => onToggle(node.port)}>
              <Power size={15} />
              {node.online ? 'Take offline' : 'Bring online'}
            </button>
            {confirming ? (
              <div className="confirm-row">
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    onWipe(node.port);
                    setConfirming(false);
                  }}
                >
                  Confirm wipe
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button type="button" className="btn btn-danger-soft" onClick={() => setConfirming(true)}>
                <Trash2 size={15} />
                Wipe disk
              </button>
            )}
          </section>
          <p className="drawer-footnote">
            Wiping simulates a house explosion. Files whose origin lost its plaintext can still be
            recovered from replicas with Get → Recover.
          </p>
        </div>
      </motion.aside>
    </>
  );
}
