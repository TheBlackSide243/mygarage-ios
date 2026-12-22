// The look chosen in Impostazioni → Aspetto, put on the page before it is drawn (this file is
// loaded first and is not a module, so the page never shows in the wrong colors).
(function () {
  var looks = { notte: '#0b0c0e', giorno: '#eceae4' };
  var look = 'notte';
  try { look = localStorage.getItem('mg-theme') || 'notte'; } catch (e) { /* private window: the first look */ }
  if (!looks[look]) look = 'notte';
  document.documentElement.dataset.theme = look;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = looks[look];
  var scheme = document.querySelector('meta[name="color-scheme"]');
  if (scheme) scheme.content = look === 'giorno' ? 'light' : 'dark';
})();
