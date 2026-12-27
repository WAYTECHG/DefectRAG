import React, {useEffect, useRef, useState} from 'react';
import {Eye, LoaderCircle} from 'lucide-react';
import {friendlyError} from './userLanguage.mjs';
import {canRunVisualTriage, formatVisualTriage, visualTriagePath} from './visualTriage.mjs';

export default function VisualTriage({record, api, enabled}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const activeId = useRef('');

  useEffect(() => {
    activeId.current = record?.id || '';
    setBusy(false);
    setError('');
    setData(null);
  }, [record?.id]);

  if (!canRunVisualTriage({enabled, record})) {
    return null;
  }

  async function runCheck() {
    const targetId = record.id;
    activeId.current = targetId;
    setBusy(true);
    setError('');
    try {
      const response = await api(visualTriagePath(targetId), {method: 'POST'});
      if (activeId.current === targetId) {
        setData(response);
      }
    } catch (err) {
      if (activeId.current === targetId) {
        setError(friendlyError(err?.message || 'Could not run visual second check.'));
      }
    } finally {
      if (activeId.current === targetId) {
        setBusy(false);
      }
    }
  }

  const summary = formatVisualTriage(data);

  return (
    <section className="visual-triage" aria-label="Visual second check">
      <div className="visual-triage-head">
        <div>
          <h3>Visual second check</h3>
          <p className="caption">
            Compares this photo side by side with a normal reference to suggest defect type and area.
          </p>
        </div>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          aria-busy={busy}
          onClick={runCheck}
        >
          {busy ? (
            <>
              <LoaderCircle size={16} className="spin" /> Checking photo…
            </>
          ) : (
            <>
              <Eye size={16} /> {summary ? 'Run check again' : 'Check photo details'}
            </>
          )}
        </button>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {summary && (
        <div className="visual-triage-result" role="status">
          <div className="visual-triage-status">
            <span className={`visual-triage-pill ${summary.tone}`}>{summary.headline}</span>
            {summary.timing && <small className="muted">{summary.timing}</small>}
          </div>
          {summary.items.length > 0 && (
            <dl className="visual-triage-grid">
              {summary.items.map(item => (
                <div key={item.label}>
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="caption">
            {summary.referenceNote} For guidance only — always confirm on the original photo before deciding.
          </p>
        </div>
      )}
    </section>
  );
}
