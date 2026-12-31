import {useState} from 'react';
import {ArrowDown, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, Backpack, BusFront, Compass,
  Code2, Facebook, House, Instagram, LockKeyhole, MapPin, Menu, Pencil, PlaneLanding, ShoppingBasket, Users, X} from 'lucide-react';
import {boardTiers, imageURL, profileImageURL, relatedGuides, safeHref} from '../shared/content.js';

const guides = [
  ['before-you-fly', Backpack, 'blue'],
  ['after-arrival', PlaneLanding, 'blue'],
  ['housing', House, 'sky'],
  ['living-in-reno', BusFront, 'sky'],
  ['shopping', ShoppingBasket, 'blue'],
  ['resources', Compass, 'blue'],
];
const mainNav = ['before-you-fly', 'after-arrival', 'housing', 'living-in-reno', 'resources', 'shopping', 'about'];
export const href = slug => slug === 'home' ? '/' : '/' + slug;

export function Brand({settings}) {
  return <a className="brand" href="/" aria-label={settings.associationName + ' home'}>
    <img src="/images/NSA_logo.jpeg" width="51" height="51" alt="" />
    <span><strong>{settings.brand}</strong><small>{settings.affiliation}</small></span>
  </a>;
}

export function Header({content, page, onAdmin}) {
  const [open, setOpen] = useState(false);
  return <header className="site-header">
    <div className="shell header-inner">
      <Brand settings={content.settings} />
      <nav id="site-nav" aria-label="Main navigation" className={open ? 'nav open' : 'nav'} onKeyDown={event => {
        if (event.key === 'Escape') { setOpen(false); document.querySelector('.menu-toggle')?.focus(); }
      }}>
        {mainNav.map(slug => <a aria-current={page === slug ? 'page' : undefined} href={href(slug)} key={slug}
          onClick={() => setOpen(false)}>{content.pages[slug].label}</a>)}
      </nav>
      <div className="header-actions">
        <a className="button header-admin" href="/admin" onClick={() => setOpen(false)}><LockKeyhole size={15} />
          {onAdmin ? 'Editing tools' : 'Admin login'}</a>
        <button className="icon-button menu-toggle" aria-controls="site-nav" aria-expanded={open}
          aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
      </div>
    </div>
  </header>;
}

export function Footer({content, authenticated}) {
  const {settings, pages} = content;
  return <footer className="site-footer">
    <div className="shell">
      <div className="footer-top">
        <div>
          <Brand settings={settings} />
          <p>{settings.footerNote}</p>
        </div>
        <nav aria-label="Footer guides">
          {guides.map(([slug]) => <a key={slug} href={href(slug)}>{pages[slug].label}</a>)}
        </nav>
        <div className="footer-links">
          <a href="/about">{pages.about.label}</a>
          {settings.contactEmail && <a href={'mailto:' + settings.contactEmail}>{settings.contactEmail}</a>}
          <a className="footer-login" href="/admin">{authenticated ? 'Editing tools' : 'Admin login'} <ArrowUpRight size={14} /></a>
        </div>
      </div>
      <div className="footer-bottom">{settings.footerCredit}</div>
    </div>
  </footer>;
}

function richNode(node, key, admin) {
  if (node.type === 'text') {
    let result = node.text;
    for (const mark of node.marks ?? []) {
      const tag = {bold: 'strong', italic: 'em', underline: 'u', strike: 's', code: 'code'}[mark.type];
      if (tag) { const Tag = tag; result = <Tag>{result}</Tag>; }
      if (mark.type === 'link' && safeHref(mark.attrs.href)) result = <a href={safeHref(mark.attrs.href)}>{result}</a>;
    }
    return <span key={key}>{result}</span>;
  }
  if (node.type === 'image') {
    return <img key={key} src={admin ? '/api/admin/' + node.attrs.src.slice(5) : node.attrs.src}
      alt={node.attrs.alt} loading="lazy" decoding="async" />;
  }
  const Tag = {paragraph: 'p', heading: 'h' + (node.attrs?.level ?? 3), bulletList: 'ul', orderedList: 'ol',
    listItem: 'li', blockquote: 'blockquote', horizontalRule: 'hr', hardBreak: 'br'}[node.type];
  if (!Tag) return null;
  if (Tag === 'hr' || Tag === 'br') return <Tag key={key} />;
  return <Tag key={key} start={Tag === 'ol' ? node.attrs?.start : undefined}
    style={node.attrs?.textAlign ? {textAlign: node.attrs.textAlign} : undefined}>
    {node.content?.map((child, index) => richNode(child, index, admin))}
  </Tag>;
}

function ArticleSections({sections, admin, afterSection}) {
  return <div className="article-sections">
    {sections.map(section => <section className="article-section" id={'section-' + section.id} key={section.id}>
      <h2>{section.title}</h2>
      <div className="prose">{section.body.content?.map((node, index) => richNode(node, index, admin))}</div>
      {afterSection?.(section.id)}
    </section>)}
  </div>;
}

function Board({content, authenticated}) {
  const active = content.boardMembers.filter(member => member.active).sort((a, b) => a.displayOrder - b.displayOrder);
  const {settings} = content;
  return <section className="board-public" id="committee">
    <div className="board-heading">
      <div className="icon-tile blue"><Users size={24} /></div>
      <div>
        {settings.academicYear && <p className="eyebrow">{settings.academicYear}</p>}
        <h2>{settings.boardTitle}</h2>
      </div>
    </div>
    {active.length ? <>
      {settings.boardPreviewNote && <p className="board-note">{settings.boardPreviewNote}</p>}
      <div className="board-grid">{Object.entries(boardTiers).map(([tier, title]) => {
        const members = active.filter(member => member.tier === tier);
        if (!members.length) return null;
        return <ul className={'board-row ' + tier} aria-label={title} key={tier}>
          {members.map(member => <li className="member-card" key={member.id}>
            <Portrait name={member.name} image={member.image} authenticated={authenticated} />
            <div className="member-copy"><h3>{member.name}</h3><p className="member-role">{member.position}</p>
              {member.description && <p className="member-description">{member.description}</p>}</div>
          </li>)}
        </ul>;
      })}</div>
    </> : <p className="muted board-empty">{settings.boardEmpty}</p>}
  </section>;
}

function Portrait({name, image, authenticated}) {
  return image ? <img className="profile-portrait" src={profileImageURL(image, authenticated)} alt={name} loading="lazy" decoding="async" />
    : <div className="portrait-placeholder" aria-hidden="true">{name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('')}</div>;
}

function Developer({settings, authenticated}) {
  if (!settings.developerName) return null;
  const website = safeHref(settings.developerWebsite);
  return <section className="developer-section">
    <div className="board-heading"><div className="icon-tile blue"><Code2 size={24} /></div><h2>{settings.developerTitle}</h2></div>
    <div className="developer-card">
      <Portrait name={settings.developerName} image={settings.developerImage} authenticated={authenticated} />
      <div><h3>{settings.developerName}</h3>
        <p className="member-role">{settings.developerRole}</p>
        <p className="member-description">{settings.developerDescription}</p>
        {website && <p className="developer-contact">Contact <a href={website}>{new URL(website).hostname}</a></p>}
      </div>
    </div>
  </section>;
}

function SocialLinks({settings, nested = false}) {
  const links = [['Facebook', Facebook, settings.facebookURL], ['Instagram', Instagram, settings.instagramURL]];
  if (!links.some(([, , url]) => url)) return null;
  const Heading = nested ? 'h3' : 'h2';
  return <section className="social-section">
    <Heading>{settings.socialTitle}</Heading>
    <div className="row">{links.map(([name, Icon, url]) => url && <a className="button subtle" href={url} key={name}>
      <Icon size={18} /> {name} <ArrowUpRight size={16} />
    </a>)}</div>
  </section>;
}

function RelatedGuides({slug, pages}) {
  const related = relatedGuides[slug];
  if (!related) return null;
  const intro = pages[slug].relatedIntro ?? related.intro;
  return <nav className="related-guides" aria-label="Related guides">
    {intro && <p>{intro}</p>}
    <div className="row">{related.pages.map(destination => <a className="button subtle" href={href(destination)} key={destination}>
      {pages[destination].label} <ArrowRight size={16} aria-hidden="true" />
    </a>)}</div>
  </nav>;
}

function EditButton({onEdit}) {
  return onEdit && <button className="button subtle small" onClick={onEdit}><Pencil size={15} /> Edit this page</button>;
}

export function Home({content, authenticated, onEdit}) {
  const {pages, settings} = content;
  const page = pages.home;
  return <main className="shell home" id="main">
    <section className="hero">
      <div className="hero-content">
        <p className="eyebrow hero-kicker"><span></span>{settings.welcome}</p>
        <h1>{page.title}</h1>
        <p className="hero-intro">{page.intro}</p>
        <div className="hero-actions">
          <a className="button primary" href="#guides">{settings.heroPrimary} <ArrowDown size={17} /></a>
          <a className="button hero-secondary" href="/about">{settings.heroSecondary} <ArrowUpRight size={17} /></a>
        </div>
      </div>
      <figure className="hero-photo">
        <img className="hero-image" src={settings.heroImage ? imageURL(settings.heroImage, authenticated) : '/images/Reno-by-AP.jpeg'}
          alt={settings.heroAlt} width="1600" height="1200" fetchPriority="high" />
        {settings.heroLocation && <figcaption className="photo-pin"><MapPin size={14} /> {settings.heroLocation}</figcaption>}
      </figure>
    </section>
    {onEdit && <div className="home-edit"><EditButton onEdit={onEdit} /></div>}
    {settings.announcement && <aside className="announcements">
      <h2>{settings.announcementTitle}</h2><p>{settings.announcement}</p>
    </aside>}
    <section className="guide-section" id="guides">
      <p className="eyebrow section-kicker">{settings.guidesKicker}</p>
      <h2>{settings.guidesTitle}</h2>
      <p className="guide-intro">{settings.guidesIntro}</p>
      <div className="guide-grid">
        {guides.map(([slug, Icon, color]) => <a className="guide-card" href={href(slug)} key={slug}>
          <div className="card-top"><span className={'icon-tile ' + color}><Icon size={23} strokeWidth={1.75} /></span>
            <ArrowUpRight size={21} className="card-arrow" /></div>
          <h3>{pages[slug].label}</h3><p>{pages[slug].intro}</p>
        </a>)}
      </div>
    </section>
    <div className="community-section">
      <ArticleSections sections={page.sections} admin={authenticated} />
      <a href="/about" className="text-link">{pages.about.label} <ArrowRight size={17} /></a>
    </div>
    <Board content={content} authenticated={authenticated} />
  </main>;
}

export function Guide({slug, content, authenticated, onEdit}) {
  const page = content.pages[slug];
  const [, Icon, color] = guides.find(([id]) => id === slug) ?? [slug, Users, 'blue'];
  return <main id="main" className="shell guide">
    <a className="back-link" href="/"><ArrowLeft size={16} /> {content.pages.home.label}</a>
    <div className="guide-heading">
      <div className={'icon-tile ' + color}><Icon size={25} /></div>
      <div className="heading-row"><h1>{page.title}</h1><EditButton onEdit={onEdit} /></div>
      <p>{page.intro}</p>
    </div>
    <div className="guide-layout">
      <ArticleSections sections={page.sections} admin={authenticated} afterSection={id =>
        slug === 'about' && id === 'activities' ? <SocialLinks settings={content.settings} nested /> : null} />
      {page.sections.length > 1 && <nav className="page-index" aria-label="On this page">
        <strong>On this page</strong>
        {page.sections.map(section => <a href={'#section-' + section.id} key={section.id}><ArrowDownRight size={15} />{section.title}</a>)}
      </nav>}
    </div>
    <RelatedGuides slug={slug} pages={content.pages} />
    {slug === 'about' && <Board content={content} authenticated={authenticated} />}
    {slug === 'about' && content.settings.contactEmail && <p className="contact">
      <a href={'mailto:' + content.settings.contactEmail}>{content.settings.contactEmail}</a>
    </p>}
    {slug === 'about' && <Developer settings={content.settings} authenticated={authenticated} />}
    {slug === 'resources' && <SocialLinks settings={content.settings} />}
  </main>;
}
