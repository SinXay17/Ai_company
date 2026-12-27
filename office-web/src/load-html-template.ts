export async function loadHtmlTemplate(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load page template (${response.status})`);
  return response.text();
}
