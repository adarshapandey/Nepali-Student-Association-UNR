export async function api(path, {method = 'GET', data, file, headers = {}} = {}) {
  const options = {method, headers: {...headers}};
  if (method !== 'GET') options.headers['X-NSA-Request'] = '1';
  if (data !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(data);
  }
  if (file) {
    options.headers['Content-Type'] = file.type;
    options.body = file;
  }
  const response = await fetch('/api/' + path, options);
  if (response.status === 204) return null;
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    const error = new Error(body?.error ?? 'The site could not reach its content service.');
    error.status = response.status;
    throw error;
  }
  return body;
}
