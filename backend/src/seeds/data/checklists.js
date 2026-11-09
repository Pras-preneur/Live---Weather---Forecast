/**
 * Starter preparedness checklists for all 6 hazards x 3 phases (18 lists).
 * Wording adapted from NDMA public "Dos and Don'ts" guidance; admins can
 * edit via the Admin Panel (each edit bumps `version` and is audit-logged).
 * Item keys are stable: <hazard>-<phase>-<nn>. Never reuse a key for a
 * different meaning, because UserProgress references it.
 */
const C = 'critical';
const H = 'high';
const M = 'medium';

const RAW = {
  flood: {
    title: 'Flood',
    before: [
      [C, 'Save emergency numbers (112, state control room 1070, district control room 1077) in your phone and on paper.'],
      [C, 'Prepare an emergency kit: drinking water, dry food, torch, spare batteries, power bank, first-aid kit and essential medicines.'],
      [H, 'Keep important documents (ID, property, bank, medical) in a waterproof bag that is easy to carry.'],
      [H, 'Know the nearest raised shelter or relief camp and a safe route to reach it.'],
      [H, 'Follow IMD forecasts and Central Water Commission river-level updates for your area.'],
      [M, 'Move valuables, electrical appliances and stored grain to a higher shelf or upper floor.'],
      [M, 'Clear drains around your home and keep sandbags ready if your area floods often.'],
    ],
    during: [
      [C, 'Move to higher ground immediately if authorities advise or water starts rising around you.'],
      [C, 'Do not walk, swim or drive through flood water; 15 cm of moving water can knock a person down.'],
      [C, 'Switch off electricity and gas at the main if water is entering your home.'],
      [H, 'Stay away from electric poles, fallen wires and open drains.'],
      [H, 'Drink only boiled, chlorinated or bottled water.'],
      [M, 'Keep listening to official radio, TV or SMS alerts for instructions.'],
    ],
    after: [
      [C, 'Return home only after officials declare the area safe.'],
      [H, 'Have electrical wiring and appliances checked before switching power back on.'],
      [H, 'Discard food that touched flood water and disinfect water storage containers.'],
      [H, 'Watch for symptoms of water-borne diseases (diarrhoea, fever, jaundice) and seek medical help early.'],
      [M, 'Photograph damage and keep records for relief or insurance claims.'],
      [M, 'Remove stagnant water near your home to prevent mosquito breeding.'],
    ],
  },
  heavy_rainfall: {
    title: 'Heavy Rainfall',
    before: [
      [C, 'Check IMD colour-coded warnings (Yellow / Orange / Red) for your district before travelling.'],
      [H, 'Clean roof outlets, gutters and nearby drains to prevent water-logging.'],
      [H, 'Keep a torch, power bank, raincoat and basic medicines ready.'],
      [M, 'Secure loose items on balconies and roofs that strong wind and rain can blow away.'],
      [M, 'Avoid parking vehicles in low-lying areas, underpasses or under weak trees.'],
    ],
    during: [
      [C, 'Avoid going out unless necessary, especially during Orange or Red alerts.'],
      [C, 'Do not drive through water-logged underpasses or roads where you cannot see the road surface.'],
      [H, 'Stay away from electric poles, hoardings, old walls and trees.'],
      [H, 'Stay indoors during lightning; avoid using wired phones and keep away from metal objects.'],
      [M, 'Keep children away from open drains, manholes and fast-flowing streams.'],
    ],
    after: [
      [H, 'Report fallen wires, open manholes and blocked drains to local authorities.'],
      [H, 'Check walls and ceilings for seepage or cracks before using rooms again.'],
      [M, 'Remove stagnant water to prevent dengue and malaria.'],
      [M, 'Wash hands and use boiled water until supply is confirmed safe.'],
    ],
  },
  cyclone: {
    title: 'Cyclone',
    before: [
      [C, 'Follow IMD cyclone bulletins and evacuate early if you live in a coastal or low-lying area when advised.'],
      [C, 'Prepare an emergency kit with water, dry food, torch, radio, batteries, medicines and copies of documents.'],
      [H, 'Know your nearest cyclone shelter and the route to it.'],
      [H, 'Fishers should not venture into the sea after a warning and must return to shore.'],
      [H, 'Secure doors and windows; trim weak tree branches near the house.'],
      [M, 'Fully charge phones and power banks; keep some cash ready.'],
      [M, 'Tie down or store loose objects that could become flying debris.'],
    ],
    during: [
      [C, 'Stay indoors or in the shelter; do not go out during the "eye" calm, as winds return from the other side.'],
      [C, 'Switch off main electricity and gas supply.'],
      [H, 'Stay away from windows and glass; take cover under a sturdy table if the structure is weak.'],
      [H, 'Keep a battery radio on for official updates.'],
      [M, 'Drink only safe, stored water.'],
    ],
    after: [
      [C, 'Stay in the shelter until authorities announce it is safe to return.'],
      [C, 'Keep away from fallen power lines, damaged buildings and debris.'],
      [H, 'Do not enter flooded coastal areas; storm surge water may still be present.'],
      [H, 'Get injuries treated promptly and watch for infections.'],
      [M, 'Help vulnerable neighbours (elderly, disabled, children) and report missing persons.'],
    ],
  },
  heatwave: {
    title: 'Heatwave',
    before: [
      [C, 'Check IMD heatwave warnings and plan outdoor work for early morning or evening.'],
      [H, 'Store enough drinking water and ORS packets at home.'],
      [H, 'Identify the nearest health centre and learn the signs of heat stroke.'],
      [M, 'Keep the home cool: use curtains or shades, ventilate at night, use reflective roof coatings if possible.'],
      [M, 'Arrange shade and water for livestock and pets.'],
    ],
    during: [
      [C, 'Avoid going out in the sun between 12 noon and 3 pm.'],
      [C, 'Drink water regularly even if you are not thirsty; use ORS, lassi, lemon water or buttermilk.'],
      [C, 'Seek medical help immediately for high body temperature, confusion, fainting or no sweating (possible heat stroke).'],
      [H, 'Wear light-coloured, loose cotton clothes and cover your head with a cap, cloth or umbrella.'],
      [H, 'Never leave children or pets inside parked vehicles.'],
      [M, 'Avoid alcohol, tea, coffee and carbonated drinks that dehydrate the body.'],
    ],
    after: [
      [H, 'Check on elderly people, infants and people with chronic illness living alone.'],
      [M, 'Keep drinking fluids and resume strenuous outdoor work gradually.'],
      [M, 'Note what worked (cooling, timing, water storage) to prepare for the next heat spell.'],
    ],
  },
  drought: {
    title: 'Drought',
    before: [
      [H, 'Follow seasonal monsoon forecasts and local drought advisories.'],
      [H, 'Set up rainwater harvesting and repair tanks, pipes and taps to stop leaks.'],
      [M, 'Discuss drought-tolerant crops and water-efficient irrigation (drip, sprinkler) with the local agriculture office.'],
      [M, 'Plan fodder and water storage for livestock.'],
    ],
    during: [
      [C, 'Prioritise water for drinking, cooking and hygiene; store drinking water covered and clean.'],
      [H, 'Reuse grey water (from washing) for plants and cleaning where safe.'],
      [H, 'Follow local water-use restrictions and supply schedules.'],
      [M, 'Watch for heat illness and dehydration, especially in children and the elderly.'],
      [M, 'Ask about government relief schemes, crop insurance and employment programmes.'],
    ],
    after: [
      [H, 'Restore soil health and recharge pits before the next monsoon.'],
      [M, 'Review water storage capacity and community water plans.'],
      [M, 'Seek support for financial or mental stress through local health and helpline services.'],
    ],
  },
  landslide: {
    title: 'Landslide',
    before: [
      [C, 'Know if your home, road or route lies in a landslide-prone zone (ask the district administration).'],
      [H, 'Watch for warning signs: new cracks in walls or ground, tilting trees or poles, sudden changes in stream water.'],
      [H, 'Do not cut slopes or block natural drainage near your home.'],
      [H, 'Plan an evacuation route away from the path of debris flow.'],
      [M, 'Plant deep-rooted vegetation on slopes around your property.'],
    ],
    during: [
      [C, 'Move away from the path of the slide quickly; go sideways, not downhill.'],
      [C, 'Avoid travel on hill roads during heavy rain, especially at night.'],
      [H, 'Listen for unusual sounds (rumbling, trees cracking, boulders knocking) and alert neighbours.'],
      [H, 'Stay away from river valleys and low-lying areas during intense rain.'],
    ],
    after: [
      [C, 'Stay away from the slide area; more slides may follow.'],
      [H, 'Report blocked roads, broken utility lines and trapped persons to 112 or the district control room.'],
      [H, 'Check building foundations and chimneys for damage before re-entering.'],
      [M, 'Replant damaged ground as soon as possible to reduce erosion.'],
    ],
  },
};

const PHASE_LABEL = { before: 'Before', during: 'During', after: 'After' };

export function buildChecklistDocs() {
  const docs = [];
  for (const [hazard, def] of Object.entries(RAW)) {
    for (const phase of ['before', 'during', 'after']) {
      const items = def[phase].map(([priority, text], i) => ({
        key: `${hazard}-${phase}-${String(i + 1).padStart(2, '0')}`,
        text,
        priority,
        order: i + 1,
        isActive: true,
      }));
      docs.push({
        hazard,
        phase,
        title: `${def.title}: ${PHASE_LABEL[phase]}`,
        description: `What to do ${phase} a ${def.title.toLowerCase()} event.`,
        items,
        source: 'Adapted from NDMA public guidance (ndma.gov.in). Advisory only.',
        isActive: true,
      });
    }
  }
  return docs;
}
