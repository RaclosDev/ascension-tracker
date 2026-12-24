import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RestoreBackupModal } from '../components/settings/RestoreBackupModal';

const restore = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ mode: 'OVERWRITE', workoutsRestored: 0, foodLogsRestored: 0 }),
);
vi.mock('../api/client', () => ({ restoreUserData: restore }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { email: 'Ana@test' } }) }));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

class DeferredReader {
  static instances: DeferredReader[] = [];
  onload: ((event: { target: { result: string } }) => void) | null = null;
  onerror: (() => void) | null = null;
  readyState = 1;
  abort = vi.fn();
  readAsText = vi.fn();
  constructor() {
    DeferredReader.instances.push(this);
  }
  finish(marker: string, rest: object = { workouts: [{}] }) {
    this.onload?.({ target: { result: JSON.stringify({ version: '1.0', marker, ...rest }) } });
  }
}
function setup() {
  vi.stubGlobal('FileReader', DeferredReader);
  return render(<RestoreBackupModal isOpen onClose={vi.fn()} />);
}
function select(name: string) {
  fireEvent.change(screen.getByLabelText('Seleccionar archivo de copia de seguridad JSON'), {
    target: { files: [new File(['{}'], name, { type: 'application/json' })] },
  });
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  DeferredReader.instances.length = 0;
});

it('restores only the latest selected file when older reads finish last', async () => {
  setup();
  select('older.json');
  select('latest.json');
  act(() => DeferredReader.instances[1].finish('latest'));
  act(() => DeferredReader.instances[0].finish('older'));
  fireEvent.click(screen.getByRole('radio', { name: /Reemplazar/ }));
  fireEvent.click(screen.getByRole('checkbox'));
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar restauraci\u00f3n de copia' })),
  );
  expect(restore).toHaveBeenCalledWith(expect.objectContaining({ marker: 'latest' }), 'OVERWRITE');
});

it('requires a fresh overwrite confirmation after changing file', () => {
  setup();
  select('older.json');
  act(() => DeferredReader.instances[0].finish('older'));
  fireEvent.click(screen.getByRole('radio', { name: /Reemplazar/ }));
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByText('Cambiar archivo'));
  select('latest.json');
  act(() => DeferredReader.instances[1].finish('latest'));
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  expect(
    screen.getByRole('button', { name: 'Confirmar restauraci\u00f3n de copia' }),
  ).toBeDisabled();
});

it('ignores a pending read that finishes after close and reopen', () => {
  const view = setup();
  select('old.json');
  view.rerender(<RestoreBackupModal isOpen={false} onClose={vi.fn()} />);
  view.rerender(<RestoreBackupModal isOpen onClose={vi.fn()} />);
  act(() => DeferredReader.instances[0].finish('old'));
  expect(screen.queryByRole('button', { name: 'Confirmar restauraci\u00f3n de copia' })).toBeNull();
});

it('«Atrás» on a phone closes the window and not the page under it', () => {
  const watchers: { onclose: (() => void) | null; destroy: () => void }[] = [];
  vi.stubGlobal(
    'CloseWatcher',
    class {
      onclose: (() => void) | null = null;
      destroy = vi.fn();
      constructor() {
        watchers.push(this);
      }
    },
  );
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const onClose = vi.fn();
  render(<RestoreBackupModal isOpen onClose={onClose} />);
  watchers[0].onclose?.();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('an empty copy cannot be restored, and one from the phone in capitals can', () => {
  setup();
  select('COPIA.JSON');
  act(() => DeferredReader.instances[0].finish('vacía', { workouts: [], userSettings: null }));
  expect(screen.getByText(/Esta copia está vacía/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirmar restauración de copia' })).toBeNull();
});

it('tells a copy of another account, and a broken date is an unknown one', () => {
  setup();
  select('copia.json');
  act(() =>
    DeferredReader.instances[0].finish('otra', {
      workouts: [{}],
      userEmail: 'luis@test',
      exportedAt: 'ayer',
    }),
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Esta copia es de otra cuenta: luis@test');
  expect(screen.getByText(/Copia creada: Desconocida/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Cambiar archivo'));

  select('mia.json');
  act(() => DeferredReader.instances[1].finish('mia', { workouts: [{}], userEmail: 'ana@test' }));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('says that it failed out of what scrolls, and gives the focus back on closing', async () => {
  vi.stubGlobal('FileReader', DeferredReader);
  const window = (isOpen: boolean) => (
    <>
      <button>Restaurar una copia</button>
      <RestoreBackupModal isOpen={isOpen} onClose={vi.fn()} />
    </>
  );
  const view = render(window(false));
  const opener = screen.getByText('Restaurar una copia');
  opener.focus();
  view.rerender(window(true));
  expect(screen.getByRole('button', { name: 'Cerrar modal de restauración' })).toHaveFocus();
  select('mia.json');
  act(() => DeferredReader.instances[0].finish('mia'));
  restore.mockRejectedValueOnce(new Error('sin red'));
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar restauración de copia' })),
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Error al restaurar');
  expect(screen.getByRole('alert').closest('.overflow-y-auto')).toBeNull();
  view.rerender(window(false));
  expect(opener).toHaveFocus();
});
