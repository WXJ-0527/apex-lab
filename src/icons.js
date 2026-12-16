const paths = {
  gauge: 'M3 18a10 10 0 1 1 18 0H3ZM12 14l5-6 M5.5 13h1 M8 8l.8 1 M12 6v1 M17.5 13h1',
  box: 'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
  book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  save: 'M4 3h12l5 5v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM7 3v6h9V3M7 21v-8h10v8',
  down: 'M6 9l6 6 6-6',
  reset: 'M3 4v6h6M3.5 10a9 9 0 1 1 .4 6',
  pause: 'M8 5v14M16 5v14',
  play: 'M6 4v16l13-8Z',
  signal: 'M12 12l6-6M12 4a8 8 0 1 0 8 8M10 8a4.5 4.5 0 1 0 6 6M12 12h.1',
  trail: 'M2 18C7 18 5 6 10 6s2 12 7 12 3-8 5-10M2 12h1M12 16h1M20 4h1',
  expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  shrink: 'M4 9h5V4M15 4v5h5M20 15h-5v5M9 20v-5H4',
  layers: 'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  car: 'M5 17H3v-6l3-6h12l3 6v6H5Zm0 0v2m14-2v2M3 11h18M6 14h2m8 0h2',
  flag: 'M5 22V4m0 0c5-5 10 5 15 0v10c-5 5-10-5-15 0',
  clock: 'M9 2h6M12 2v3m6 2 2-2m.5 8.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0M12 9v5l3 1',
  network: 'M4 4h.1 M4 12h.1M4 20h.1M12 7h.1M12 17h.1M20 12h.1M4 4l8 3-8 5 8 5-8 3 M12 7l8 5-8 5M4 4l8 13M4 20l8-13',
  graph: 'M3 3v17h18M6 15l5-6 4 3 6-8',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5',
  cpu: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  x:'M5 5l14 14M19 5 5 19',
  trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',
  edit:'M4 16 17 3l4 4-13 13-5 1ZM14 6l4 4',
  github:'M9 21v-3.5c-4 .9-4-1.7-5.5-2.2m13 5.7v-4c0-1-.3-1.5-1-2 3.3-.4 6-1.4 6-6a4.7 4.7 0 0 0-1.3-3.3c.1-.4.5-1.9-.1-3.4 0 0-1.1-.4-3.7 1.3a13 13 0 0 0-7.1 0C6.7 1.9 5.6 2.3 5.6 2.3 5 3.8 5.4 5.3 5.5 5.7A4.7 4.7 0 0 0 4.2 9c0 4.6 2.7 5.6 6 6-.6.5-1 1.1-1.2 2.5'
}

export function icon(name) {
  const dots = name === 'network' ? [[4,4],[4,12],[4,20],[12,7],[12,17],[20,12]].map(([x,y]) =>
    `<circle cx="${x}" cy="${y}" r="2" fill="currentColor" stroke="none"/>`).join('') : ''
  return `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'pause' ? 3 : name === 'network' ? 1.35 : 1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/>${dots}</svg>`
}

export function mountIcons() {
  document.querySelectorAll('[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon) })
}
