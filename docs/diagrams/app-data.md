# AppData overview

See [ADL](../ADL.md) for the domain and storage decisions.

```mermaid
classDiagram
    class AppData {
        id
        schemaVersion
    }
    class Handbook {
        id
        name
        academicYear
    }
    class Module {
        id
        code
        name
    }
    class Timetable {
        id
    }
    class Slot {
        id
    }
    class Task {
        id
        title
        completed
    }
    class Notebook {
        id
        name
    }
    class Note {
        id
        title
    }
    class Attachment {
        id
        filename
    }
    class ContentLink {
        id
        source
        target
    }
    AppData "1" -- "0..*" Handbook : contains
    Handbook "1" -- "0..*" Module : contains
    Handbook "1" -- "1" Timetable : has
    Timetable "1" -- "0..*" Slot : contains
    Module "1" -- "0..*" Slot : schedules
    AppData "1" -- "0..*" Task : contains all tasks
    Module "0..1" -- "0..*" Task : groups
    Module "0..1" -- "1" Notebook : has
    AppData "0..1" -- "1" Notebook : general notebook
    Notebook "1" -- "0..*" Note : contains
    AppData "1" -- "0..*" Attachment : contains
    AppData "1" -- "0..*" ContentLink : contains
```
