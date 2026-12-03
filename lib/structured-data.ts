/** Whether structured data contains a node of a schema.org type, including inside @graph lists. */
export function hasSchemaType(value: unknown, type: string): boolean {
  if (Array.isArray(value)) return value.some((item) => hasSchemaType(item, type));
  if (!value || typeof value !== 'object') return false;
  const node = value as Record<string, unknown>;
  return ([] as unknown[]).concat(node['@type'] ?? []).includes(type) || hasSchemaType(node['@graph'], type);
}
