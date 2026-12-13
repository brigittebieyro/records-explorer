import { useState } from 'react';
import {
  historicRecordsFileName,
  historicWeightClassSets,
  runHistoricRecords,
} from '../../RunnableScripts/historicRecords';
import { downloadCsv } from '../../Utils/Utils';

const years = Object.keys(historicWeightClassSets);

function HistoricRecordsForm() {
  const [year, setYear] = useState('');
  const [isWorking, setIsWorking] = useState(false);
  const [status, setStatus] = useState<'idle' | 'done'>('idle');
  const [error, setError] = useState<string | undefined>();
  const [progress, setProgress] = useState<{ completed: number; total: number } | undefined>();

  const selectYear = (value: string) => {
    setYear(value);
    // Clears the previous run's result so it isn't read as the newly selected year's.
    setStatus('idle');
    setError(undefined);
    setProgress(undefined);
  };

  const weightClasses = historicWeightClassSets[year];

  const handleGather = async () => {
    if (isWorking || !weightClasses) return;
    setIsWorking(true);
    setStatus('idle');
    setError(undefined);
    setProgress({ completed: 0, total: 0 });
    try {
      const csv = await runHistoricRecords(weightClasses, (completed, total) =>
        setProgress({ completed, total })
      );
      downloadCsv(csv, historicRecordsFileName(year));
      setStatus('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unknown error occurred.');
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="script-form">
      <div className="script-form-item">
        <select
          id="historic-records-year"
          className="header-button"
          value={year}
          disabled={isWorking}
          onChange={(eventObj) => selectYear(eventObj.target.value)}
        >
          {!year && <option value="">Weight class set</option>}
          {years.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>

      <div className="script-form-item">
        <button
          className="header-button"
          onClick={handleGather}
          disabled={isWorking || !weightClasses}
        >
          {isWorking ? 'Working…' : 'Go'}
        </button>
      </div>

      {/* Shown once the first combination returns, so "0 of 0" never appears. */}
      {isWorking && progress && progress.total > 0 && (
        <p>
          Checked {progress.completed} of {progress.total} combinations…
        </p>
      )}

      {status === 'done' && <p>Download complete.</p>}

      {error && (
        <p>
          <strong>Error:</strong> {error}
        </p>
      )}
    </div>
  );
}

export default HistoricRecordsForm;
