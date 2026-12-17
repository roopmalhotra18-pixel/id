export async function parseApiJson<T = Record<string, unknown>>(res: Response): Promise<T> {
  const raw = await res.text();
  if (!raw.trim()) {
    return {} as T;
  }

  const trimmed = raw.trimStart();
  if (trimmed.startsWith('<')) {
    throw new Error(
      'Backend API endpoint returned HTML instead of JSON. Ensure Netlify Functions (netlify.toml) or the Node backend server is running.'
    );
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(
      res.ok
        ? 'Server returned an unexpected non-JSON response.'
        : `Request failed with status ${res.status}.`
    );
  }
}
