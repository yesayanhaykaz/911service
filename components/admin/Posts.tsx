'use client';

import { useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Bold, Eye, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered, Minus, Pencil, Plus, Quote, Table, Trash2, Upload } from 'lucide-react';
import type { Lang } from '@/locales';
import { languages, localPath, type Product } from '@/lib/site';
import { postPath, postSegments, tableOfContents, type Post, type PostCategory, type PostKind, type PostTranslation } from '@/lib/posts';
import PostBody from '@/components/posts/PostBody';
import { api, displayDate, field, Label, Loading, Notice, panel, primary, secondary, useAction, useData } from './shared';

type Asset = { id: number; name: string; alt: string; url: string };
type Draft = Omit<Post, 'id' | 'category' | 'createdAt' | 'updatedAt' | 'translations'> & { translations: Record<Lang, PostTranslation> };

const kindNames: Record<PostKind, string> = { guide: 'Guide', blog: 'Blog article', news: 'News story' };
const languageNames: Record<Lang, string> = { hy: 'Armenian', ru: 'Russian', en: 'English' };
const emptyText = (): PostTranslation => ({ title: '', excerpt: '', body: '', seoTitle: '', seoDescription: '', coverAlt: '', tags: [] });
const emptyDraft = (kind: PostKind): Draft => ({
  kind, slug: '', status: 'draft', publishedAt: null, categoryId: null, author: '', coverImage: '', featured: false, noindex: false,
  sources: [], relatedIds: [], productSlugs: [], translations: { hy: emptyText(), ru: emptyText(), en: emptyText() },
});
const toDraft = (post: Post): Draft => ({
  kind: post.kind, slug: post.slug, status: post.status, publishedAt: post.publishedAt, categoryId: post.categoryId, author: post.author,
  coverImage: post.coverImage, featured: post.featured, noindex: post.noindex, sources: post.sources, relatedIds: post.relatedIds,
  productSlugs: post.productSlugs,
  translations: Object.fromEntries(languages.map((lang) => [lang, { ...emptyText(), ...post.translations[lang] }])) as Record<Lang, PostTranslation>,
});

export function titleOf(post: Pick<Post, 'translations' | 'slug'>) {
  return post.translations.hy?.title || post.translations.en?.title || post.translations.ru?.title || post.slug;
}
function statusOf(post: Pick<Post, 'status' | 'publishedAt'>) {
  if (post.status === 'published' && post.publishedAt && Date.parse(post.publishedAt) > Date.now()) return 'scheduled';
  return post.status;
}
const statusStyles = { draft: 'bg-amber-100 text-amber-900', published: 'bg-emerald-100 text-emerald-800', scheduled: 'bg-blue-100 text-blue-800', archived: 'bg-slate-200 text-slate-700' };
const statusNames = { draft: 'Draft', published: 'Published', scheduled: 'Scheduled', archived: 'Archived' };

// Latin URL slugs from Armenian, Russian or English titles.
const letters: Record<string, string> = {
  ա: 'a', բ: 'b', գ: 'g', դ: 'd', ե: 'e', զ: 'z', է: 'e', ը: 'y', թ: 't', ժ: 'zh', ի: 'i', լ: 'l', խ: 'kh', ծ: 'ts', կ: 'k', հ: 'h', ձ: 'dz',
  ղ: 'gh', ճ: 'ch', մ: 'm', յ: 'y', ն: 'n', շ: 'sh', ո: 'o', չ: 'ch', պ: 'p', ջ: 'j', ռ: 'r', ս: 's', վ: 'v', տ: 't', ր: 'r', ց: 'ts',
  ւ: 'v', փ: 'p', ք: 'q', օ: 'o', ֆ: 'f', և: 'ev',
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};
export function slugify(value: string) {
  return value.toLowerCase().replace(/ու/g, 'u').split('').map((char) => letters[char] ?? char).join('')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120).replace(/-+$/, '');
}

function toLocalInput(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function Posts() {
  const posts = useData<Post[]>('admin/posts');
  const categories = useData<PostCategory[]>('admin/post-categories');
  const [tab, setTab] = useState<'posts' | 'categories'>('posts');
  const [selected, setSelectedState] = useState<number | PostKind | null>(null);
  // A new form opens for each choice in the list; saving a new post keeps its form, and its confirmation, open.
  const [formKey, setFormKey] = useState(0);
  const setSelected = (value: number | PostKind | null) => { setSelectedState(value); setFormKey((key) => key + 1); };
  const [kind, setKind] = useState<PostKind | ''>('');
  const [status, setStatus] = useState('');
  const [filter, setFilter] = useState('');
  if (!posts.data || !categories.data) return <Loading error={posts.error || categories.error} retry={() => { posts.reload(); categories.reload(); }} />;
  const current = typeof selected === 'number' ? posts.data.find(({ id }) => id === selected) : undefined;
  const search = filter.trim().toLowerCase();
  const matches = posts.data.filter((post) => (!kind || post.kind === kind) && (!status || statusOf(post) === status) &&
    (!search || [post.slug, ...languages.map((lang) => post.translations[lang]?.title || '')].some((value) => value.toLowerCase().includes(search))));
  const counts = { total: posts.data.length, published: posts.data.filter((post) => statusOf(post) === 'published').length };
  return <div className="space-y-5">
    <div className="flex flex-wrap gap-2" role="tablist">
      {(['posts', 'categories'] as const).map((value) => <button key={value} role="tab" aria-selected={tab === value} onClick={() => setTab(value)}
        className={tab === value ? primary : secondary}>{value === 'posts' ? 'Posts' : 'Categories'}</button>)}
    </div>
    {tab === 'categories' ? <Categories categories={categories.data} update={categories.update} /> : <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid flex-1 gap-3 sm:grid-cols-3">
          <Label name="Search posts"><input className={field} type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Title or slug" /></Label>
          <Label name="Type"><select className={field} value={kind} onChange={(e) => setKind(e.target.value as PostKind | '')}>
            <option value="">All types</option>{(Object.keys(kindNames) as PostKind[]).map((value) => <option key={value} value={value}>{kindNames[value]}</option>)}
          </select></Label>
          <Label name="Status"><select className={field} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any status</option>{Object.entries(statusNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select></Label>
        </div>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(kindNames) as PostKind[]).map((value) => <button key={value} className={value === 'blog' ? primary : secondary}
            onClick={() => setSelected(value)}><Plus size={16} /> {value === 'guide' ? 'Guide' : value === 'blog' ? 'Blog article' : 'News'}</button>)}
        </div>
      </div>
      <p className="text-sm text-slate-600">{counts.published} of {counts.total} posts are live. Guides appear at /guides, blog articles at /blog and news at /news, in every language they have a title in.</p>
      {selected !== null && (current || typeof selected === 'string') && <PostForm key={formKey} post={current}
        initialKind={typeof selected === 'string' ? selected : undefined} posts={posts.data} categories={categories.data}
        onClose={() => setSelected(null)}
        onSave={(saved) => { posts.update((items) => [saved, ...items.filter(({ id }) => id !== saved.id)]); setSelectedState(saved.id); }}
        onDelete={(id) => { posts.update((items) => items.filter((item) => item.id !== id)); setSelected(null); }} />}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-slate-600"><tr>{['Post', 'Type', 'Status', 'Languages', 'Updated', 'Actions'].map((label) =>
            <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {matches.map((post) => {
              const state = statusOf(post);
              return <tr key={post.id} className={post.id === selected ? 'bg-blue-50/50' : undefined}>
                <td className="max-w-md px-4 py-3"><div className="font-semibold">{titleOf(post)}{post.featured && <span className="ml-2 text-xs text-blue-700">★ Featured</span>}</div>
                  <div className="mt-1 truncate text-xs text-slate-500">{postPath(post)}{post.category ? ' · ' + post.category.names.en : ''}</div></td>
                <td className="px-4 py-3">{kindNames[post.kind]}</td>
                <td className="px-4 py-3"><span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' + statusStyles[state]}>{statusNames[state]}</span>
                  {state === 'scheduled' && post.publishedAt && <div className="mt-1 text-xs text-slate-500">{displayDate(post.publishedAt)}</div>}</td>
                <td className="px-4 py-3"><div className="flex gap-1">{languages.map((lang) => <span key={lang}
                  className={'rounded px-1.5 py-0.5 text-[11px] font-bold ' + (post.translations[lang]?.title ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-400')}>{lang.toUpperCase()}</span>)}</div></td>
                <td className="px-4 py-3 text-slate-600">{displayDate(post.updatedAt)}</td>
                <td className="px-4 py-3"><div className="flex gap-2">
                  <button className={secondary} onClick={() => setSelected(post.id)} aria-label={'Edit ' + titleOf(post)}><Pencil size={15} /> Edit</button>
                  {state === 'published' && <a className={secondary} href={postPath(post)} target="_blank" rel="noreferrer" aria-label={'View ' + titleOf(post)}><ArrowUpRight size={15} /></a>}
                </div></td>
              </tr>;
            })}
            {!matches.length && <tr><td className="p-5 text-slate-600" colSpan={6}>{posts.data.length ? 'No matching posts.' : 'No posts yet. Start with a guide, a blog article or a news story.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </>}
  </div>;
}

function PostForm({ post, initialKind, posts, categories, onClose, onSave, onDelete }: {
  post?: Post; initialKind?: PostKind; posts: Post[]; categories: PostCategory[];
  onClose: () => void; onSave: (post: Post) => void; onDelete: (id: number) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => post ? toDraft(post) : emptyDraft(initialKind || 'blog'));
  const [locale, setLocale] = useState<Lang>(() => post ? (languages.find((lang) => post.translations[lang]?.title) || 'hy') : 'hy');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [slugTouched, setSlugTouched] = useState(!!post);
  const catalog = useData<Product[]>('public/catalog');
  const action = useAction();
  const upload = useAction();
  const text = draft.translations[locale];
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((previous) => ({ ...previous, [key]: value }));
  const setText = (patch: Partial<PostTranslation>) => setDraft((previous) => {
    const next = { ...previous, translations: { ...previous.translations, [locale]: { ...previous.translations[locale], ...patch } } };
    if (!slugTouched && patch.title !== undefined) next.slug = slugify(patch.title);
    return next;
  });
  const path = post ? 'admin/posts/' + post.id : 'admin/posts';
  const live = post && statusOf(post) === 'published';
  const movedLive = live && (draft.slug !== post.slug || draft.kind !== post.kind);
  const save = (patch: Partial<Draft> = {}) => action.run(async () => {
    const next = { ...draft, ...patch };
    const filled = languages.filter((lang) => next.translations[lang].title.trim());
    if (!filled.length) throw new Error('Enter a title in at least one language.');
    const halfDone = languages.find((lang) => !next.translations[lang].title.trim() && (next.translations[lang].body.trim() || next.translations[lang].excerpt.trim()));
    if (halfDone) { setLocale(halfDone); throw new Error('Enter a title in ' + languageNames[halfDone] + ' or clear its text.'); }
    const translations = Object.fromEntries(filled.map((lang) => [lang, next.translations[lang]]));
    const saved = await api<Post>(path, { method: post ? 'PUT' : 'POST', data: { ...next, translations } });
    setDraft(toDraft(saved));
    setSlugTouched(true);
    onSave(saved);
  }, patch.status === 'published' ? 'Post published' : 'Post saved');
  return <form className={panel + ' space-y-6'} onSubmit={(event) => {
    event.preventDefault();
    if (event.currentTarget.reportValidity()) void save();
  }}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{post ? 'Edit ' + titleOf(post) : 'New ' + kindNames[draft.kind].toLowerCase()}</h2>
      <div className="flex gap-2">
        {live && <a className={secondary} href={postPath(post)} target="_blank" rel="noreferrer">View on site <ArrowUpRight size={14} /></a>}
        <button type="button" className={secondary} onClick={onClose}>Close</button>
      </div>
    </div>
    <fieldset className="space-y-6" disabled={action.busy}>
      <section className="grid gap-4 md:grid-cols-3">
        <Label name="Type"><select className={field} value={draft.kind} onChange={(e) => set('kind', e.target.value as PostKind)}>
          {(Object.keys(kindNames) as PostKind[]).map((value) => <option key={value} value={value}>{kindNames[value]}</option>)}
        </select></Label>
        <Label name="Status"><select className={field} value={draft.status} onChange={(e) => set('status', e.target.value as Draft['status'])}>
          <option value="draft">Draft (hidden)</option><option value="published">Published</option><option value="archived">Archived (hidden)</option>
        </select></Label>
        <Label name="Publish date (empty = now)"><input className={field} type="datetime-local" value={toLocalInput(draft.publishedAt)}
          onChange={(e) => set('publishedAt', e.target.value ? new Date(e.target.value).toISOString() : null)} /></Label>
        <div className="md:col-span-2">
          <Label name="URL slug"><input className={field} required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={120} value={draft.slug}
            onChange={(e) => { setSlugTouched(true); set('slug', e.target.value.toLowerCase()); }} placeholder="how-to-descale-a-coffee-machine" /></Label>
          <p className="mt-1.5 text-xs text-slate-500">911service.am{localPath('/' + postSegments[draft.kind] + '/' + (draft.slug || 'slug'), locale)}
            {!slugTouched && ' · filled from the title'}</p>
          {movedLive && <p className="mt-1.5 text-xs font-medium text-amber-800">The old address will redirect permanently (301) to the new one in every language.</p>}
        </div>
        <Label name="Category"><select className={field} value={draft.categoryId ?? ''} onChange={(e) => set('categoryId', e.target.value ? Number(e.target.value) : null)}>
          <option value="">No category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.names.en}</option>)}
        </select></Label>
        <Label name="Author"><input className={field} maxLength={120} value={draft.author} onChange={(e) => set('author', e.target.value)} placeholder="Vardan, 911 Service technician" /></Label>
        <div className="flex flex-col justify-end gap-2 md:col-span-2">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={draft.featured} onChange={(e) => set('featured', e.target.checked)} /> Feature at the top of its list</label>
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={draft.noindex} onChange={(e) => set('noindex', e.target.checked)} /> Hide from search engines (noindex)</label>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 p-4">
        <h3 className="font-semibold">Cover image</h3>
        <div className="grid items-start gap-4 md:grid-cols-[200px_1fr]">
          <div className="aspect-[16/9] overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {draft.coverImage ? <img src={draft.coverImage} alt="" className="h-full w-full object-cover" /> : <p className="grid h-full place-items-center text-xs text-slate-500">No cover</p>}
          </div>
          <div className="space-y-3">
            <Label name="Image URL"><input className={field} maxLength={1000} value={draft.coverImage} onChange={(e) => set('coverImage', e.target.value)} placeholder="/api/public/media/12" /></Label>
            <div className="flex flex-wrap items-end gap-2">
              <LibraryPicker label="Choose from library" onPick={(asset) => {
                set('coverImage', asset.url);
                if (asset.alt && !text.coverAlt) setText({ coverAlt: asset.alt });
              }} />
              <UploadButton action={upload} onUploaded={(asset) => set('coverImage', asset.url)} />
              {draft.coverImage && <button type="button" className={secondary} onClick={() => set('coverImage', '')}><Trash2 size={15} /> Remove</button>}
            </div>
            <Notice error={upload.error} done={upload.done} />
            <p className="text-xs text-slate-500">Use a landscape image, ideally 1200×675 or larger. It is shown on cards, at the top of the article and in social previews.</p>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap gap-2" aria-label="Post language">
          {languages.map((lang) => <button key={lang} type="button" aria-pressed={locale === lang} className={locale === lang ? primary : secondary}
            onClick={() => setLocale(lang)}>{languageNames[lang]} {draft.translations[lang].title.trim() ? '✓' : ''}</button>)}
        </div>
        <p className="text-xs text-slate-500">A language is published only when it has a title. Leave a language empty to skip it; visitors then see the original with a note.</p>
        <div lang={locale} className="space-y-4">
          <Label name="Title (H1)"><input className={field} maxLength={200} value={text.title} onChange={(e) => setText({ title: e.target.value })} /></Label>
          <Label name="Summary (shown on cards and under the title)"><textarea className={field} rows={2} maxLength={600} value={text.excerpt} onChange={(e) => setText({ excerpt: e.target.value })} /></Label>
          <MarkdownEditor value={text.body} onChange={(body) => setText({ body })} />
          <div className="grid gap-4 md:grid-cols-2">
            <Label name={`SEO title (${[...text.seoTitle].length}/60, empty = title)`}><input className={field} maxLength={120} value={text.seoTitle} onChange={(e) => setText({ seoTitle: e.target.value })} /></Label>
            <Label name="Tags (comma separated)"><input className={field} value={text.tags.join(', ')} onChange={(e) => setText({ tags: e.target.value.split(',').map((tag) => tag.trimStart()) })} placeholder="DeLonghi, descaling" /></Label>
          </div>
          <Label name={`Meta description (${[...text.seoDescription].length}/160, empty = summary)`}><textarea className={field} rows={2} maxLength={320} value={text.seoDescription} onChange={(e) => setText({ seoDescription: e.target.value })} /></Label>
          <Label name="Cover image description (alt text)"><input className={field} maxLength={250} value={text.coverAlt} onChange={(e) => setText({ coverAlt: e.target.value })} /></Label>
          <SearchPreview draft={draft} locale={locale} />
          <SEOChecklist draft={draft} locale={locale} />
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-slate-200 p-4">
          <h3 className="font-semibold">Related services</h3>
          <p className="text-xs text-slate-500">Linked at the end of the article. The article also appears on these service pages.</p>
          {catalog.error && <Notice error={catalog.error} />}
          <div className="grid max-h-56 gap-1 overflow-y-auto sm:grid-cols-2">
            {catalog.data?.map((product) => <label key={product.slug} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={draft.productSlugs.includes(product.slug)} onChange={(e) => set('productSlugs',
                e.target.checked ? [...draft.productSlugs, product.slug] : draft.productSlugs.filter((slug) => slug !== product.slug))} />
              {product.translations.en.name}</label>)}
          </div>
        </div>
        <div className="space-y-2 rounded-xl border border-slate-200 p-4">
          <h3 className="font-semibold">Read next</h3>
          <p className="text-xs text-slate-500">Up to three are shown. Empty slots are filled with the newest posts of the same category.</p>
          <div className="grid max-h-56 gap-1 overflow-y-auto">
            {posts.filter((other) => other.id !== post?.id).map((other) => <label key={other.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={draft.relatedIds.includes(other.id)} onChange={(e) => set('relatedIds',
                e.target.checked ? [...draft.relatedIds, other.id] : draft.relatedIds.filter((id) => id !== other.id))} />
              <span className="truncate">{titleOf(other)} <span className="text-slate-400">· {kindNames[other.kind]}</span></span></label>)}
            {posts.length < 2 && <p className="text-sm text-slate-500">Other posts appear here.</p>}
          </div>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 p-4">
        <h3 className="font-semibold">Sources</h3>
        {draft.sources.map((source, index) => <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_1.5fr_auto]">
          <Label name={'Source ' + (index + 1) + ' title'}><input className={field} maxLength={200} value={source.title}
            onChange={(e) => set('sources', draft.sources.map((item, i) => i === index ? { ...item, title: e.target.value } : item))} /></Label>
          <Label name="Address"><input className={field} type="url" maxLength={1000} value={source.url} placeholder="https://"
            onChange={(e) => set('sources', draft.sources.map((item, i) => i === index ? { ...item, url: e.target.value } : item))} /></Label>
          <button type="button" className={secondary} aria-label={'Remove source ' + (index + 1)} onClick={() => set('sources', draft.sources.filter((_, i) => i !== index))}><Trash2 size={16} /></button>
        </div>)}
        <button type="button" className={secondary} disabled={draft.sources.length >= 30} onClick={() => set('sources', [...draft.sources, { title: '', url: '' }])}><Plus size={16} /> Add source</button>
      </section>
    </fieldset>
    <Notice error={action.error} done={action.done} />
    <div className="flex flex-wrap gap-3">
      <button className={primary} disabled={action.busy}>{action.busy ? 'Saving…' : 'Save post'}</button>
      {draft.status !== 'published' && <button type="button" className={secondary} disabled={action.busy}
        onClick={(e) => { if (e.currentTarget.form?.reportValidity()) void save({ status: 'published' }); }}>Save and publish</button>}
      {post && <button type="button" className={secondary + ' text-red-700'} disabled={action.busy} onClick={() => setDeleteOpen(!deleteOpen)}><Trash2 size={16} /> Delete</button>}
    </div>
    {deleteOpen && post && <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4">
      <p className="text-sm">Permanently delete this post in every language? Its address will return “not found”. To keep the link working, archive it and add a redirect instead.</p>
      <button type="button" className={secondary + ' text-red-700'} disabled={action.busy}
        onClick={() => void action.run(async () => { await api(path, { method: 'DELETE' }); onDelete(post.id); })}>Confirm delete</button>
    </div>}
  </form>;
}

function LibraryPicker({ label, onPick }: { label: string; onPick: (asset: Asset) => void }) {
  const [open, setOpen] = useState(false);
  return open ? <LibraryOptions onPick={(asset) => { onPick(asset); setOpen(false); }} onCancel={() => setOpen(false)} /> :
    <button type="button" className={secondary} onClick={() => setOpen(true)}><ImagePlus size={16} /> {label}</button>;
}
function LibraryOptions({ onPick, onCancel }: { onPick: (asset: Asset) => void; onCancel: () => void }) {
  const { data, error } = useData<Asset[]>('admin/seo/media');
  return <div className="flex items-end gap-2">
    <Notice error={error} />
    <Label name="Library image"><select className={field} value="" disabled={!data?.length} onChange={(e) => {
      const asset = data?.find(({ url }) => url === e.target.value);
      if (asset) onPick(asset);
    }}>
      <option value="">{data ? data.length ? 'Choose an image' : 'Library is empty' : 'Loading images…'}</option>
      {data?.map((item) => <option key={item.id} value={item.url}>{item.name}</option>)}
    </select></Label>
    <button type="button" className={secondary} onClick={onCancel}>Cancel</button>
  </div>;
}
function UploadButton({ action, onUploaded, label = 'Upload image' }: { action: ReturnType<typeof useAction>; onUploaded: (asset: Asset) => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden" onChange={(e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      void action.run(async () => {
        if (file.size > 3 * 1024 * 1024) throw new Error('Choose an image up to 3 MB.');
        onUploaded(await api<Asset>('admin/seo/media', { method: 'POST', file, alt: '' }));
      }, 'Image uploaded to the library');
    }} />
    <button type="button" className={secondary} disabled={action.busy} onClick={() => input.current?.click()}><Upload size={16} /> {action.busy ? 'Uploading…' : label}</button>
  </>;
}

function MarkdownEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const [picking, setPicking] = useState(false);
  const upload = useAction();
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;
  // Wrap the selection, or insert a block on its own lines.
  const apply = (before: string, after = '', block = false, placeholder = 'text') => {
    const element = area.current;
    if (!element) return;
    const { selectionStart: start, selectionEnd: end } = element;
    const selected = value.slice(start, end) || placeholder;
    const lead = block && start > 0 && value[start - 1] !== '\n' ? '\n\n' : '';
    const inserted = lead + before + selected + after + (block ? '\n' : '');
    onChange(value.slice(0, start) + inserted + value.slice(end));
    requestAnimationFrame(() => {
      element.focus();
      const from = start + lead.length + before.length;
      element.setSelectionRange(from, from + selected.length);
    });
  };
  const image = (asset: Asset) => apply('![' + (asset.alt || asset.name) + '](' + asset.url + ')', '', true, '');
  const tools = [
    { icon: Heading2, label: 'Heading', run: () => apply('## ', '', true, 'Section heading') },
    { icon: Heading3, label: 'Subheading', run: () => apply('### ', '', true, 'Subheading') },
    { icon: Bold, label: 'Bold', run: () => apply('**', '**') },
    { icon: Italic, label: 'Italic', run: () => apply('_', '_') },
    { icon: Link2, label: 'Link', run: () => apply('[', '](https://)', false, 'link text') },
    { icon: List, label: 'Bulleted list', run: () => apply('- ', '', true, 'Item') },
    { icon: ListOrdered, label: 'Numbered list', run: () => apply('1. ', '', true, 'Step') },
    { icon: Quote, label: 'Quote or tip', run: () => apply('> ', '', true, 'Tip') },
    { icon: Table, label: 'Table', run: () => apply('| Column | Column |\n| --- | --- |\n| ', ' | |', true, 'Value') },
    { icon: Minus, label: 'Divider', run: () => apply('---', '', true, '') },
  ];
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm font-medium text-slate-700">Article text (Markdown)</span>
      <span className="text-xs text-slate-500">{words} words · {tableOfContents(value).length} headings</span>
    </div>
    <div className="overflow-hidden rounded-lg border border-slate-300">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 p-1.5">
        {tools.map(({ icon: Icon, label, run }) => <button key={label} type="button" title={label} aria-label={label} disabled={preview}
          className="rounded-md p-2 text-slate-700 hover:bg-white disabled:opacity-40" onClick={run}><Icon size={16} /></button>)}
        <button type="button" title="Insert library image" aria-label="Insert library image" disabled={preview}
          className="rounded-md p-2 text-slate-700 hover:bg-white disabled:opacity-40" onClick={() => setPicking(!picking)}><ImagePlus size={16} /></button>
        <button type="button" aria-pressed={preview} className="ml-auto inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-white"
          onClick={() => setPreview(!preview)}>{preview ? <><Pencil size={14} /> Write</> : <><Eye size={14} /> Preview</>}</button>
      </div>
      {picking && !preview && <div className="flex flex-wrap items-end gap-2 border-b border-slate-200 p-3">
        <LibraryOptions onPick={(asset) => { image(asset); setPicking(false); }} onCancel={() => setPicking(false)} />
        <UploadButton action={upload} label="Upload and insert" onUploaded={(asset) => { image(asset); setPicking(false); }} />
        <Notice error={upload.error} />
      </div>}
      {preview ? <div className="max-h-[640px] min-h-[320px] overflow-y-auto bg-white p-6">
        {value.trim() ? <PostBody markdown={value} /> : <p className="text-sm text-slate-500">Nothing to preview yet.</p>}
      </div> : <textarea ref={area} aria-label="Article text" className="block min-h-[420px] w-full resize-y border-0 p-4 font-mono text-sm leading-6 focus:outline-none focus:ring-0"
        maxLength={100000} value={value} onChange={(e) => onChange(e.target.value)}
        placeholder={'Start with a short introduction.\n\n## First section\n\nUse ## for sections and ### for subsections. They build the table of contents.'} />}
    </div>
    <p className="text-xs text-slate-500">Use ## and ### headings, lists, **bold**, links, tables and &gt; tips. Images come from the image library. HTML is not allowed.</p>
  </div>;
}

function SearchPreview({ draft, locale }: { draft: Draft; locale: Lang }) {
  const text = draft.translations[locale];
  const title = text.seoTitle || (text.title ? text.title + ' | 911 Service' : 'Article title | 911 Service');
  const description = text.seoDescription || text.excerpt || text.body.replace(/[#*_>`[\]()!-]/g, '').slice(0, 160) || 'The meta description appears here.';
  return <div className="rounded-lg border border-slate-200 bg-white p-4">
    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Search result preview</p>
    <p className="mt-2 truncate text-xs text-slate-600">911service.am › {postSegments[draft.kind]} › {draft.slug || 'slug'}</p>
    <p className="mt-1 truncate text-lg text-[#1a0dab]">{title}</p>
    <p className="line-clamp-2 text-sm text-slate-600">{description}</p>
  </div>;
}

function SEOChecklist({ draft, locale }: { draft: Draft; locale: Lang }) {
  const text = draft.translations[locale];
  const checks = useMemo(() => {
    const title = [...(text.seoTitle || text.title + ' | 911 Service')].length;
    const description = [...(text.seoDescription || text.excerpt)].length;
    const words = text.body.trim() ? text.body.trim().split(/\s+/).length : 0;
    return [
      { ok: !!text.title, label: 'Title entered' },
      { ok: title >= 30 && title <= 65, label: `Search title is 30–65 characters (${title})` },
      { ok: description >= 70 && description <= 160, label: `Description is 70–160 characters (${description})` },
      { ok: words >= 300, label: `At least 300 words (${words})` },
      { ok: tableOfContents(text.body).length >= 2, label: 'Two or more ## headings' },
      { ok: !!draft.coverImage, label: 'Cover image chosen' },
      { ok: !draft.coverImage || !!text.coverAlt, label: 'Cover image has alt text' },
      { ok: /\]\(\/(services|contact|guides|blog|news)/.test(text.body) || draft.productSlugs.length > 0, label: 'Links to a service or another article' },
    ];
  }, [draft.coverImage, draft.productSlugs.length, text]);
  return <details className="rounded-lg border border-slate-200 p-4">
    <summary className="cursor-pointer text-sm font-semibold">SEO checklist · {checks.filter(({ ok }) => ok).length}/{checks.length}</summary>
    <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
      {checks.map(({ ok, label }) => <li key={label} className={ok ? 'text-emerald-700' : 'text-slate-500'}>{ok ? '✓' : '○'} {label}</li>)}
    </ul>
  </details>;
}

function Categories({ categories, update }: { categories: PostCategory[]; update: (change: (items: PostCategory[]) => PostCategory[]) => void }) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const current = categories.find(({ id }) => id === editing);
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-slate-600">Categories are shared by guides, blog articles and news, and appear as filters on each list.</p>
      <button className={primary} onClick={() => setEditing('new')}><Plus size={16} /> Add category</button>
    </div>
    {editing !== null && <CategoryForm key={String(editing)} category={current} onClose={() => setEditing(null)}
      onSave={(saved) => { update((items) => [...items.filter(({ id }) => id !== saved.id), saved].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)); setEditing(null); }}
      onDelete={(id) => { update((items) => items.filter((item) => item.id !== id)); setEditing(null); }} />}
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full divide-y divide-slate-200 text-left text-sm">
        <thead className="bg-slate-50 text-slate-600"><tr>{['Category', 'Armenian', 'Russian', 'Order', 'Actions'].map((label) => <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {categories.map((category) => <tr key={category.id}>
            <td className="px-4 py-3"><div className="font-semibold">{category.names.en}</div><div className="text-xs text-slate-500">{category.slug}</div></td>
            <td className="px-4 py-3">{category.names.hy}</td><td className="px-4 py-3">{category.names.ru}</td>
            <td className="px-4 py-3 tabular-nums">{category.sortOrder}</td>
            <td className="px-4 py-3"><button className={secondary} onClick={() => setEditing(category.id)}>Edit</button></td>
          </tr>)}
          {!categories.length && <tr><td colSpan={5} className="p-5 text-slate-600">No categories yet, for example “Coffee machines” or “Maintenance tips”.</td></tr>}
        </tbody>
      </table>
    </div>
  </div>;
}

function CategoryForm({ category, onClose, onSave, onDelete }: {
  category?: PostCategory; onClose: () => void; onSave: (category: PostCategory) => void; onDelete: (id: number) => void;
}) {
  const [draft, setDraft] = useState(() => category ? { slug: category.slug, names: category.names, sortOrder: category.sortOrder } :
    { slug: '', names: { hy: '', ru: '', en: '' } as Record<Lang, string>, sortOrder: 100 });
  const [confirm, setConfirm] = useState(false);
  const action = useAction();
  const path = category ? 'admin/post-categories/' + category.id : 'admin/post-categories';
  return <form className={panel + ' space-y-4'} onSubmit={(event) => {
    event.preventDefault();
    void action.run(async () => onSave(await api<PostCategory>(path, { method: category ? 'PUT' : 'POST', data: draft })), 'Category saved');
  }}>
    <h2 className="text-lg font-semibold">{category ? 'Edit category' : 'Add category'}</h2>
    <fieldset className="grid gap-4 md:grid-cols-3" disabled={action.busy}>
      {languages.map((lang) => <Label key={lang} name={languageNames[lang] + ' name'}><input className={field} required maxLength={80} value={draft.names[lang]}
        onChange={(e) => setDraft((previous) => ({ ...previous, names: { ...previous.names, [lang]: e.target.value },
          slug: !category && lang === 'en' ? slugify(e.target.value).slice(0, 80) : previous.slug }))} /></Label>)}
      <Label name="Slug (used in ?category=)"><input className={field} required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80} value={draft.slug}
        onChange={(e) => setDraft({ ...draft, slug: e.target.value.toLowerCase() })} /></Label>
      <Label name="Sort order"><input className={field} type="number" min={0} max={100000} value={draft.sortOrder}
        onChange={(e) => setDraft({ ...draft, sortOrder: Number(e.target.value) })} /></Label>
    </fieldset>
    <Notice error={action.error} done={action.done} />
    <div className="flex flex-wrap gap-3">
      <button className={primary} disabled={action.busy}>Save category</button>
      <button type="button" className={secondary} onClick={onClose}>Close</button>
      {category && <button type="button" className={secondary + ' text-red-700'} onClick={() => setConfirm(!confirm)}><Trash2 size={16} /> Delete</button>}
    </div>
    {confirm && category && <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4">
      <p className="text-sm">Delete this category? Its posts stay published without a category.</p>
      <button type="button" className={secondary + ' text-red-700'} disabled={action.busy}
        onClick={() => void action.run(async () => { await api(path, { method: 'DELETE' }); onDelete(category.id); })}>Confirm delete</button>
    </div>}
  </form>;
}
