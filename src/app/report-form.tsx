import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isApiError, toUserMessage } from '../api/errors';
import { createReport, getReport, ReportValidationError, updateReport } from '../api/reports';
import { useAuth } from '../auth/AuthProvider';
import { FormField } from '../components/FormField';
import { StateView } from '../components/StateView';
import { colors, radius, spacing } from '../theme';
import { COMMENT_MAX_LENGTH, CONDITIONS, type ReportCondition, type ReportErrors } from '../utils/reportValidation';
import { isValidLatitude, isValidLongitude, parseCoordinate, sanitizeLabel } from '../utils/validation';

export default function ReportFormScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const params = useLocalSearchParams<{ id?: string; place?: string; region?: string; lat?: string; lon?: string }>();
  const editingId = params.id;

  // Las coordenadas llegan de la pantalla de clima o de un enlace: se validan aquí.
  const coordinates = useMemo(() => {
    const latitude = parseCoordinate(params.lat);
    const longitude = parseCoordinate(params.lon);
    return isValidLatitude(latitude) && isValidLongitude(longitude)
      ? { latitude, longitude }
      : { latitude: null, longitude: null };
  }, [params.lat, params.lon]);

  const [placeName, setPlaceName] = useState(sanitizeLabel(params.place, 60));
  const [region, setRegion] = useState(sanitizeLabel(params.region, 120));
  const [condition, setCondition] = useState<ReportCondition | null>(null);
  const [temperature, setTemperature] = useState('');
  const [comment, setComment] = useState('');
  const [fieldErrors, setFieldErrors] = useState<ReportErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(Boolean(editingId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadRequest, setLoadRequest] = useState(0);

  useEffect(() => {
    if (!editingId) return;
    const controller = new AbortController();
    getReport(editingId, { signal: controller.signal })
      .then((report) => {
        if (controller.signal.aborted) return;
        if (!report) {
          setLoadError('El reporte ya no existe.');
        } else if (report.userId !== session?.user.id) {
          setLoadError('Solo puedes editar tus propios reportes.');
        } else {
          setPlaceName(report.placeName);
          setRegion(report.region ?? '');
          setCondition(report.condition);
          setTemperature(report.temperatureC === null ? '' : String(report.temperatureC));
          setComment(report.comment);
          setLoadError(null);
        }
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted || (isApiError(e) && e.kind === 'aborted')) return;
        setLoadError(toUserMessage(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [editingId, session?.user.id, loadRequest]);

  const submit = async () => {
    Keyboard.dismiss();
    setFieldErrors({});
    setError(null);
    setSending(true);
    const draft = { placeName, region, ...coordinates, condition, temperature, comment };
    try {
      const report = editingId ? await updateReport(editingId, draft) : await createReport(draft);
      // Vuelve a la lista, que consulta otra vez el servicio remoto.
      router.dismissTo({
        pathname: '/reports',
        params: {
          notice: editingId ? 'updated' : 'created',
          place: params.place ? report.placeName : '',
        },
      });
    } catch (e) {
      if (e instanceof ReportValidationError) setFieldErrors(e.fields);
      else setError(toUserMessage(e));
    } finally {
      setSending(false);
    }
  };

  const title = editingId ? 'Editar reporte' : 'Nuevo reporte';

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
        <Stack.Screen options={{ title }} />
        <StateView testID="state-loading" variant="loading" title="Cargando el reporte…" />
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
        <Stack.Screen options={{ title }} />
        <StateView
          testID="state-error"
          variant="error"
          title="No se puede editar este reporte"
          message={loadError}
          actionLabel="Reintentar"
          onAction={() => {
            setLoading(true);
            setLoadError(null);
            setLoadRequest((r) => r + 1);
          }}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? (
          <View style={styles.errorBox} testID="report-error" accessibilityRole="alert">
            <Text style={styles.errorText}>{error} Tus datos siguen en el formulario.</Text>
          </View>
        ) : null}
        {fieldErrors.coordinates ? <Text style={styles.fieldError}>{fieldErrors.coordinates}</Text> : null}

        <FormField
          testID="report-place"
          label="Ciudad"
          value={placeName}
          onChangeText={setPlaceName}
          error={fieldErrors.placeName}
          placeholder="Ej. Toluca"
          autoCapitalize="words"
          maxLength={70}
          editable={!sending && !editingId}
          hint={editingId ? 'La ciudad no se puede cambiar al editar.' : region || undefined}
        />

        <View style={styles.field}>
          <Text style={styles.label}>Condición observada</Text>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {CONDITIONS.map((c) => {
              const selected = condition === c.value;
              return (
                <Pressable
                  key={c.value}
                  testID={`condition-${c.value}`}
                  onPress={() => setCondition(c.value)}
                  disabled={sending}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                    {c.icon} {c.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {fieldErrors.condition ? (
            <Text style={styles.fieldError} testID="report-condition-error" accessibilityRole="alert">
              {fieldErrors.condition}
            </Text>
          ) : null}
        </View>

        <FormField
          testID="report-temperature"
          label="Temperatura en °C (opcional)"
          value={temperature}
          onChangeText={setTemperature}
          error={fieldErrors.temperature}
          placeholder="Ej. 18"
          keyboardType="numbers-and-punctuation"
          maxLength={6}
          editable={!sending}
        />

        <FormField
          testID="report-comment"
          label="Comentario"
          value={comment}
          onChangeText={setComment}
          error={fieldErrors.comment}
          hint={`${comment.length}/${COMMENT_MAX_LENGTH}`}
          placeholder="¿Cómo está el clima donde estás?"
          multiline
          maxLength={COMMENT_MAX_LENGTH + 20}
          editable={!sending}
        />

        <Pressable
          testID="report-submit"
          onPress={submit}
          disabled={sending}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed, sending && styles.buttonDisabled]}
        >
          <Text style={styles.buttonText}>
            {sending ? 'Enviando…' : editingId ? 'Guardar cambios' : 'Enviar reporte'}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg },
  errorBox: { backgroundColor: colors.dangerBg, borderRadius: radius.md, padding: spacing.md },
  errorText: { color: colors.danger, fontSize: 13, lineHeight: 18 },
  field: { gap: spacing.sm },
  label: { fontSize: 14, fontWeight: '700', color: colors.text },
  fieldError: { fontSize: 13, color: colors.danger },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: 14 },
  chipTextSelected: { color: colors.onPrimary, fontWeight: '700' },
  button: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  buttonPressed: { backgroundColor: colors.primaryDark },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: colors.onPrimary, fontWeight: '700', fontSize: 15 },
});
