// Pure helpers for the optional visual second-check panel on an inspection result.

export function visualTriagePath(inspectionId) {
  return `/api/inspections/${inspectionId}/visual-triage`;
}

export function canRunVisualTriage({enabled, record}) {
  return Boolean(enabled && record && record.id);
}

export function formatVisualTriage(result) {
  if (!result) return null;
  const detected = Boolean(result.defect_detected);
  const items = [];
  if (result.defect_type) {
    items.push({label: 'Likely defect type', value: result.defect_type});
  }
  if (result.location) {
    items.push({label: 'Where on photo', value: result.location});
  }
  const seconds = typeof result.inference_ms === 'number'
    ? `${(result.inference_ms / 1000).toFixed(1)}s`
    : '';
  return {
    detected,
    headline: detected ? 'Possible defect spotted' : 'Looks normal on second check',
    tone: detected ? 'bad' : 'ok',
    referenceNote: result.used_reference
      ? 'Compared against the closest normal reference photo.'
      : 'Checked from the inspection photo alone.',
    items,
    timing: seconds,
  };
}
