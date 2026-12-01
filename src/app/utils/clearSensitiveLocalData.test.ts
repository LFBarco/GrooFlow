import { beforeEach, describe, expect, it } from 'vitest';

import { clearSensitiveLocalData, isSensitiveStorageKey } from './clearSensitiveLocalData';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, String(value));
  }
}

describe('clearSensitiveLocalData', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true });
    Object.defineProperty(globalThis, 'sessionStorage', { value: new MemoryStorage(), configurable: true });
  });

  it('clasifica claves con PII', () => {
    expect(isSensitiveStorageKey('gooflow:buk-asistencia:v1:abc')).toBe(true);
    expect(isSensitiveStorageKey('gooflow:asistencia-snapshots:v1')).toBe(true);
    expect(isSensitiveStorageKey('grooflow_last_user')).toBe(true);
    expect(isSensitiveStorageKey('grooflow_data:users')).toBe(true);
    expect(isSensitiveStorageKey('grooflow_settings:rrhh')).toBe(true);
    expect(isSensitiveStorageKey('grooflow_user_profile_extras_12')).toBe(true);

    expect(isSensitiveStorageKey('grooflow_theme')).toBe(false);
    expect(isSensitiveStorageKey('grooflow_remember_email')).toBe(false);
    expect(isSensitiveStorageKey('grooflow_menu_favorites_12')).toBe(false);
    expect(isSensitiveStorageKey('gooflow:sql-retry-queue:v1')).toBe(false);
  });

  it('borra PII y conserva preferencias y escrituras pendientes', () => {
    localStorage.setItem('gooflow:buk-asistencia:v1:x', '[]');
    localStorage.setItem('grooflow_data:users', '[]');
    localStorage.setItem('grooflow_last_user', '{}');
    localStorage.setItem('grooflow_theme', 'dark');
    localStorage.setItem('gooflow:sql-retry-queue:v1', '[]');
    sessionStorage.setItem('gooflow:asistencia-operational:v1', '{}');
    sessionStorage.setItem('grooflow_tab_id', 'tab-1');

    expect(clearSensitiveLocalData()).toBe(4);

    expect(localStorage.getItem('gooflow:buk-asistencia:v1:x')).toBeNull();
    expect(localStorage.getItem('grooflow_data:users')).toBeNull();
    expect(localStorage.getItem('grooflow_last_user')).toBeNull();
    expect(sessionStorage.getItem('gooflow:asistencia-operational:v1')).toBeNull();
    expect(localStorage.getItem('grooflow_theme')).toBe('dark');
    expect(localStorage.getItem('gooflow:sql-retry-queue:v1')).toBe('[]');
    expect(sessionStorage.getItem('grooflow_tab_id')).toBe('tab-1');
  });
});
