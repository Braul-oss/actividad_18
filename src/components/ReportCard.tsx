import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Report } from '../api/reports';
import { colors, radius, shadow, spacing } from '../theme';
import { CONDITIONS } from '../utils/reportValidation';
import { formatTemperature } from '../utils/weather';

interface Props {
  report: Report;
  isOwner: boolean;
  onEdit: (report: Report) => void;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
}

export function ReportCard({ report, isOwner, onEdit }: Props) {
  const condition = CONDITIONS.find((c) => c.value === report.condition);
  const edited = report.updatedAt !== report.createdAt;
  return (
    <View style={styles.card} testID="report-card">
      <View style={styles.header}>
        <Text style={styles.icon}>{condition?.icon}</Text>
        <View style={styles.titles}>
          <Text style={styles.place} numberOfLines={1}>{report.placeName}</Text>
          {report.region ? <Text style={styles.region} numberOfLines={1}>{report.region}</Text> : null}
        </View>
        {report.temperatureC !== null ? (
          <Text style={styles.temperature}>{formatTemperature(report.temperatureC)}</Text>
        ) : null}
      </View>
      <Text style={styles.condition}>{condition?.label}</Text>
      <Text style={styles.comment}>{report.comment}</Text>
      <View style={styles.footer}>
        <Text style={styles.meta}>
          {isOwner ? 'Tu reporte' : 'Otro usuario'} · {formatDate(report.createdAt)}
          {edited ? ' · Editado' : ''}
        </Text>
        {isOwner ? (
          <Pressable
            testID="report-edit"
            onPress={() => onEdit(report)}
            accessibilityRole="button"
            accessibilityLabel={`Editar reporte de ${report.placeName}`}
            hitSlop={10}
          >
            <Text style={styles.edit}>Editar</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
    ...shadow,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: { fontSize: 28 },
  titles: { flex: 1 },
  place: { fontSize: 16, fontWeight: '700', color: colors.text },
  region: { fontSize: 12, color: colors.textMuted },
  temperature: { fontSize: 18, fontWeight: '700', color: colors.text },
  condition: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
  comment: { fontSize: 14, lineHeight: 20, color: colors.text },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  meta: { flex: 1, fontSize: 12, color: colors.textMuted },
  edit: { fontSize: 14, fontWeight: '700', color: colors.primary },
});
