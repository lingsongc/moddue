# Records and shared queries

Rules and the legend are in [ADL-014](../ADL.md#adl-014).

```mermaid
classDiagram
    class TaskRecord {
        schemaVersion
        id
        appDataId
        moduleId optional
        title
        category
        completed
        deadline optional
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
    TaskDetails --> TaskRecord : task
    TaskDetails --> ModuleRecord : resolved module
    TaskQueries ..> TaskDetails : assembles
```
