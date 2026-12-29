# Moddue architecture

How Moddue is built: its layers, what each owns, and how data moves between them. This is the starting point for technical work; it links to the detailed contracts rather than repeating them. Why each technology was chosen is in the [ADL](ADL.md). The diagram shows the planned design, including parts not built yet.

## Where details live

| Topic | Document |
|---|---|
| Record formats and data model rules | [Schemas](schemas/README.md) |
| How records relate | [Class diagrams](diagrams/README.md) |
| How synced data is identified, stored and sent | [Sync contracts](schemas/sync-contracts.md) |
| How the Drive record sync works | [Record transport contract](schemas/drive-transport.md) |
| What happens on conflicts, deletion, restore and account changes | [CONFLICT.md](CONFLICT.md) |

## Layered overview

Arrows show calls/data exchange; dotted arrows show notifications or optional online paths. Each client device has its own local data. Browser and native database branches are alternatives for the platform running the app, not two databases required on each device.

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

## Boundaries

- Separate feature UI, domain rules, local repositories, the sync protocol, provider integrations and platform adapters.
- UI components never call Drive directly or own reconciliation rules.
- Keep storage and network boundaries explicit, so persistence and sync can be tested without rendering React or calling real services.
- Keep externally derived data and indexes distinct from canonical user records. A failed refresh must not erase user changes.
- Code is split by view ([ADL-013](ADL.md#adl-013)):
  - `src/shared/components` holds product-neutral UI that adapts to any width; `src/shared/theme.css` and `src/shared/fonts.css` hold the tokens.
  - `src/shared/data` holds the SQLite wrapper, drivers, migrations and change notifications; `src/shared/sync` holds the sync engine and the Google and Drive adapters.
  - `src/shared/features/<feature>` holds a feature's domain rules, data access, stores, hooks and any sections or field groups both views use. It has no pages.
  - `src/web` and `src/app` each hold their entry, navigation shell and pages. A view's pages and page-level components for a feature live in `src/<view>/features/<feature>` with colocated styles.
- `src/web` and `src/app` import from `src/shared` but never from each other, and `src/shared` never imports either. Reuse across screens does not by itself move a component into shared UI.
- Only `src/shared/features/pdf/engine` uses the PDF library. The rest of the viewer gets plain values and actions from it, such as the page, the zoom and the matches, so the library can be replaced ([ADL-019](ADL.md#adl-019)). One engine starts with the first PDF and is shared; each PDF is let go when it closes.
- Keep files focused, but do not create a module for every trivial helper.
- Add only dependencies with a concrete role, reviewed for licence, cost and maintenance.

## Responsibilities

Screens read typed lists and details through repositories and the shared query hook, following [ADL-015](ADL.md#adl-015).

Both view roots mount `AcademicTerminologyProvider` from `academicTerminology.tsx`, which reads the open Handbook through the shared query hook and supplies UI wording through `useAcademicTerminology`. Handbook cards and details use the same pure formatter with their own Handbook's level. This presentation layer follows [the product terminology rule](PRODUCT.md#platforms-and-audience) without changing stored record kinds or route identifiers.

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

After a save, repositories notify listeners on the page, and a BroadcastChannel tells other tabs to refresh. Messages carry only database and topic names, never record contents. The SQL wrapper runs one operation at a time per connection, so transactions never interleave. Screens read from the local database; there is no second in-memory copy of every record.

Notes use Tiptap for editing and Yjs for merging text; SQLite only stores the Yjs updates and full copies of the text. The sync engine uploads and merges text without the editor ([note text](schemas/drive-transport.md#note-text)). Saved and received text is announced on its own channel, which carries only the note's ID, so typing doesn't refresh every screen; open notes, the sync status and the timer that asks for an upload listen to it. Attachment file contents are stored outside the database, in OPFS on the web and the app's private folder on Android ([ADL-018](ADL.md#adl-018)). With Google connected, Sync now uploads new contents after the records in the same run, and opening a file whose contents aren't on the device downloads them first ([file contents](schemas/drive-transport.md#file-contents)); the File transfers setting decides on Android whether that waits for Wi‑Fi. Copies to and from My Drive are a separate job outside sync, started by the user and gone when the app closes. The file picker sits behind one interface that returns only file IDs; the Drive transport then checks and reads each file ([copies in My Drive](schemas/drive-transport.md#copies-in-my-drive)).

## Main journeys

1. **Local save:** UI → validation → repository → one SQL transaction → local SQLite. The transaction saves the record, its query row, the pending upload and the save receipt together. Success is reported, and screens refresh, only after it is saved. No network is involved.
2. **Drive sync:** the sync engine reads pending uploads, uploads them to Drive as files that never change, downloads other devices' files, checks and merges them, and saves the result locally. It runs while the app is open, when it returns to the foreground, on reconnect and on manual retry. Without a connected Google account nothing is sent. The whole database is never uploaded.
3. **Image parsing:** the user starts parsing → parsing client → Worker → vision model → draft → checks and user review → the normal local save once accepted. A rejected or unconfirmed draft never becomes a record.
4. **NUSMods import:** the user pastes a share link → NUSMods client → NUSMods API → draft → the same checks, review and save.

Drive sync and timetable import are independent: sync never goes through the parsing server, and local saves and reads work without either.
