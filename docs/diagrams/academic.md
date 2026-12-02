# Academic structure and tasks

Each slot references its timetable through `timetableId`; the timetable stores no slot list. Rules and the legend are in [ADL-014](../ADL.md#adl-014).

```mermaid
classDiagram
    class Handbook {
        id
        name
        academicYear
        institution
        programmeOrLevel
        startDate
        endDate
    }
    class Module {
        id
        code
        name
        colour
    }
    class Timetable {
        id
    }
    class Slot {
        id
        weekday
        startTime
        endTime
        timezone
        location
        sessionType
        classNumber
        weekPattern
    }
    class Task {
        id
        title
        category
        completed
    }
    class Deadline {
        instant
        originalTimezone
        enteredDate
        enteredTime
    }
    Handbook "1" -- "0..*" Module : contains
    Handbook "1" -- "1" Timetable : has
    Timetable "1" *-- "0..*" Slot : contains
    Module "1" -- "0..*" Slot : schedules
    Module "0..1" -- "0..*" Task : contextualises
    Task "1" *-- "0..1" Deadline : has
```
