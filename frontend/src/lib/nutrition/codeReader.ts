/**
 * Reads barcodes from the camera or a photo with what the phone already has (`BarcodeDetector`, Chrome on
 * Android). Where there is none, or it cannot read product codes, the library is fetched instead.
 */
export type Camera = string | { facingMode: 'environment' };

export interface CodeReader {
  readonly isScanning: boolean;
  start(camera: Camera, found: (text: string) => void): Promise<void>;
  stop(): Promise<void>;
  /** The camera in use, to know which one comes next. */
  camera(): string | undefined;
  readFile(file: File): Promise<string>;
  clear(): void;
}

interface Detector {
  detect(source: CanvasImageSource | ImageData): Promise<{ rawValue: string }[]>;
}
type DetectorClass = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};

const PRODUCT_CODES = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
const FORMATS = [...PRODUCT_CODES, 'code_128', 'code_39', 'qr_code'];
const LOOK_EVERY_MS = 120;

async function phoneDetector(): Promise<Detector | null> {
  const Detector = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (!Detector) return null;
  try {
    const can = await Detector.getSupportedFormats();
    if (!PRODUCT_CODES.every((format) => can.includes(format))) return null;
    const detector = new Detector({ formats: FORMATS.filter((format) => can.includes(format)) });
    // Some phones have the class but not the service behind it: that only shows when used.
    await detector.detect(new ImageData(16, 16));
    return detector;
  } catch {
    return null;
  }
}

function phoneReader(host: HTMLElement, detector: Detector): CodeReader {
  let stream: MediaStream | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = async () => {
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    host.replaceChildren();
  };
  return {
    get isScanning() {
      return !!stream;
    },
    async start(camera, found) {
      const own = await navigator.mediaDevices.getUserMedia({
        video: typeof camera === 'string' ? { deviceId: { exact: camera } } : camera,
      });
      stream = own;
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = own;
      host.replaceChildren(video);
      try {
        await video.play();
      } catch (error) {
        await stop();
        throw error;
      }
      let last = '';
      const look = async () => {
        const [code] = await detector.detect(video).catch(() => []);
        if (stream !== own) return;
        if (code?.rawValue && code.rawValue !== last) found((last = code.rawValue));
        if (stream === own) timer = setTimeout(() => void look(), LOOK_EVERY_MS);
      };
      void look();
    },
    stop,
    camera: () => stream?.getVideoTracks()[0]?.getSettings().deviceId,
    async readFile(file) {
      const image = await createImageBitmap(file);
      try {
        const [code] = await detector.detect(image);
        if (!code?.rawValue) throw new Error('No code in the photo');
        return code.rawValue;
      } finally {
        image.close();
      }
    },
    clear: () => host.replaceChildren(),
  };
}

async function libraryReader(host: HTMLElement): Promise<CodeReader> {
  const { Html5Qrcode, Html5QrcodeSupportedFormats: Format } = await import('html5-qrcode');
  const scanner = new Html5Qrcode(host.id);
  const config = {
    fps: 10,
    qrbox: { width: 260, height: 150 },
    aspectRatio: 1.333,
    formatsToSupport: [
      Format.EAN_13,
      Format.EAN_8,
      Format.UPC_A,
      Format.UPC_E,
      Format.CODE_128,
      Format.CODE_39,
      Format.QR_CODE,
    ],
  };
  return {
    get isScanning() {
      return scanner.isScanning;
    },
    start: async (camera, found) => {
      await scanner.start(camera, config, found, () => {});
    },
    stop: () => scanner.stop(),
    camera: () => scanner.getRunningTrackSettings().deviceId,
    readFile: (file) => scanner.scanFile(file, true),
    clear: () => scanner.clear(),
  };
}

export async function openReader(host: HTMLElement): Promise<CodeReader> {
  const detector = await phoneDetector();
  return detector ? phoneReader(host, detector) : libraryReader(host);
}

/** Their names and ids are only told once one has been opened. */
export async function listCameras(): Promise<string[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((device) => device.kind === 'videoinput').map((device) => device.deviceId);
}
