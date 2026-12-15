// Durable Object that holds the service's single usage ledger, so every Worker instance counts against the same limits.
import { DurableObject } from 'cloudflare:workers';
import { UsageLedger, type Reservation, type UsageRequest } from './usageLedger';

export class UsageCounter extends DurableObject {
  private readonly ledger = new UsageLedger(this.ctx.storage);

  async reserve(request: UsageRequest): Promise<Reservation> {
    const reservation = await this.ledger.reserve(request);
    // Clears the day's hashes at midnight UTC even if no request arrives the next day.
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(nextUtcMidnight());
    return reservation;
  }

  async recordNeurons(day: string, neurons: number): Promise<void> {
    await this.ledger.recordNeurons(day, neurons);
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

function nextUtcMidnight(): number {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
}
