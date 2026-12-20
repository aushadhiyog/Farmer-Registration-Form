(() => {
  'use strict';
  const modal = document.getElementById('brochureModal');
  const opener = document.getElementById('openBrochure');
  if (!modal || !opener) return;
  const list = document.getElementById('brochureList');
  const status = document.getElementById('brochureStatus');
  const closeButton = document.getElementById('brochureModalClose');
  let loaded = false;
  let previousFocus = null;

  const isHindi = () => (document.documentElement.lang || '').toLowerCase().startsWith('hi');
  const words = () => isHindi()
    ? { loading: 'Assets लोड हो रहे हैं…', empty: 'Assets फ़ोल्डर में कोई फ़ाइल नहीं मिली।', error: 'Assets सूची अभी लोड नहीं हो सकी। बाद में फिर कोशिश करें।', open: 'खोलें', download: 'डाउनलोड', close: 'बंद करें' }
    : { loading: 'Loading assets…', empty: 'No files were found in the assets folder.', error: 'The asset list could not be loaded. Please try again.', open: 'Open', download: 'Download', close: 'Close' };
  const safeUrl = (path) => new URL(String(path).split('/').map(encodeURIComponent).join('/'), document.baseURI).href;
  const extension = (name) => (String(name).split('.').pop() || '').toLowerCase();
  const imageTypes = new Set(['jpg','jpeg','png','gif','webp','avif','svg','bmp','tif','tiff']);
  const videoTypes = new Set(['mp4','webm','ogv','mov']);
  const audioTypes = new Set(['mp3','wav','ogg','m4a','aac','flac']);

  function addLink(parent, href, label, download) {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.textContent = label;
    anchor.target = '_blank';
    anchor.rel = 'noopener';
    if (download) anchor.download = download;
    parent.appendChild(anchor);
  }

  function renderFile(file) {
    const url = safeUrl(file.path);
    const ext = extension(file.name || file.path);
    const card = document.createElement('article');
    card.className = 'asset-brochure-card';
    const title = document.createElement('strong');
    title.className = 'asset-brochure-card-title';
    title.textContent = file.name || file.path.split('/').pop();
    card.appendChild(title);

    const preview = document.createElement('div');
    preview.className = 'asset-brochure-preview';
    if (imageTypes.has(ext)) {
      const image = document.createElement('img');
      image.src = url;
      image.alt = title.textContent;
      image.loading = 'lazy';
      preview.appendChild(image);
    } else if (ext === 'pdf') {
      const frame = document.createElement('iframe');
      frame.src = url;
      frame.title = title.textContent;
      frame.loading = 'lazy';
      preview.appendChild(frame);
    } else if (videoTypes.has(ext)) {
      const video = document.createElement('video');
      video.src = url;
      video.controls = true;
      video.preload = 'metadata';
      preview.appendChild(video);
    } else if (audioTypes.has(ext)) {
      const audio = document.createElement('audio');
      audio.src = url;
      audio.controls = true;
      audio.preload = 'metadata';
      preview.appendChild(audio);
    } else {
      const typeLabel = document.createElement('span');
      typeLabel.className = 'asset-brochure-filetype';
      typeLabel.textContent = (ext || 'FILE') + ' file';
      preview.appendChild(typeLabel);
    }
    card.appendChild(preview);

    const actions = document.createElement('div');
    actions.className = 'asset-brochure-actions';
    const labels = words();
    addLink(actions, url, labels.open, null);
    addLink(actions, url, labels.download, title.textContent);
    card.appendChild(actions);
    list.appendChild(card);
  }

  async function loadAssets() {
    if (loaded) return;
    status.hidden = false;
    status.textContent = words().loading;
    try {
      const response = await fetch(new URL('brochure-manifest.json', document.baseURI), { cache: 'no-cache' });
      if (!response.ok) throw new Error(`Manifest request failed: ${response.status}`);
      const files = await response.json();
      if (!Array.isArray(files)) throw new Error('Invalid asset manifest');
      list.replaceChildren();
      files.forEach(renderFile);
      status.textContent = files.length ? '' : words().empty;
      status.hidden = files.length > 0;
      loaded = true;
    } catch (error) {
      status.hidden = false;
      status.textContent = words().error;
      console.error('Unable to load brochure assets:', error);
    }
  }

  function openModal(event) {
    event.preventDefault();
    previousFocus = document.activeElement;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    closeButton.setAttribute('aria-label', words().close);
    closeButton.focus();
    loadAssets();
  }
  function closeModal() {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
  }
  opener.addEventListener('click', openModal);
  closeButton.addEventListener('click', closeModal);
  modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal.classList.contains('open')) closeModal();
  });
})();
