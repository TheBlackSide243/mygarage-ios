// The AI of the user's own server: Ollama. Its address and the model are chosen in the web settings
// (the address can also come from OLLAMA_URL); each iPhone may ask for another model of the same Ollama.

export class Ollama {
  constructor(url, fetcher = fetch) {
    this.fetch = fetcher;
    /** Models that refused `think: false` (an Ollama without it): asked without from then on. */
    this.thinking = new Set();
    this.setURL(url);
  }

  setURL(url) {
    this.url = (url || '').replace(/\/+$/, '');
  }

  /** An address the user typed, as a base ("192.168.1.10:11434" → "http://192.168.1.10:11434"),
   * or null when it is not an http(s) address. Also used for the address of SearXNG. */
  static normalize(text) {
    let value = String(text ?? '').trim();
    if (!value) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `http://${value}`;
    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      return null;
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || value.length > 300) return null;
    // Ollama's own paths are added by the server: an address copied with /api or /v1 still works.
    const pathname = parsed.pathname.replace(/\/(api|v1)\/?$/, '').replace(/\/+$/, '');
    return `${parsed.protocol}//${parsed.host}${pathname}`;
  }

  get configured() {
    return Boolean(this.url);
  }

  async call(pathname, body, timeout = 120_000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await this.fetch(`${this.url}${pathname}`, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'content-type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      if (!response.ok) {
        const error = new Error(`Ollama ${response.status}: ${(await response.text()).slice(0, 200)}`);
        error.status = response.status;
        throw error;
      }
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  /** A chat without the model's reasoning: thinking models answer in a third of the time. An Ollama
   * that does not know `think` is asked again without it. */
  async answer(body, timeout) {
    if (this.thinking.has(body.model)) return this.call('/api/chat', body, timeout);
    try {
      return await this.call('/api/chat', { ...body, think: false }, timeout);
    } catch (error) {
      if (error.status !== 400 || !/think/i.test(error.message)) throw error;
      this.thinking.add(body.model);
      return this.call('/api/chat', body, timeout);
    }
  }

  /** The models Ollama has, with whether each can see images (for reading invoices). */
  async models() {
    const tags = await this.call('/api/tags', null, 10_000);
    const out = [];
    for (const model of tags.models ?? []) {
      let vision = false;
      try {
        const info = await this.call('/api/show', { model: model.name }, 10_000);
        vision = (info.capabilities ?? []).includes('vision') || Boolean(info.projector_info);
      } catch {
        // An older Ollama without capabilities: leave it unknown (false).
      }
      out.push({ name: model.name, size: model.size, vision });
    }
    return out;
  }

  /** A question, with a photo or not; the answer as text. `format`: 'json' or a JSON schema. */
  async chat(model, { system = '', prompt, image = null, format = null, timeout = 240_000, context = 0 }) {
    const messages = [];
    if (system) messages.push({ role: 'system', content: system });
    const user = { role: 'user', content: prompt };
    if (image) user.images = [image.toString('base64')];
    messages.push(user);
    const answer = await this.answer({
      model,
      stream: false,
      ...(format ? { format } : {}),
      keep_alive: '5m',
      // context: room for long questions (the pages found about a vehicle); Ollama's default is small.
      options: { temperature: format ? 0.2 : 0.6, ...(context ? { num_ctx: context } : {}) },
      messages,
    }, timeout);
    const text = answer?.message?.content;
    if (typeof text !== 'string' || !text.trim()) throw new Error('risposta vuota');
    return text.trim();
  }
}
