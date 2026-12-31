import {useEffect, useRef, useState} from 'react';
import {EditorContent, useEditor, useEditorState} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import TextAlign from '@tiptap/extension-text-align';
import {AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, Download,
  ImagePlus, Italic, Link, List, ListOrdered, Plus, Redo2, Trash2, Underline, Undo2, Upload, X} from 'lucide-react';
import {boardTiers, cleanContent, emptyDoc, FOOTER_CREDIT_LIMIT, imageKey, imageURL, MAX_IMAGE, profileImageURL, referencedImages, relatedGuides, safeHref} from '../shared/content.js';
import {upgradeContent} from '../shared/upgrade.js';
import {api} from './api.js';

const settingsFields = {
  brand: 'Short site name', associationName: 'Association name', affiliation: 'University affiliation',
  welcome: 'Welcome line', heroPrimary: 'Guide button label', heroSecondary: 'Community button label',
  heroLocation: 'Photo location', heroAlt: 'Photo description', guidesKicker: 'Guide collection label',
  guidesTitle: 'Guide collection title', guidesIntro: 'Guide collection introduction', boardTitle: 'Committee heading',
  boardEmpty: 'Message when there are no active profiles', announcementTitle: 'Announcement heading',
  announcement: 'Announcement (leave blank to hide)', academicYear: 'Committee year', contactEmail: 'Association email',
  footerNote: 'Footer description', footerCredit: 'Footer sign-off', boardPreviewNote: 'Committee directory note',
};
const socialFields = {socialTitle: 'Social links heading', facebookURL: 'Facebook URL', instagramURL: 'Instagram URL'};
const developerFields = {developerTitle: 'Section heading', developerName: 'Developer name', developerRole: 'Committee role',
  developerDescription: 'Developer biography', developerWebsite: 'Contact website URL'};

const photoTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const photoAccept = photoTypes.join(',') + ',.jpg,.jpeg,.png,.webp,.heic,.heif';
const maxSourcePhoto = 50 * 1024 * 1024;

async function preparePhoto(file) {
  const source = URL.createObjectURL(file);
  try {
    const image = new window.Image();
    image.src = source;
    try {
      await image.decode();
    } catch {
      throw new Error('This browser could not open the photo. Export it as JPEG or PNG and try again.');
    }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not resize the photo. Try another browser.');
    const longEdge = Math.max(image.naturalWidth, image.naturalHeight);
    for (const [target, quality] of [[1600, 0.86], [1600, 0.7], [1200, 0.76], [800, 0.72]]) {
      const scale = Math.min(1, target / longEdge);
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const encode = type => new Promise(resolve => canvas.toBlob(resolve, type, quality));
      const optimized = await encode('image/webp');
      if (optimized?.size && optimized.size <= MAX_IMAGE) return optimized;
      if (optimized?.type !== 'image/webp' || target === 800) {
        const jpeg = await encode('image/jpeg');
        if (jpeg?.size && jpeg.size <= MAX_IMAGE) return jpeg;
      }
    }
    throw new Error('The photo is still too large after resizing. Try a smaller copy.');
  } finally {
    URL.revokeObjectURL(source);
  }
}

function Dialog({title, onClose, busy = false, children}) {
  const node = useRef(null);
  useEffect(() => {
    const dialog = node.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={node} className="editor-dialog" aria-labelledby="dialog-title" onCancel={event => {
    event.preventDefault(); if (!busy) onClose();
  }}>
    <div className="dialog-head"><h2 id="dialog-title">{title}</h2>
      <button className="icon-button" aria-label="Close editor" disabled={busy} onClick={onClose}><X size={22} /></button></div>
    {children}
  </dialog>;
}

function Field({label, value, onChange, multiline = false, type = 'text', required = false, maxLength}) {
  const common = {value, onChange: event => onChange(event.target.value), required, maxLength};
  return <label>{label}{multiline ? <textarea rows={3} {...common} /> : <input type={type} {...common} />}</label>;
}

function PhotoUpload({onUpload, onBusy, allowExisting = true, disabled = false}) {
  const [failedFile, setFailedFile] = useState(null);
  const [library, setLibrary] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function upload(file) {
    setBusy(true);
    onBusy?.(true);
    setError('');
    setFailedFile(null);
    setStatus('Uploading photo…');
    try {
      const prepared = await preparePhoto(file);
      const {key} = await api('admin/images', {method: 'POST', file: prepared});
      onUpload(key);
      setStatus(allowExisting ? 'Photo attached. Apply changes, then publish.' : 'Photo added to the library.');
    } catch (err) {
      setStatus('');
      setError(err.message);
      setFailedFile(file);
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  async function loadPhotos(next = null) {
    setError('');
    setBusy(true);
    try {
      const result = await api('admin/images' + (next ? '?cursor=' + encodeURIComponent(next) : ''));
      setLibrary(current => next ? [...new Set([...current, ...result.keys])] : result.keys);
      setCursor(result.cursor);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="upload-box">
    <label>Choose a photo <small>JPEG, PNG, or WebP. HEIC if your browser supports it. Photos upload automatically.</small>
      <input type="file" accept={photoAccept} disabled={busy || disabled} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!file) return;
        setStatus('');
        setFailedFile(null);
        if (!photoTypes.includes(file.type) && !/\.(?:jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
          setError('Choose a JPEG, PNG, or WebP photo.');
          return;
        }
        if (file.size > maxSourcePhoto) {
          setError('Choose a photo up to 50 MiB.');
          return;
        }
        upload(file);
      }} />
    </label>
    {status && <p className="muted mt-2 text-sm" role="status">{status}</p>}
    {error && <p className="error mt-2" role="alert">Photo not attached. {error}</p>}
    {failedFile && <button type="button" className="button subtle small mt-2" disabled={busy || disabled} onClick={() => upload(failedFile)}>
      <Upload size={15} /> Retry upload
    </button>}
    {allowExisting && <div className="stack mt-2">
      <button type="button" className="button subtle small fit" aria-expanded={library !== null} disabled={busy || disabled}
        onClick={() => { if (library) setLibrary(null); else loadPhotos(); }}>{library ? 'Close photo library' : 'Choose from photo library'}</button>
      {library && (library.length ? <div className="photo-grid">
        {library.map((key, index) => <button type="button" className="photo-item" key={key} disabled={busy || disabled}
          aria-label={`Select photo ${index + 1}`} onClick={() => {
            onUpload(key); setLibrary(null); setError(''); setFailedFile(null); setStatus('Photo attached. Apply changes, then publish.');
          }}>
          <img src={imageURL(key, true)} alt="" loading="lazy" /><span className="block p-1 text-xs">Select photo {index + 1}</span>
        </button>)}
      </div> : <p className="muted text-sm">The photo library is empty.</p>)}
      {library && cursor && <button type="button" className="button subtle small fit" disabled={busy || disabled} onClick={() => loadPhotos(cursor)}>Load more photos</button>}
    </div>}
  </div>;
}

const PreviewImage = Image.extend({
  renderHTML({HTMLAttributes}) {
    const src = String(HTMLAttributes.src ?? '');
    return ['img', {...HTMLAttributes, src: src.startsWith('/api/images/') ? '/api/admin/' + src.slice(5) : ''}];
  },
});

function RichEditor({value, onChange, onBusy}) {
  const [panel, setPanel] = useState('');
  const [url, setURL] = useState('');
  const [alt, setAlt] = useState('');
  const [error, setError] = useState('');
  const editor = useEditor({
    extensions: [
      StarterKit.configure({heading: {levels: [2, 3, 4]}, link: {openOnClick: false, autolink: false}}),
      TextAlign.configure({types: ['heading', 'paragraph']}),
      PreviewImage,
    ],
    content: value,
    onUpdate: ({editor: instance}) => onChange(instance.getJSON()),
    editorProps: {attributes: {class: 'prose rich-input', 'aria-label': 'Section content', role: 'textbox', 'aria-multiline': 'true'}},
  });
  const state = useEditorState({editor, selector: ({editor: instance}) => ({
    heading: instance?.getAttributes('heading').level ?? 0,
    active: ['bold', 'italic', 'underline', 'bulletList', 'orderedList', 'link'].filter(type => instance?.isActive(type)),
    align: ['left', 'center', 'right', 'justify'].find(value => instance?.isActive({textAlign: value})),
  })});

  if (!editor) return null;
  const tools = [
    [Bold, 'Bold', 'bold', 'toggleBold'], [Italic, 'Italic', 'italic', 'toggleItalic'],
    [Underline, 'Underline', 'underline', 'toggleUnderline'], [List, 'Bulleted list', 'bulletList', 'toggleBulletList'],
    [ListOrdered, 'Numbered list', 'orderedList', 'toggleOrderedList'],
  ];
  const alignment = [[AlignLeft, 'left'], [AlignCenter, 'center'], [AlignRight, 'right'], [AlignJustify, 'justify']];
  const run = (method, argument) => editor.chain().focus()[method](argument).run();

  return <div className="rich-editor">
    <div className="rich-tools" role="group" aria-label="Text formatting">
      <select aria-label="Paragraph style" value={state?.heading ?? 0} onChange={event => {
        const level = Number(event.target.value);
        if (level) run('setHeading', {level}); else run('setParagraph');
      }}>
        <option value={0}>Paragraph</option><option value={2}>Heading 2</option>
        <option value={3}>Heading 3</option><option value={4}>Heading 4</option>
      </select>
      {tools.map(([Icon, label, name, method]) => <button type="button" key={name} className="icon-button" aria-label={label}
        title={label} aria-pressed={state?.active.includes(name)} onClick={() => run(method)}><Icon size={17} /></button>)}
      <button type="button" className="icon-button" aria-label="Link" title="Link" aria-expanded={panel === 'link'}
        onClick={() => { setURL(editor.getAttributes('link').href ?? ''); setPanel(panel === 'link' ? '' : 'link'); setError(''); }}><Link size={17} /></button>
      {alignment.map(([Icon, value]) => <button type="button" key={value} className="icon-button" aria-label={'Align ' + value}
        title={'Align ' + value} aria-pressed={state?.align === value} onClick={() => run('setTextAlign', value)}><Icon size={17} /></button>)}
      <button type="button" className="icon-button" aria-label="Insert photo" title="Insert photo" aria-expanded={panel === 'image'}
        onClick={() => { setAlt(''); setPanel(panel === 'image' ? '' : 'image'); }}><ImagePlus size={17} /></button>
      <button type="button" className="icon-button" aria-label="Undo" title="Undo" onClick={() => run('undo')}><Undo2 size={17} /></button>
      <button type="button" className="icon-button" aria-label="Redo" title="Redo" onClick={() => run('redo')}><Redo2 size={17} /></button>
    </div>
    {panel === 'link' && <div className="rich-panel">
      <Field label="Link address" value={url} onChange={setURL} />
      <div className="row">
        <button type="button" className="button subtle small" onClick={() => {
          const target = safeHref(url);
          if (!target) { setError('Use an http, https, email, or site address.'); return; }
          if (editor.state.selection.empty && !editor.isActive('link')) {
            run('insertContent', {type: 'text', text: target, marks: [{type: 'link', attrs: {href: target}}]});
          } else editor.chain().focus().extendMarkRange('link').setLink({href: target}).run();
          setPanel('');
        }}>Apply link</button>
        <button type="button" className="button subtle small" onClick={() => {
          editor.chain().focus().extendMarkRange('link').unsetLink().run(); setPanel('');
        }}>Remove link</button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </div>}
    {panel === 'image' && <div className="rich-panel">
      <Field label="Describe the photo for screen readers" value={alt} onChange={setAlt} />
      <PhotoUpload onBusy={onBusy} onUpload={key => { run('setImage', {src: imageURL(key), alt}); setPanel(''); }} />
    </div>}
    <EditorContent editor={editor} />
  </div>;
}

function move(items, index, offset) {
  const copy = [...items];
  const [item] = copy.splice(index, 1);
  copy.splice(index + offset, 0, item);
  return copy;
}

function OrderButtons({index, total, onMove, onRemove, label}) {
  return <div className="row order-buttons">
    <button type="button" className="icon-button" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp size={17} /></button>
    <button type="button" className="icon-button" aria-label={`Move ${label} down`} disabled={index === total - 1} onClick={() => onMove(1)}><ArrowDown size={17} /></button>
    <button type="button" className="icon-button danger" aria-label={`Remove ${label}`} onClick={onRemove}><Trash2 size={17} /></button>
  </div>;
}

function Actions({error, onClose, busy, label = 'Apply changes'}) {
  return <div className="dialog-actions">
    {error && <p className="error" role="alert">{error}</p>}
    <div className="row">
      <button type="button" className="button subtle" disabled={busy} onClick={onClose}>Cancel</button>
      <button className="button primary" disabled={busy}>{label}</button>
    </div>
  </div>;
}

function useApply(onApply) {
  const [error, setError] = useState('');
  function apply(value) {
    try {
      const cleaned = cleanContent(value);
      onApply({...cleaned, revision: value.revision, updatedAt: value.updatedAt});
    } catch (err) {
      setError(err.message);
    }
  }
  return {apply, error, setError};
}

function PageEdit({slug, working, onApply, onClose}) {
  const [page, setPage] = useState(working.pages[slug]);
  const [selected, setSelected] = useState(page.sections[0]?.id);
  const [busy, setBusy] = useState(false);
  const {apply, error} = useApply(onApply);
  const change = (field, value) => setPage(current => ({...current, [field]: value}));
  const changeSection = (id, field, value) => setPage(current => ({...current,
    sections: current.sections.map(section => section.id === id ? {...section, [field]: value} : section),
  }));
  return <Dialog title={'Edit ' + working.pages[slug].label} onClose={onClose} busy={busy}>
    <form onSubmit={event => { event.preventDefault(); if (!busy) apply({...working, pages: {...working.pages, [slug]: page}}); }}>
      <div className="dialog-body stack">
        <Field label="Navigation label" value={page.label} onChange={value => change('label', value)} required />
        <Field label="Page title" value={page.title} onChange={value => change('title', value)} required />
        <Field label="Introduction" value={page.intro} onChange={value => change('intro', value)} multiline />
        <h3>Sections</h3>
        {page.sections.map((section, index) => <div className="edit-item" key={section.id}>
          <div className="item-header">
            <button type="button" className="item-title" aria-expanded={selected === section.id}
              disabled={busy} onClick={() => setSelected(selected === section.id ? '' : section.id)}>{section.title || 'Untitled section'}</button>
            <OrderButtons index={index} total={page.sections.length} label={section.title || 'section'}
              onMove={offset => change('sections', move(page.sections, index, offset))}
              onRemove={() => {
                if (!busy && window.confirm('Remove this section from your changes?')) change('sections', page.sections.filter(item => item.id !== section.id));
              }} />
          </div>
          {selected === section.id && <div className="item-body stack">
            <Field label="Section title" value={section.title} onChange={value => changeSection(section.id, 'title', value)} required />
            <RichEditor value={section.body} onChange={value => changeSection(section.id, 'body', value)} onBusy={setBusy} />
          </div>}
        </div>)}
        <button type="button" className="button subtle fit" disabled={busy || page.sections.length >= 30} onClick={() => {
          const id = crypto.randomUUID();
          change('sections', [...page.sections, {id, title: 'New section', body: emptyDoc}]); setSelected(id);
        }}><Plus size={17} /> Add section</button>
        {Object.hasOwn(relatedGuides, slug) && <Field label="Related guides introduction"
          value={page.relatedIntro ?? relatedGuides[slug].intro} onChange={value => change('relatedIntro', value)} multiline />}
      </div>
      <Actions error={error} onClose={onClose} busy={busy} />
    </form>
  </Dialog>;
}

function BoardEdit({working, onApply, onClose}) {
  const [members, setMembers] = useState(working.boardMembers);
  const [selected, setSelected] = useState(members[0]?.id);
  const [busy, setBusy] = useState(false);
  const {apply, error} = useApply(onApply);
  function change(id, field, value) {
    setMembers(current => current.map(member => member.id === id ? {...member, [field]: value} : member));
  }
  return <Dialog title="Board management" onClose={onClose} busy={busy}>
    <form onSubmit={event => { event.preventDefault(); if (!busy) apply({...working, boardMembers: members}); }}>
      <div className="dialog-body stack">
        <p className="muted">Choose each member’s committee row. Use the arrows to change the order within that row.</p>
        {Object.entries(boardTiers).map(([tier, title]) => {
          const row = members.filter(member => member.tier === tier);
          return <section className="stack" key={tier}>
            <h3>{title}</h3>
            {row.map((member, index) => <div className="edit-item" key={member.id}>
              <div className="item-header">
                <button className="item-title" type="button" aria-expanded={selected === member.id} disabled={busy}
                  onClick={() => setSelected(selected === member.id ? '' : member.id)}>
                  {member.name || 'New board member'} {member.position && <small> · {member.position}</small>}
                  {!member.active && <small> · Inactive</small>}
                </button>
                <OrderButtons index={index} total={row.length} label={member.name || 'member'}
                  onMove={offset => {
                    const neighbor = row[index + offset];
                    setMembers(current => current.map(item => item.id === member.id ? neighbor : item.id === neighbor.id ? member : item));
                  }}
                  onRemove={() => {
                    if (!busy && window.confirm('Remove this member from your changes?')) setMembers(members.filter(item => item.id !== member.id));
                  }} />
              </div>
              {selected === member.id && <div className="item-body stack">
                <Field label="Name" value={member.name} onChange={value => change(member.id, 'name', value)} required />
                <Field label="Position" value={member.position} onChange={value => change(member.id, 'position', value)} required />
                <label>Committee row<select value={member.tier} disabled={busy} onChange={event => change(member.id, 'tier', event.target.value)}>
                  {Object.entries(boardTiers).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select></label>
                <Field label="Introduction" value={member.description} onChange={value => change(member.id, 'description', value)} multiline />
                <label className="check-label"><input type="checkbox" checked={member.active}
                  onChange={event => change(member.id, 'active', event.target.checked)} /> Show on the public site</label>
                {member.image && <div className="upload-preview">
                  <img src={profileImageURL(member.image, true)} alt={'Profile preview of ' + member.name} />
                  <button type="button" className="button subtle small" disabled={busy} onClick={() => change(member.id, 'image', '')}>Remove photo</button>
                </div>}
                <PhotoUpload onBusy={setBusy} onUpload={key => change(member.id, 'image', key)} />
              </div>}
            </div>)}
          </section>;
        })}
        <button className="button subtle fit" type="button" disabled={busy || members.length >= 30} onClick={() => {
          const id = crypto.randomUUID();
          setMembers([...members, {id, name: '', position: '', description: '', image: '', tier: 'members', displayOrder: members.length + 1, active: true}]);
          setSelected(id);
        }}><Plus size={17} /> Add board member</button>
      </div>
      <Actions error={error} onClose={onClose} busy={busy} />
    </form>
  </Dialog>;
}

function download(content) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], {type: 'application/json'}));
  const link = Object.assign(document.createElement('a'), {href: url, download: 'nsa-reno-' + (content.updatedAt?.slice(0, 10) ?? 'starter') + '.json'});
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function SettingsEdit({working, published, onApply, onClose, maxContent}) {
  const [settings, setSettings] = useState(working.settings);
  const [uploading, setUploading] = useState('');
  const busy = Boolean(uploading);
  const {apply, error, setError} = useApply(onApply);
  const change = (field, value) => setSettings(current => ({...current, [field]: value}));
  const fields = entries => Object.entries(entries).map(([field, label]) => <Field key={field} label={label}
    type={field === 'contactEmail' ? 'email' : 'text'} value={settings[field]}
    maxLength={field === 'footerCredit' ? FOOTER_CREDIT_LIMIT : undefined}
    multiline={['announcement', 'guidesIntro', 'boardEmpty', 'boardPreviewNote', 'footerNote', 'developerDescription'].includes(field)}
    onChange={value => change(field, value)} />);
  async function restore(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > maxContent * 6) { setError('This backup is too large.'); return; }
    let input;
    try { input = JSON.parse(await file.text()); }
    catch { setError('Choose a valid JSON backup.'); return; }
    if (window.confirm('Replace the staged content with this backup? You can preview it before publishing.')) {
      apply({...upgradeContent(input), revision: working.revision, updatedAt: working.updatedAt});
    }
  }
  return <Dialog title="Site settings" onClose={onClose} busy={busy}>
    <form onSubmit={event => { event.preventDefault(); if (!busy) apply({...working, settings}); }}>
      <div className="dialog-body stack">
        <section className="edit-item backup-box stack">
          <h3>Backups</h3>
          <div className="row">
            <button type="button" className="button subtle small" onClick={() => download(published)}><Download size={16} /> Export published JSON</button>
            {working !== published && <button type="button" className="button subtle small" onClick={() => download(working)}>
              <Download size={16} /> Export staged JSON</button>}
          </div>
          <label>Restore a JSON backup<input type="file" disabled={busy} accept=".json,application/json" onChange={restore} /></label>
        </section>
        <section className="edit-item backup-box stack">
          <h3>Homepage photograph</h3>
          {settings.heroImage && <div className="upload-preview">
            <img src={imageURL(settings.heroImage, true)} alt="Homepage photo preview" />
            <button type="button" className="button subtle small" disabled={busy} onClick={() =>
              change('heroImage', '')}>Use original Reno photo</button>
          </div>}
          <PhotoUpload disabled={busy} onBusy={active => setUploading(active ? 'heroImage' : '')} onUpload={key => change('heroImage', key)} />
        </section>
        <section className="edit-item backup-box stack">
          <h3>Social links</h3><div className="settings-grid">{fields(socialFields)}</div>
        </section>
        <section className="edit-item backup-box stack">
          <h3>Developer profile</h3>
          <div className="settings-grid">{fields(developerFields)}</div>
          {settings.developerImage && <div className="upload-preview">
            <img src={imageURL(settings.developerImage, true)} alt="Developer photo preview" />
            <button type="button" className="button subtle small" disabled={busy} onClick={() => change('developerImage', '')}>Remove developer photo</button>
          </div>}
          <PhotoUpload disabled={busy} onBusy={active => setUploading(active ? 'developerImage' : '')} onUpload={key => change('developerImage', key)} />
        </section>
        <div className="settings-grid">{fields(settingsFields)}</div>
      </div>
      <Actions error={error} onClose={onClose} busy={busy} />
    </form>
  </Dialog>;
}

function Photos({working, published, onClose}) {
  const [keys, setKeys] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [restoring, setRestoring] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState('');
  const inUse = new Set([...referencedImages(working), ...referencedImages(published)]);
  useEffect(() => {
    let active = true;
    api('admin/images').then(result => {
      if (active) { setKeys(current => [...new Set([...current, ...result.keys])]); setCursor(result.cursor); }
    }).catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);
  async function more() {
    try {
      const result = await api('admin/images?cursor=' + encodeURIComponent(cursor));
      setKeys(current => [...new Set([...current, ...result.keys])]); setCursor(result.cursor);
    } catch (err) { setError(err.message); }
  }
  async function remove(key) {
    if (!window.confirm('Permanently delete this photo from storage?')) return;
    setError('');
    try {
      await api(key.replace(/^images\//, 'admin/images/'), {method: 'DELETE', headers: {'If-Match': '"' + published.revision + '"'}});
      setKeys(current => current.filter(item => key !== item));
    } catch (err) { setError(err.message); }
  }
  async function restorePhotos(event) {
    const files = [...event.currentTarget.files];
    event.currentTarget.value = '';
    if (!files.length) return;
    const entries = files.map(file => ({file, key: 'images/' + file.name}));
    if (entries.some(({key, file}) => !imageKey.test(key) || file.size > MAX_IMAGE)) {
      setError('Choose original backup photos with their saved filenames, up to 1 MiB each.');
      return;
    }
    setRestoring(true);
    setError('');
    setRestoreStatus('');
    let restored = 0;
    try {
      for (const {file, key} of entries) {
        const type = {jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp'}[key.split('.').at(-1)];
        await api('admin/' + key, {method: 'PUT', file: file.slice(0, file.size, type)});
        setKeys(current => current.includes(key) ? current : [key, ...current]);
        restored++;
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setRestoreStatus(`Restored ${restored} of ${entries.length} photos.`);
      setRestoring(false);
    }
  }

  return <Dialog title="Photos" onClose={onClose} busy={restoring}>
    <div className="dialog-body stack">
      <p className="muted">Upload here or while editing a section or profile. Remove a photo from every page and profile before deleting the file.</p>
      <PhotoUpload allowExisting={false} disabled={restoring} onUpload={key => setKeys(current => [key, ...current])} />
      <div className="upload-box">
        <label>Restore photos from a backup <small>Choose the original files from the backup’s images folder. Their filenames link them to the content backup.</small>
          <input type="file" accept=".jpg,.png,.webp" multiple disabled={restoring || busy} onChange={restorePhotos} />
        </label>
        {restoring && <p role="status">Restoring photos…</p>}
        {restoreStatus && <p role="status">{restoreStatus}</p>}
      </div>
      {busy && <p role="status">Loading photos…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!error && !busy && keys.length === 0 && <p className="muted">No photos uploaded yet.</p>}
      <div className="photo-grid">
        {keys.map(key => <div className="photo-item" key={key}>
          <img src={imageURL(key, true)} alt="" loading="lazy" />
          <div className="row"><a className="button subtle small" href={imageURL(key, true)} download={key.split('/')[1]}>Download</a>
            {inUse.has(key) ? <span className="muted">In use</span> :
              <button type="button" className="icon-button danger" disabled={restoring} aria-label={'Delete photo ' + key.split('/')[1]} onClick={() => remove(key)}><Trash2 size={17} /></button>}
          </div>
        </div>)}
      </div>
      {cursor && <button className="button subtle fit" type="button" onClick={more}>Load more</button>}
    </div>
  </Dialog>;
}

export default function AdminEditor({type, ...props}) {
  const Component = {page: PageEdit, board: BoardEdit, settings: SettingsEdit, photos: Photos}[type];
  return <Component {...props} />;
}
