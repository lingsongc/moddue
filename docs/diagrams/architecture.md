# Application architecture

This is the selected direction and responsibility layout as of 21 November 2026, not a diagram of fully implemented features. The SQLite storage increment implements the local SQL/repository boundaries; domain features and online integrations remain planned. Editor/CRDT and parsing hosting choices remain open.

Current implementation: a minimal React title-and-Save form, reusable React Aria components, shared SQLite repositories/transactions/migrations, and a Capacitor Android wrapper. Web uses `@sqlite.org/sqlite-wasm` in a worker with OPFS; Android uses `@capacitor-community/sqlite`; only activity relaunch has device evidence so far. Valid old IndexedDB prototype data is copied once with its pending changes, retaining the original stores. These remain isolated prototype records, not final task/sync schemas. Drive sync and the parsing service are not implemented. Initial delivery targets remain browser and Android; iOS and Windows are future compatibility considerations. See [storage acceptance](../testing/sqlite.md) for evidence and limits.

## Layered overview

Arrows show calls/data exchange; dotted arrows show notifications or optional online paths. Each client device has its own local data. Browser and native database branches are alternatives for the platform running the app, not two databases required on each device.

```mermaid
flowchart TB
    subgraph clientApp ["Moddue client"]
        subgraph uiLayer ["1. UI layer"]
            ui["React screens"]
        end

        subgraph logicLayer ["2. Application and domain logic"]
            workflows["Feature workflows and domain rules"]
            review["Parsing draft validation and user review"]
            sync["Sync engine - retries, merging and recovery"]
        end

        subgraph accessLayer ["3. Local data access"]
            repositories["Shared repositories and SQL queries"]
            sqlWrapper["Thin SQL wrapper - connections and transactions"]
            fileAdapter["Attachment storage adapter"]
        end

        subgraph storageLayer ["4. Platform adapters and local storage"]
            browserDriver["Browser SQLite WebAssembly adapter"]
            nativeDriver["Native SQLite adapter"]
            browserDb[("SQLite in browser-managed storage")]
            nativeDb[("SQLite in app-private storage")]
            fileStore[("Attachment bytes and offline files")]
        end

        subgraph integrationLayer ["5. Online integration adapters"]
            googleAdapter["Google OAuth and Drive transport"]
            parsingAdapter["Parsing API client"]
        end
    end

    subgraph googleCloud ["Google services"]
        drive[("Drive - change batches, checkpoints and attachments")]
    end

    subgraph parsingBackend ["Protected parsing server"]
        parsingServer["Request validation, service limits and protected Gemini key"]
    end

    subgraph aiProvider ["AI provider"]
        gemini["Gemini image and document parsing"]
    end

    ui --> workflows
    workflows <--> repositories
    repositories --> sqlWrapper
    ui -.->|"Subscribe to query changes after commit"| repositories
    ui -.->|"Observe sync status and request retry"| sync
    sqlWrapper --> browserDriver
    sqlWrapper --> nativeDriver
    browserDriver --> browserDb
    nativeDriver --> nativeDb
    workflows --> fileAdapter
    fileAdapter --> fileStore

    sync <--> repositories
    sync -->|"Validate incoming changes"| workflows
    sync <--> fileAdapter
    sync -.-> googleAdapter
    googleAdapter -.->|"Upload and download operations and files"| drive

    workflows --> review
    review -.-> parsingAdapter
    parsingAdapter -.->|"HTTPS request and draft response"| parsingServer
    parsingServer -.->|"Server-side API call and result"| gemini
    review -->|"User accepts validated draft"| workflows
```

## Responsibilities

| Layer | Owns | Keeps outside this layer |
|---|---|---|
| UI | Rendering, input, accessibility, local interaction state and review decisions | SQL, Drive calls and reconciliation rules |
| Application/domain logic | Use cases, validation, relationships, deadline rules and acceptance of parsing drafts | Driver-specific database APIs and provider credentials |
| Repositories | Shared SQL, local read models, record mapping and atomic mutation/outbox operations | UI components and network requests inside save transactions |
| Thin SQL wrapper | Parameterised execution, queries, connection lifecycle and scoped transactions; shared migration runner over adapters | A custom ORM, domain decisions and sync protocol |
| Platform adapters | Browser WebAssembly/persistence or native SQLite connections; attachment byte storage | Duplicate feature implementations |
| Sync engine | Durable outbox processing, immutable operation identity/order, field reconciliation, deletion recovery and retry state | Blocking ordinary local saves on cloud success |
| Online adapters | OAuth/token boundaries, Drive transport and parsing API requests | UI ownership and final decisions about accepted user data |
| Parsing server | Validate/limit requests, hold the developer API key and call Gemini | Becoming the canonical workspace database or a required intermediary for Drive sync |

The current task page uses local subscriptions and browser BroadcastChannel invalidation messages to refresh counts after commit. Messages contain database/topic identifiers, not task contents. The wrapper serialises connection operations and transaction-scoped statements across awaits; it does not expose unrelated transaction calls that can interleave. Broader feature query APIs can grow from this boundary without adding a second mutable copy of all records.

Authored-note editing and automatic text merging will sit within the UI/domain/sync boundaries using a proven editor/CRDT integration. The library and document format remain open; SQLite is storage, not the text-merge algorithm. Attachment bytes stay separate from ordinary structured payloads; their exact binary store remains open.

## Main journeys

1. **Local save:** UI → workflow/domain validation → repository → SQL transaction → local SQLite. Save the record and its pending operation atomically. Report success and refresh relevant local queries only after durable commit. No cloud request is required.
2. **Drive sync:** the client sync engine reads durable pending operations through repositories, exchanges immutable change batches through the Drive adapter, validates/merges downloaded changes and commits results locally. It runs while open/foregrounded, on reconnect or manual retry. Google connection is optional; local-only mode does not transmit to Drive. The selected protocol still needs validation; the whole SQLite database is not the normal upload unit.
3. **Image/document parsing:** a user starts parsing → client parsing adapter → protected server → Gemini → returned draft → validation and user review → normal local-save path when accepted. Rejected/unconfirmed output does not become canonical records. Parsing requires internet, but not Google sign-in under the selected initial policy; manual entry remains available.

The Drive and parsing paths are independent: personal workspace sync does not need to pass through our parsing server. Local saves and reads work without either online service. Local-save state and cloud-sync state remain distinct in the UI.

## Platform mapping and open choices

| Platform | Selected direction | Remaining validation |
|---|---|---|
| Browser | `@sqlite.org/sqlite-wasm` 3.54.1-build1 in a worker, standard OPFS backend | Wider browser matrix, hosting/OAuth isolation-header compatibility, real quota/eviction and offline app-shell startup |
| Android | Shared React UI in Capacitor; `@capacitor-community/sqlite` 8.1.1 through native adapter | Force-stop/reboot persistence, native legacy-baseline preservation and the final native artifact (see [storage evidence](../testing/sqlite.md)), then physical-device, lifecycle/upgrade and native input/accessibility acceptance |
| iOS - future | Shared React UI in an appropriate wrapper; native SQLite adapter | Packaging, adapter support and real-device lifecycle/input tests |
| Windows executable - future | Shared React UI in a desktop wrapper; native SQLite adapter | Wrapper choice, native connection, packaging/update behaviour and multi-window tests |

Schema definitions, SQL and migrations should be shared where supported by the selected adapters. SQLite engine/extension versions must be aligned or restricted to a tested common feature subset. Every adapter still needs the same repository acceptance checks; one engine does not imply identical persistence or threading behaviour across platforms.
