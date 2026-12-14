import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import HistoricRecordsForm from './HistoricRecordsForm';
import { runHistoricRecords } from '../../RunnableScripts/historicRecords';
import { weightClasses2018 } from '../../Data/historicWeightClasses';
import { downloadCsv } from '../../Utils/Utils';

/** The gathering itself is covered in historicRecords.test.ts; here it only has to be called. */
jest.mock('../../RunnableScripts/historicRecords', () => ({
  ...jest.requireActual('../../RunnableScripts/historicRecords'),
  runHistoricRecords: jest.fn(),
}));

jest.mock('../../Utils/Utils', () => ({
  ...jest.requireActual('../../Utils/Utils'),
  downloadCsv: jest.fn(),
}));

const gather = runHistoricRecords as jest.Mock;
const download = downloadCsv as jest.Mock;

const yearSelect = () => screen.getByRole('combobox');
const goButton = () => screen.getByRole('button', { name: 'Go' });

describe('HistoricRecordsForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('offers each historic set and waits for one to be chosen', () => {
    render(<HistoricRecordsForm />);

    expect(yearSelect()).toHaveValue('');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Weight class set',
      '1998',
      '2018',
      '2025',
      '2026',
    ]);
    expect(goButton()).toBeDisabled();
  });

  test('Go gathers the chosen set and downloads it', async () => {
    gather.mockResolvedValue('startDate,endDate\n');
    render(<HistoricRecordsForm />);

    await userEvent.selectOptions(yearSelect(), '2018');
    await userEvent.click(goButton());

    await waitFor(() => {
      expect(screen.getByText('Download complete.')).toBeInTheDocument();
    });
    expect(gather).toHaveBeenCalledWith(weightClasses2018, expect.any(Function));
    expect(download).toHaveBeenCalledWith('startDate,endDate\n', 'historic-records-2018.csv');
  });

  test('reports how far along it is', async () => {
    let report: (completed: number, total: number) => void = () => {};
    gather.mockImplementation(
      (_set: unknown, onProgress: (completed: number, total: number) => void) => {
        report = onProgress;
        return new Promise<string>(() => {});
      }
    );
    render(<HistoricRecordsForm />);

    await userEvent.selectOptions(yearSelect(), '2025');
    await userEvent.click(goButton());

    expect(await screen.findByRole('button', { name: 'Working…' })).toBeDisabled();
    expect(yearSelect()).toBeDisabled();

    act(() => report(4, 120));

    expect(screen.getByText('Checked 4 of 120 combinations…')).toBeInTheDocument();
  });

  test('a failing run shows the error and downloads nothing', async () => {
    gather.mockRejectedValue(new Error('proxy down'));
    render(<HistoricRecordsForm />);

    await userEvent.selectOptions(yearSelect(), '1998');
    await userEvent.click(goButton());

    await waitFor(() => {
      expect(screen.getByText(/proxy down/)).toBeInTheDocument();
    });
    expect(download).not.toHaveBeenCalled();
    expect(goButton()).toBeEnabled();
  });

  test('choosing another set clears the last outcome', async () => {
    gather.mockResolvedValue('startDate,endDate\n');
    render(<HistoricRecordsForm />);

    await userEvent.selectOptions(yearSelect(), '2018');
    await userEvent.click(goButton());
    await waitFor(() => {
      expect(screen.getByText('Download complete.')).toBeInTheDocument();
    });

    await userEvent.selectOptions(yearSelect(), '2025');

    expect(screen.queryByText('Download complete.')).toBeNull();
  });
});
