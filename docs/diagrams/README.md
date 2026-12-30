# Class diagrams

How Moddue's records relate. The diagrams show relationships and only the fields that explain them; every field is in the [schemas](../schemas/README.md). The app's layers are in [ARCHITECTURE](../ARCHITECTURE.md).

- [AppData overview](app-data.md)
- [Academic structure and tasks](academic.md)
- [Notes and attachments](notes.md)
- [Records and shared queries](records-and-queries.md)

The rules behind them are in the [data model rules](../schemas/README.md#data-model-rules).

## Diagram legend

Association diagrams show domain relationships, not object pointers. The record/query diagram shows storage IDs. `0..1` is optional and `0..*` is any number. Composition means ownership, not immediate physical deletion of recovery data.
