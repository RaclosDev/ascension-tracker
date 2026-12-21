// Precarga síncrona del color de tema para evitar flash. Va en archivo propio: la CSP no deja
// ejecutar scripts en línea.
(function () {
  // El modo claro u oscuro elegido (utils/colorMode.ts), antes del primer dibujo: sin esto, con el
  // móvil en claro y la app en oscuro, el logo de arranque salía claro hasta que llegaba el JS.
  try {
    var mode = localStorage.getItem('ascension_color_mode');
    if (mode !== 'light' && mode !== 'dark') {
      var demo = /^\/demo(\/|$)/.test(location.pathname);
      mode = !demo && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-mode', mode);
  } catch (e) {}
  try {
    var hex = localStorage.getItem('ascension_custom_color');
    if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    if (hex.toLowerCase() === '#0085ff' && !localStorage.getItem('ascension_accent_v2')) return;
    var r = parseInt(hex.slice(1, 3), 16),
      g = parseInt(hex.slice(3, 5), 16),
      b = parseInt(hex.slice(5, 7), 16);
    function adj(h, p) {
      var _r = parseInt(h.slice(1, 3), 16),
        _g = parseInt(h.slice(3, 5), 16),
        _b = parseInt(h.slice(5, 7), 16);
      _r = Math.min(255, Math.max(0, _r + Math.round(255 * (p / 100))));
      _g = Math.min(255, Math.max(0, _g + Math.round(255 * (p / 100))));
      _b = Math.min(255, Math.max(0, _b + Math.round(255 * (p / 100))));
      return (
        '#' +
        _r.toString(16).padStart(2, '0') +
        _g.toString(16).padStart(2, '0') +
        _b.toString(16).padStart(2, '0')
      );
    }
    var s = document.documentElement.style;
    s.setProperty('--accent-primary', hex);
    s.setProperty('--accent-primary-light', adj(hex, 15));
    s.setProperty('--accent-primary-dark', adj(hex, -15));
    s.setProperty('--accent-glow', 'rgba(' + r + ',' + g + ',' + b + ',0.15)');
    s.setProperty('--accent-shadow', 'rgba(' + r + ',' + g + ',' + b + ',0.4)');
    s.setProperty(
      '--gradient-primary',
      'linear-gradient(135deg,' + hex + ',' + adj(hex, -15) + ')',
    );
    var yiq = (r * 299 + g * 587 + b * 114) / 1000;
    s.setProperty('--accent-text', yiq >= 128 ? '#111111' : '#ffffff');
  } catch (e) {}
})();
