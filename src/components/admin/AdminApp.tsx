import { useEffect, useState } from 'react';
import type { SubmitEvent } from 'react';
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { default as Markdown } from 'react-markdown';
import { categories } from '../../config';
import { supabase } from '../../lib/supabase';
import { adminArticleSchema, categorySchema } from '../../lib/validation';
import type { AdminArticle, ArticleStatus } from '../../lib/types';
import { z } from 'zod';
import { readAllById } from '../../lib/pagination';

interface Props { initialArticles: AdminArticle[]; }
const previewStorage = 'untitled:editor:v1';
const statusLabels: Record<ArticleStatus, string> = { draft: '下書き', published: '公開', archived: '非公開' };

function readPreview(initial: AdminArticle[]): AdminArticle[] {
  const stored = localStorage.getItem(previewStorage);
  if (!stored) return initial;
  try {
    const value: unknown = JSON.parse(stored);
    const parsed = z.array(adminArticleSchema).safeParse(value);
    if (parsed.success) return parsed.data;
  } catch {
    throw new Error('保存したプレビューデータを読み込めません。ブラウザー内のデータは変更していません。');
  }
  throw new Error('保存したプレビューデータの形式を読み込めません。ブラウザー内のデータは変更していません。');
}

function newArticle(): AdminArticle {
  return {
    id: crypto.randomUUID(),
    slug: '',
    title: '',
    description: '',
    category: 'development',
    tags: [],
    content_markdown: '',
    status: 'draft',
    published_at: null,
    updated_at: '',
    reading_minutes: 3,
    sort_order: 0,
  };
}

function Editor({ initialArticles }: Props) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [draft, setDraft] = useState<AdminArticle | null>(null);
  const [baseline, setBaseline] = useState('');
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [tagsInput, setTagsInput] = useState('');
  const [validationError, setValidationError] = useState('');
  const previewMode = !supabase;
  const dirty = draft !== null && JSON.stringify(draft) !== baseline;

  const userQuery = useQuery({
    queryKey: ['admin', 'user'],
    queryFn: async () => {
      if (!supabase) return null;
      const { data, error } = await supabase.auth.getUser();
      if (error && error.name !== 'AuthSessionMissingError') throw new Error('ログイン状態を確認できません。もう一度お試しください。');
      return data.user;
    },
    retry: false,
  });
  const roleQuery = useQuery({
    queryKey: ['admin', 'role', userQuery.data?.id],
    queryFn: async () => {
      if (!supabase) return false;
      const { data, error } = await supabase.rpc('is_admin', {});
      if (error) throw new Error('管理者権限を確認できません。');
      return data;
    },
    enabled: Boolean(userQuery.data),
    retry: false,
  });
  const articlesQuery = useQuery({
    queryKey: ['admin', 'articles', previewMode ? 'preview' : userQuery.data?.id],
    queryFn: async () => {
      if (!supabase) return readPreview(initialArticles);
      const db = supabase;
      const rows = await readAllById((after, limit) => {
        const query = db.from('articles').select('*').order('id').limit(limit);
        return after ? query.gt('id', after) : query;
      });
      return z.array(adminArticleSchema).parse(rows).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    },
    enabled: previewMode || roleQuery.data === true,
    retry: false,
  });
  const runsQuery = useQuery({
    queryKey: ['admin', 'ingestion-runs', userQuery.data?.id],
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase.from('ingestion_runs').select('*').order('started_at', { ascending: false }).limit(5);
      if (error) throw new Error('更新履歴を読み込めませんでした。');
      return data;
    },
    enabled: !previewMode && roleQuery.data === true,
    retry: false,
  });

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange(() => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'user'] });
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    const leavePage = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('a[href]')) return;
      if (!window.confirm('保存していない変更があります。保存せずに移動しますか？')) event.preventDefault();
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', leavePage);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', leavePage);
    };
  }, [dirty]);

  const login = useMutation({
    mutationFn: async () => {
      if (!supabase) return;
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + '/admin/' },
      });
      if (error) throw new Error('ログイン用リンクを送信できませんでした。登録済みのアドレスをご確認ください。');
    },
    onSuccess: () => setNotice('ログイン用リンクを送信しました。メールをご確認ください。'),
  });
  const logout = useMutation({
    mutationFn: async () => {
      if (!supabase) return;
      const { error } = await supabase.auth.signOut();
      if (error) throw new Error('ログアウトできませんでした。');
    },
    onSuccess: async () => {
      setDraft(null);
      setBaseline('');
      queryClient.removeQueries({ queryKey: ['admin'] });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'user'] });
    },
  });
  const save = useMutation({
    mutationFn: async (article: AdminArticle) => {
      const valid = adminArticleSchema.parse(article);
      if (!supabase) {
        const articles = readPreview(initialArticles);
        const updated = { ...valid, updated_at: new Date().toISOString() };
        const next = [updated, ...articles.filter((item) => item.id !== updated.id)];
        localStorage.setItem(previewStorage, JSON.stringify(next));
        return updated;
      }
      if (article.updated_at) {
        const { data, error } = await supabase.from('articles')
          .update(valid)
          .eq('id', valid.id)
          .eq('updated_at', article.updated_at)
          .select()
          .single();
        if (error || !data) throw new Error('保存できませんでした。他の画面で更新された場合は、再読み込みしてご確認ください。');
        return adminArticleSchema.parse(data);
      }
      const insert = { ...valid, updated_at: new Date().toISOString() };
      const { data, error } = await supabase.from('articles').insert(insert).select().single();
      if (error) throw new Error('保存できませんでした。URLがほかの記事と重複していないかご確認ください。');
      return adminArticleSchema.parse(data);
    },
    onSuccess: async (article) => {
      setDraft(article);
      setBaseline(JSON.stringify(article));
      setNotice(previewMode ? 'このブラウザーに保存しました。公開サイトには反映されません。' : '保存しました。公開内容は次回の更新で反映されます。');
      await queryClient.invalidateQueries({ queryKey: ['admin', 'articles'] });
    },
  });

  function selectArticle(article: AdminArticle) {
    if (save.isPending) return;
    if (dirty && !window.confirm('保存していない変更があります。保存せずに別の記事を開きますか？')) return;
    setDraft(article);
    setBaseline(JSON.stringify(article));
    setTagsInput(article.tags.join(', '));
    setTab('edit');
    setValidationError('');
    save.reset();
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || save.isPending) return;
    const candidate = {
      ...draft,
      tags: tagsInput.split(',').map((tag) => tag.trim()).filter(Boolean),
      published_at: draft.status === 'published' ? draft.published_at ?? new Date().toISOString() : draft.published_at,
    };
    const result = adminArticleSchema.safeParse(candidate);
    if (!result.success) {
      setValidationError(result.error.issues[0]?.message ?? '入力内容をご確認ください。');
      return;
    }
    setValidationError('');
    save.mutate(result.data);
  }

  const articles = articlesQuery.data ?? [];
  const visible = articles.filter((article) => (statusFilter === 'all' || article.status === statusFilter)
    && (article.title + article.description).toLocaleLowerCase('ja-JP').includes(query.toLocaleLowerCase('ja-JP')));
  const canEdit = previewMode || roleQuery.data === true;

  return (
    <div className="admin-app">
      <div className="admin-topline"><div><span className="eyebrow">UNTITLED / EDITORIAL</span><h1>編集室<span className="heading-dot">.</span></h1><p>記事を整えて、次の更新へ。</p></div><div className="admin-top-actions"><a className="admin-button secondary" href="/">サイトを見る ↗</a>{userQuery.data && <button className="admin-button secondary" onClick={() => {
        if (!dirty || window.confirm('保存していない変更があります。保存せずにログアウトしますか？')) logout.mutate();
      }} disabled={logout.isPending || save.isPending}>ログアウト</button>}</div></div>
      {previewMode && <p className="admin-banner">ローカルプレビューです。編集内容はこのブラウザーに保存され、公開サイトには反映されません。</p>}
      <div className="admin-feedback" role="status">{notice}</div>
      {(login.error || logout.error || userQuery.error || roleQuery.error) && <p className="admin-error" role="alert">{login.error?.message || logout.error?.message || userQuery.error?.message || roleQuery.error?.message}</p>}
      {!previewMode && userQuery.isPending && <p className="admin-loading">ログイン状態を確認しています…</p>}
      {!previewMode && !userQuery.isPending && !userQuery.data && <section className="admin-login"><h2>管理者ログイン</h2><p>登録済みのメールアドレスに、ログイン用リンクを送信します。</p><form onSubmit={(event) => { event.preventDefault(); setNotice(''); login.mutate(); }}><label htmlFor="admin-email">メールアドレス</label><input id="admin-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" /><button className="admin-button primary" type="submit" disabled={login.isPending}>{login.isPending ? '送信しています…' : 'ログイン用リンクを送る'}</button></form></section>}
      {!previewMode && userQuery.data && roleQuery.isPending && <p>管理者権限を確認しています…</p>}
      {!previewMode && userQuery.data && roleQuery.data === false && <p className="admin-error">このアカウントには管理者権限がありません。</p>}
      {canEdit && <>
        <div className="admin-stats"><div><span>すべての記事</span><strong>{articles.length}</strong></div><div><span>公開</span><strong>{articles.filter((article) => article.status === 'published').length}</strong></div><div><span>下書き</span><strong>{articles.filter((article) => article.status === 'draft').length}</strong></div><div><span>次回の定期更新</span><strong className="schedule-time">12:10 <small>JST</small></strong></div></div>
        {articlesQuery.error && <div className="admin-error" role="alert"><p>{articlesQuery.error.message}</p><button className="admin-button secondary" onClick={() => void articlesQuery.refetch()}>再試行</button></div>}
        <fieldset className="admin-workspace" disabled={save.isPending} aria-label="記事の編集" aria-busy={save.isPending}>
          <aside className="admin-article-list">
            <button className="admin-button new-article" onClick={() => selectArticle(newArticle())}>＋ 新しい記事</button>
            <label className="sr-only" htmlFor="admin-search">記事を検索</label><input id="admin-search" type="search" placeholder="記事を検索…" value={query} onChange={(event) => setQuery(event.target.value)} />
            <label className="sr-only" htmlFor="admin-filter">公開状態</label><select id="admin-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">すべての状態</option><option value="published">公開</option><option value="draft">下書き</option><option value="archived">非公開</option></select>
            <div className="admin-list-items">{articlesQuery.isPending ? <p className="admin-loading">読み込んでいます…</p> : visible.map((article) => <button className={'admin-list-item' + (draft?.id === article.id ? ' selected' : '')} key={article.id} onClick={() => selectArticle(article)}><span className={'status-pill ' + article.status}>{statusLabels[article.status]}</span><strong>{article.title}</strong><span>{article.updated_at ? new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric' }).format(new Date(article.updated_at)) : '未保存'}</span></button>)}{!articlesQuery.isPending && visible.length === 0 && <p className="admin-loading">該当する記事はありません。</p>}</div>
          </aside>
          <section className="admin-editor">
            {!draft ? <div className="editor-empty"><span>u.</span><h2>記事を選んで、続きを。</h2><p>左の一覧から記事を選ぶか、<br />新しい記事を作成してください。</p></div> : <form onSubmit={submit} noValidate>
              <div className="editor-toolbar"><div className="editor-tabs"><button type="button" aria-pressed={tab === 'edit'} onClick={() => setTab('edit')}>編集</button><button type="button" aria-pressed={tab === 'preview'} onClick={() => setTab('preview')}>プレビュー</button></div><span className="unsaved-label">{dirty ? '未保存の変更あり' : '保存済み'}</span></div>
              <div className={tab === 'edit' ? 'editor-fields' : 'editor-fields editor-hidden'}>
                <label htmlFor="article-title">タイトル</label><input id="article-title" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} maxLength={160} required />
                <div className="editor-two-columns"><div><label htmlFor="article-slug">記事のURL</label><input id="article-slug" value={draft.slug} onChange={(event) => setDraft({ ...draft, slug: event.target.value })} placeholder="article-url" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={120} required /></div><div><label htmlFor="article-category">トピック</label><select id="article-category" value={draft.category} onChange={(event) => {
                  const parsed = categorySchema.safeParse(event.target.value);
                  if (parsed.success) setDraft({ ...draft, category: parsed.data });
                }}>{categories.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}</select></div></div>
                <label htmlFor="article-description">一覧に表示する概要</label><textarea id="article-description" rows={3} value={draft.description} maxLength={320} required onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
                <label htmlFor="article-tags">タグ <span>カンマで区切って入力</span></label><input id="article-tags" value={tagsInput} onChange={(event) => {
                  setTagsInput(event.target.value);
                  setDraft({ ...draft, tags: event.target.value.split(',').map((tag) => tag.trim()).filter(Boolean) });
                }} />
                <label htmlFor="article-body">本文 <span>Markdown</span></label><textarea className="markdown-input" id="article-body" value={draft.content_markdown} required rows={22} onChange={(event) => setDraft({ ...draft, content_markdown: event.target.value, reading_minutes: Math.max(1, Math.ceil(event.target.value.length / 550)) })} /><div className="editor-word-count">{draft.content_markdown.length.toLocaleString('ja-JP')} 文字 · 約{draft.reading_minutes}分</div>
              </div>
              {tab === 'preview' && <div className="editor-preview"><h1>{draft.title || 'タイトル未入力'}</h1><p className="article-deck">{draft.description}</p><div className="prose"><Markdown>{draft.content_markdown}</Markdown></div></div>}
              {(validationError || save.error) && <p className="admin-error" role="alert">{validationError || (save.error instanceof z.ZodError ? save.error.issues[0]?.message : save.error?.message)}</p>}
              <div className="editor-save-row"><label htmlFor="article-status" className="sr-only">公開状態</label><select id="article-status" value={draft.status} onChange={(event) => {
                const parsed = z.enum(['draft', 'published', 'archived']).safeParse(event.target.value);
                if (parsed.success) setDraft({ ...draft, status: parsed.data });
              }}><option value="draft">下書き</option><option value="published">次回の更新で公開</option><option value="archived">非公開</option></select><button type="submit" className="admin-button primary" disabled={save.isPending}>{save.isPending ? '保存しています…' : '変更を保存'}</button></div>
              <p className="editor-footnote">{previewMode ? 'プレビューの編集内容は、公開記事に影響しません。' : '保存した公開状態は、次回のビルド・配信時に反映されます。'}</p>
            </form>}
          </section>
        </fieldset>
        <section className="admin-run-history"><h2>定期更新の履歴</h2><p>毎日 12:10 JST に収集を開始します。コメントは停止中です。</p>{runsQuery.error && <p className="admin-error">{runsQuery.error.message}</p>}{previewMode ? <p className="admin-loading">プレビューのため、自動収集は実行していません。</p> : runsQuery.data?.length === 0 ? <p className="admin-loading">まだ実行履歴はありません。</p> : runsQuery.data?.map((run) => <div className="run-row" key={run.id}><time>{new Date(run.started_at).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}</time><span>{run.status === 'completed' ? '完了' : run.status === 'running' ? '実行中' : run.status === 'partial' ? '一部失敗' : '失敗'}</span><span>収集 {run.collected} · 作成 {run.generated} · 失敗 {run.failed}</span></div>)}</section>
      </>}
    </div>
  );
}

export function AdminApp(props: Props) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 30000, refetchOnWindowFocus: false }, mutations: { retry: false } } }));
  return <QueryClientProvider client={client}><Editor {...props} /></QueryClientProvider>;
}
