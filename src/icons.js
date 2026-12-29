const paths={
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2M12 17h.01',
 clear:'M3 6h18M5 6l1 15h12l1-15M9 6V3h6v3M10 10v7m4-7v7',
 plus:'M5 12h14M12 5v14',close:'M5 5l14 14M19 5 5 19',
 files:'M6 6V2h10l5 5v11h-3M15 3v5h6M3 7h9l4 4v11H3zM11 8v5h4M6 17h6',
 folder:'M3 7V5q0-2 2-2h4l3 3h7q2 0 2 2v2M3 7v12q0 1 2 1h14l3-10H6L3 20',
 play:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M10 8l6 4-6 4z',
 shield:'M12 2 3.5 6v5Q4 18 12 22q8-4 8.5-11V6ZM8 12l3 3 5-6',
 list:'M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01',
 filter:'M3 7h5m4 0h9M3 17h10m4 0h4M8 4v6m8 4v6',
 archive:'M2 4h20v5H2zM4 9v12h16V9M10 13h4',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 copy:'M9 8h10q2 0 2 2v9q0 2-2 2H9q-2 0-2-2v-9q0-2 2-2zM16 5q0-2-2-2H5q-2 0-2 2v9q0 2 2 2',
 right:'M5 12h14m-6-6 6 6-6 6',back:'M19 12H5l6-6m-6 6 6 6',up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',
 mark:'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z',
 download:'M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5',
 send:'M4 5h16v12h-8l-5 4v-4H4zM8 9h8m-8 4h5',
 fork:'M5 21V9M5 16q14 0 14-7M2 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0M16 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
 check:'M4 12l5 5L20 6',info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7h.01',
 code:'m8 6-6 6 6 6m8-12 6 6-6 6M14 3l-4 18',
 spark:'M12 2q0 10-10 10 10 0 10 10 0-10 10-10Q12 12 12 2Z',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2'
};
function icon(name){
  return '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
}
for(const el of document.querySelectorAll('[data-icon]')) el.outerHTML=icon(el.dataset.icon);
