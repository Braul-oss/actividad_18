import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { signOut } from '../api/auth';
import { isApiError, toUserMessage } from '../api/errors';
import { listReports, type Report } from '../api/reports';
import { isSupabaseConfigured, NOT_CONFIGURED_MESSAGE } from '../api/supabase';
import { useAuth } from '../auth/AuthProvider';
import { ReportCard } from '../components/ReportCard';
import { StateView } from '../components/StateView';
import { colors, radius, spacing } from '../theme';
import { sanitizeLabel } from '../utils/validation';

const NOTICES: Record<string, string> = {
  created: 'Reporte enviado. Ya aparece en el servicio remoto.',
  updated: 'Reporte actualizado en el servicio remoto.',
};

export default function ReportsScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const params = useLocalSearchParams<{
    place?: string;
    region?: string;
    lat?: string;
    lon?: string;
    notice?: string;
  }>();
  const place = sanitizeLabel(params.place, 60);

  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [refreshing, setRefreshing] = useState(false);
  const [request, setRequest] = useState(0);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  // Se vuelve a consultar el servicio cada vez que la pantalla recibe el foco.
  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured) return;
      const controller = new AbortController();
      listReports({ place: place || undefined, signal: controller.signal })
        .then((data) => {
          if (controller.signal.aborted) return;
          setReports(data);
          setError(null);
        })
        .catch((e: unknown) => {
          if (controller.signal.aborted || (isApiError(e) && e.kind === 'aborted')) return;
          setError(toUserMessage(e));
        })
        .finally(() => {
          if (controller.signal.aborted) return;
          setLoading(false);
          setRefreshing(false);
        });
      return () => controller.abort();
      // `request` fuerza una consulta nueva al actualizar o reintentar.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [place, request]),
  );

  const refresh = () => {
    setRefreshing(true);
    setRequest((r) => r + 1);
  };

  const retry = () => {
    setLoading(true);
    setError(null);
    setRequest((r) => r + 1);
  };

  const openNew = () => {
    router.setParams({ notice: undefined });
    if (!session) {
      router.push('/login');
      return;
    }
    router.push({
      pathname: '/report-form',
      params: {
        place,
        region: sanitizeLabel(params.region, 120),
        lat: params.lat ?? '',
        lon: params.lon ?? '',
      },
    });
  };

  const openEdit = (report: Report) => {
    router.setParams({ notice: undefined });
    router.push({ pathname: '/report-form', params: { id: report.id } });
  };

  const handleSignOut = () => {
    setSignOutError(null);
    signOut().catch((e: unknown) => setSignOutError(toUserMessage(e)));
  };

  const title = place ? `Reportes: ${place.length > 16 ? `${place.slice(0, 15)}…` : place}` : 'Reportes de clima';
  const notice = params.notice ? NOTICES[params.notice] : undefined;

  const screen = (body: React.ReactNode) => (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title }} />
      {body}
    </SafeAreaView>
  );

  if (!isSupabaseConfigured) {
    return screen(
      <StateView
        testID="state-not-configured"
        variant="error"
        title={NOT_CONFIGURED_MESSAGE.title}
        message={NOT_CONFIGURED_MESSAGE.message}
      />,
    );
  }

  const header = (
    <View style={styles.header}>
      {notice ? (
        <View style={styles.success} testID="report-notice" accessibilityRole="alert">
          <Text style={styles.successText}>✓ {notice}</Text>
        </View>
      ) : null}
      {error && reports ? (
        <View style={styles.banner} testID="reports-refresh-error" accessibilityRole="alert">
          <Text style={styles.bannerText}>⚠️ {error} Se muestran los últimos datos obtenidos.</Text>
        </View>
      ) : null}
      {signOutError ? <Text style={styles.bannerText}>{signOutError}</Text> : null}
      <View style={styles.account}>
        {session ? (
          <>
            <Text style={styles.accountText} numberOfLines={1} testID="session-email">
              Sesión: {session.user.email}
            </Text>
            <Pressable testID="sign-out" onPress={handleSignOut} accessibilityRole="button" hitSlop={10}>
              <Text style={styles.link}>Cerrar sesión</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.accountText}>Inicia sesión para enviar reportes.</Text>
            <Pressable testID="go-login" onPress={() => router.push('/login')} accessibilityRole="button" hitSlop={10}>
              <Text style={styles.link}>Iniciar sesión</Text>
            </Pressable>
          </>
        )}
      </View>
      <Pressable
        testID="new-report"
        onPress={openNew}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
      >
        <Text style={styles.buttonText}>＋  Nuevo reporte</Text>
      </Pressable>
    </View>
  );

  if (loading && !reports) {
    return screen(<StateView testID="state-loading" variant="loading" title="Consultando reportes…" />);
  }

  if (!reports) {
    return screen(
      <StateView
        testID="state-error"
        variant="error"
        title="No se pudieron consultar los reportes"
        message={error ?? undefined}
        actionLabel="Reintentar"
        onAction={retry}
      />,
    );
  }

  return screen(
    <FlatList
      testID="reports-list"
      data={reports}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <ReportCard report={item} isOwner={item.userId === session?.user.id} onEdit={openEdit} />
      )}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <StateView
          testID="state-empty"
          variant="empty"
          icon="📝"
          title={place ? `Aún no hay reportes de ${place}` : 'Aún no hay reportes'}
          message="Sé la primera persona en compartir cómo está el clima."
        />
      }
      contentContainerStyle={styles.list}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.primary]} tintColor={colors.primary} />
      }
    />,
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.lg, gap: spacing.md },
  header: { gap: spacing.md, marginBottom: spacing.xs },
  success: { backgroundColor: '#E3F6E8', borderRadius: radius.md, padding: spacing.md },
  successText: { color: '#1B6B34', fontSize: 13, lineHeight: 18, fontWeight: '600' },
  banner: { backgroundColor: colors.warningBg, borderRadius: radius.md, padding: spacing.md },
  bannerText: { color: colors.warning, fontSize: 13, lineHeight: 18 },
  account: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  accountText: { flex: 1, fontSize: 13, color: colors.textMuted },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
  button: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  buttonPressed: { backgroundColor: colors.primaryDark },
  buttonText: { color: colors.onPrimary, fontWeight: '700', fontSize: 15 },
});
