// Daily parsing usage for the whole service: parses per device and per network, and Workers AI neurons used. It keeps
// only salted hashes and counts for the current UTC day, and forgets everything once the day changes.

export type UsageStorage = {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  deleteAll(): Promise<void>;
};

export type UsageLimits = { perDevice: number; perNetwork: number; neuronCap: number | null };

export type UsageRequest = { day: string; deviceKey: string; networkKey: string; limits: UsageLimits };

export type Reservation = { ok: true } | { ok: false; limit: 'device' | 'network' | 'service' };

export class UsageLedger {
  constructor(private readonly storage: UsageStorage) {}

  // Counts one parse against its device and network, unless a limit is already reached.
  async reserve({ day, deviceKey, networkKey, limits }: UsageRequest): Promise<Reservation> {
    await this.startDay(day);
    const neurons = await this.count('neurons');
    if (limits.neuronCap !== null && neurons >= limits.neuronCap) return { ok: false, limit: 'service' };
    const device = await this.count(`device:${deviceKey}`);
    if (device >= limits.perDevice) return { ok: false, limit: 'device' };
    const network = await this.count(`network:${networkKey}`);
    if (network >= limits.perNetwork) return { ok: false, limit: 'network' };
    await this.storage.put(`device:${deviceKey}`, device + 1);
    await this.storage.put(`network:${networkKey}`, network + 1);
    return { ok: true };
  }

  async recordNeurons(day: string, neurons: number): Promise<void> {
    await this.startDay(day);
    await this.storage.put('neurons', await this.count('neurons') + neurons);
  }

  private async startDay(day: string): Promise<void> {
    if (await this.storage.get<string>('day') === day) return;
    await this.storage.deleteAll();
    await this.storage.put('day', day);
  }

  private async count(key: string): Promise<number> {
    return await this.storage.get<number>(key) ?? 0;
  }
}
