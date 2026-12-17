// Appearance is device-local and does not change project or account data.
export const THEMES=Object.freeze([
 Object.freeze({id:'purple',label:'퍼플 (기본)'}),
 Object.freeze({id:'blue',label:'오션 블루'}),
 Object.freeze({id:'teal',label:'포레스트 틸'}),
 Object.freeze({id:'dark',label:'다크 모드'}),
]);
export const THEME_KEY='teamtime.appearance';
export function normalizeTheme(value){return THEMES.some(theme=>theme.id===value)?value:'purple'}
export function readTheme(storage){try{return normalizeTheme(storage().getItem(THEME_KEY))}catch{return 'purple'}}
export function applyTheme(value,root,storage){
 const theme=normalizeTheme(value);
 root.dataset.theme=theme;
 try{storage().setItem(THEME_KEY,theme)}catch{/* Appearance still works when browser storage is blocked. */}
 return theme;
}
export function themeView(current){
 return `<div class="theme-options" role="group" aria-label="화면 테마">${THEMES.map(({id,label})=>`<button type="button" class="theme-option ghost" data-action="select-theme" data-theme-id="${id}" aria-pressed="${id===current}"><span class="theme-preview" data-preview="${id}" aria-hidden="true"><i></i><i></i><i></i></span><span>${label}</span><span class="theme-check" aria-hidden="true">✓</span></button>`).join('')}</div><p class="muted tiny theme-note">선택한 테마는 이 브라우저에 저장됩니다.</p>`;
}
