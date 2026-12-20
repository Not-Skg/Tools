// Moteurs de recherche inversée par URL d'image.
// Partagé entre background.js (importScripts), le popup et le visualiseur.
(function (root) {
  const enc = encodeURIComponent;
  // Ordre = celui du clic droit : Lens, Yandex, Bing, TinEye.
  const ENGINES = [
    { id: 'lens',   name: 'Google Lens', label: 'RIS GG Lens', url: (u) => `https://lens.google.com/uploadbyurl?url=${enc(u)}` },
    { id: 'yandex', name: 'Yandex',      label: 'RIS Yandex',  url: (u) => `https://yandex.com/images/search?rpt=imageview&url=${enc(u)}` },
    { id: 'bing',   name: 'Bing',        label: 'RIS Bing',    url: (u) => `https://www.bing.com/images/search?view=detailv2&iss=sbi&form=SBIVSP&sbisrc=UrlPaste&q=imgurl:${enc(u)}` },
    { id: 'tineye', name: 'TinEye',      label: 'RIS TinEye',  url: (u) => `https://tineye.com/search?url=${enc(u)}` }
  ];
  // Seules les URL http(s) publiques peuvent être données aux moteurs.
  function isSearchable(u) { return /^https?:\/\//i.test(u || ''); }
  root.UATU_ENGINES = ENGINES;
  root.uatuIsSearchable = isSearchable;
})(typeof self !== 'undefined' ? self : this);
