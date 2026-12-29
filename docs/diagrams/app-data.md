# AppData overview

Rules are in the [data model rules](../schemas/README.md#data-model-rules); the legend is in the [diagrams README](README.md#diagram-legend).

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
        status
    }
    class Event {
        id
        title
    }
    class Folder {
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
        moduleId
    }
    class ContentLink {
        id
        source
        target
    }
    class Annotation {
        id
        attachmentId
    }
    AppData "1" -- "0..*" Handbook : contains
    Handbook "1" -- "0..*" Module : contains
    Handbook "1" -- "1" Timetable : has
    Timetable "1" -- "0..*" Slot : contains
    Module "1" -- "0..*" Slot : schedules
    AppData "1" -- "0..*" Task : contains all tasks
    Module "0..1" -- "0..*" Task : groups
    AppData "1" -- "0..*" Event : contains all events
    Module "0..1" -- "0..*" Event : groups
    AppData "1" -- "0..*" Folder : contains
    AppData "1" -- "0..*" Note : contains
    Folder "0..1" -- "0..*" Note : organises
    Folder "0..1" -- "0..*" Attachment : organises
    AppData "1" -- "0..*" Attachment : contains
    AppData "1" -- "0..*" ContentLink : contains
    AppData "1" -- "0..*" Annotation : contains
    Attachment "1" -- "0..*" Annotation : has
```
