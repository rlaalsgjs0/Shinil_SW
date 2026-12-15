export const APP_NAME = '팀타임';
export const DEMO_MODE = globalThis.location?.pathname === '/demo';
export const API_BASE = DEMO_MODE ? '/demo/api' : '/api';
export const APP_PATH = DEMO_MODE ? '/demo' : '/';
