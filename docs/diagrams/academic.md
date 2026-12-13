# Academic structure and tasks

Each slot references its timetable through `timetableId`; the timetable stores no slot list. Rules are in the [data model rules](../schemas/README.md#data-model-rules); the legend is in the [diagrams README](README.md#diagram-legend).

```mermaid
classDiagram
    class Handbook {
        id
        name
        educationLevel
        studyYear
        academicPeriod
        academicYear
        institution
        programmeOrLevel
        startDate
        endDate
        teachingPeriod
        specialWeeks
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
        status
        description optional
    }
    class Event {
        id
        title
        when
        description optional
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
    Module "0..1" -- "0..*" Event : contextualises
    Task "1" *-- "0..1" Deadline : has
```
