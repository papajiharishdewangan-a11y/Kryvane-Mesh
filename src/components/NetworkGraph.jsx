import { motion } from 'framer-motion';
import { NODE_CAPACITY, nodeUsage } from '../lib/mesh';

const POS = {
  3000: { x: 450, y: 108 },
  4000: { x: 772, y: 268 },
  5000: { x: 636, y: 468 },
  7000: { x: 264, y: 468 },
  9000: { x: 128, y: 268 },
};

const EDGES = [
  [3000, 4000],
  [3000, 5000],
  [4000, 9000],
  [5000, 7000],
  [7000, 9000],
  [9000, 3000],
];

export default function NetworkGraph({ nodes, transfer, selectedPort, onSelect }) {
  const byPort = (port) => nodes.find((n) => n.port === port);

  return (
    <div className="graph-wrap">
      <svg className="graph" viewBox="0 0 900 560" role="img" aria-label="Mesh topology of five peer nodes">
        <defs>
          <linearGradient id="edgeGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8B5CF6" stopOpacity="0.75" />
            <stop offset="1" stopColor="#22D3EE" stopOpacity="0.75" />
          </linearGradient>
          <linearGradient id="nodeGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8B5CF6" />
            <stop offset="1" stopColor="#22D3EE" />
          </linearGradient>
          <linearGradient id="meterGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#A78BFA" />
            <stop offset="1" stopColor="#22D3EE" />
          </linearGradient>
          <radialGradient id="haloGrad">
            <stop offset="0" stopColor="#8B5CF6" stopOpacity="0.4" />
            <stop offset="1" stopColor="#8B5CF6" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="packetGrad">
            <stop offset="0" stopColor="#FFFFFF" />
            <stop offset="1" stopColor="#67E8F9" />
          </radialGradient>
        </defs>

        {EDGES.map(([a, b]) => {
          const A = POS[a];
          const B = POS[b];
          const live = byPort(a)?.online && byPort(b)?.online;
          return (
            <g key={`${a}-${b}`}>
              <line
                x1={A.x}
                y1={A.y}
                x2={B.x}
                y2={B.y}
                className={`edge-base ${live ? 'live' : 'dead'}`}
              />
              {live && (
                <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} className="edge-flow" />
              )}
            </g>
          );
        })}

        {transfer &&
          transfer.toPorts.map((port, index) => {
            const A = POS[transfer.fromPort];
            const B = POS[port];
            if (!A || !B) return null;
            return [0, 1, 2].map((k) => (
              <motion.circle
                key={`pkt-${port}-${k}`}
                r={3.4}
                fill="url(#packetGrad)"
                initial={{ cx: A.x, cy: A.y, opacity: 0 }}
                animate={{ cx: [A.x, B.x], cy: [A.y, B.y], opacity: [0, 1, 1, 0] }}
                transition={{
                  duration: 1.15,
                  repeat: Infinity,
                  delay: k * 0.32 + index * 0.12,
                  ease: 'easeInOut',
                }}
              />
            ));
          })}

        {nodes.map((node) => {
          const p = POS[node.port];
          const usage = nodeUsage(node);
          const ratio = Math.min(1, usage.total / NODE_CAPACITY);
          const circumference = 2 * Math.PI * 50;
          const selected = selectedPort === node.port;
          return (
            <g
              key={node.id}
              className={`node ${node.online ? 'is-online' : 'is-offline'} ${selected ? 'is-selected' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`Node :${node.port}, ${node.online ? 'online' : 'offline'}, ${node.objects.length} objects`}
              onClick={() => onSelect(node.port)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect(node.port);
                }
              }}
            >
              <circle cx={p.x} cy={p.y} r={78} fill="url(#haloGrad)" className="node-halo" />
              <circle cx={p.x} cy={p.y} r={50} className="node-track" />
              <circle
                cx={p.x}
                cy={p.y}
                r={50}
                className="node-meter"
                strokeDasharray={`${ratio * circumference} ${circumference}`}
                transform={`rotate(-90 ${p.x} ${p.y})`}
              />
              <circle cx={p.x} cy={p.y} r={40} className="node-core" />
              <circle cx={p.x} cy={p.y} r={40} className="node-ring" />
              <text x={p.x} y={p.y - 2} className="node-port" textAnchor="middle">
                :{node.port}
              </text>
              <text x={p.x} y={p.y + 17} className="node-id" textAnchor="middle">
                {node.id.slice(0, 6)}…
              </text>
              <circle
                cx={p.x + 28}
                cy={p.y - 28}
                r={5}
                className={node.online ? 'status-on' : 'status-off'}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
