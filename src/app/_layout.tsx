import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, Text, View } from 'react-native';

import { AuthProvider, useAuth } from '../auth/AuthProvider';
import { StateView } from '../components/StateView';
import { colors } from '../theme';

function ReportsHeaderLink() {
  const router = useRouter();
  return (
    <Pressable
      testID="open-reports"
      onPress={() => router.push('/reports')}
      accessibilityRole="link"
      accessibilityLabel="Ver reportes de clima"
      hitSlop={10}
      style={{ paddingHorizontal: 8 }}
    >
      <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 15 }}>Reportes</Text>
    </Pressable>
  );
}

function RootNavigator() {
  const { session, loading } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
        <StateView variant="loading" title="Cargando…" />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.text, fontWeight: '700' },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen
        name="index"
        options={{ title: 'ClimaYa', headerRight: () => <ReportsHeaderLink /> }}
      />
      <Stack.Screen name="weather" options={{ title: 'Clima' }} />
      <Stack.Screen name="reports" options={{ title: 'Reportes de clima' }} />
      <Stack.Screen name="login" options={{ title: 'Acceso' }} />
      {/* Solo evita la navegación sin sesión: la autorización real está en el servidor. */}
      <Stack.Protected guard={session !== null} redirectTo="/login">
        <Stack.Screen name="report-form" options={{ title: 'Nuevo reporte' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <RootNavigator />
    </AuthProvider>
  );
}
