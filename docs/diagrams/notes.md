# Notes and attachments

Rules are in the [data model rules](../schemas/README.md#data-model-rules); the legend is in the [diagrams README](README.md#diagram-legend).

```mermaid
classDiagram
    class Handbook
    class Module
    class Notebook {
        id
        name
    }
    class NoteFolder {
        id
        name
    }
    class Note {
        id
        title
    }
    class NoteDocument {
        id
        content
    }
    class Attachment {
        id
        filename
        moduleId
    }
    class AttachmentVersion {
        id
        mimeType
        byteSize
        contentHash
        createdAt
    }
    Handbook "1" -- "0..*" Module : contains
    Module "0..1" -- "1" Notebook : has
    Notebook "1" -- "0..*" NoteFolder : contains
    Notebook "1" -- "0..*" Note : contains
    NoteFolder "0..1" -- "0..*" NoteFolder : parent of
    NoteFolder "0..1" -- "0..*" Note : organises
    Note "1" *-- "1" NoteDocument : has
    Note "0..*" -- "0..*" Attachment : references
    Attachment "1" *-- "1..*" AttachmentVersion : has
```
