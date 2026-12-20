/**
 * Hybrid logical clock. Orders writes made on different devices without trusting that their
 * wall clocks agree, and breaks exact ties by device id so every replica picks the same winner.
 */
export interface HLC {
  wall: number;
  counter: number;
  node: string;
}

export function compareHLC(a: HLC, b: HLC): number {
  if (a.wall !== b.wall) return a.wall < b.wall ? -1 : 1;
  if (a.counter !== b.counter) return a.counter < b.counter ? -1 : 1;
  if (a.node !== b.node) return a.node < b.node ? -1 : 1;
  return 0;
}

export class Clock {
  private wall = 0;
  private counter = 0;
  constructor(
    readonly node: string,
    private readonly physical: () => number = () => Date.now(),
  ) {}

  now(): HLC {
    const p = this.physical();
    if (p > this.wall) {
      this.wall = p;
      this.counter = 0;
    } else {
      this.counter += 1;
    }
    return { wall: this.wall, counter: this.counter, node: this.node };
  }

  /** Move forward past a stamp seen from another device, so later local writes sort after it. */
  observe(remote: HLC): void {
    if (remote.wall > this.wall || (remote.wall === this.wall && remote.counter >= this.counter)) {
      this.wall = remote.wall;
      this.counter = remote.counter + 1;
    }
  }
}
