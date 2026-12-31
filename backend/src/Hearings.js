// Reads the Legislature's own hearing notices. Pure text in, plain objects out, so Node can test it on real notices.

var MEETING_PAGES = [
  'https://capitol.texas.gov/Committees/MeetingsUpcoming.aspx?Chamber=H',
  'https://capitol.texas.gov/Committees/MeetingsUpcoming.aspx?Chamber=S'
];

function plainText_(html) {
  var names = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: '-', mdash: '-' };
  return String(html)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(head|style|script)\b[\s\S]*?<\/\1>/gi, '')
    // Notices are saved from Word, so a line break in the file is only a space.
    .replace(/\s+/g, ' ')
    .replace(/<br[^>]*>|<\/(p|tr|div|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); })
    .replace(/&([a-z]+);/gi, function (m, n) { return names[n.toLowerCase()] || m; })
    .replace(/[\u2018\u2019\u0092]/g, "'").replace(/[\u2013\u2014\u0096\u0097]/g, '-')
    .replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
}

// The notice addresses on an upcoming-meetings page, or null when the page does not look the way it should.
function noticeLinks(html) {
  var found = [], seen = Object.create(null), m;
  var link = /\/tlodocs\/(\w+)\/schedules\/html\/(C\w+)\.HTM/gi;
  while ((m = link.exec(String(html)))) {
    var url = 'https://capitol.texas.gov/tlodocs/' + m[1].toUpperCase() + '/schedules/html/' + m[2].toUpperCase() + '.HTM';
    if (!seen[url]) { seen[url] = true; found.push(url); }
  }
  if (found.length || /No meetings have been scheduled/i.test(html)) return found;
  return null;
}

// Returns null for anything that is not a public hearing with a date and time we can read.
function parseNotice(html, url) {
  var text = plainText_(html);
  if (!/NOTICE\s+OF\s+(A\s+)?PUBLIC\s+HEARING/i.test(text)) return null;
  var top = text.slice(0, 1500);
  var chamber = /HOUSE\s+OF\s+REPRESENTATIVES/i.test(top.slice(0, 300)) ? 'House' : /\bSENATE\b/i.test(top.slice(0, 300)) ? 'Senate' : '';
  function field(name, next) {
    var m = new RegExp('(?:^|\\n)\\s*' + name + '\\s*:\\s*([\\s\\S]*?)\\s*(?=\\n\\s*(?:' + next + ')\\s*:|\\n\\s*\\n|$)', 'i').exec(top);
    return m ? m[1].replace(/\s+/g, ' ').trim() : '';
  }
  var committee = field('COMMITTEE', 'SUBCOMMITTEE|TIME\\s*&\\s*DATE|TIME');
  var sub = field('SUBCOMMITTEE', 'TIME\\s*&\\s*DATE|TIME');
  var when = field('TIME\\s*&\\s*DATE', 'PLACE');
  var place = (/(?:^|\n)\s*PLACE\s*:\s*([^\n]*)/i.exec(top) || ['', ''])[1].trim();
  var clock = /(\d{1,2}:\d{2}\s*[AP]\.?M)/i.exec(when);
  var day = /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s*(\d{4})/i.exec(when);
  if (!chamber || !committee || !clock || !day) return null;
  var month = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'].indexOf(day[1].toLowerCase()) + 1;

  var bills = [], m;
  function add(kind, number) {
    var id = kind.toUpperCase() + ' ' + Number(number);
    if (bills.indexOf(id) === -1) bills.push(id);
  }
  var links = /[?&](?:amp;)?Bill=(HB|SB|HJR|SJR|HCR|SCR|HR|SR)0*(\d+)/gi;
  while ((m = links.exec(html))) add(m[1], m[2]);
  // Some notices list a bill without linking it. A bill's row starts with its number.
  var rows = /(?:^|\n)\s*(HB|SB|HJR|SJR|HCR|SCR|HR|SR)\s+(\d+)\b/g;
  while ((m = rows.exec(text))) add(m[1], m[2]);

  var comment = /https:\/\/comments\.house\.texas\.gov\/[^\s"'<>]*[^\s"'<>.,)]/i.exec(text);
  var zoom = /https:\/\/[^\s"'<>]*zoom\.us\/[^\s"'<>]*register[^\s"'<>]*[^\s"'<>.,)]/i.exec(text);
  var video = /(?:public|members of the public)[^.]{0,200}(?:testimony|testify)[^.]{0,120}(?:videoconference|virtually)|testimony will be taken[^.]{0,40}videoconference/i.test(text);
  return {
    chamber: chamber,
    committee: committee + (sub ? ', ' + sub : ''),
    date: day[3] + '-' + ('0' + month).slice(-2) + '-' + ('0' + day[2]).slice(-2),
    time: parseTimeText(clock[1].replace(/\./g, '')),
    // "or upon adjournment" means it can start later than the posted time.
    later: /upon|adjourn|recess|bill referral/i.test(when),
    place: place,
    billIds: bills,
    invited: /invited\s+testimony\s+only|only\s+invited\s+testimony|testimony\s+(?:is\s+|will\s+be\s+)?(?:limited\s+to\s+|by\s+)invit/i.test(text),
    video: video,
    videoUrl: video && zoom ? zoom[0] : '',
    commentUrl: comment ? comment[0] : '',
    cancelled: /\b(?:hearing|meeting)[^.\n]{0,60}\b(?:has been|is|was)\s+cancell?ed\b|\*\*[^*\n]{0,60}\bCANCELL?ED\b[^*\n]{0,40}\*\*|(?:^|\n)\s*CANCELL?ED\b/i.test(text),
    noticeUrl: url
  };
}
