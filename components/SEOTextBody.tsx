import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export default function SEOTextBody({ markdown }: { markdown: string }) {
  return <div className="space-y-4 [&_a]:text-blue-700 [&_a]:underline [&_h2]:text-xl [&_h3]:text-lg [&_h2]:font-bold [&_h3]:font-semibold [&_ol]:list-decimal [&_ul]:list-disc [&_li]:ml-5 [&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:p-2 [&_th]:border [&_th]:p-2 [&_pre]:overflow-x-auto">
    <Markdown skipHtml disallowedElements={['h1', 'img']} unwrapDisallowed remarkPlugins={[remarkGfm]}>{markdown}</Markdown>
  </div>;
}
