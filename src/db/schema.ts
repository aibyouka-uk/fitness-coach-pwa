export const CURRENT_SCHEMA_VERSION = 1;

export const STORE_NAMES = [
  'profile',
  'weights',
  'measurements',
  'meals',
  'quickItems',
  'supplements',
  'supplementLog',
  'workouts',
  'equipment',
  'lifts',
  'plans',
  'draftSession',
  'activities',
  'aiQueue',
  'settingsMeta',
] as const;

export type StoreName = typeof STORE_NAMES[number];

export const STORE_KEYS: Record<StoreName, string> = {
  profile: 'id',
  weights: 'date',
  measurements: 'date',
  meals: 'id',
  quickItems: 'id',
  supplements: 'id',
  supplementLog: 'date',
  workouts: 'id',
  equipment: 'id',
  lifts: 'exerciseFamily',
  plans: 'weekStartDate',
  draftSession: 'id',
  activities: 'id',
  aiQueue: 'id',
  settingsMeta: 'key',
};

export interface Migration {
  from: number;
  to: number;
  upgradeDb: (db: IDBDatabase) => void;
  upgradeData: (data: Record<string, unknown[]>) => Record<string, unknown[]>;
}

export const migrations: Migration[] = [
  {
    from: 0,
    to: 1,
    upgradeDb(db) {
      STORE_NAMES.forEach((storeName) => {
        if (!db.objectStoreNames.contains(storeName)) {
          const store = db.createObjectStore(storeName, { keyPath: STORE_KEYS[storeName] });
          if (storeName === 'meals' || storeName === 'workouts' || storeName === 'activities') {
            store.createIndex('date', 'date');
          }
        }
      });
    },
    upgradeData(data) {
      // Ensure all store names exist as arrays
      const normalized: Record<string, unknown[]> = {};
      STORE_NAMES.forEach((storeName) => {
        if (storeName in data && Array.isArray(data[storeName])) {
          normalized[storeName] = data[storeName];
        } else {
          normalized[storeName] = [];
        }
      });
      return normalized;
    },
  },
];

export function runDbMigrations(
  db: IDBDatabase,
  oldVersion: number,
  newVersion: number
): void {
  // Apply migrations from oldVersion to newVersion - 1
  for (let version = oldVersion; version < newVersion; version++) {
    const migration = migrations.find((m) => m.from === version && m.to === version + 1);
    if (migration) {
      migration.upgradeDb(db);
    }
  }
}

export function migrateBackupData(
  data: Record<string, unknown[]>,
  fromVersion: number
): Record<string, unknown[]> {
  // If fromVersion is newer than current, throw error (handled elsewhere)
  // Apply migrations from fromVersion to CURRENT_SCHEMA_VERSION - 1
  let result = { ...data };
  
  const startVersion = Math.max(0, fromVersion);
  for (let version = startVersion; version < CURRENT_SCHEMA_VERSION; version++) {
    const migration = migrations.find((m) => m.from === version && m.to === version + 1);
    if (migration) {
      result = migration.upgradeData(result);
    }
  }
  
  return result;
}
