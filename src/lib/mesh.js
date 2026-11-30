import { b64FromBytes, encodeText, encryptBytes, generateKey, sha256Hex, toHex } from './crypto';
import { contentPath, hashBlocks } from './path';

export const PORTS = [3000, 4000, 5000, 7000, 9000];

/** Each node dials a bootstrap list when it comes online. */
export const BOOTSTRAP = {
  3000: [4000, 5000],
  4000: [3000, 9000],
  5000: [3000, 7000],
  7000: [5000, 9000],
  9000: [3000, 7000],
};

export const NODE_CAPACITY = 64 * 1024 * 1024;

/** The simulator keeps every byte in React state + localStorage, so uploads are capped. */
export const MAX_UPLOAD = 2 * 1024 * 1024;

export const initialState = {
  ready: false,
  nodes: [],
  files: [],
  keys: {},
  blobs: {},
  events: [],
};

const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
  <defs>
    <linearGradient id="k" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8B5CF6"/><stop offset="1" stop-color="#22D3EE"/>
    </linearGradient>
    <radialGradient id="g" cx="0.5" cy="0.4" r="0.7">
      <stop offset="0" stop-color="#8B5CF6" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#0B0F1A" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="320" height="320" rx="56" fill="#0B0F1A"/>
  <rect width="320" height="320" rx="56" fill="url(#g)"/>
  <path d="M160 56 L246 106 L246 206 L160 256 L74 206 L74 106 Z" fill="none" stroke="url(#k)" stroke-width="9" stroke-linejoin="round"/>
  <path d="M160 96 L214 126 L214 186 L160 216 L106 186 L106 126 Z" fill="url(#k)" opacity="0.16"/>
  <circle cx="160" cy="156" r="14" fill="url(#k)"/>
  <circle cx="160" cy="156" r="30" fill="none" stroke="url(#k)" stroke-opacity="0.5" stroke-width="3"/>
</svg>`;

const MANIFEST_TEXT = `KRYVANE MESH — CONTENT MANIFEST
================================
transport   gRPC over QUIC
cipher      AES-256-GCM (per-origin key)
key hash    SHA-256(file key) — peers never see the plain name
layout      content-addressable, 5-char blocks, git-style fan-out
chunks      64 KiB streamed, 16-byte GCM tag per object

Every object is encrypted at its origin, hashed into a nested path,
then replicated to every online peer under the origin's node id.
Unplug a disk and the mesh still holds the bytes.

replication factor : every online peer
integrity          : 16-byte GCM auth tag
`;

const SEED_FILES = [
  { name: 'mesh-manifest.txt', type: 'text/plain', port: 3000, text: MANIFEST_TEXT },
  { name: 'kryvane-mark.svg', type: 'image/svg+xml', port: 7000, text: MARK_SVG },
];

function randomHex16() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function createNodes() {
  return PORTS.map((port) => ({
    port,
    id: randomHex16(),
    label: `node-${port}`,
    root: `/mesh/nodes/:${port}/storage`,
    online: true,
    bootstrap: BOOTSTRAP[port],
    objects: [],
    plain: [],
  }));
}

export function nodeUsage(node) {
  const encrypted = node.objects.reduce((sum, o) => sum + o.encSize, 0);
  const local = node.plain.reduce((sum, p) => sum + p.size, 0);
  return { encrypted, local, total: encrypted + local };
}

export function holdersOf(nodes, hash) {
  return nodes.filter((n) => n.objects.some((o) => o.hash === hash));
}

export function pruneBlobs(blobs, nodes) {
  const held = new Set();
  nodes.forEach((n) => n.objects.forEach((o) => held.add(o.hash)));
  const next = {};
  Object.keys(blobs).forEach((hash) => {
    if (held.has(hash)) next[hash] = blobs[hash];
  });
  return next;
}

export function buildTree(objects) {
  const root = { name: '', children: new Map(), file: null };
  objects.forEach((obj) => {
    const parts = [obj.owner.slice(0, 8), ...obj.path.split('/')];
    let cursor = root;
    parts.forEach((part) => {
      if (!cursor.children.has(part)) {
        cursor.children.set(part, { name: part, children: new Map(), file: null });
      }
      cursor = cursor.children.get(part);
    });
    cursor.file = obj;
  });
  return root;
}

export function makeRecord({ hash, name, type, size, encSize, path, ivHex, keyFingerprint, origin, createdAt }) {
  return {
    id: hash,
    name,
    type: type || 'application/octet-stream',
    size,
    encSize,
    hash,
    path,
    blocks: hashBlocks(hash),
    ivHex,
    keyFingerprint,
    originId: origin.id,
    originPort: origin.port,
    createdAt,
  };
}

export async function buildSeedState() {
  const nodes = createNodes();
  const keys = {};
  const blobs = {};
  const files = [];

  for (const node of nodes) {
    keys[node.id] = await generateKey();
  }

  for (const demo of SEED_FILES) {
    const origin = nodes.find((n) => n.port === demo.port);
    const bytes = encodeText(demo.text);
    const hash = await sha256Hex(`${origin.id}:${demo.name}`);
    const path = contentPath(hash);
    const { cipher, iv } = await encryptBytes(bytes, keys[origin.id]);
    const keyFingerprint = (await sha256Hex(keys[origin.id])).slice(0, 16);
    const createdAt = Date.now();
    const encSize = cipher.length;

    blobs[hash] = {
      hash,
      cipherB64: b64FromBytes(cipher),
      ivB64: b64FromBytes(iv),
      size: bytes.length,
      encSize,
      createdAt,
    };

    const object = { hash, owner: origin.id, path, size: bytes.length, encSize, createdAt };
    nodes.forEach((node) => {
      if (node.online) node.objects.push(object);
    });

    origin.plain.push({
      hash,
      name: demo.name,
      type: demo.type,
      size: bytes.length,
      plaintextB64: b64FromBytes(bytes),
      createdAt,
    });

    files.push(
      makeRecord({
        hash,
        name: demo.name,
        type: demo.type,
        size: bytes.length,
        encSize,
        path,
        ivHex: toHex(iv),
        keyFingerprint,
        origin,
        createdAt,
      }),
    );
  }

  const events = [
    { level: 'dial', port: 3000, scope: 'dial', msg: 'bootstrap list loaded → :4000, :5000' },
    { level: 'dial', port: 3000, scope: 'dial', msg: 'dialing :4000' },
    { level: 'stream', port: 4000, scope: 'stream', msg: 'incoming stream from :3000' },
    { level: 'dial', port: 5000, scope: 'dial', msg: 'dialing :7000' },
    { level: 'stream', port: 7000, scope: 'stream', msg: 'incoming stream from :5000' },
    { level: 'muted', port: 9000, scope: 'system', msg: 'bootstrap local complete — 5 peers in mesh' },
    { level: 'disk', port: 3000, scope: 'disk', msg: `seeded ${SEED_FILES.length} demo objects on disk` },
    { level: 'success', port: 3000, scope: 'system', msg: 'read loop running' },
  ];

  return { ready: true, nodes, files, keys, blobs, events };
}

export function reducer(state, action) {
  switch (action.type) {
    case 'hydrate':
      return { ...state, ...action.payload, ready: true };

    case 'reset':
      return { ...action.payload, ready: true };

    case 'log':
      return { ...state, events: [...state.events, ...action.events].slice(-260) };

    case 'clear-events':
      return { ...state, events: [] };

    case 'toggle-node':
      return {
        ...state,
        nodes: state.nodes.map((n) => (n.port === action.payload.port ? { ...n, online: !n.online } : n)),
      };

    case 'wipe-node': {
      const nodes = state.nodes.map((n) =>
        n.id === action.payload.id ? { ...n, objects: [], plain: [] } : n,
      );
      return { ...state, nodes, blobs: pruneBlobs(state.blobs, nodes) };
    }

    case 'add-file': {
      const { blob, object, plain, holders, file, key } = action.payload;
      const nodes = state.nodes
        .map((n) =>
          holders.includes(n.port)
            ? { ...n, objects: [...n.objects.filter((o) => o.hash !== object.hash), object] }
            : n,
        )
        .map((n) =>
          n.id === object.owner
            ? { ...n, plain: [...n.plain.filter((p) => p.hash !== plain.hash), plain] }
            : n,
        );
      return {
        ...state,
        nodes,
        files: [...state.files.filter((f) => f.id !== file.id), file],
        keys: { ...state.keys, [key.nodeId]: key.value },
        blobs: { ...state.blobs, [blob.hash]: blob },
      };
    }

    case 'restore-local': {
      const { originId, entry } = action.payload;
      return {
        ...state,
        nodes: state.nodes.map((n) =>
          n.id === originId && !n.plain.some((p) => p.hash === entry.hash)
            ? { ...n, plain: [...n.plain, entry] }
            : n,
        ),
      };
    }

    case 'delete-file': {
      const { id, hash, originId } = action.payload;
      const nodes = state.nodes.map((n) => {
        const canDrop = n.online || n.id === originId;
        return {
          ...n,
          objects: canDrop ? n.objects.filter((o) => o.hash !== hash) : n.objects,
          plain: n.plain.filter((p) => p.hash !== hash),
        };
      });
      return {
        ...state,
        nodes,
        files: state.files.filter((f) => f.id !== id),
        blobs: pruneBlobs(state.blobs, nodes),
      };
    }

    default:
      return state;
  }
}
