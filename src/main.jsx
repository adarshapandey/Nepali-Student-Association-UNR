import {StrictMode, Suspense, lazy, useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowLeft, CircleAlert, LockKeyhole, LogOut, Settings, Users, Images} from 'lucide-react';
import {api} from './api.js';
import {pageIds, MAX_CONTENT} from '../shared/content.js';
import {Header, Footer, Home, Guide} from './site.jsx';
import './style.css';

const AdminEditor = lazy(() => import('./admin.jsx'));
const modeKey = 'nsa-editing';
const getPage = () => window.location.pathname.replace(/^\/|\/$/g, '') || 'home';

function Login({onLogin}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const {username, password} = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError('');
    try {
      await api('auth/login', {method: 'POST', data: {username, password}});
      form.reset();
      await onLogin();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <main className="shell login-page" id="main">
    <form className="login-card" onSubmit={submit}>
      <div className="icon-tile blue"><LockKeyhole size={22} /></div>
      <h1>Admin login</h1>
      <p>Sign in to update the association website.</p>
      <label>Username<input name="username" autoComplete="username" maxLength={120} required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" maxLength={256} required /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="button primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </main>;
}

function App() {
  const [page, setPage] = useState(getPage);
  const [content, setContent] = useState(null);
  const [working, setWorking] = useState(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [checkingSession, setCheckingSession] = useState(() => getPage() === 'admin' || sessionStorage.getItem(modeKey) === '1');
  const [preview, setPreview] = useState(false);
  const [editor, setEditor] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [fatal, setFatal] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = working !== null && working !== content;
  const currentPage = page === 'admin' && authenticated ? 'home' : page;

  function go(path, replace = false) {
    if (replace) history.replaceState(null, '', path);
    else history.pushState(null, '', path);
    setPage(getPage());
    setEditor('');
    window.scrollTo(0, 0);
    requestAnimationFrame(() => {
      const main = document.querySelector('#main');
      if (main) { main.tabIndex = -1; main.focus({preventScroll: true}); }
    });
  }

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const publicContent = await api('content');
        if (!active) return;
        setContent(publicContent);
        if (getPage() !== 'admin' && sessionStorage.getItem(modeKey) !== '1') return;
        const auth = await api('auth/session');
        if (!active) return;
        if (!auth.authenticated) { sessionStorage.removeItem(modeKey); return; }
        const saved = await api('admin/content');
        if (!active) return;
        setContent(saved);
        setWorking(saved);
        setAuthenticated(true);
      } catch (err) {
        if (active) setFatal(err.message);
      } finally {
        if (active) setCheckingSession(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const pop = () => { setPage(getPage()); setEditor(''); };
    function follow(event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest('a[href]');
      if (!link || link.target || link.hasAttribute('download')) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin || url.hash || url.search || !['/', '/admin', ...pageIds.map(id => '/' + id)].includes(url.pathname)) return;
      event.preventDefault();
      go(url.pathname);
    }
    window.addEventListener('popstate', pop);
    document.addEventListener('click', follow);
    return () => {
      window.removeEventListener('popstate', pop);
      document.removeEventListener('click', follow);
    };
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const confirmLeave = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', confirmLeave);
    return () => window.removeEventListener('beforeunload', confirmLeave);
  }, [dirty]);

  useEffect(() => {
    const label = content?.pages[currentPage]?.label;
    document.title = label ? label + ' | ' + content.settings.brand : currentPage === 'admin' ? 'Admin login | Nepali Student Association (NSA)' : 'Nepali Student Association (NSA)';
  }, [content, currentPage]);

  async function onLogin() {
    sessionStorage.setItem(modeKey, '1');
    const saved = await api('admin/content');
    setContent(saved);
    setWorking(saved);
    setAuthenticated(true);
    setError('');
    setStatus('Signed in. Editing controls are available.');
    go('/', true);
  }

  async function signOut() {
    if (dirty && !window.confirm('Discard unpublished changes and sign out?')) return;
    setBusy(true);
    setError('');
    try {
      await api('auth/logout', {method: 'POST'});
      sessionStorage.removeItem(modeKey);
      setAuthenticated(false);
      setWorking(null);
      setPreview(false);
      setStatus('');
      go('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const saved = await api('admin/content', {method: 'PUT', data: working});
      setContent(saved);
      setWorking(saved);
      setStatus('Published. Updates may take a minute or longer to reach every visitor.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function update(value) {
    setWorking(value);
    setError('');
    setEditor('');
    setStatus('Changes staged. Publish when you’re ready.');
  }

  if (!content) return <main id="main" className="shell loading">
    <p role={fatal ? 'alert' : 'status'}>{fatal || 'Loading the association website…'}</p>
    {fatal && <button className="button subtle" onClick={() => location.reload()}>Try again</button>}
  </main>;

  const visible = authenticated ? working : content;
  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <Header content={visible} page={currentPage} onAdmin={authenticated} />
    {authenticated && <aside className="admin-bar" aria-label="Editing controls">
      <div className="shell admin-inner">
        <div><strong>{preview ? 'Preview' : 'Editing mode'}</strong>{dirty && <span> · Unpublished changes</span>}</div>
        <div className="admin-actions">
          {!preview && <>
            <button className="button subtle small" disabled={busy} onClick={() => setEditor('board')}><Users size={16} /> Board management</button>
            <button className="button subtle small" disabled={busy} onClick={() => setEditor('settings')}><Settings size={16} /> Site settings</button>
            <button className="button subtle small" disabled={busy} onClick={() => setEditor('photos')}><Images size={16} /> Photos</button>
          </>}
          <button className="button subtle small" disabled={busy} onClick={() => setPreview(!preview)}>{preview ? 'Exit preview' : 'Preview'}</button>
          <button className="button primary small" disabled={!dirty || busy} onClick={publish}>{busy ? 'Working…' : 'Publish changes'}</button>
          <button className="button subtle small" disabled={busy} onClick={signOut}><LogOut size={16} /> Sign out</button>
        </div>
      </div>
      {status && <p className="shell admin-status" role="status">{status}</p>}
      {error && <p className="shell admin-status error" role="alert"><CircleAlert size={16} /> {error} {error === 'Sign in to continue.' && <a href="/admin" onClick={event => {
        event.preventDefault();
        if (dirty && !window.confirm('Discard unpublished changes and sign in again?')) return;
        setAuthenticated(false); setWorking(null); setError(''); go('/admin');
      }}>Sign in again</a>}</p>}
    </aside>}
    {fatal && <p className="shell error" role="alert">{fatal}</p>}
    {currentPage === 'admin' ? checkingSession
      ? <main className="shell loading" id="main">Checking your session…</main> : <Login onLogin={onLogin} />
      : currentPage === 'home' ? <Home content={visible} authenticated={authenticated}
        onEdit={authenticated && !preview ? () => setEditor('page') : null} />
      : pageIds.includes(currentPage) ? <Guide slug={currentPage} content={visible} authenticated={authenticated}
        onEdit={authenticated && !preview ? () => setEditor('page') : null} />
      : <main id="main" className="shell loading"><h1>Page not found</h1><a className="text-link" href="/"><ArrowLeft size={16} /> Back to home</a></main>}
    <Footer content={visible} authenticated={authenticated} />
    {editor && <Suspense fallback={<p className="editor-loading" role="status">Opening editor…</p>}>
      <AdminEditor type={editor} slug={currentPage} working={working} published={content} onApply={update}
        onClose={() => setEditor('')} maxContent={MAX_CONTENT} />
    </Suspense>}
  </>;
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
