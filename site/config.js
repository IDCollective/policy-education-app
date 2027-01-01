// Settings for the sign-up page. The consent words here must match backend/src/Core.js (a test checks).
window.CAPITOL = {
  // The web app address from Google Apps Script. The bills come from here.
  ENDPOINT: 'https://script.google.com/macros/s/AKfycbxXmPH5Ek3DSzxu24Vpy6jW0593xNSt-ze9S-JGP__Lw6WwER_C5kiNECFHVgmRfCnmfA/exec',
  // Stays false until Twilio approves the texting campaign. People can read the bills before that.
  SIGNUP_OPEN: false,
  CONTACT_EMAIL: 'dominique.charlie@intentionaldatacollective.org',
  CONSENT_VERSION: '2026-12-31',
  CONSENT_TEXT: 'Yes, Intentional Data Collective can text me about AI policy, including bills in my topics, hearings and ways I can take part. Up to 30 texts a month. Msg and data rates may apply. Reply STOP to opt out, HELP for help.',
  // The part of the consent sentence shown in bold.
  CONSENT_BOLD: 'Yes, Intentional Data Collective can text me',
  // The kinds of texts people can turn on or off. The ids match TEXT_CHOICES in the Sheet's code.
  TEXTS: [
    { id: 'lessons', label: 'AI policy education (recommended)', line: 'One each weekday, five days a bill' },
    { id: 'hearings', label: 'Hearing alerts', line: 'When we find a public hearing on a bill you follow. Some are posted late, so we may miss one' },
    { id: 'assemblies', label: "It's Assembly!", line: 'Invites to our community conversations about AI' },
    { id: 'capitol', label: 'Capitol meetups', line: 'Meet up with us at the Texas Capitol, starting in March' }
  ],
  // What people can tell us they did. The ids match ACTIONS in the Sheet's code.
  ACTIONS: [
    { id: 'contacted', label: 'Called or wrote a lawmaker' },
    { id: 'commented', label: 'Commented online' },
    { id: 'spoke', label: 'Spoke at a hearing' },
    { id: 'attended', label: 'Went to or watched a hearing' },
    { id: 'shared', label: 'Talked about it with someone' },
    { id: 'other', label: 'Something else' }
  ],
  // What people can report. The ids match REPORT_KINDS in the Sheet's code.
  REPORTS: [
    { id: 'wrong', label: 'Something is wrong' },
    { id: 'old', label: 'Something changed or is out of date' },
    { id: 'unclear', label: 'Something is confusing or unfair' },
    { id: 'other', label: 'Something else' }
  ],
  TOPICS: [
    { id: 'data-centers', label: 'Data centers', line: 'Who pays for the power and water big AI buildings use' },
    { id: 'surveillance', label: 'Surveillance and plate readers', line: 'Cameras and tracking in our neighborhoods' },
    { id: 'education', label: 'Education', line: "AI in our kids' classrooms" },
    { id: 'pricing', label: 'Pricing and rent', line: 'When landlords or stores use computer programs to decide what you pay' },
    { id: 'elections', label: 'Elections and deepfakes', line: 'Fake videos and ads around voting' },
    { id: 'health-care', label: 'Health care', line: 'AI in patient messages, scans and billing' },
    { id: 'jobs', label: 'Jobs', line: 'AI in hiring and at work' },
    { id: 'kids-online', label: 'Kids online', line: 'Keeping children safe with AI and apps' },
    { id: 'state-ai', label: 'How the state uses AI', line: 'What agencies can use it for, and who watches' },
    { id: 'labels', label: "Knowing when it's AI", line: 'Labels, and what companies have to tell you' },
    { id: 'high-risk', label: 'High-risk AI', line: 'Safety rules, and reporting when something goes wrong' },
    { id: 'driverless', label: 'Driverless cars', line: 'Crash reports, and keeping them away from emergencies' },
    { id: 'insurance', label: 'Insurance', line: 'AI in home and car insurance claims' },
    { id: 'checking-ai', label: 'Checking AI', line: 'Testing and auditing, on any topic' }
  ]
};
