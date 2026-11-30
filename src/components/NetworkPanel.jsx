import { Activity, Database, FileStack, Wifi } from 'lucide-react';
import NetworkGraph from './NetworkGraph';
import { NODE_CAPACITY, nodeUsage } from '../lib/mesh';
import { formatBytes } from '../lib/format';

function StatTile({ Icon, label, value, hint }) {
  return (
    <div className="glass stat-tile">
      <span className="stat-icon">
        <Icon size={16} />
      </span>
      <div>
        <p className="stat-label">{label}</p>
        <p className="stat-value">{value}</p>
        {hint ? <p className="stat-hint">{hint}</p> : null}
      </div>
    </div>
  );
}

function NodeCard({ node, onOpen, onToggle }) {
  const usage = nodeUsage(node);
  const ratio = Math.min(1, usage.total / NODE_CAPACITY);
  return (
    <article className={`glass node-card ${node.online ? '' : 'is-offline'}`}>
      <header className="node-card-head">
        <div className="node-card-title">
          <span className={`status-dot ${node.online ? 'on' : 'off'}`} />
          <span className="mono node-card-port">:{node.port}</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={node.online}
          aria-label={`Toggle node ${node.port}`}
          className={`switch ${node.online ? 'on' : ''}`}
          onClick={() => onToggle(node.port)}
        >
          <span className="switch-knob" />
        </button>
      </header>

      <p className="node-card-id mono">{node.id}</p>

      <div className="usage">
        <div className="usage-head">
          <span>disk</span>
          <span className="mono">{formatBytes(usage.total)} / {formatBytes(NODE_CAPACITY)}</span>
        </div>
        <div className="usage-bar">
          <span style={{ width: `${Math.max(ratio * 100, usage.total ? 2 : 0)}%` }} />
        </div>
      </div>

      <footer className="node-card-foot">
        <span className="mono">{node.objects.length} objects</span>
        <button type="button" className="btn btn-tiny" onClick={() => onOpen(node.port)}>
          Inspect
        </button>
      </footer>
    </article>
  );
}

export default function NetworkPanel({
  nodes,
  files,
  blobs,
  transfer,
  selectedPort,
  onSelectNode,
  onToggleNode,
}) {
  const online = nodes.filter((n) => n.online).length;
  const encBytes = Object.values(blobs).reduce((sum, b) => sum + b.encSize, 0);
  const replicaTotal = files.reduce(
    (sum, f) => sum + nodes.filter((n) => n.objects.some((o) => o.hash === f.hash)).length,
    0,
  );
  const avgReplicas = files.length ? (replicaTotal / files.length).toFixed(1) : '0.0';

  return (
    <div className="stack">
      <section className="stat-grid">
        <StatTile
          Icon={Wifi}
          label="Peers online"
          value={`${online}/${nodes.length}`}
          hint={online === nodes.length ? 'full mesh' : 'degraded mesh'}
        />
        <StatTile Icon={FileStack} label="Objects stored" value={files.length} hint="content-addressed" />
        <StatTile Icon={Activity} label="Avg replicas" value={avgReplicas} hint="per object" />
        <StatTile Icon={Database} label="Encrypted on disk" value={formatBytes(encBytes)} hint="all peers" />
      </section>

      <section className="glass graph-card">
        <header className="card-head">
          <div>
            <h2>Mesh topology</h2>
            <p className="card-sub">5 peers · bootstrap gossip · encrypted replication</p>
          </div>
          <div className="legend">
            <span><i className="lg-dot on" />online</span>
            <span><i className="lg-dot off" />offline</span>
            <span><i className="lg-line" />bootstrap</span>
          </div>
        </header>

        <div className="graph-stage">
          <NetworkGraph
            nodes={nodes}
            transfer={transfer}
            selectedPort={selectedPort}
            onSelect={onSelectNode}
          />

          {transfer && (
            <div className="transfer-card">
              <div className="transfer-top">
                <span className="transfer-kind">
                  {transfer.kind === 'replicate' ? 'replicating' : 'streaming back'}
                </span>
                <span className="mono transfer-bytes">
                  {formatBytes(transfer.bytes)} / {formatBytes(transfer.total)}
                </span>
              </div>
              <p className="transfer-label mono">{transfer.label}</p>
              <div className="progress">
                <span style={{ width: `${Math.min(100, (transfer.bytes / Math.max(1, transfer.total)) * 100)}%` }} />
              </div>
            </div>
          )}
        </div>

        <p className="graph-hint">
          Click a node to open its disk. Packets animate while an object streams between peers.
        </p>
      </section>

      <section className="node-grid">
        {nodes.map((node) => (
          <NodeCard key={node.id} node={node} onOpen={onSelectNode} onToggle={onToggleNode} />
        ))}
      </section>
    </div>
  );
}
