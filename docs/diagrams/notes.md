# Notes and attachments

Rules are in the [data model rules](../schemas/README.md#data-model-rules); the legend is in the [diagrams README](README.md#diagram-legend).

```mermaid
classDiagram
    class Handbook
    class Module
    class Folder {
        id
        name
        moduleId
        parentFolderId
    }
    class Note {
        id
        title
        moduleId
        folderId
    }
    class NoteText {
        noteId
        Yjs document
    }
    class Attachment {
        id
        filename
        moduleId
        folderId
        embedded
        mimeType
        byteSize
        sha256
        contentRef
        createdAt
    }
    class Annotation {
        id
        attachmentId
        page
        kind
        createdAt
        author
        imageId
        strokes
        strokeEdits
        strokeNotes
        geometry
        color
        fill
        opacity
        width
        text
        fontSize
    }
    Handbook "1" -- "0..*" Module : contains
    Module "0..1" -- "0..*" Folder : contains
    Module "0..1" -- "0..*" Note : contains
    Module "0..1" -- "0..*" Attachment : contains
    Folder "0..1" -- "0..*" Folder : parent of
    Folder "0..1" -- "0..*" Note : organises
    Folder "0..1" -- "0..*" Attachment : organises
    Attachment "1" *-- "0..*" Annotation : has
    Annotation "0..1" --> "0..1" Attachment : shows image
    Note "1" *-- "1" NoteText : has
    Note "0..*" -- "0..*" Attachment : references
```
