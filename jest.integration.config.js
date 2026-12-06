/**
 * Pruebas de integración contra servicios reales: Open-Meteo y Supabase (requieren internet).
 * Los datos de Supabase se leen de .env.local; sin ellos esas pruebas se omiten.
 */
const fs = require('fs');
const path = require('path');

try {
  const text = fs.readFileSync(path.join(__dirname, '.env.local'), 'utf8');
  const read = (name) => new RegExp(`^${name}=(.*)$`, 'm').exec(text)?.[1].trim() ?? '';
  process.env.SUPABASE_TEST_URL = read('EXPO_PUBLIC_SUPABASE_URL');
  process.env.SUPABASE_TEST_KEY = read('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
} catch {
  // Sin .env.local solo se ejecutan las pruebas de Open-Meteo.
}

module.exports = {
  preset: 'jest-expo/node',
  testMatch: ['<rootDir>/integration/**/*.test.ts'],
};
