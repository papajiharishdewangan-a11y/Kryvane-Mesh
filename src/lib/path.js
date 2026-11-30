export function hashBlocks(hash, size = 5) {
  const blocks = [];
  for (let i = 0; i < hash.length; i += size) blocks.push(hash.slice(i, i + size));
  return blocks;
}

export function contentPath(hash) {
  return `${hashBlocks(hash).join('/')}/${hash}`;
}

export function segments(hash) {
  return [...hashBlocks(hash), hash];
}
