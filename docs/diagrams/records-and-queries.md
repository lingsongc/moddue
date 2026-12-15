# Records and shared queries

Rules are in the [data model rules](../schemas/README.md#data-model-rules); the legend is in the [diagrams README](README.md#diagram-legend).

```mermaid
classDiagram
    class TaskRecord {
        schemaVersion
        id
        appDataId
        moduleId optional
        title
        category
        status
        deadline optional
        description optional
    }
    class EventRecord {
        schemaVersion
        id
        appDataId
        moduleId optional
        title
        when
        description optional
    }
    class ModuleRecord {
        schemaVersion
        id
        appDataId
        handbookId
        code
        name
        colour
    }
    class TaskDetails {
        task TaskRecord
        module ModuleRecord optional
    }
    class TaskQueries {
        getDetails(taskId) TaskDetails
    }
    TaskRecord ..> ModuleRecord : references by moduleId
    EventRecord ..> ModuleRecord : references by moduleId
    TaskDetails --> TaskRecord : task
    TaskDetails --> ModuleRecord : resolved module
    TaskQueries ..> TaskDetails : assembles
```
