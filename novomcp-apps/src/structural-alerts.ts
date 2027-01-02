/**
 * Reads a structural-alert block, whichever shape it arrives in.
 *
 * The engine's local RDKit screen returns `{alert_count, alerts: [{name, catalog}]}`,
 * while its service-backed path returns `{has_pains, pains_count, has_reactive_groups,
 * has_structural_alerts}`. A viewer that knows only the second shape reports a
 * flagged molecule as clean, so read both here.
 */
export interface StructuralAlerts {
  has_pains?: boolean;
  pains_count?: number;
  has_reactive_groups?: boolean;
  has_structural_alerts?: boolean;
  structural_alert_count?: number;
  alert_count?: number;
  alerts?: { name?: string; catalog?: string }[];
  error?: string;
}

export interface AlertSummary {
  /** True only when the screen ran and found nothing. */
  clean: boolean;
  count: number;
  /** Catalog names that flagged the molecule, e.g. ["PAINS", "Brenk"]. */
  catalogs: string[];
  /** Set when the screen itself failed, so nothing can be said either way. */
  error?: string;
}

export function readAlerts(alerts?: StructuralAlerts | null): AlertSummary | null {
  if (!alerts || typeof alerts !== "object") return null;
  if (alerts.error) return { clean: false, count: 0, catalogs: [], error: alerts.error };

  const listed = Array.isArray(alerts.alerts) ? alerts.alerts : [];
  const count =
    alerts.structural_alert_count ??
    alerts.alert_count ??
    (listed.length || (alerts.pains_count ?? 0));

  const catalogs: string[] = [];
  for (const alert of listed) {
    const catalog = alert?.catalog?.trim();
    if (catalog && !catalogs.includes(catalog)) catalogs.push(catalog);
  }
  if (!catalogs.length) {
    if (alerts.has_pains) catalogs.push("PAINS");
    if (alerts.has_reactive_groups) catalogs.push("Reactive");
  }

  const flagged =
    count > 0 ||
    alerts.has_structural_alerts === true ||
    alerts.has_pains === true ||
    alerts.has_reactive_groups === true;

  // Nothing to report at all: the tool didn't run this screen.
  if (!flagged && count === 0 && alerts.has_structural_alerts === undefined &&
      alerts.has_pains === undefined && alerts.has_reactive_groups === undefined &&
      alerts.alert_count === undefined && !Array.isArray(alerts.alerts)) {
    return null;
  }
  return { clean: !flagged, count, catalogs };
}
