/** About-page content. Edit here: names, links and wording are plain data. */
export const STORY = [
  'India sees floods, heatwaves, cyclones and landslides every year, and the warnings that matter are often hard to turn into action: what should I do, and by when?',
  'Weather Impact Preparedness joins live weather, a hazard risk estimate and practical checklists in one place, so you can go from "heavy rain is coming" to a ready go-bag, a charged phone and a known evacuation route.',
];
export const MISSION = 'Help every household in India understand the weather risks near them and get prepared before the weather arrives, in plain language and in more than one language.';
export const PRINCIPLES = [
  ['Advisory, never official', 'We never replace IMD, NDMA or local authority warnings. Always follow them first.'],
  ['Honest about uncertainty', 'Our risk scores come from a model trained on simulated data. We say so wherever they appear.'],
  ['Private by design', 'Your location is used only when you ask. Keys and secrets stay on the server.'],
];

/** Architecture diagram: nodes laid out on a 760 x 330 canvas. */
export const NODES = [
  { id: 'web', label: 'Web app', sub: 'Vite + JS + Three.js', x: 20, y: 125, desc: 'The site you are using: the globe, maps, checklists and dashboard. It only talks to our API.' },
  { id: 'api', label: 'API', sub: 'Node + Express', x: 280, y: 125, desc: 'Validates requests, handles sign-in and roles, caches weather and keeps your progress.' },
  { id: 'db', label: 'MongoDB', sub: 'Atlas', x: 540, y: 10, desc: 'Stores places, checklists, accounts, progress and cached weather.' },
  { id: 'ai', label: 'AI service', sub: 'FastAPI + scikit-learn', x: 540, y: 125, desc: 'Scores flood, heat, cyclone and other risks from weather features. Trained on simulated data.' },
  { id: 'wx', label: 'Open-Meteo', sub: 'weather data', x: 280, y: 255, desc: 'Free weather forecasts. The API fetches and caches them so the browser never calls it directly.' },
  { id: 'llm', label: 'NVIDIA Nemotron', sub: 'plain-language text', x: 540, y: 255, desc: 'Writes the plain-language explanation. Its answers are checked against the facts and fall back to a template.' },
];
export const EDGES = [['web', 'api'], ['api', 'db'], ['api', 'ai'], ['api', 'wx'], ['ai', 'llm']];

export const SOURCES = [
  ['Open-Meteo', 'Current weather and 7-day forecasts.', 'https://open-meteo.com/'],
  ['India Meteorological Department (IMD)', 'The official source for weather warnings. Linked for reference; we do not republish its alerts.', 'https://mausam.imd.gov.in/'],
  ['National Disaster Management Authority (NDMA)', 'National guidance and the 1078 control room.', 'https://ndma.gov.in/'],
  ['Emergency resources', 'Helplines and agencies stored in our database, each marked verified or not.', null],
  ['Map outlines', 'Simplified, illustrative outlines. Not survey-grade or official boundaries.', null],
];
export const TEAM = [
  ['Your name here', 'Product and engineering'], ['Your name here', 'Design'], ['Your name here', 'Data and AI'],
];
export const CREDITS = ['Three.js', 'Open-Meteo', 'scikit-learn, XGBoost, LightGBM', 'FastAPI', 'Express and Mongoose', 'NVIDIA Nemotron', 'Inter, Space Grotesk and JetBrains Mono typefaces'];

export const FAQ = [
  ['Is this an official warning service?', 'No. It is advisory information only. Always follow official IMD / NDMA / local authority warnings.'],
  ['Where does the weather come from?', 'From Open-Meteo, fetched by our server and cached for a short time so pages load quickly.'],
  ['How are the risk scores made?', 'A machine-learning model scores each hazard from forecast features. It was trained on simulated data and has not yet been validated against real events, so treat it as an indication, not a prediction.'],
  ['Do you use my location?', 'Only when you press "Check my location" or "Add my location", and only in your browser. Allow or block it in your browser settings at any time.'],
  ['Are my checklists saved?', 'When you are signed in, yes: your ticked items and preparedness score are saved to your account. Signed-out progress lasts only for that visit.'],
  ['Why is the globe not 3D on my device?', 'Some devices or browsers do not support WebGL. You will see the flat 2D map instead, and you can switch with the map button in the top bar.'],
  ['What is the low-power mode?', 'The sparkle button in the top bar turns animations down to save battery and help older devices. It also switches on automatically when a device is slow.'],
];
