export const CONTENT_KEY = 'site:published';
export const MAX_CONTENT = 160 * 1024;
export const MAX_IMAGE = 5 * 1024 * 1024;
export const FOOTER_CREDIT_LIMIT = 240;
export const pageIds = ['home', 'before-you-fly', 'after-arrival', 'housing', 'living-in-reno', 'shopping', 'resources', 'about'];
export const relatedGuides = {
  'before-you-fly': {
    intro: 'Get to know what life in Reno is like before you fly, so you can plan what to bring and where to start.',
    pages: ['living-in-reno', 'shopping', 'housing', 'resources'],
  },
  'after-arrival': {
    intro: 'Once you’re in Reno, use these guides to find help, get around, and pick up what you need.',
    pages: ['resources', 'housing', 'living-in-reno', 'shopping'],
  },
};
export const imageKey = /^images\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpg|png|webp)$/;
export const emptyDoc = {type: 'doc', content: [{type: 'paragraph'}]};
export const imageURL = (key, admin = false) => `/api/${admin ? 'admin/' : ''}${key}`;
export const boardTiers = {leadership: 'President and Vice President', officers: 'Treasurer and secretaries', members: 'Committee members'};
const starterPortraits = [
  '0v3goTRg', 'HA6wWg9p', 'Jr65i79o', '9JIxwJDh', 'CpwlayO7', 'K5quyRuO', 'NXw4mpuM',
  'V1kfnsxs', 'Y2fOGU1J', 'bgVRRUS3', 'mp_Tf84r', 'nSK5t3W9', 'qXWIbpp-',
];
const starterPortrait = /^starter:([1-9]|1[0-3])$/;

export function profileImageURL(key, admin = false) {
  const match = starterPortrait.exec(key);
  return match ? `/images/NSA_members/${starterPortraits[Number(match[1]) - 1]}.jpeg` : imageURL(key, admin);
}

const settingsLimits = {
  brand: 38, associationName: 90, affiliation: 100, welcome: 90, heroPrimary: 40, heroSecondary: 40,
  heroLocation: 60, heroAlt: 180, guidesKicker: 60, guidesTitle: 100, guidesIntro: 260, boardTitle: 100,
  boardEmpty: 250, announcementTitle: 80, announcement: 600, academicYear: 50, contactEmail: 254,
  footerNote: 180, footerCredit: FOOTER_CREDIT_LIMIT, boardPreviewNote: 280, socialTitle: 120,
  developerTitle: 120, developerName: 90, developerRole: 120, developerDescription: 600,
};
const idPattern = /^[a-z0-9-]{1,60}$/;
const inline = ['text', 'hardBreak'];
const blocks = ['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote', 'horizontalRule', 'image'];
const markTypes = ['bold', 'italic', 'underline', 'strike', 'code', 'link'];

function invalid(field) {
  throw new Error(`Check ${field} and try again.`);
}
function string(value, limit, field, required = false) {
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) invalid(field);
  return value;
}
function array(value, max, field) {
  if (!Array.isArray(value) || value.length > max) invalid(field);
  return value;
}
function id(value, seen, field) {
  if (!idPattern.test(value ?? '') || typeof value !== 'string' || seen.has(value)) invalid(field);
  seen.add(value);
  return value;
}

export function safeHref(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\\u0000-\u001f\u007f]/u.test(value)) return null;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  if (/^mailto:[^@?]+@[^@?]+$/i.test(value)) return value;
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const parsed = new URL(value);
    return parsed.username || parsed.password ? null : parsed.href;
  } catch {
    return null;
  }
}

// Store and render a small allowlist of editor nodes. No raw HTML crosses this boundary.
export function cleanRich(doc) {
  let nodeCount = 0;
  function visit(node, allowed, depth) {
    if (++nodeCount > 1500 || depth > 10 || !allowed.includes(node?.type)) invalid('the rich text');
    const {type, attrs = {}} = node;
    if (!attrs || typeof attrs !== 'object') invalid('the rich text');
    if (type === 'text') {
      const marks = array(node.marks ?? [], 6, 'text formatting').map(mark => {
        if (!markTypes.includes(mark?.type)) invalid('text formatting');
        if (mark.type !== 'link') return {type: mark.type};
        const href = safeHref(mark.attrs?.href);
        if (!href) invalid('the link address');
        return {type: 'link', attrs: {href}};
      });
      if (node.text === '') invalid('the text');
      return {type, text: string(node.text, 12000, 'the text'), ...(marks.length ? {marks} : {})};
    }
    if (type === 'image') {
      const key = typeof attrs.src === 'string' && attrs.src.startsWith('/api/') ? attrs.src.slice(5) : '';
      if (!imageKey.test(key)) invalid('the uploaded image');
      return {type, attrs: {src: imageURL(key), alt: string(attrs.alt ?? '', 180, 'image description')}};
    }
    if (type === 'horizontalRule' || type === 'hardBreak') return {type};
    const clean = {type};
    if (type === 'heading') clean.attrs = {level: [2, 3, 4].includes(attrs.level) ? attrs.level : 3};
    if (['heading', 'paragraph'].includes(type) && ['left', 'center', 'right', 'justify'].includes(attrs.textAlign)) {
      clean.attrs = {...clean.attrs, textAlign: attrs.textAlign};
    }
    if (type === 'orderedList') clean.attrs = {start: Number.isInteger(attrs.start) && attrs.start > 0 && attrs.start < 1000 ? attrs.start : 1};
    const children = type === 'heading' || type === 'paragraph' ? inline
      : type === 'bulletList' || type === 'orderedList' ? ['listItem'] : blocks;
    const content = array(node.content ?? [], 1500, 'the rich text').map(child => visit(child, children, depth + 1));
    if (type === 'doc' || type === 'blockquote' || type === 'listItem' || type.endsWith('List')) {
      if (!content.length) invalid('the rich text');
    }
    if (type === 'listItem' && content[0]?.type !== 'paragraph') invalid('the list item');
    if (content.length) clean.content = content;
    return clean;
  }
  return visit(doc, ['doc'], 0);
}

export function cleanContent(input) {
  if (input?.version !== 2 || !input.pages || !input.settings) invalid('the content format');
  const pages = Object.fromEntries(pageIds.map(slug => {
    const page = input.pages[slug];
    if (!page) invalid(slug);
    const ids = new Set();
    return [slug, {
      label: string(page.label, 40, 'the navigation label', true),
      title: string(page.title, 120, 'the page title', true),
      intro: string(page.intro, 700, 'the introduction'),
      ...(Object.hasOwn(relatedGuides, slug) && page.relatedIntro !== undefined
        ? {relatedIntro: string(page.relatedIntro, 400, 'the related guides introduction')} : {}),
      sections: array(page.sections, 30, 'the sections').map(section => ({
        id: id(section?.id, ids, 'the section identifier'),
        title: string(section.title, 120, 'the section title', true),
        body: cleanRich(section.body),
      })),
    }];
  }));
  const ids = new Set();
  const boardMembers = array(input.boardMembers, 30, 'the board members').map((member, index) => {
    if (typeof member?.active !== 'boolean') invalid('the member visibility');
    if (typeof member.image !== 'string' || (member.image && !imageKey.test(member.image) && !starterPortrait.test(member.image))) invalid('the member photograph');
    if (typeof member.tier !== 'string' || !Object.hasOwn(boardTiers, member.tier)) invalid('the committee row');
    return {
      id: id(member.id, ids, 'the member identifier'),
      name: string(member.name, 90, 'the member name', true),
      position: string(member.position, 90, 'the member position', true),
      description: string(member.description, 600, 'the member description'),
      image: member.image,
      tier: member.tier,
      active: member.active,
      displayOrder: index + 1,
    };
  });
  const settings = Object.fromEntries(Object.entries(settingsLimits).map(([key, max]) => [
    key, string(input.settings[key], max, key, ['brand', 'associationName'].includes(key)),
  ]));
  settings.heroImage = input.settings.heroImage ?? '';
  if (typeof settings.heroImage !== 'string' || (settings.heroImage && !imageKey.test(settings.heroImage))) invalid('the homepage photograph');
  settings.developerImage = input.settings.developerImage ?? '';
  if (typeof settings.developerImage !== 'string' || (settings.developerImage && !imageKey.test(settings.developerImage))) invalid('the developer photograph');
  for (const field of ['facebookURL', 'instagramURL', 'developerWebsite']) {
    const value = input.settings[field];
    const link = value === '' ? '' : safeHref(value);
    if (link === null || (link && !/^https?:\/\//i.test(link))) invalid(field);
    settings[field] = link;
  }
  if (settings.contactEmail && !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(settings.contactEmail)) invalid('the contact email');
  return {version: 2, pages, boardMembers, settings};
}

export function referencedImages(content, publicOnly = false) {
  const keys = new Set();
  if (content.settings.heroImage) keys.add(content.settings.heroImage);
  if (content.settings.developerImage && (!publicOnly || content.settings.developerName)) keys.add(content.settings.developerImage);
  function visit(node) {
    if (node.type === 'image') keys.add(node.attrs.src.slice(5));
    node.content?.forEach(visit);
  }
  Object.values(content.pages).forEach(page => page.sections.forEach(section => visit(section.body)));
  content.boardMembers.forEach(member => {
    if (imageKey.test(member.image) && (!publicOnly || member.active)) keys.add(member.image);
  });
  return keys;
}
