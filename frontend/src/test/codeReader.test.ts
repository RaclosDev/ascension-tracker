import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openReader } from '../lib/nutrition/codeReader';

const library = vi.hoisted(() => ({ made: vi.fn(), stop: vi.fn() }));
vi.mock('html5-qrcode', () => ({
  Html5QrcodeSupportedFormats: {},
  Html5Qrcode: class {
    isScanning = false;
    start = async () => {};
    stop = library.stop;
    constructor(id: string) {
      library.made(id);
    }
  },
}));

const PRODUCT = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
const track = { stop: vi.fn(), getSettings: () => ({ deviceId: 'back' }) };
const phone = (formats: string[], detect: () => Promise<{ rawValue: string }[]>) =>
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => formats;
      detect = detect;
    },
  );
let host: HTMLElement;

beforeEach(() => {
  host = document.createElement('div');
  host.id = 'reader';
  vi.stubGlobal('ImageData', class {});
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }),
    },
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { writable: true, value: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('reads with the phone, tells each code once and lets the camera go', async () => {
  phone(PRODUCT, async () => [{ rawValue: '8410000000000' }]);
  const reader = await openReader(host);
  const found = vi.fn();
  await reader.start({ facingMode: 'environment' }, found);
  await new Promise((next) => setTimeout(next, 300));
  expect(found).toHaveBeenCalledExactlyOnceWith('8410000000000');
  expect(reader.camera()).toBe('back');
  await reader.stop();
  expect(track.stop).toHaveBeenCalled();
  expect(host.childElementCount).toBe(0);
  expect(reader.isScanning).toBe(false);
  expect(library.made).not.toHaveBeenCalled();
});

it.each([
  ['has no reader', () => {}],
  ['cannot read product codes', () => phone(['qr_code'], async () => [])],
  ['has it without the service', () => phone(PRODUCT, () => Promise.reject(new Error('none')))],
])('fetches the library when the phone %s', async (_, set) => {
  set();
  await openReader(host);
  expect(library.made).toHaveBeenCalledWith('reader');
});

it('lets the camera go even when the library, still starting, refuses to stop', async () => {
  library.stop.mockRejectedValueOnce(new Error('not running'));
  const reader = await openReader(host);
  await reader.start({ facingMode: 'environment' }, vi.fn());
  expect(reader.isScanning).toBe(true);
  const video = document.createElement('video');
  video.srcObject = { getTracks: () => [track] } as unknown as MediaStream;
  host.append(video);
  await expect(reader.stop()).rejects.toThrow();
  expect(track.stop).toHaveBeenCalled();
});
