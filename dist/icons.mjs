const paths={
  draft:'M3 21h5L21 8l-5-5L3 16z M13 6l5 5 M3 16l5 5 M14 21h7',
  compare:'M9 4H4a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5z M15 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5z M12 2v20',
  model:'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',
  save:'M12 3v12 M7 10l5 5 5-5 M4 15v5h16v-5',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 0 1 6 0c0 2.5-3 2.5-3 5 M12 17h.1',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v5 M12 7.5h.1',
  pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  chev:'M6 9l6 6 6-6',
  tree:'M12 2a5 5 0 0 0-5 5 5 5 0 0 0 1 10h8a5 5 0 0 0 1-10 5 5 0 0 0-5-5z M12 22V10 M12 14l3-3 M12 15l-3-3',
  reset:'M3 11a9 9 0 1 1 3 8 M3 4v7h7',
  spark:'M10 3c1 6 2 8 8 9-6 1-7 2-8 9-1-7-2-8-8-9 6-1 7-3 8-9z M19 2v6 M16 5h6 M19 16v4 M17 18h4',
  trophy:'M6 3h12v5c0 4-2 7-6 7s-6-3-6-7z M6 5H2c0 5 2 7 6 7 M18 5h4c0 5-2 7-6 7 M12 15v5 M7 21h10',
  orbit:'M20 11a8 8 0 1 1-8-7 8 8 0 0 1 8 7 M3 10C-1 14 2 17 11 15s13-6 9-8 M16 7l4-1 1 4',
  plant:'M12 21v-8 M12 16C11 9 3 10 3 10c0 6 4 8 9 6 M12 13C12 5 21 4 21 4c0 7-3 10-9 9 M6 21h12',
  city:'M2 21h20 M4 21V8h6v13 M10 21V3h9v18 M13 7h.2 M16 7h.2 M13 11h.2 M16 11h.2 M13 15h.2 M16 15h.2 M7 12h.2 M7 16h.2',
  undo:'M9 5l-6 6 6 6 M4 11h10c5 0 7 2 7 7',
  redo:'M15 5l6 6-6 6 M20 11H10c-5 0-7 2-7 7',
  layers:'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  plus:'M5 12h14 M12 5v14',minus:'M5 12h14',close:'M5 5l14 14 M19 5L5 19',
  top:'M4 4h16v16H4z M9 4v16 M9 12h11 M15 4v8',
  fit:'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M4 15v5h5 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  play:'M7 4l12 8-12 8z',pause:'M7 5h3v14H7z M14 5h3v14h-3z',
  calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M7 3v4 M17 3v4 M3 10h18',
  mouse:'M5 9a7 7 0 1 1 14 0v6a7 7 0 1 1-14 0z M12 6v4',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 1v3 M12 20v3 M1 12h3 M20 12h3 M4 4l2 2 M18 18l2 2 M4 20l2-2 M18 6l2-2'
};
export function icon(name){
  return '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="'+(name==='play'||name==='pause'?'currentColor':'none')+'" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"><path d="'+paths[name]+'"/></svg>';
}
export function decorate(){
  document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)));
  document.getElementById('brand').innerHTML='<svg aria-hidden="true" viewBox="0 0 40 40" fill="none" stroke="#ffc255" stroke-linecap="round">'+
    Array.from({length:24},(_,i)=>'<path transform="rotate('+i*15+' 20 20)" stroke-width="2.08" d="M20 10V'+(i%2?4.1:1.8)+'"/>').join('')+
    '<circle cx="20" cy="20" r="6.5" fill="#ffc255" stroke="none"/></svg>';
}
