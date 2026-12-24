// SSD PAHANG · Centralized Google Maps configuration (V5)
// Admin: use ONLY a dedicated PUBLIC browser key, restricted in Google Cloud.
// Websites: https://matyen710.github.io/*
// APIs: Maps JavaScript API and Routes API.
// Set usage quotas and billing alerts before enabling.
// This file is public. NEVER paste a server secret, service account credential,
// or unrestricted API key here.
export const CENTRAL_BROWSER_KEY = "";
export function validBrowserKey(value){return typeof value==='string' && /^[\w-]{20,150}$/.test(value.trim())}
export function chooseBrowserKey(sessionKey,localKey,centralKey=CENTRAL_BROWSER_KEY){
  return [sessionKey,localKey,centralKey].find(validBrowserKey)?.trim()||'';
}
export function shouldAutoLoad(key,previousMode){return validBrowserKey(key)&&previousMode!=='grid'}
