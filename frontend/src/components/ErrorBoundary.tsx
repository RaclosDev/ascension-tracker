import toast from 'react-hot-toast';
import { Component, ReactNode, ErrorInfo } from 'react';
import {
  isChunkLoadError,
  claimChunkReload,
  clearChunkReloadLocks,
  resetFailedChunks,
} from '../utils/lazyWithRetry';
import { serverReachable } from '../utils/chunkRecovery';
import { reportClientError } from '../lib/clientErrors';

interface Props {
  children: ReactNode;
  /** Inside the app's frame: the menu stays, and going to another screen (a new key) clears the error. */
  resetKey?: string;
  /** Around one piece of a screen, such as the camera: the screen itself is still there. */
  piece?: boolean;
}

interface State {
  hasError: boolean;
  error?: Error;
  /** The server answers and yet the code is not there: a newer version replaced it. */
  outdated?: boolean;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    if (isChunkLoadError(error)) void this.reloadForNewVersion();
    else reportClientError('render', error);
    window.addEventListener('online', this.retryChunk);
  }

  componentDidUpdate(previous: Props) {
    if (this.state.hasError && previous.resetKey !== this.props.resetKey) this.retry();
  }

  componentWillUnmount() {
    window.removeEventListener('online', this.retryChunk);
  }

  retry = () => {
    window.removeEventListener('online', this.retryChunk);
    clearChunkReloadLocks();
    resetFailedChunks();
    this.setState({ hasError: false, error: undefined, outdated: false });
  };

  /** Only a server that answers can have a new version: without a network a reload loses what is open. */
  async reloadForNewVersion() {
    if (!(await serverReachable())) return;
    if (this.props.piece) this.setState({ outdated: true });
    else if (claimChunkReload('ascension_eb_reload_lock')) window.location.reload();
  }

  /** The network is back: a screen that only lacked its code opens by itself. */
  retryChunk = () => {
    if (this.state.hasError && isChunkLoadError(this.state.error)) this.retry();
  };

  render() {
    if (this.state.hasError) {
      const isChunkOrMimeError = isChunkLoadError(this.state.error);

      const alone = this.props.resetKey === undefined && !this.props.piece;

      if (isChunkOrMimeError && this.state.outdated) {
        return (
          <section className="card chunk-missing" role="alert">
            <h2>Hay una versión nueva</h2>
            <p>Recarga la app para abrir esto.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              Recargar
            </button>
          </section>
        );
      }

      if (isChunkOrMimeError) {
        // Not a new version: this screen's code is not on the device and the network did not bring it.
        return (
          <section className={`card chunk-missing${alone ? ' is-alone' : ''}`} role="alert">
            <h2>{this.props.piece ? 'Esto' : 'Esta pantalla'} necesita conexión</h2>
            <p>
              No se ha podido descargar. En cuanto vuelva la cobertura se abrirá sola; el resto de
              la app sigue funcionando.
            </p>
            <button type="button" className="btn btn-primary" onClick={this.retry}>
              Reintentar
            </button>
            {/* Outside the app's frame there is no menu to leave by. */}
            {alone && (
              <a href="/" className="btn btn-secondary">
                Ir al inicio
              </a>
            )}
          </section>
        );
      }

      return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            height: alone ? '100vh' : 'auto',
            justifyContent: 'center',
            alignItems: 'center',
            color: 'var(--ink)',
            background: 'var(--paper)',
            padding: '20px',
            textAlign: 'center',
          }}
        >
          <h2 style={{ marginBottom: '10px' }}>Algo salió mal.</h2>
          <p style={{ color: '#94a3b8', marginBottom: '20px' }}>
            Ha ocurrido un error en la aplicación.
          </p>
          {this.state.error?.message && (
            <pre
              style={{
                color: 'var(--color-danger)',
                marginBottom: '20px',
                maxWidth: '80%',
                overflowX: 'auto',
                textAlign: 'left',
                padding: '10px',
                background: 'var(--bg-secondary)',
                borderRadius: '8px',
              }}
            >
              {this.state.error.message}
              {this.state.error.stack ? (
                <>
                  <br />
                  <br />
                  {this.state.error.stack}
                </>
              ) : null}
            </pre>
          )}
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              className="btn btn-primary"
              onClick={async () => {
                clearChunkReloadLocks();
                try {
                  if ('serviceWorker' in navigator) {
                    const registration = await navigator.serviceWorker.getRegistration();
                    await registration?.update();
                  }
                } catch {
                  // Reload remains available offline or when the worker update fails.
                }
                const next = new URL(window.location.href);
                next.searchParams.set('v', String(Date.now()));
                window.location.href = next.href;
              }}
            >
              Recargar
            </button>
            <button
              className="btn btn-secondary"
              onClick={async () => {
                const text = `${this.state.error?.message || ''}\n\n${this.state.error?.stack || ''}`;
                try {
                  await navigator.clipboard.writeText(text);
                  toast.success('Error copiado al portapapeles');
                } catch {
                  toast.error('No se pudo copiar. Puedes seleccionar el texto del error.');
                }
              }}
            >
              Copiar Error
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
