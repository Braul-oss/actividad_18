import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Interfaz mínima que Supabase necesita para guardar la sesión. */
export interface SessionStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface KeyValueStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

/** Algunas versiones de iOS rechazan valores de más de 2048 bytes en SecureStore. */
const CHUNK_SIZE = 1800;
const MAX_CHUNKS = 32;

/**
 * Guarda la sesión en el almacén cifrado del sistema, dividida en fragmentos
 * porque un token de sesión puede superar el tamaño admitido por un solo valor.
 */
export function createChunkedStorage(store: KeyValueStore): SessionStorage {
  const countKey = (key: string) => `${key}.count`;
  const chunkKey = (key: string, index: number) => `${key}.${index}`;

  const readCount = async (key: string): Promise<number> => {
    const raw = await store.getItemAsync(countKey(key));
    const count = Number(raw);
    return raw !== null && Number.isInteger(count) && count >= 0 && count <= MAX_CHUNKS ? count : 0;
  };

  const removeChunks = async (key: string, from: number, to: number) => {
    for (let i = from; i < to; i += 1) await store.deleteItemAsync(chunkKey(key, i));
  };

  return {
    async getItem(key) {
      const count = await readCount(key);
      if (count === 0) return null;
      const parts: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const part = await store.getItemAsync(chunkKey(key, i));
        if (part === null) return null;
        parts.push(part);
      }
      return parts.join('');
    },

    async setItem(key, value) {
      const parts = value.match(new RegExp(`[\\s\\S]{1,${CHUNK_SIZE}}`, 'g')) ?? [];
      if (parts.length > MAX_CHUNKS) throw new Error('La sesión es demasiado grande para guardarse.');
      const previous = await readCount(key);
      for (let i = 0; i < parts.length; i += 1) await store.setItemAsync(chunkKey(key, i), parts[i]);
      await store.setItemAsync(countKey(key), String(parts.length));
      await removeChunks(key, parts.length, previous);
    },

    async removeItem(key) {
      const count = await readCount(key);
      await store.deleteItemAsync(countKey(key));
      await removeChunks(key, 0, count);
    },
  };
}

/**
 * SecureStore no existe en navegador. La versión web solo se usa para demostraciones
 * y guarda la sesión en localStorage, que no está cifrado.
 */
const webStorage: SessionStorage = {
  async getItem(key) {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  async setItem(key, value) {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      // Sin almacenamiento la sesión dura hasta recargar la página.
    }
  },
  async removeItem(key) {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // No hay nada que limpiar si el almacenamiento está bloqueado.
    }
  },
};

export const authSessionStorage: SessionStorage =
  Platform.OS === 'web' ? webStorage : createChunkedStorage(SecureStore);
