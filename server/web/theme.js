// The look chosen in Impostazioni → Aspetto, put on the page before it is drawn (this file is
// loaded first and is not a module, so the page never shows in the wrong colors).
(function () {
  var looks = { garage: '#181c24', power: '#262642', ombra: '#0f0f11', bosco: '#12211c', carta: '#f1f2f6' };
  var look = 'garage';
  try { look = localStorage.getItem('mg-theme') || 'garage'; } catch (e) { /* private window: the first look */ }
  if (!looks[look]) look = 'garage';
  document.documentElement.dataset.theme = look;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = looks[look];
  var scheme = document.querySelector('meta[name="color-scheme"]');
  if (scheme) scheme.content = look === 'carta' ? 'light' : 'dark';
})();
