/**
 * Starter list of official emergency resources.
 *
 * verified=true is set only for long-standing official government domains
 * and national numbers. State SDMA links whose current URL was not confirmed
 * at seed time are seeded as verificationStatus "pending" so an admin
 * verifies them in the Admin Panel before they show the verified badge.
 * lastVerifiedAt is set to the seed run time (seed.js) for verified rows.
 */
export const RESOURCES = [
  // ---- Emergency helplines
  { slug: 'ers-112', title: 'Emergency Response (All emergencies)', titleHi: 'आपातकालीन सहायता', category: 'emergency_helpline', organization: 'Emergency Response Support System (MHA)', phone: '112', url: 'https://112.gov.in', scope: 'national', priority: 1, verified: true, description: 'Single pan-India number for police, fire, ambulance and disaster emergencies.' },
  { slug: 'ndma-helpline-1078', title: 'NDMA Disaster Helpline', category: 'emergency_helpline', organization: 'National Disaster Management Authority', phone: '1078', url: 'https://ndma.gov.in', scope: 'national', priority: 2, verified: true, description: 'National disaster management helpline.' },
  { slug: 'state-control-room-1070', title: 'State Emergency Operations Centre', category: 'emergency_helpline', organization: 'State Disaster Management Authorities', phone: '1070', scope: 'national', priority: 3, verified: true, description: 'State-level disaster control room (available in most states).' },
  { slug: 'district-control-room-1077', title: 'District Emergency Operations Centre', category: 'emergency_helpline', organization: 'District Disaster Management Authorities', phone: '1077', scope: 'national', priority: 4, verified: true, description: 'District-level disaster control room (available in most districts).' },
  { slug: 'ambulance-108', title: 'Ambulance', titleHi: 'एम्बुलेंस', category: 'health', organization: 'State Emergency Medical Services', phone: '108', scope: 'national', priority: 5, verified: true, description: 'Emergency ambulance service in most states.' },
  { slug: 'fire-101', title: 'Fire Services', category: 'emergency_helpline', organization: 'State Fire & Emergency Services', phone: '101', scope: 'national', priority: 6, verified: true },

  // ---- National agencies
  { slug: 'ndma', title: 'National Disaster Management Authority (NDMA)', category: 'national_agency', organization: 'Government of India', url: 'https://ndma.gov.in', scope: 'national', priority: 10, verified: true, description: 'Policies, guidelines and hazard-specific Dos and Don\'ts.' },
  { slug: 'ndrf', title: 'National Disaster Response Force (NDRF)', category: 'rescue_response', organization: 'Ministry of Home Affairs', url: 'https://ndrf.gov.in', scope: 'national', priority: 11, verified: true, description: 'Specialised search, rescue and relief force.' },
  { slug: 'imd-mausam', title: 'India Meteorological Department (IMD)', category: 'forecast_warning', organization: 'Ministry of Earth Sciences', url: 'https://mausam.imd.gov.in', scope: 'national', priority: 12, verified: true, description: 'Official forecasts, nowcasts and district-wise colour-coded warnings.' },
  { slug: 'sachet', title: 'SACHET - National Disaster Alert Portal', category: 'forecast_warning', organization: 'NDMA', url: 'https://sachet.ndma.gov.in', scope: 'national', priority: 13, verified: true, description: 'Location-based official alerts (Common Alerting Protocol) from all alerting agencies.' },
  { slug: 'cwc-flood', title: 'Central Water Commission - Flood Forecasting', category: 'forecast_warning', organization: 'Ministry of Jal Shakti', url: 'https://cwc.gov.in', scope: 'national', hazards: ['flood'], priority: 14, verified: true, description: 'River level and flood forecasts.' },
  { slug: 'incois', title: 'INCOIS - Ocean State & Tsunami Warnings', category: 'forecast_warning', organization: 'Ministry of Earth Sciences', url: 'https://incois.gov.in', scope: 'national', hazards: ['cyclone'], priority: 15, verified: true, description: 'High-wave, storm-surge and tsunami advisories for coastal areas.' },

  // ---- State SDMAs
  { slug: 'osdma', title: 'Odisha State Disaster Management Authority', category: 'state_sdma', organization: 'Government of Odisha', url: 'https://www.osdma.org', scope: 'state', stateCode: 'IN-OD', hazards: ['cyclone', 'flood', 'heatwave'], priority: 30, verified: true },
  { slug: 'asdma', title: 'Assam State Disaster Management Authority', category: 'state_sdma', organization: 'Government of Assam', url: 'https://asdma.assam.gov.in', scope: 'state', stateCode: 'IN-AS', hazards: ['flood', 'landslide'], priority: 30, verified: true },
  { slug: 'ksdma', title: 'Kerala State Disaster Management Authority', category: 'state_sdma', organization: 'Government of Kerala', url: 'https://sdma.kerala.gov.in', scope: 'state', stateCode: 'IN-KL', hazards: ['flood', 'landslide', 'heavy_rainfall'], priority: 30, verified: false },
  { slug: 'gsdma', title: 'Gujarat State Disaster Management Authority', category: 'state_sdma', organization: 'Government of Gujarat', url: 'https://gsdma.org', scope: 'state', stateCode: 'IN-GJ', hazards: ['cyclone', 'heatwave', 'drought'], priority: 30, verified: false },
  { slug: 'tnsdma', title: 'Tamil Nadu State Disaster Management Authority', category: 'state_sdma', organization: 'Government of Tamil Nadu', url: 'https://tnsdma.tn.gov.in', scope: 'state', stateCode: 'IN-TN', hazards: ['cyclone', 'flood'], priority: 30, verified: false },
];

export function buildResourceDocs(now = new Date()) {
  return RESOURCES.map((r) => ({
    hazards: [],
    ...r,
    verificationStatus: r.verified ? 'verified' : 'pending',
    lastVerifiedAt: r.verified ? now : undefined,
    verifiedBy: r.verified ? 'seed' : undefined,
    verificationNote: r.verified
      ? 'Official government domain / national number. Re-verify periodically.'
      : 'URL not confirmed at seed time. Verify in the Admin Panel before publishing.',
    isActive: true,
  }));
}
