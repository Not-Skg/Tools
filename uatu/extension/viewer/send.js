// Onglet de passage : poste l'image au moteur (formulaire), puis le moteur affiche ses résultats dans ce même onglet.
(async () => {
  const msg = document.getElementById('msg');
  const k = new URLSearchParams(location.search).get('k');
  if (!k || !/^uatu-send-/.test(k)) { msg.textContent = 'Rien à envoyer.'; return; }
  const job = (await chrome.storage.local.get(k))[k];
  await chrome.storage.local.remove(k);
  if (!job || Date.now() - job.ts > 120000) { msg.textContent = 'Envoi expiré : relance-le depuis Uatu.'; return; }
  const bin = atob(job.b64); const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const form = document.createElement('form');
  form.method = 'POST'; form.enctype = 'multipart/form-data'; form.hidden = true;
  if (job.engine === 'bing') {
    form.action = 'https://www.bing.com/images/search?view=detailv2&iss=sbiupload&FORM=SBIHMP&sbifnm=image.jpg';
    const i = document.createElement('input'); i.type = 'hidden'; i.name = 'imageBin'; i.value = job.b64; form.append(i);
  } else if (job.engine === 'lens') {
    form.action = 'https://lens.google.com/v3/upload';
    const i = document.createElement('input'); i.type = 'file'; i.name = 'encoded_image';
    const dt = new DataTransfer(); dt.items.add(new File([u8], 'image.jpg', { type: 'image/jpeg' })); i.files = dt.files; form.append(i);
  } else { msg.textContent = 'Moteur inconnu.'; return; }
  document.body.append(form);
  form.submit();
})();
