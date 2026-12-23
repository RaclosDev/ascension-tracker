import {
  useState,
  useEffect,
  useEffectEvent,
  useRef,
  useLayoutEffect,
  type ChangeEvent,
} from 'react';
import { RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { haptics } from '@/lib/haptics';
import { listCameras, openReader, type Camera, type CodeReader } from '@/lib/nutrition/codeReader';

interface Session {
  reader: CodeReader | null;
  disposed: boolean;
  pending: Promise<void>;
}

interface BarcodeScannerProps {
  onScanSuccess?: (decodedText: string) => void;
}

export default function BarcodeScanner({ onScanSuccess }: BarcodeScannerProps) {
  const [isScanning, setIsScanning] = useState(false);
  const [isStarting, setIsStarting] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<string[]>([]);
  const [camera, setCamera] = useState<string>();
  const [scanningFile, setScanningFile] = useState(false);

  const sessionRef = useRef<Session | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onFound = useRef(onScanSuccess);
  useLayoutEffect(() => {
    onFound.current = onScanSuccess;
  }, [onScanSuccess]);

  const startCamera = async (session: Session, which: Camera) => {
    session.reader ??= await openReader(hostRef.current!);
    if (session.disposed) return;
    await session.reader.start(which, (text) => {
      if (session.disposed) return;
      haptics.success();
      onFound.current?.(text);
    });
    if (session.disposed) return;
    setIsScanning(true);
    setCamera(session.reader.camera());
    const all = await listCameras().catch(() => []);
    if (!session.disposed) setCameras(all);
  };
  const startFirst = useEffectEvent(async (session: Session) => {
    try {
      await startCamera(session, { facingMode: 'environment' });
    } catch (error) {
      if (session.disposed) return;
      setIsScanning(false);
      const denied =
        (error instanceof Error && error.name === 'NotAllowedError') ||
        String(error).includes('Permission');
      setCameraError(
        denied
          ? 'Permiso de cámara denegado. Puedes habilitarlo en los ajustes del navegador o subir una foto directamente.'
          : 'No se encontró una cámara activa o no se pudo iniciar.',
      );
    } finally {
      if (!session.disposed) setIsStarting(false);
    }
  });

  useEffect(() => {
    const session: Session = { reader: null, disposed: false, pending: Promise.resolve() };
    sessionRef.current = session;
    // One turn later: an effect StrictMode discards at once opens nothing.
    session.pending = Promise.resolve().then(() => {
      if (!session.disposed) return startFirst(session);
    });
    return () => {
      session.disposed = true;
      // The camera may open after unmount: wait for it before letting it go.
      void session.pending.finally(async () => {
        try {
          if (session.reader?.isScanning) await session.reader.stop();
        } catch {
          // clear may still release the reader's DOM after stop fails.
        }
        if (sessionRef.current === session) {
          try {
            session.reader?.clear();
          } catch {
            /* The host may already be detached. */
          }
          sessionRef.current = null;
        }
      });
    };
  }, []);

  const runCameraOperation = (operation: (session: Session) => Promise<void>) => {
    const session = sessionRef.current;
    if (!session || session.disposed) return;
    session.pending = session.pending.then(async () => {
      if (!session.disposed) await operation(session);
    });
  };

  const handleToggleCamera = () => {
    setIsStarting(true);
    runCameraOperation(async (session) => {
      try {
        if (session.reader?.isScanning) {
          await session.reader.stop();
          if (!session.disposed) setIsScanning(false);
        } else {
          setCameraError(null);
          await startCamera(session, camera ?? { facingMode: 'environment' });
        }
      } catch {
        if (!session.disposed)
          setCameraError('Error al cambiar el estado de la cámara. Revisa los permisos.');
      } finally {
        if (!session.disposed) setIsStarting(false);
      }
    });
  };

  const handleSwitchCamera = () => {
    if (cameras.length <= 1) return;
    const next = cameras[(cameras.indexOf(camera ?? '') + 1) % cameras.length];
    setIsStarting(true);
    runCameraOperation(async (session) => {
      try {
        if (session.reader?.isScanning) await session.reader.stop();
        if (session.disposed) return;
        setIsScanning(false);
        await startCamera(session, next);
      } catch {
        if (!session.disposed) setCameraError('No se pudo cambiar de cámara.');
      } finally {
        if (!session.disposed) setIsStarting(false);
      }
    });
  };

  const handleFileScan = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setScanningFile(true);
    runCameraOperation(async (session) => {
      try {
        if (session.reader?.isScanning) await session.reader.stop();
        if (session.disposed) return;
        setIsScanning(false);
        session.reader ??= await openReader(hostRef.current!);
        const text = await session.reader.readFile(file);
        if (!session.disposed && text) {
          haptics.success();
          onFound.current?.(text);
        }
      } catch {
        if (!session.disposed)
          toast.error(
            'No se detectó un código de barras claro en la foto. Intenta con otra imagen.',
            { duration: 4000 },
          );
      } finally {
        if (!session.disposed) {
          setScanningFile(false);
          if (fileInputRef.current) fileInputRef.current.value = '';
        }
      }
    });
  };

  return (
    <div className="barcode-scanner-wrapper">
      <div className="barcode-viewport-frame">
        <div id="ascension-barcode-reader" ref={hostRef}></div>

        {isScanning && (
          <>
            <div className="scanner-laser"></div>
            <div className="scanner-reticle-corner tl"></div>
            <div className="scanner-reticle-corner tr"></div>
            <div className="scanner-reticle-corner bl"></div>
            <div className="scanner-reticle-corner br"></div>
          </>
        )}

        {isStarting && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              background: 'rgba(6, 7, 9, 0.88)',
              zIndex: 15,
              color: '#fff',
            }}
          >
            <div className="spinner" style={{ width: '28px', height: '28px' }}></div>
            <span style={{ fontSize: '0.85rem' }}>Iniciando cámara…</span>
          </div>
        )}

        {scanningFile && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              background: 'rgba(6, 7, 9, 0.88)',
              zIndex: 15,
              color: '#fff',
            }}
          >
            <div className="spinner" style={{ width: '28px', height: '28px' }}></div>
            <span style={{ fontSize: '0.85rem' }}>Analizando código en la imagen…</span>
          </div>
        )}

        {!isScanning && !isStarting && !scanningFile && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
              textAlign: 'center',
              gap: '8px',
              background: 'rgba(10, 12, 15, 0.95)',
              zIndex: 14,
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#fff' }}>
              {cameraError ? 'Sin acceso a la cámara' : 'Cámara en pausa'}
            </div>
            <p
              style={{
                fontSize: '0.8rem',
                color: 'rgb(255 255 255 / 0.72)',
                maxWidth: '320px',
                margin: 0,
              }}
            >
              {cameraError ||
                'Enfoca el código de barras del producto o sube una foto de la etiqueta.'}
            </p>
          </div>
        )}
      </div>

      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileScan}
      />

      <div className="scanner-controls">
        <button
          type="button"
          className={`btn ${isScanning ? 'btn-secondary' : 'btn-primary'}`}
          style={{ flex: 1, padding: '10px 14px', fontSize: '0.85rem' }}
          onClick={handleToggleCamera}
          disabled={isStarting || scanningFile}
        >
          {isScanning ? 'Pausar cámara' : 'Iniciar cámara'}
        </button>

        {cameras.length > 1 && isScanning && (
          <button
            type="button"
            className="btn btn-secondary"
            style={{
              padding: '10px',
              width: '44px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            disabled={isStarting || scanningFile}
            onClick={handleSwitchCamera}
            title="Cambiar de cámara"
            aria-label="Cambiar de cámara"
          >
            <RefreshCw size={18} />
          </button>
        )}

        <button
          type="button"
          className="btn btn-secondary"
          style={{ flex: 1, padding: '10px 14px', fontSize: '0.85rem', borderStyle: 'dashed' }}
          onClick={() => fileInputRef.current?.click()}
          disabled={isStarting || scanningFile}
        >
          Subir foto
        </button>
      </div>

      <p
        style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center', margin: 0 }}
      >
        Compatible con códigos de barras de supermercados españoles y europeos (EAN-13, EAN-8 y
        UPC).
      </p>
    </div>
  );
}
