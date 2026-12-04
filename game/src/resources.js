// Starlight Prospector — resource catalogue and the cargo hold.

export const RESOURCE_INFO = {
  iron: { label: 'Iron', value: 4, color: '#e08a52' },
  ice: { label: 'Ice Crystal', value: 11, color: '#8fd8ff' },
  artifact: { label: 'Ancient Artifact', value: 45, color: '#ffd76a' },
};

/** Create a cargo hold with a value target and live value accounting. */
export function createCargo(target) {
  return {
    counts: { iron: 0, ice: 0, artifact: 0 },
    value: 0,
    target,

    add(resource, n) {
      const info = RESOURCE_INFO[resource];
      if (!info || !n) return 0;
      this.counts[resource] += n;
      const gained = info.value * n;
      this.value += gained;
      return gained;
    },

    reached() {
      return this.value >= this.target;
    },
  };
}
