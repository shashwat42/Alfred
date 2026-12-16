# Offline-first workspace

Tasks, notes and schedules always read and write the account-scoped IndexedDB workspace, including when Cloud Sync is enabled. A successful local mutation and its durable outbox entry commit in the same transaction. Device storage is subject to available space and can be removed by uninstalling or clearing application data. No SQLite migration is required for the shared desktop, Android and browser interface.

## Synchronization

Cloud Sync is optional and off by default. Enabling it uploads device changes; pausing it leaves both device and cloud content intact. The preference remains account-wide. The old full-snapshot endpoint remains for older-client migration, with tombstone protection; the current app does not use it for ordinary synchronization or disabling Cloud Sync.

Each operation has a UUID retry key, the existing cryptographic 24-hex record ID, and its known server version. Unsent operations for one record can coalesce; a sent operation remains immutable after ambiguous network failures. Definite atomic 4xx rejections can be corrected or deleted with a fresh operation key. A lost response can be retried without duplicating its server effects.

Sync uploads pending operations in batches bounded by both count (100) and encoded size (6 MB) and incrementally downloads a monotonic per-account change feed. Account-scoped receipts deduplicate retries. Content, receipts, versions and tombstones commit in one MongoDB transaction. Initial legacy-data indexing is also bounded to 200 records per transaction. Changes enter the same feed from ordinary CRUD, assistant tools, bulk deletes, legacy snapshot migration and guest-account migration.

Device acknowledgements, pulled changes and the pull cursor commit atomically. Pending local edits cannot be overwritten by downloaded rows, including online history responses. Coalesced edits retain the version of the content the user saw. An interrupted initial download keeps previously saved records until the full bootstrap reconciliation completes. A cross-document renewable lease coordinates foreground app/overlay documents; abandoned leases expire. Content revisions are distinct from sync bookkeeping revisions.

Sync runs on app open, reconnection, returning to the foreground, visible periodic checks, shortly after edits, and manual refresh. Only a complete successful drain/pull advances the last-synced time. The header shows pending changes, pause state, errors and sign-in recovery. A failed upload does not undo a local save or remove its outbox entry.

## Deletions and conflicts

Server-arrival order wins task and event edits. Durable deletion markers prevent stale offline edits from recreating deleted originals. Notes preserve conflicting incoming writing as separate conflict copies. A stale deletion encountering newer note writing keeps the newer original, rather than allocating a copy that could make deletion fail at the storage quota. The app reports preserved note conflicts. Opening a note only changes local viewing metadata and does not enqueue its full content.

Cloud accounting applies to content/conflict copies. Operational receipts contain compact identifiers and acknowledgement metadata, not a permanent copy of every note edit. Account deletion clears operational sync metadata, and guest migration carries deletion markers and pending device intents without changing the user's cloud-storage choice.

## Cache and history

After sync, the ordinary device cache keeps open tasks, all notes and events from 30 days before today through 90 days ahead. Pending edits/deletions are never evicted. Explicitly loaded online history gets a temporary cache lease, and open task/event editors retain their source snapshot when saving. Cache eviction never deletes server history.

The task page can load completed-task history online and return to saved tasks. Calendar and Timeline fetch dates outside the normal window online. Such history cannot be newly fetched offline. When Cloud Sync is paused, local unsent content is preserved even outside the normal window.

When Cloud Sync is paused, clear actions explicitly describe saved device content; unloaded cloud history is kept. Cloud-enabled “clear all” first synchronizes and hydrates the requested history, then queues deletion markers for those specific IDs. It does not delete records created later on another device. Clearing all cloud history requires a connection; individual saved records remain editable/deletable offline.

## Assistant and connectivity

The assistant, first-time account creation/sign-in and uncached history require the backend. Readiness uses the backend `/ready` response, not Wi-Fi status alone. Offline status grays the header logos without covering the workspace. Only the Assistant section shows the compact connection notice.

Cloud-backed assistant requests drain pending device changes first and synchronize again after the assistant response. Local-only requests send the current device workspace for request-scoped processing and apply the returned changes only if device content has not changed concurrently; those changes also enter the outbox for a future opt-in. Sync metadata updates alone do not invalidate a local assistant request.

Saved identity remains available for local access during expiration and outages. The queue stays account-scoped until sign-in recovers. Explicit sign-out, device revocation and account deletion remain distinct security actions. Profile/preferences retain their separate cloud reconciliation paths; profiles are not silently uploaded before opt-in.

## Browser application shell

Production web builds generate a service worker that precaches public application assets and the root document after an initial online visit. API responses, authentication flows, workspace data and audio are never stored in the service-worker cache. Native builds already bundle their application files. Normal worker activation preserves existing open tabs until an update can activate safely.
