// Database over a driver: runs one operation at a time, with scoped transactions and a single close.
import type { Database, SqlDriver, SqlExecutor, SqlValue } from './sqlTypes';

// Drivers recognise these exact strings, because only this module issues transaction commands.
export const BEGIN_TRANSACTION = 'BEGIN IMMEDIATE';
export const COMMIT_TRANSACTION = 'COMMIT';
export const ROLLBACK_TRANSACTION = 'ROLLBACK';

export function createDatabase(driver: SqlDriver): Database {
  let closing = false;
  let queue: Promise<void> = Promise.resolve();
  let closeResult: Promise<void> | undefined;
  let isPoisoned = false;
  let poisonReason: unknown;

  function ensureNotPoisoned(): void {
    if (isPoisoned) {
      throw new Error('Database connection is poisoned after a failed rollback', { cause: poisonReason });
    }
  }

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    if (closing || isPoisoned) {
      return Promise.reject(new Error(isPoisoned ? 'Database connection is poisoned' : 'Database connection is closed'));
    }

    const result = queue.then(async () => {
      ensureNotPoisoned();
      return operation();
    });
    queue = result.then(() => undefined, () => undefined);
    return result;
  }

  const database: Database = {
    execute(sql: string, params: readonly SqlValue[] = []): Promise<void> {
      return enqueue(() => driver.execute(sql, params));
    },

    query(sql: string, params: readonly SqlValue[] = []) {
      return enqueue(() => driver.query(sql, params));
    },

    transaction<T>(operation: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      return enqueue(async () => {
        await driver.execute(BEGIN_TRANSACTION);
        let scopeOpen = true;
        let transactionQueue: Promise<void> = Promise.resolve();
        let statementFailed = false;
        let statementFailure: unknown;

        function enqueueStatement<T>(statement: () => Promise<T>): Promise<T> {
          if (!scopeOpen) return Promise.reject(new Error('Transaction scope is closed'));

          const result = transactionQueue.then(async () => {
            if (statementFailed) throw statementFailure;
            try {
              return await statement();
            } catch (error) {
              statementFailed = true;
              statementFailure = error;
              throw error;
            }
          });
          transactionQueue = result.then(() => undefined, () => undefined);
          return result;
        }

        const tx: SqlExecutor = {
          execute(sql, params = []) {
            return enqueueStatement(() => driver.execute(sql, params));
          },
          query(sql, params = []) {
            return enqueueStatement(() => driver.query(sql, params));
          },
        };

        try {
          const result = await operation(tx);
          scopeOpen = false;
          await transactionQueue;
          if (statementFailed) throw statementFailure;
          await driver.execute(COMMIT_TRANSACTION);
          return result;
        } catch (error) {
          scopeOpen = false;
          await transactionQueue;
          try {
            await driver.execute(ROLLBACK_TRANSACTION);
          } catch (rollbackError) {
            // Full storage, I/O and memory errors can make SQLite roll back by itself; the transaction is already gone.
            if (rollbackError instanceof Error && /no transaction is active/i.test(rollbackError.message)) throw error;
            isPoisoned = true;
            poisonReason = rollbackError;
            throw new AggregateError([error, rollbackError], 'Transaction failed and rollback failed');
          }
          throw error;
        }
      });
    },

    close(): Promise<void> {
      if (closeResult) return closeResult;

      closing = true;
      closeResult = queue.then(async () => {
        try {
          await driver.close();
        } catch (error) {
          closeResult = undefined;
          throw error;
        }
      });
      queue = closeResult.then(() => undefined, () => undefined);
      return closeResult;
    },
  };

  return database;
}
