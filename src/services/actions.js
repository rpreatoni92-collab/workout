/** Bind the existing view's commands without eval, Function, or inline JS handlers. */
export function bindActions(document, api) {
  const allowed = new Set(Object.keys(api).filter(key => typeof api[key] === 'function'));
  function parseArguments(text, element) {
    if (!text.trim()) return [];
    const tokens = text.match(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[^,\s]+/g) || [];
    const compact = text.replace(/\s+/g, '');
    if (tokens.join(',').replace(/\s+/g, '') !== compact) throw new Error('Comando non valido.');
    return tokens.map(token => {
      if (token === 'this.value') return element.value;
      if (token === 'this.checked') return element.checked;
      if (token === 'true') return true;
      if (token === 'false') return false;
      if (/^-?\d+(?:\.\d+)?$/.test(token)) return Number(token);
      if (/^'[^'\\]*'$/.test(token) || /^"[^"\\]*"$/.test(token)) return token.slice(1, -1);
      throw new Error('Argomento non consentito.');
    });
  }
  function handle(event, attribute) {
    const element = event.target?.closest?.(`[${attribute}]`);
    if (!element || element.disabled || element.getAttribute('aria-disabled') === 'true') return;
    const source = element.getAttribute(attribute);
    if (!source?.trim()) return;
    if (event.type === 'click') event.preventDefault();
    for (const statement of source.split(';').map(x => x.trim()).filter(Boolean)) {
      const match = /^App\.([A-Za-z][A-Za-z0-9]*)\((.*)\)$/.exec(statement);
      if (!match || !allowed.has(match[1])) throw new Error('Azione non consentita.');
      api[match[1]](...parseArguments(match[2], element));
    }
  }
  const click = event => handle(event, 'data-onclick');
  const change = event => handle(event, 'data-onchange');
  const input = event => handle(event, 'data-oninput');
  document.addEventListener('click', click);
  document.addEventListener('change', change);
  document.addEventListener('input', input);
  return () => { document.removeEventListener('click', click); document.removeEventListener('change', change); document.removeEventListener('input', input); };
}
