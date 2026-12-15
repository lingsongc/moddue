# Class diagrams

How Moddue's records relate. The app's layers are in [ARCHITECTURE.md](../ARCHITECTURE.md).

- [AppData overview](app-data.md)
- [Academic structure and tasks](academic.md)
- [Notes and attachments](notes.md)
- [Records and shared queries](records-and-queries.md)

Record fields are defined in the [schemas](../schemas/README.md); the data model rules are in [its rules section](../schemas/README.md#data-model-rules).

## Diagram legend

Association diagrams show domain relationships, not object pointers. The record/query diagram shows storage IDs. Fields are partial. `0..1` is optional and `0..*` is any number. Composition means ownership, not immediate physical deletion of recovery data.
