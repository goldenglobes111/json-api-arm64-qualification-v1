const STORAGE_KEY = "auth_token";

export function setAuthToken(token: string | null) {
  if (token) {
    localStorage.setItem(STORAGE_KEY, token);
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

export function getAuthToken(): string | null {
  return localStorage.getItem(STORAGE_KEY);
}
