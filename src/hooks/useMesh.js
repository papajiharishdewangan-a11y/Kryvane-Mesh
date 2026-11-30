import { useCallback, useEffect, useRef, useState } from 'react';
import {
  b64FromBytes,
  bytesFromB64,
  decryptBytes,
  encryptBytes,
  generateKey,
  sha256Hex,
  toHex,
} from '../lib/crypto';
import { contentPath, hashBlocks } from '../lib/path';
import {
  buildSeedState,
  initialState,
  makeRecord,
  MAX_UPLOAD,
  reducer,
} from '../lib/mesh';

const STORAGE_KEY = 'kryvane.mesh.v1';
const CHUNK = 64 * 1024;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function loadPersisted() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.files)) return null;
    if (!parsed.keys || !parsed.blobs) return null;
    if (parsed.nodes.length !== 5) return null;
    return parsed;
  } catch {
    return null;
  }
}

function persist(state) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        nodes: state.nodes,
        files: state.files,
        keys: state.keys,
        blobs: state.blobs,
        events: state.events.slice(-80),
      }),
    );
    return true;
  } catch {
    return false;
  }
}

let eventSeq = 0;
function makeEvents(entries) {
  const now = Date.now();
  return entries.map((entry) => {
    eventSeq += 1;
    return {
      id: `ev-${now}-${eventSeq}`,
      ts: now,
      level: entry.level || 'system',
      port: entry.port ?? null,
      scope: entry.scope || 'system',
      msg: entry.msg,
    };
  });
}

export function useMesh() {
  const [state, setState] = useState(initialState);
  const stateRef = useRef(initialState);
  const busyRef = useRef(false);
  const quotaWarned = useRef(false);

  const [transfer, setTransfer] = useState(null);
  const [busy, setBusy] = useState(null);
  const [toasts, setToasts] = useState([]);

  const dispatch = useCallback((action) => {
    const next = reducer(stateRef.current, action);
    stateRef.current = next;
    setState(next);
  }, []);

  const toast = useCallback((message, tone = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
    setToasts((list) => [...list.slice(-3), { id, message, tone }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4200);
  }, []);

  const log = useCallback(
    (entries) => {
      if (!entries.length) return;
      dispatch({ type: 'log', events: makeEvents(entries) });
    },
    [dispatch],
  );

  // ---- boot: hydrate from localStorage, otherwise seed the demo mesh ----
  useEffect(() => {
    let cancelled = false;
    const stored = loadPersisted();
    if (stored) {
      dispatch({ type: 'hydrate', payload: stored });
      return undefined;
    }
    buildSeedState()
      .then((seeded) => {
        if (!cancelled) dispatch({ type: 'hydrate', payload: seeded });
      })
      .catch(() => {
        if (!cancelled) toast('Could not initialise the mesh in this browser.', 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [dispatch, toast]);

  // ---- persistence ----
  useEffect(() => {
    if (!state.ready) return undefined;
    const timer = setTimeout(() => {
      const ok = persist(state);
      if (!ok && !quotaWarned.current) {
        quotaWarned.current = true;
        toast('Browser storage is full — the mesh keeps running in memory only.', 'warn');
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [state, toast]);

  const storeFile = useCallback(
    async ({ name, type, bytes, originPort }) => {
      const st = stateRef.current;
      const origin = st.nodes.find((n) => n.port === originPort);
      if (!origin) return false;
      if (!origin.online) {
        toast(`Origin :${originPort} is offline — bring it back online first.`, 'error');
        log([{ level: 'warn', port: originPort, scope: 'system', msg: 'store aborted — node offline' }]);
        return false;
      }
      if (busyRef.current) {
        toast('A transfer is already in progress.', 'warn');
        return false;
      }
      if (!bytes || !bytes.length) {
        toast('That file is empty.', 'warn');
        return false;
      }
      if (bytes.length > MAX_UPLOAD) {
        toast('Simulator caps uploads at 2 MB (localStorage budget).', 'warn');
        return false;
      }

      busyRef.current = true;
      setBusy({ kind: 'store', label: name });

      try {
        const key = st.keys[origin.id] || (await generateKey());
        const hash = await sha256Hex(`${origin.id}:${name}`);
        const path = contentPath(hash);
        const blocks = hashBlocks(hash);
        const peers = st.nodes.filter((n) => n.online);
        const remote = peers.filter((n) => n.id !== origin.id);

        setTransfer({
          kind: 'replicate',
          fromPort: origin.port,
          toPorts: remote.map((p) => p.port),
          bytes: 0,
          total: bytes.length,
          label: name,
        });

        log([
          {
            level: 'dial',
            port: origin.port,
            scope: 'dial',
            msg: remote.length
              ? `dialing ${remote.map((p) => `:${p.port}`).join(', ')}`
              : 'no remote peers online — storing locally only',
          },
          ...remote.map((p) => ({
            level: 'stream',
            port: p.port,
            scope: 'stream',
            msg: `incoming stream from :${origin.port}`,
          })),
        ]);

        // Stream the plaintext in 64 KiB chunks so the progress bar moves.
        for (let offset = 0; offset < bytes.length; offset += CHUNK) {
          const end = Math.min(bytes.length, offset + CHUNK);
          setTransfer((t) => (t ? { ...t, bytes: end } : t));
          await sleep(45);
        }

        const { cipher, iv } = await encryptBytes(bytes, key);
        const keyFingerprint = (await sha256Hex(key)).slice(0, 16);
        const createdAt = Date.now();
        const encSize = cipher.length;

        dispatch({
          type: 'add-file',
          payload: {
            key: { nodeId: origin.id, value: key },
            blob: {
              hash,
              cipherB64: b64FromBytes(cipher),
              ivB64: b64FromBytes(iv),
              size: bytes.length,
              encSize,
              createdAt,
            },
            object: { hash, owner: origin.id, path, size: bytes.length, encSize, createdAt },
            plain: {
              hash,
              name,
              type: type || 'application/octet-stream',
              size: bytes.length,
              plaintextB64: b64FromBytes(bytes),
              createdAt,
            },
            holders: peers.map((p) => p.port),
            file: makeRecord({
              hash,
              name,
              type,
              size: bytes.length,
              encSize,
              path,
              ivHex: toHex(iv),
              keyFingerprint,
              origin,
              createdAt,
            }),
          },
        });

        log([
          ...peers.map((p) => ({
            level: 'disk',
            port: p.port,
            scope: 'disk',
            msg: `written ${encSize} bytes to disk → ${blocks.slice(0, 3).join('/')}/…`,
          })),
          {
            level: 'success',
            port: origin.port,
            scope: 'system',
            msg: `stream closed, resuming read loop — ${peers.length}/${st.nodes.length} replicas`,
          },
        ]);
        toast(`Stored “${name}” on :${originPort} · ${encSize} B encrypted`, 'success');
        return true;
      } catch (error) {
        log([
          {
            level: 'error',
            port: originPort,
            scope: 'system',
            msg: `store failed — ${error?.message || 'crypto error'}`,
          },
        ]);
        toast('Encryption failed in this browser.', 'error');
        return false;
      } finally {
        busyRef.current = false;
        setBusy(null);
        setTransfer(null);
      }
    },
    [dispatch, log, toast],
  );

  const getFile = useCallback(
    async (id) => {
      const st = stateRef.current;
      const file = st.files.find((f) => f.id === id);
      if (!file) return null;
      const origin = st.nodes.find((n) => n.id === file.originId);
      const blob = st.blobs[file.hash];
      const key = st.keys[file.originId];

      // 1) Origin online and holding the plaintext copy → local disk read.
      const local = origin?.online ? origin.plain.find((p) => p.hash === file.hash) : null;
      if (local) {
        log([
          {
            level: 'disk',
            port: origin.port,
            scope: 'disk',
            msg: `serving ${file.name} from local disk (${file.size} B)`,
          },
          { level: 'success', port: origin.port, scope: 'system', msg: 'stream closed, resuming read loop' },
        ]);
        await sleep(220);
        return { bytes: bytesFromB64(local.plaintextB64), source: 'local' };
      }

      // 2) Otherwise broadcast GetFile and stream the encrypted copy back.
      const holders = st.nodes.filter(
        (n) => n.online && n.objects.some((o) => o.hash === file.hash),
      );
      if (!holders.length || !blob) {
        log([
          {
            level: 'error',
            port: file.originPort,
            scope: 'get',
            msg: `GetFile ${file.hash.slice(0, 10)}… failed — no online peer holds this content`,
          },
        ]);
        toast('No online peer holds that content right now.', 'error');
        return null;
      }
      if (!key) {
        toast('Origin key missing — reset the network to re-key the mesh.', 'error');
        return null;
      }
      if (busyRef.current) {
        toast('A transfer is already in progress.', 'warn');
        return null;
      }

      busyRef.current = true;
      setBusy({ kind: 'get', label: file.name });
      const holder = holders[0];

      try {
        setTransfer({
          kind: 'fetch',
          fromPort: holder.port,
          toPorts: [file.originPort],
          bytes: 0,
          total: file.encSize,
          label: file.name,
        });
        log([
          {
            level: 'get',
            port: file.originPort,
            scope: 'get',
            msg: `GetFile broadcast for ${file.hash.slice(0, 10)}…`,
          },
          {
            level: 'stream',
            port: holder.port,
            scope: 'stream',
            msg: `stream opened → ${file.encSize} encrypted bytes`,
          },
        ]);

        for (let offset = 0; offset < file.encSize; offset += CHUNK) {
          const end = Math.min(file.encSize, offset + CHUNK);
          setTransfer((t) => (t ? { ...t, bytes: end } : t));
          await sleep(40);
        }

        const plain = await decryptBytes(
          bytesFromB64(blob.cipherB64),
          bytesFromB64(blob.ivB64),
          key,
        );

        if (origin?.online) {
          dispatch({
            type: 'restore-local',
            payload: {
              originId: file.originId,
              entry: {
                hash: file.hash,
                name: file.name,
                type: file.type,
                size: file.size,
                plaintextB64: b64FromBytes(plain),
                createdAt: Date.now(),
              },
            },
          });
          log([
            {
              level: 'success',
              port: file.originPort,
              scope: 'disk',
              msg: `decrypted with origin key — local copy restored (${plain.length} B)`,
            },
            { level: 'success', port: file.originPort, scope: 'system', msg: 'stream closed, resuming read loop' },
          ]);
        } else {
          log([
            {
              level: 'warn',
              port: file.originPort,
              scope: 'get',
              msg: 'origin offline — decrypting in memory, nothing written to disk',
            },
          ]);
        }
        toast(`Fetched “${file.name}” from :${holder.port} over the network`, 'success');
        return { bytes: plain, source: 'network', fromPort: holder.port };
      } catch (error) {
        log([
          {
            level: 'error',
            port: file.originPort,
            scope: 'get',
            msg: `decrypt failed — ${error?.message || 'bad key'}`,
          },
        ]);
        toast('Decryption failed — the origin key does not match.', 'error');
        return null;
      } finally {
        busyRef.current = false;
        setBusy(null);
        setTransfer(null);
      }
    },
    [dispatch, log, toast],
  );

  const deleteFile = useCallback(
    async (id) => {
      const st = stateRef.current;
      const file = st.files.find((f) => f.id === id);
      if (!file) return;
      if (busyRef.current) {
        toast('Wait for the current transfer to finish.', 'warn');
        return;
      }
      const holders = st.nodes.filter((n) => n.objects.some((o) => o.hash === file.hash));
      const events = [
        {
          level: 'delete',
          port: file.originPort,
          scope: 'delete',
          msg: `DeleteFile ${file.hash.slice(0, 10)}… broadcast to ${holders.length} peers`,
        },
      ];
      holders.forEach((n) => {
        if (n.online || n.id === file.originId) {
          events.push({
            level: 'delete',
            port: n.port,
            scope: 'delete',
            msg: `removed ${file.blocks.slice(0, 3).join('/')}/… from disk`,
          });
        } else {
          events.push({
            level: 'warn',
            port: n.port,
            scope: 'delete',
            msg: 'node offline — delete message dropped, stale replica kept',
          });
        }
      });
      events.push({
        level: 'success',
        port: file.originPort,
        scope: 'delete',
        msg: 'empty nested folders pruned',
      });
      log(events);
      dispatch({ type: 'delete-file', payload: { id, hash: file.hash, originId: file.originId } });
      toast(`Deleted “${file.name}”`, 'success');
    },
    [dispatch, log, toast],
  );

  const toggleNode = useCallback(
    (port) => {
      const node = stateRef.current.nodes.find((n) => n.port === port);
      if (!node) return;
      dispatch({ type: 'toggle-node', payload: { port } });
      log([
        {
          level: node.online ? 'warn' : 'success',
          port,
          scope: 'system',
          msg: node.online
            ? 'node going offline — read loop paused'
            : `node online — dialing bootstrap ${node.bootstrap.map((p) => `:${p}`).join(', ')}`,
        },
      ]);
      toast(`:${port} is now ${node.online ? 'offline' : 'online'}`, node.online ? 'warn' : 'success');
    },
    [dispatch, log, toast],
  );

  const wipeNode = useCallback(
    (port) => {
      const node = stateRef.current.nodes.find((n) => n.port === port);
      if (!node) return;
      const lost = node.objects.reduce((sum, o) => sum + o.encSize, 0);
      dispatch({ type: 'wipe-node', payload: { id: node.id } });
      log([
        {
          level: 'error',
          port,
          scope: 'disk',
          msg: `disk wiped — ${node.objects.length} objects (${lost} B) lost`,
        },
        {
          level: 'warn',
          port,
          scope: 'get',
          msg: 'local plaintext gone — run Get on a file to recover it from the network',
        },
      ]);
      toast(`Wiped :${port} — ${node.objects.length} objects lost`, 'warn');
    },
    [dispatch, log, toast],
  );

  const resetNetwork = useCallback(async () => {
    if (busyRef.current) {
      toast('Wait for the current transfer to finish.', 'warn');
      return;
    }
    busyRef.current = true;
    setBusy({ kind: 'reset', label: 'reset' });
    try {
      const seeded = await buildSeedState();
      dispatch({ type: 'reset', payload: seeded });
      toast('Network reset — fresh node IDs, keys and demo files.', 'info');
    } catch {
      toast('Could not reset the mesh.', 'error');
    } finally {
      busyRef.current = false;
      setBusy(null);
      setTransfer(null);
    }
  }, [dispatch, toast]);

  const clearEvents = useCallback(() => dispatch({ type: 'clear-events' }), [dispatch]);

  return {
    ...state,
    transfer,
    busy,
    toasts,
    toast,
    storeFile,
    getFile,
    deleteFile,
    toggleNode,
    wipeNode,
    resetNetwork,
    clearEvents,
  };
}
