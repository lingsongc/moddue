# Moddue architecture

The parts of Moddue, what each one owns, and how data moves between them. This is the starting point for technical work.

It holds structure: layers, boundaries and main flows. It doesn't hold how one feature or function works, which the code shows, or why a technology was chosen, which is in the [decision log](DECISION_LOG.md). Update it when a layer, a boundary or a main flow changes, not when a feature does. It describes the planned design, including parts not built yet.

| For | Read |
|---|---|
| Record formats and data model rules | [Schemas](schemas/README.md) |
| How records relate | [Class diagrams](diagrams/README.md) |
| How synced data is identified, stored and sent | [Sync contracts](schemas/sync-contracts.md) |
| What is written to Google Drive | [Drive transport](schemas/drive-transport.md) |
| Conflicts, deletion, restore and account changes | [CONFLICT](CONFLICT.md) |

## Layers

Solid arrows are calls and data. Dotted arrows are notifications or optional online paths. A device uses either the browser or the native storage branch, never both.

```mermaid
flowchart TB
    subgraph clientApp ["Moddue client"]
        subgraph uiLayer ["1. UI layer"]
            ui["React screens - separate web and app views"]
        end

        subgraph logicLayer ["2. Application and domain logic"]
            workflows["Feature workflows and domain rules"]
            review["Import draft validation and user review"]
            sync["Sync engine - Automerge, retries and recovery"]
        end

        subgraph accessLayer ["3. Local data access"]
            repositories["Shared repositories and SQL queries"]
            sqlWrapper["Thin SQL wrapper - connections and transactions"]
            fileAdapter["Attachment storage adapter"]
        end

        subgraph storageLayer ["4. Platform adapters and local storage"]
            browserDriver["Browser SQLite WebAssembly driver"]
            nativeDriver["Native SQLite driver"]
            browserDb[("SQLite in browser-managed storage")]
            nativeDb[("SQLite in app-private storage")]
            fileStore[("Attachment bytes and offline files")]
        end

        subgraph integrationLayer ["5. Online integration adapters"]
            googleAdapter["Google OAuth and Drive transport"]
            parsingAdapter["Parsing API client"]
            nusmodsAdapter["NUSMods import client"]
        end
    end

    subgraph googleCloud ["Google services"]
        drive[("Drive - change batches, checkpoints and attachments")]
    end

    subgraph parsingBackend ["Cloudflare Worker"]
        parsingServer["Request validation and usage limits"]
    end

    subgraph aiProvider ["AI provider"]
        visionModel["Gemini vision model, Claude Haiku as backup"]
    end

    subgraph nusmodsService ["NUSMods"]
        nusmods["Public module timetable API"]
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
    googleAdapter -.->|"Upload and download native changes and files"| drive

    workflows --> review
    review -.-> parsingAdapter
    parsingAdapter -.->|"HTTPS request and draft response"| parsingServer
    parsingServer -.->|"Server-side model call and result"| visionModel
    review -.-> nusmodsAdapter
    nusmodsAdapter -.->|"Module timetable requests"| nusmods
    review -->|"User accepts validated draft"| workflows
```

## Where code lives

| Place | Holds |
|---|---|
| `src/web`, `src/app` | One view each: its entry, navigation, pages and page-level layout |
| `src/shared/components` | Interface parts that know nothing about the product and adapt to any width |
| `src/shared/features/<feature>` | A feature's rules, data access, hooks, and any sections both views use. No pages |
| `src/shared/data` | The database: SQL wrapper, drivers, migrations and change notices |
| `src/shared/sync` | The sync engine, and the Google and Drive adapters |
| `worker` | The server that reads timetable images |

A feature keeps its own code together. Reuse on a second screen doesn't by itself make something a shared component.

## Boundaries

- **The two views never import each other, and shared code imports neither** ([decision 11](DECISION_LOG.md#decision-11)). A test checks this.
- **Screens reach data only through repositories** ([decision 13](DECISION_LOG.md#decision-13)). They never call Drive or decide how changes are merged.
- **Storage and network sit behind adapters**, so persistence and sync can be tested without drawing a screen or calling a real service.
- **Imported data stays apart from the user's records** until they accept it, and a failed refresh never erases their changes.
- **Only the PDF engine folder uses the PDF library**, so the library can be replaced ([decision 16](DECISION_LOG.md#decision-16)).
- **The sync engine handles note text without the editor**, and typing in a note never refreshes other screens.

## Responsibilities

| Layer | Owns | Keeps outside this layer |
|---|---|---|
| UI | Rendering, input, accessibility, local interaction state and review decisions | SQL, Drive calls and reconciliation rules |
| Application/domain logic | Use cases, validation, relationships, deadline rules and acceptance of import drafts | Driver-specific database APIs and provider credentials |
| Repositories | Shared SQL, local read models, record mapping and atomic mutation/outbox operations | UI components and network requests inside save transactions |
| Thin SQL wrapper | Parameterised execution, queries, connection lifecycle and scoped transactions; shared migration runner over drivers | A custom ORM, domain decisions and sync protocol |
| Platform adapters | Browser WebAssembly/persistence or native SQLite connections; attachment byte storage | Duplicate feature implementations |
| Sync engine | Durable outbox processing, native document merging, publication progress, deletion recovery and retry state | Blocking ordinary local saves on cloud success |
| Online adapters | OAuth/token boundaries, Drive transport, parsing API requests and NUSMods requests | UI ownership and final decisions about accepted user data |
| Parsing server | Validate/limit requests, hold any provider API key and call the vision model | Becoming the canonical workspace database or a required intermediary for Drive sync |

## Where data is kept

| Data | On the device | In Drive |
|---|---|---|
| Records | SQLite, one merged document each | One new file for each version |
| Note text | SQLite, apart from the note's record | Full copies, which are also its version history |
| File contents | Private files outside the database ([decision 15](DECISION_LOG.md#decision-15)) | One file each, sent after the records |
| Device preferences and drafts | On the device only | Never |

After a save, repositories tell the page and other tabs what kind of data changed, never its contents, and screens read it again. Copies to and from the user's own My Drive are a separate job outside sync.

## Main flows

1. **Local save:** UI → validation → repository → one SQL transaction → local SQLite. The transaction saves the record, its query row, the pending upload and the save receipt together. Success is reported, and screens refresh, only after it is saved. No network is involved.
2. **Drive sync:** the sync engine reads pending uploads, uploads them to Drive as files that never change, downloads other devices' files, checks and merges them, and saves the result locally. It runs while the app is open, when it returns to the foreground, on reconnect and on manual retry. Without a connected Google account nothing is sent. The whole database is never uploaded.
3. **Image parsing:** the user starts parsing → parsing client → Worker → vision model → draft → checks and user review → the normal local save once accepted. A rejected or unconfirmed draft never becomes a record.
4. **NUSMods import:** the user pastes a share link → NUSMods client → NUSMods API → draft → the same checks, review and save.

Drive sync and timetable import are independent: sync never goes through the parsing server, and local saves and reads work without either.
