import starter from './starter.json' with {type: 'json'};

const previousHomeIntro = 'Your student-built guide to moving to Reno, settling in at UNR, and finding a little bit of home along the way.';
const previousAboutIntro = 'The Nepali Students Association at the University of Nevada, Reno is a community for students building a life away from home.';

function tierFor(position) {
  const role = position.trim().toLowerCase().replaceAll('-', ' ');
  if (['president', 'vice president'].includes(role)) return 'leadership';
  if (['treasurer', 'secretary', 'vice secretary'].includes(role)) return 'officers';
  return 'members';
}

export function upgradeContent(content) {
  if (content?.version !== 1 || !content.settings || !content.pages?.home || !content.pages?.about || !Array.isArray(content.boardMembers)) return content;
  const {home, about} = content.pages;
  const {photoCredit, ...previousSettings} = content.settings;
  const settings = {...starter.settings, ...previousSettings};
  if (settings.brand === 'NSA Reno') settings.brand = starter.settings.brand;
  if (settings.associationName === 'Nepali Students Association') settings.associationName = starter.settings.associationName;
  if (['Downtown Reno across the Truckee River', 'The Reno skyline and mountains beyond a wooden fence'].includes(settings.heroAlt)) {
    settings.heroAlt = starter.settings.heroAlt;
  }
  if (settings.footerNote === 'A student-led guide for the Nepali community in Reno.') settings.footerNote = starter.settings.footerNote;
  if (settings.footerCredit === 'Made for students, by students.') settings.footerCredit = starter.settings.footerCredit;
  const hasProfiles = content.boardMembers.length > 0;
  if (hasProfiles) settings.boardPreviewNote = '';
  else if (!settings.academicYear) settings.academicYear = starter.settings.academicYear;

  return {...content, version: 2, settings,
    pages: {...content.pages,
      home: {...home, intro: home.intro === previousHomeIntro ? starter.pages.home.intro : home.intro},
      about: {...about, title: about.title === 'About NSA Reno' ? starter.pages.about.title : about.title,
        intro: about.intro === previousAboutIntro ? starter.pages.about.intro : about.intro},
    },
    boardMembers: hasProfiles ? content.boardMembers.map(member => ({...member, tier: tierFor(member.position)})) : starter.boardMembers,
  };
}
