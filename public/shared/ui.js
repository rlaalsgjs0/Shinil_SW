import {esc} from '../view.js';
let helpSequence=0;
export function helpTip(message){
 const safe=esc(message),id='help-'+(++helpSequence);
 return `<span class="help-tip"><button type="button" class="help-tip-trigger" aria-label="안내: ${safe}" aria-expanded="false" aria-controls="${id}"><svg viewBox="2 2 20 20" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg></button><span class="help-tip-text" id="${id}" role="region" aria-label="도움말" tabindex="0" hidden>${safe}</span></span>`;
}

export function pageActions(noticeMarkup){
 return `<div class="page-actions" role="group" aria-label="페이지 도구"><button type="button" class="ghost search-trigger" data-action="open-search" aria-label="검색" title="검색" aria-haspopup="dialog"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg></button>${noticeMarkup}<button type="button" class="ghost theme-trigger" data-action="open-appearance" aria-label="테마 설정" title="테마 설정" aria-haspopup="dialog"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2h4l.7 3.1 1.6.9 3-1 2 3.5-2.3 2.1v1.8l2.3 2.1-2 3.5-3-1-1.6.9L14 22h-4l-.7-3.1-1.6-.9-3 1-2-3.5L5 13.4v-1.8L2.7 9.5l2-3.5 3 1 1.6-.9z"/><circle cx="12" cy="12" r="3.1"/></svg></button></div>`;
}
