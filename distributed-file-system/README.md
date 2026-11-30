# Distributed File System

Starter layout for a distributed file system. The folders below separate the node entry point, storage, metadata, cluster coordination, and API definitions.

## Planned components

- `cmd/node`: executable entry point for a storage node
- `internal/storage`: local chunk storage and reads/writes
- `internal/metadata`: file-to-chunk and chunk-location metadata
- `internal/cluster`: node membership and coordination
- `proto`: service/API definitions
- `tests`: integration and failure-recovery tests

This is scaffolding only; implementation and technology choices can be added as the project takes shape.
