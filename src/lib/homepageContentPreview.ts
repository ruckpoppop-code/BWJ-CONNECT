export function sanitizeHomepageHtml(html: string): string {
  if (typeof DOMParser === 'undefined') return '';
  const document = new DOMParser().parseFromString(html, 'text/html');
  document
    .querySelectorAll('script, iframe, object, embed, link, meta, base, style')
    .forEach((node) => node.remove());
  document.querySelectorAll('*').forEach((node) => {
    for (const attribute of Array.from(node.attributes)) {
      const name = attribute.name.toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc') {
        node.removeAttribute(attribute.name);
      }
    }
  });
  return document.body.innerHTML;
}

export function buildHomepagePreviewDocument(html: string, css: string): string {
  const safeCss = css.replace(/<\/style/gi, '<\\/style');
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; style-src 'unsafe-inline' https:; font-src data: https:; script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'" />
    <style>
      html,body { margin:0; min-height:100%; font-family:Arial,sans-serif; background:#050d09; color:#fff; }
      ${safeCss}
    </style>
  </head>
  <body>${sanitizeHomepageHtml(html)}</body>
</html>`;
}
