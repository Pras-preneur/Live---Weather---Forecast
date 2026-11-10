/** Turn current conditions into short flags for the ticker. These are observations, not official warnings. */
export function flagsFromOverview(places = [], limit = 8) {
  const out = [];
  for (const p of places) {
    if (!p || !p.name) continue;
    const t = p.temperatureC, r = p.precipitationMm, g = p.windGustKmh;
    if (Number.isFinite(t) && t >= 40) out.push({ level: t >= 45 ? 3 : 2, kind: 'heat', text: `${p.name}: very hot, ${Math.round(t)}°C now`, score: t });
    if (Number.isFinite(r) && r >= 5) out.push({ level: r >= 15 ? 3 : 2, kind: 'rain', text: `${p.name}: heavy rain, ${r.toFixed(1)} mm in the last hour`, score: r * 3 });
    if (Number.isFinite(g) && g >= 60) out.push({ level: g >= 90 ? 3 : 2, kind: 'wind', text: `${p.name}: strong gusts up to ${Math.round(g)} km/h`, score: g / 2 });
    if (Number.isFinite(t) && t <= 3) out.push({ level: 2, kind: 'cold', text: `${p.name}: freezing, ${Math.round(t)}°C now`, score: 50 - t });
  }
  return out.sort((a, b) => b.level - a.level || b.score - a.score).slice(0, limit).map(({ score, ...f }) => f);
}
