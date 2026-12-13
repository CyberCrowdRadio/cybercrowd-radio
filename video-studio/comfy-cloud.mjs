// Run from a private Studio service. Keep the provider key on the server.
const origin = 'https://cloud.comfy.org';

export function comfyCloud(apiKey, request = fetch) {
  if (typeof apiKey !== 'string' || !apiKey.trim()) throw Error('Comfy Cloud is not configured.');
  async function call(path, options = {}) {
    const response = await request(origin + path, {
      ...options,
      headers: {...options.headers, 'X-API-Key': apiKey},
      redirect: 'manual',
      signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) throw Error('Comfy Cloud returned HTTP ' + response.status);
    return response.json();
  }
  return {
    // Submit only in response to an explicit owner action. A run can consume credits.
    submit(workflow) {
      if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow) ||
          !Object.keys(workflow).length) throw Error('Choose an API-format ComfyUI workflow.');
      return call('/api/prompt', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({prompt: workflow})
      });
    },
    job(jobId) {
      if (typeof jobId !== 'string' || !/^[a-zA-Z0-9-]{1,128}$/.test(jobId))
        throw Error('Invalid Comfy Cloud job ID.');
      return call('/api/jobs/' + jobId);
    }
  };
}
