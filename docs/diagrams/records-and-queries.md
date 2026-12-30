# Records and shared queries

Rules are in the [data model rules](../schemas/README.md#data-model-rules); the legend is in the [diagrams README](README.md#diagram-legend).

```mermaid
classDiagram
    class TaskRecord {
        id
        appDataId
        moduleId optional
    }
    class EventRecord {
        id
        appDataId
        moduleId optional
    }
    class ModuleRecord {
        id
        appDataId
        handbookId
    }
    class TaskDetails {
        task TaskRecord
        module ModuleRecord optional
    }
    TaskRecord ..> ModuleRecord : references by moduleId
    EventRecord ..> ModuleRecord : references by moduleId
    TaskDetails --> TaskRecord : task
    TaskDetails --> ModuleRecord : resolved module
```
