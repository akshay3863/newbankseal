/**
 * Serialise structured data for a `<script type="application/ld+json">` block.
 *
 * `JSON.stringify` alone is not safe to drop into HTML: a string containing
 * `</script>` closes the element early and whatever follows is parsed as markup, which
 * is a stored-XSS hole the moment any of the data comes from a bank notice or an admin
 * form. Escaping `<`, `>` and `&` as JSON unicode escapes keeps the payload identical
 * to a JSON parser while giving the HTML parser nothing to act on.
 *
 * U+2028 and U+2029 are escaped too. They are legal inside a JSON string but are line
 * terminators to older JavaScript engines, and some crawlers still evaluate these
 * blocks as script.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
