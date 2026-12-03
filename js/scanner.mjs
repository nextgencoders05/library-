import { $, button, toast } from './ui.mjs';
let controls,
  device,
  epoch = 0,
  stream;
export function stop() {
  epoch++;
  controls?.stop();
  controls = null;
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  const v = $('#camera');
  if (v) {
    v.srcObject = null;
    v.classList.remove('on');
  }
}
export const scanner = (title, attendance = false) => '<section class="scan" id="scan"><h2>' + title + '</h2><p>Scan a label or enter its code below.</p><video id="camera" muted playsinline></video><form id="manual">'+ (attendance ? '<label style="grid-column:1/-1" for="attendance-code">Enter Register Number</label>' : '') + '<input ' + (attendance ? 'id="attendance-code" ' : '') + 'aria-label="' + (attendance ? 'Enter Register Number' : 'Barcode') + '" name="code" autocomplete="off" placeholder="Enter barcode" required><button>Read code</button></form><div class="actions">' + button('start', attendance ? 'Open Camera' : 'Start camera') + button('stop', 'Stop') + button('switch', 'Switch camera') + button('full', 'Full screen') + '</div><div role="status" id="scanstate"></div></section>';
async function decoder() {
  if ('BarcodeDetector' in window) {
    const formats = await BarcodeDetector.getSupportedFormats();
    if (['code_128', 'qr_code', 'ean_13', 'upc_a'].every(f => formats.includes(f))) {
      const detector = new BarcodeDetector({
        formats: formats.filter(f => ['code_128', 'qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e'].includes(f))
      });
      return {
        async decodeFromStream(media, video, callback) {
          video.srcObject = media;
          await video.play();
          let running = true;
          async function frame() {
            if (!running) return;
            try {
              if (video.readyState >= 2) {
                const hits = await detector.detect(video);
                if (hits[0] && running) callback({
                  getText: () => hits[0].rawValue
                });
                else if (running) callback(null);
              }
            } catch {}
            if (running) setTimeout(frame, 120);
          }
          frame();
          return {
            stop() {
              running = false;
            }
          };
        }
      };
    }
  }
  return reader();
}
let readerPromise;
function reader() {
  return readerPromise ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@zxing/browser@0.1.5/umd/zxing-browser.min.js';
    s.onload = () => resolve(new ZXingBrowser.BrowserMultiFormatReader());
    s.onerror = () => {
      readerPromise = null;
      reject(Error('Scanner library unavailable. Enter the code manually.'));
    };
    document.head.append(s);
  });
}
function beep(ok) {
  try {
    const a = new AudioContext(),
      o = a.createOscillator();
    o.frequency.value = ok ? 790 : 210;
    o.connect(a.destination);
    o.start();
    o.stop(a.currentTime + .055);
    o.onended = () => a.close();
  } catch {}
}
export function bindScan(fn, { presentation = false } = {}) {
  let held = null, blankSince = null;
  let busy = false,
    last = '',
    at = 0;
  const status = m => {
    if ($('#scanstate')) $('#scanstate').textContent = m;
  };
  async function read(code, camera = false) {
    if (!code.trim() || $('#modal')?.open || busy) return;
    if (camera && (presentation ? held === code : last === code && Date.now() - at < 2200)) return;
    if (camera && presentation) held = code;
    busy = true;
    last = code;
    at = Date.now();
    try {
      await fn(code.trim());
      beep(true);
      status('Code read · Ready for next scan');
    } catch (e) {
      beep(false);
      status(e.message);
      toast(e.message);
    } finally {
      busy = false;
    }
  }
  $('#manual').onsubmit = e => {
    e.preventDefault();
    const input = e.target.elements.code;
    if (busy && presentation) return;
    read(input.value);
    input.value = '';
    input.focus();
  };
  async function start(switching) {
    stop();
    const token = epoch;
    try {
      if (!navigator.mediaDevices) throw Error('Camera needs HTTPS and browser permission');
      status('Opening camera…');
      const r = await decoder();
      if (token !== epoch) return;
      if (switching) {
        const cams = await navigator.mediaDevices.enumerateDevices(),
          ids = cams.filter(c => c.kind === 'videoinput').map(c => c.deviceId);
        device = ids[(ids.indexOf(device) + 1) % ids.length];
      }
      const media = await navigator.mediaDevices.getUserMedia({
        video: device ? {
          deviceId: {
            exact: device
          }
        } : {
          facingMode: {
            ideal: 'environment'
          }
        },
        audio: false
      });
      if (token !== epoch) {
        media.getTracks().forEach(t => t.stop());
        return;
      }
      stream = media;
      device = media.getVideoTracks()[0].getSettings().deviceId;
      const v = $('#camera');
      v.classList.add('on');
      const c = await r.decodeFromStream(media, v, (res, error) => {
        if (token !== epoch) return;
        if (res) {
          blankSince = null;
          read(res.getText(), true);
        } else if (presentation && (!error || error.name === 'NotFoundException')) {
          // Require a sustained empty view to tolerate occasional missed frames.
          blankSince ??= Date.now();
          if (Date.now() - blankSince >= 500) held = null;
        }
      });
      if (token !== epoch) {
        c.stop();
        return;
      }
      controls = c;
      status('Camera active');
    } catch (e) {
      if (token === epoch) {
        stop();
        status(e.message);
        toast(e.message);
      }
    }
  }
  $('#start').onclick = () => start(false);
  $('#switch').onclick = () => start(true);
  $('#stop').onclick = () => {
    stop();
    status('Camera stopped');
  };
  $('#full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();else await $('#scan').requestFullscreen();
    } catch {
      toast('Full screen unavailable in this browser');
    }
  };
}
